import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { ToastProvider } from './hooks/useToast.tsx';
import { AppShell } from './components/layout/AppShell.tsx';

// Public & Onboarding Pages (1-4)
import { LandingPage } from './pages/LandingPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { OnboardingPage } from './pages/OnboardingPage.tsx';

// Operations & Incident Pages (5-11)
import { CommandCenterPage } from './pages/CommandCenterPage.tsx';
import { IncidentListPage } from './pages/IncidentListPage.tsx';
import { IncidentCreatePage } from './pages/IncidentCreatePage.tsx';
import { IncidentDetailPage } from './pages/IncidentDetailPage.tsx';
import { AIInvestigationPage } from './pages/AIInvestigationPage.tsx';
import { RootCauseAnalysisPage } from './pages/RootCauseAnalysisPage.tsx';
import { ResolutionIntelligencePage } from './pages/ResolutionIntelligencePage.tsx';

// Memory, Knowledge & Services Pages (12-19)
import { HistoricalExplorerPage } from './pages/HistoricalExplorerPage.tsx';
import { HindsightMemoryPage } from './pages/HindsightMemoryPage.tsx';
import { MemoryEvaluationLabPage } from './pages/MemoryEvaluationLabPage.tsx';
import { RunbookLibraryPage } from './pages/RunbookLibraryPage.tsx';
import { ServiceInventoryPage } from './pages/ServiceInventoryPage.tsx';
import { ServiceDependencyPage } from './pages/ServiceDependencyPage.tsx';
import { PostmortemStudioPage } from './pages/PostmortemStudioPage.tsx';
import { ReliabilityAnalyticsPage } from './pages/ReliabilityAnalyticsPage.tsx';

// Governance, Integrations & Settings Pages (20-25)
import TeamManagementPage from './pages/TeamManagementPage.tsx';
import NotificationCenterPage from './pages/NotificationCenterPage.tsx';
import IntegrationHubPage from './pages/IntegrationHubPage.tsx';
import AuditLogsPage from './pages/AuditLogsPage.tsx';
import UserProfilePage from './pages/UserProfilePage.tsx';
import OrgSettingsPage from './pages/OrgSettingsPage.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] text-[#111827] dark:text-slate-100">
      <div className="flex flex-col items-center gap-3">
        <div className="w-9 h-9 rounded-md bg-[#2563EB] text-white font-mono text-sm font-bold flex items-center justify-center">
          MM
        </div>
        <p className="text-sm font-medium text-[#64748B]">Verifying session and workspace context...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({
  children,
  requireOrg = true,
}: {
  children: React.ReactNode;
  requireOrg?: boolean;
}) {
  const { firebaseUser, memberships, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (requireOrg && memberships.length === 0) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Landing & Auth */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute requireOrg={false}>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              {/* Enterprise Workspace Shell */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute requireOrg={true}>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<CommandCenterPage />} />
                <Route path="incidents" element={<IncidentListPage />} />
                <Route path="incidents/new" element={<IncidentCreatePage />} />
                <Route path="incidents/:id" element={<IncidentDetailPage />} />
                <Route path="investigations" element={<AIInvestigationPage />} />
                <Route path="rca" element={<RootCauseAnalysisPage />} />
                <Route path="resolutions" element={<ResolutionIntelligencePage />} />
                <Route path="history" element={<HistoricalExplorerPage />} />
                <Route path="memory" element={<HindsightMemoryPage />} />
                <Route path="evaluations" element={<MemoryEvaluationLabPage />} />
                <Route path="runbooks" element={<RunbookLibraryPage />} />
                <Route path="services" element={<ServiceInventoryPage />} />
                <Route path="services/dependencies" element={<ServiceDependencyPage />} />
                <Route path="postmortems" element={<PostmortemStudioPage />} />
                <Route path="analytics" element={<ReliabilityAnalyticsPage />} />
                <Route path="teams" element={<TeamManagementPage />} />
                <Route path="notifications" element={<NotificationCenterPage />} />
                <Route path="integrations" element={<IntegrationHubPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="profile" element={<UserProfilePage />} />
                <Route path="settings" element={<OrgSettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
