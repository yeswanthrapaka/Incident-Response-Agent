import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { useToast } from '../../hooks/useToast.tsx';
import { apiJson, logOut } from '../../lib/firebase.ts';
import { cn, formatDateTime } from '../../lib/utils.ts';
import { Button, Input, Modal, SelectField, SeverityBadge, StatusBadge, Textarea } from '../ui/Primitives.tsx';
import { INCIDENT_CATEGORIES, INCIDENT_SEVERITIES } from '../../shared/constants.ts';
import type { IntegrationHealthReport } from '../../shared/types.ts';

interface NavGroup {
  label: string;
  items: Array<{ to: string; label: string; icon: React.ComponentType<{ className?: string }>; end?: boolean }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operations',
    items: [
      { to: '/app', label: 'Command Center', icon: LayoutDashboard, end: true },
      { to: '/app/incidents', label: 'Incidents', icon: AlertTriangle },
      { to: '/app/investigations', label: 'AI Investigation', icon: Bot },
      { to: '/app/rca', label: 'Root Cause Analysis', icon: Activity },
      { to: '/app/resolutions', label: 'Resolution Intelligence', icon: CheckCircle2 },
    ],
  },
  {
    label: 'Memory & Knowledge',
    items: [
      { to: '/app/history', label: 'Historical Incidents', icon: History },
      { to: '/app/memory', label: 'Hindsight Memory', icon: Database },
      { to: '/app/evaluations', label: 'Memory Evaluation Lab', icon: FlaskConical },
      { to: '/app/runbooks', label: 'Runbooks', icon: BookOpen },
      { to: '/app/postmortems', label: 'Postmortems', icon: FileText },
    ],
  },
  {
    label: 'Platform & Governance',
    items: [
      { to: '/app/services', label: 'Services', icon: Boxes, end: true },
      { to: '/app/services/dependencies', label: 'Service Dependencies', icon: GitBranch },
      { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/app/teams', label: 'Teams', icon: Users },
      { to: '/app/integrations', label: 'Integrations', icon: Plug },
      { to: '/app/audit-logs', label: 'Audit Logs', icon: ShieldCheck },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function AppShell() {
  const {
    user,
    memberships,
    activeOrg,
    setActiveOrgId,
    socket,
    darkMode,
    toggleDarkMode,
    hasPermission,
  } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMemory, setSearchMemory] = useState(true);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [aiLiveStage, setAiLiveStage] = useState<string | null>(null);

  // Quick Create Incident state
  const [qcTitle, setQcTitle] = useState('');
  const [qcDescription, setQcDescription] = useState('');
  const [qcSeverity, setQcSeverity] = useState<'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4'>('SEV-2');
  const [qcCategory, setQcCategory] = useState<string>('API & Gateway');
  const [qcServiceId, setQcServiceId] = useState<string>('');
  const [qcSubmitting, setQcSubmitting] = useState(false);

  const { data: healthData } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiJson<{ health: IntegrationHealthReport }>('/api/v1/system/health'),
    refetchInterval: 60000,
  });

  const { data: notificationsData } = useQuery({
    queryKey: ['notifications', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{
        notifications: Array<{ id: string; title: string; message: string; isRead: boolean; createdAt: string }>;
      }>('/api/v1/notifications'),
    enabled: Boolean(activeOrg),
  });

  const { data: servicesData } = useQuery({
    queryKey: ['services-list', activeOrg?.organizationId],
    queryFn: () => apiJson<{ services: Array<{ id: string; name: string }> }>('/api/v1/services'),
    enabled: Boolean(activeOrg),
  });

  const { data: searchData, isFetching: searching } = useQuery({
    queryKey: ['global-search', activeOrg?.organizationId, searchQuery, searchMemory],
    queryFn: () =>
      apiJson<{
        transactional: {
          incidents: Array<{ id: string; incidentKey: string; title: string; severity: string; status: string }>;
          services: Array<{ id: string; name: string; environment: string }>;
          runbooks: Array<{ id: string; title: string; category: string }>;
          postmortems: Array<{ id: string; incidentId: string; executiveSummary: string }>;
          teams: Array<{ id: string; name: string }>;
        };
        hindsight: {
          status: string;
          results: Array<{ id: string; text: string; type: string }>;
          errorMessage?: string;
        } | null;
      }>(`/api/v1/search?q=${encodeURIComponent(searchQuery)}&memory=${searchMemory}`),
    enabled: searchOpen && searchQuery.trim().length >= 2 && Boolean(activeOrg),
  });

  useEffect(() => {
    if (!socket) return;
    const onNotification = (notif: { title: string; message: string }) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast({ title: notif.title, description: notif.message, variant: 'info' });
    };
    const onIncidentEvent = () => {
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    };
    const onAiProgress = (ev: { stage: string; status: string; detail?: string }) => {
      if (ev.status === 'RUNNING') {
        setAiLiveStage(`${ev.stage}`);
      } else {
        setAiLiveStage(null);
        queryClient.invalidateQueries({ queryKey: ['investigations'] });
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      }
    };

    socket.on('notification:new', onNotification);
    socket.on('incident:created', onIncidentEvent);
    socket.on('incident:updated', onIncidentEvent);
    socket.on('incident:status', onIncidentEvent);
    socket.on('investigation:progress', onAiProgress);

    return () => {
      socket.off('notification:new', onNotification);
      socket.off('incident:created', onIncidentEvent);
      socket.off('incident:updated', onIncidentEvent);
      socket.off('incident:status', onIncidentEvent);
      socket.off('investigation:progress', onAiProgress);
    };
  }, [socket, queryClient, toast]);

  const unreadCount = (notificationsData?.notifications || []).filter((n) => !n.isRead).length;

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qcTitle.trim().length < 5 || qcDescription.trim().length < 10) {
      toast({
        title: 'Validation error',
        description: 'Provide a title (5+ chars) and description (10+ chars).',
        variant: 'error',
      });
      return;
    }
    setQcSubmitting(true);
    try {
      const res = await apiJson<{ incident: { id: string; incidentKey: string } }>(
        '/api/v1/incidents',
        {
          method: 'POST',
          body: JSON.stringify({
            title: qcTitle.trim(),
            description: qcDescription.trim(),
            severity: qcSeverity,
            category: qcCategory,
            serviceId: qcServiceId || null,
          }),
        },
      );
      toast({
        title: `Incident ${res.incident.incidentKey} created`,
        description: 'Ready for AI triage and investigation.',
        variant: 'success',
      });
      setQuickCreateOpen(false);
      setQcTitle('');
      setQcDescription('');
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      navigate(`/app/incidents/${res.incident.id}`);
    } catch (err) {
      toast({
        title: 'Failed to create incident',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setQcSubmitting(false);
    }
  };

  const breadcrumbs = location.pathname
    .replace(/^\/app\/?/, '')
    .split('/')
    .filter(Boolean);

  const healthSummary = healthData?.health;
  const integrationHealthyCount = healthSummary
    ? [
        healthSummary.postgresql.status,
        healthSummary.firebaseAuth.status,
        healthSummary.groqAi.status,
        healthSummary.hindsightCloud.status,
      ].filter((s) => s === 'CONNECTED').length
    : 0;

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#111827] text-slate-200 select-none">
      <div className="px-4 h-14 flex items-center justify-between border-b border-slate-800 shrink-0">
        <Link to="/app" className="flex items-center gap-2.5 text-white font-display font-bold tracking-tight whitespace-nowrap">
          <div className="w-7 h-7 rounded-md bg-[#2563EB] flex items-center justify-center text-xs font-mono text-white">
            MM
          </div>
          <span className="text-sm">MEMORY MATTERS</span>
        </Link>
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Organization Selector */}
      <div className="px-3 py-3 border-b border-slate-800">
        <label htmlFor="sidebar-org-select" className="sr-only">
          Active Organization
        </label>
        <div className="flex items-center gap-2 text-xs text-slate-400 mb-1.5 px-1">
          <Building2 className="w-3.5 h-3.5 text-[#14B8A6]" />
          <span>Organization</span>
        </div>
        <select
          id="sidebar-org-select"
          value={activeOrg?.organizationId || ''}
          onChange={(e) => setActiveOrgId(e.target.value)}
          className="w-full h-8 rounded-md bg-[#1F2937] border border-slate-700 px-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
        >
          {memberships.map((m) => (
            <option key={m.organizationId} value={m.organizationId}>
              {m.organizationName} ({m.roleLabel})
            </option>
          ))}
        </select>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary Sidebar">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-2.5 text-[11px] font-medium text-slate-400 mb-1.5">{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                        isActive
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-300 hover:bg-[#1F2937] hover:text-white',
                      )
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Profile Link */}
      <div className="p-3 border-t border-slate-800 space-y-2">
        <Link
          to="/app/profile"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-[#1F2937] transition-colors"
        >
          <img
            src={user?.photoUrl || '/src/assets/images/avatar_sre_lead_1797517489393.jpg'}
            alt={user?.displayName || 'User avatar'}
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover border border-slate-700"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-white truncate">
              {user?.displayName || user?.email}
            </p>
            <p className="text-[11px] text-slate-400 truncate">{activeOrg?.roleLabel || 'Member'}</p>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#111827] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 border-b border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#64748B] hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400 truncate">
              <Link to="/app" className="hover:text-[#111827] dark:hover:text-white font-medium">
                Command Center
              </Link>
              {breadcrumbs.map((seg, i) => (
                <React.Fragment key={`${seg}-${i}`}>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  <span className="capitalize text-[#111827] dark:text-slate-200 font-medium truncate">
                    {seg.replace(/-/g, ' ')}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="h-8 px-3 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900 text-xs text-[#64748B] hover:text-[#111827] dark:hover:text-white flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Global Search</span>
            </button>

            <Link
              to="/app/integrations"
              title="System & Integration Health"
              className="hidden xl:flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#E2E8F0] dark:border-slate-700 text-xs text-[#64748B] dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5 text-[#14B8A6]" />
              <span className="tabular-nums">{integrationHealthyCount}/4 Core Ready</span>
            </Link>

            {aiLiveStage && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md bg-[#2563EB]/10 text-[#2563EB] text-xs font-medium whitespace-nowrap">
                <Bot className="w-3.5 h-3.5 animate-spin" />
                AI: {aiLiveStage}
              </span>
            )}

            {hasPermission('incident:create') && (
              <Button size="sm" onClick={() => setQuickCreateOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                <span>Report Incident</span>
              </Button>
            )}

            <Link
              to="/app/notifications"
              aria-label="Notification Center"
              className="relative p-2 rounded-md text-[#64748B] hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#111827] dark:hover:text-white"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[#DC5252] text-[10px] font-mono text-white flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              aria-label="Toggle color theme"
              onClick={toggleDarkMode}
              className="p-2 rounded-md text-[#64748B] hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#111827] dark:hover:text-white cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              to="/app/profile"
              aria-label="User Profile"
              className="p-2 rounded-md text-[#64748B] hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#111827] dark:hover:text-white"
            >
              <User className="w-4 h-4" />
            </Link>

            <button
              type="button"
              aria-label="Sign out"
              onClick={async () => {
                await logOut();
                navigate('/');
              }}
              className="p-2 rounded-md text-[#64748B] hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#DC5252] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Quick Create Incident Modal */}
      <Modal
        open={quickCreateOpen}
        onOpenChange={setQuickCreateOpen}
        title="Report Production Incident"
        description="Creates an organization-isolated incident record in PostgreSQL and checks for potential duplicates."
      >
        <form onSubmit={handleQuickCreate} className="space-y-4">
          <div>
            <label htmlFor="qc-title" className="block text-xs font-medium mb-1">
              Incident Title
            </label>
            <Input
              id="qc-title"
              value={qcTitle}
              onChange={(e) => setQcTitle(e.target.value)}
              placeholder="e.g. Elevated 504 gateway timeouts on checkout API"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="qc-severity" className="block text-xs font-medium mb-1">
                Severity
              </label>
              <SelectField
                id="qc-severity"
                value={qcSeverity}
                onChange={(e) => setQcSeverity(e.target.value as 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4')}
              >
                {INCIDENT_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label htmlFor="qc-category" className="block text-xs font-medium mb-1">
                Category
              </label>
              <SelectField
                id="qc-category"
                value={qcCategory}
                onChange={(e) => setQcCategory(e.target.value)}
              >
                {INCIDENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label htmlFor="qc-service" className="block text-xs font-medium mb-1">
                Affected Service
              </label>
              <SelectField
                id="qc-service"
                value={qcServiceId}
                onChange={(e) => setQcServiceId(e.target.value)}
              >
                <option value="">Unassigned service</option>
                {(servicesData?.services || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <div>
            <label htmlFor="qc-desc" className="block text-xs font-medium mb-1">
              Technical Description & Symptoms
            </label>
            <Textarea
              id="qc-desc"
              rows={4}
              value={qcDescription}
              onChange={(e) => setQcDescription(e.target.value)}
              placeholder="Describe observed errors, latency spikes, recent deployments, and blast radius..."
              required
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setQuickCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={qcSubmitting}>
              {qcSubmitting ? 'Creating...' : 'Create Incident'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Global Search Modal */}
      <Modal
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title="Global Intelligence Search"
        description="Search transactional PostgreSQL records and optionally query Hindsight Cloud long-term memory."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search incidents, services, runbooks, error signatures..."
              autoFocus
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={searchMemory}
              onChange={(e) => setSearchMemory(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Include Hindsight Cloud Recall memory retrieval</span>
          </label>

          {searching && <p className="text-xs text-[#64748B]">Searching records and memory...</p>}

          {searchData && (
            <div className="space-y-4 max-h-96 overflow-y-auto">
              <div>
                <h4 className="text-xs font-semibold text-[#64748B] mb-2">
                  Transactional Database Matches (PostgreSQL)
                </h4>
                {searchData.transactional.incidents.length === 0 &&
                searchData.transactional.services.length === 0 &&
                searchData.transactional.runbooks.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No database records matched "{searchQuery}".</p>
                ) : (
                  <div className="space-y-1.5">
                    {searchData.transactional.incidents.map((inc) => (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/app/incidents/${inc.id}`);
                        }}
                        className="w-full text-left px-3 py-2 rounded-md border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-medium truncate">
                          <span className="font-mono text-[#2563EB] mr-2">{inc.incidentKey}</span>
                          {inc.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <SeverityBadge severity={inc.severity} />
                          <StatusBadge status={inc.status} />
                        </div>
                      </button>
                    ))}
                    {searchData.transactional.services.map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate('/app/services');
                        }}
                        className="w-full text-left px-3 py-2 rounded-md border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>Service: {svc.name}</span>
                        <span className="text-[#64748B]">{svc.environment}</span>
                      </button>
                    ))}
                    {searchData.transactional.runbooks.map((rb) => (
                      <button
                        key={rb.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate('/app/runbooks');
                        }}
                        className="w-full text-left px-3 py-2 rounded-md border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>Runbook: {rb.title}</span>
                        <span className="text-[#64748B]">{rb.category}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {searchMemory && searchData.hindsight && (
                <div className="pt-3 border-t border-[#E2E8F0] dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-[#14B8A6]">
                      Hindsight Cloud Memory Retrieval
                    </h4>
                    <StatusBadge status={searchData.hindsight.status} />
                  </div>
                  {searchData.hindsight.results.length > 0 ? (
                    <div className="space-y-2">
                      {searchData.hindsight.results.map((mem) => (
                        <div
                          key={mem.id}
                          className="p-2.5 rounded-md border border-[#14B8A6]/30 bg-[#14B8A6]/5 text-xs"
                        >
                          <p className="font-mono text-[11px] text-[#14B8A6] mb-1">
                            {mem.type} · {mem.id}
                          </p>
                          <p>{mem.text}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">
                      {searchData.hindsight.errorMessage || 'No historical memory entries matched this query.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
