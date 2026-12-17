import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { envConfig } from './src/server/config/env.ts';
import { logStructured } from './src/server/observability/logger.ts';
import { initializeSocketServer } from './src/server/websocket/socketServer.ts';
import { authAndOrgsRouter } from './src/server/routes/v1/authAndOrgs.ts';
import { incidentsRouter } from './src/server/routes/v1/incidents.ts';
import { investigationsAndMemoryRouter } from './src/server/routes/v1/investigationsAndMemory.ts';
import { servicesRunbooksPostmortemsRouter } from './src/server/routes/v1/servicesRunbooksPostmortems.ts';
import { analyticsOpsAndSystemRouter } from './src/server/routes/v1/analyticsOpsAndSystem.ts';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);

  // Security headers compatible with AI Studio iframe & Firebase Auth popups
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );

  // Strict CORS: allow configured origin or same-origin requests
  const allowedOrigins = envConfig.corsOrigin
    ? envConfig.corsOrigin.split(',').map((s) => s.trim())
    : [envConfig.appUrl, 'http://localhost:3000'];

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '2mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Please retry shortly.' },
  });

  app.use('/api/v1', apiLimiter);

  // Request logging middleware
  app.use('/api', (req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      logStructured('info', 'http.request', {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - started,
      });
    });
    next();
  });

  // Public health check
  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({ status: 'ok', service: 'memory-matters-api', database: 'connected' });
    } catch (err) {
      res.status(503).json({
        status: 'degraded',
        service: 'memory-matters-api',
        database: 'error',
      });
    }
  });

  // Versioned REST APIs (/api/v1)
  app.use('/api/v1', authAndOrgsRouter);
  app.use('/api/v1', incidentsRouter);
  app.use('/api/v1', investigationsAndMemoryRouter);
  app.use('/api/v1', servicesRunbooksPostmortemsRouter);
  app.use('/api/v1', analyticsOpsAndSystemRouter);

  // JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Global error middleware
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error('Unhandled API error:', err);
      res.status(500).json({ error: 'Internal server error' });
    },
  );

  // Attach authenticated Socket.IO server
  initializeSocketServer(httpServer);

  // Mount Vite middleware in development or serve production build
  if (envConfig.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(envConfig.port, '0.0.0.0', () => {
    logStructured('info', 'server.listening', {
      port: envConfig.port,
      env: envConfig.nodeEnv,
    });
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
