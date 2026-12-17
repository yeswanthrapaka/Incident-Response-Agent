import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Cpu, Plug, RefreshCw, Webhook } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import type { IntegrationHealthReport } from '../shared/types.ts';

interface IntegrationRow {
  id: string;
  provider: 'GITHUB' | 'SLACK' | 'JIRA' | 'WEBHOOK' | 'MONITORING';
  displayName: string;
  status: string;
  config: { webhookUrl?: string; targetChannelOrRepo?: string };
  lastVerifiedAt: string | null;
  lastError: string;
}

interface WebhookEventRow {
  id: string;
  provider: string;
  eventType: string;
  processingStatus: string;
  createdAt: string;
}

export default function IntegrationHubPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [editingItem, setEditingItem] = useState<IntegrationRow | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [target, setTarget] = useState('');
  const [enabled, setEnabled] = useState(true);

  const healthQuery = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiJson<{ health: IntegrationHealthReport }>('/api/v1/system/health'),
  });

  const integrationsQuery = useQuery({
    queryKey: ['integrations', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ integrations: IntegrationRow[]; webhookEvents: WebhookEventRow[] }>(
        '/api/v1/integrations',
      ),
    enabled: Boolean(activeOrg),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiJson<{ integration: IntegrationRow }>('/api/v1/integrations', {
        method: 'PUT',
        body: JSON.stringify({
          provider: editingItem!.provider,
          displayName: editingItem!.displayName,
          enabled,
          webhookUrl: webhookUrl.trim(),
          targetChannelOrRepo: target.trim(),
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Integration configuration saved', variant: 'success' });
      setEditingItem(null);
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Configuration failed', description: err.message, variant: 'error' });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) =>
      apiJson<{ integration: IntegrationRow }>(`/api/v1/integrations/${id}/verify`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      toast({
        title: `${data.integration.displayName}: ${data.integration.status}`,
        description: data.integration.lastError || 'Endpoint reachability verified.',
        variant: data.integration.status === 'CONNECTED' ? 'success' : 'info',
      });
      queryClient.invalidateQueries({ queryKey: ['integrations'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Verification failed', description: err.message, variant: 'error' });
    },
  });

  const health = healthQuery.data?.health;
  const items = integrationsQuery.data?.integrations || [];
  const events = integrationsQuery.data?.webhookEvents || [];

  const openEditor = (item: IntegrationRow) => {
    setEditingItem(item);
    setWebhookUrl(item.config?.webhookUrl || '');
    setTarget(item.config?.targetChannelOrRepo || '');
    setEnabled(item.status !== 'DISABLED');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Integration & Infrastructure Hub</h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Live verification status for core runtime services and external engineering connectors.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            healthQuery.refetch();
            integrationsQuery.refetch();
          }}
        >
          <RefreshCw className="w-4 h-4" />
          Refresh Health
        </Button>
      </div>

      {/* Core Infrastructure Health */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#14B8A6]" />
            Core Runtime & AI Infrastructure Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          {healthQuery.isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : health ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { name: 'Cloud SQL PostgreSQL', status: health.postgresql.status, detail: health.postgresql.detail },
                { name: 'Firebase Auth', status: health.firebaseAuth.status, detail: health.firebaseAuth.detail },
                { name: `Groq (${health.groqAi.model})`, status: health.groqAi.status, detail: health.groqAi.detail },
                { name: 'Hindsight Cloud', status: health.hindsightCloud.status, detail: health.hindsightCloud.detail },
                { name: 'Redis Queue', status: health.redis.status, detail: health.redis.detail },
              ].map((svc) => (
                <div
                  key={svc.name}
                  className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{svc.name}</span>
                  </div>
                  <StatusBadge status={svc.status} />
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed">
                    {svc.detail}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* External Connectors */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plug className="w-4 h-4 text-[#2563EB]" />
            Organization Connectors (GitHub, Slack, Jira, Webhooks, Monitoring)
          </CardTitle>
        </CardHeader>
        <CardContent>
          {integrationsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : integrationsQuery.isError ? (
            <ErrorState
              message={(integrationsQuery.error as Error).message}
              onRetry={() => integrationsQuery.refetch()}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold">{item.displayName}</h4>
                      <p className="text-xs font-mono text-[#64748B] mt-0.5">
                        Inbound Webhook: /api/v1/webhooks/{item.provider.toLowerCase()}/{activeOrg?.organizationId}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  {item.config?.targetChannelOrRepo && (
                    <p className="text-xs text-[#64748B]">
                      Target: <span className="font-mono text-[#111827] dark:text-slate-200">{item.config.targetChannelOrRepo}</span>
                    </p>
                  )}
                  {item.lastError && (
                    <p className="text-xs text-[#DC5252]">{item.lastError}</p>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
                    <span className="text-[11px] text-[#64748B]">
                      {item.lastVerifiedAt ? `Verified ${formatDateTime(item.lastVerifiedAt)}` : 'Not verified yet'}
                    </span>
                    {hasPermission('integration:manage') && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => verifyMutation.mutate(item.id)}
                          disabled={verifyMutation.isPending}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verify
                        </Button>
                        <Button size="sm" onClick={() => openEditor(item)}>
                          Configure
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inbound Webhook Event Log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#64748B]" />
            Recent Inbound Webhook Events
          </CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <EmptyState
              title="No webhook events received yet"
              description="Point GitHub Actions, monitoring alerts, or custom alert webhooks at your organization ingestion URL above."
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {events.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-medium">{ev.provider}</span>
                    <span>{ev.eventType}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={ev.processingStatus} />
                    <span className="text-[#64748B] tabular-nums">{formatDateTime(ev.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(editingItem)}
        onOpenChange={(o) => !o && setEditingItem(null)}
        title={editingItem ? `Configure ${editingItem.displayName}` : 'Configure Integration'}
        description="Save outbound webhook endpoints or target channels/repositories. Click Verify after saving to test endpoint reachability."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="int-url" className="block text-xs font-medium mb-1">
              Outbound Webhook / API Endpoint URL
            </label>
            <Input
              id="int-url"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
            />
          </div>
          <div>
            <label htmlFor="int-target" className="block text-xs font-medium mb-1">
              Channel, Project Key, or Repository
            </label>
            <Input
              id="int-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="e.g. #prod-incidents or acme/checkout-api"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Enable integration connector</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Configuration'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
