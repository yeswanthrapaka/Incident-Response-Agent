import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Sliders } from 'lucide-react';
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
  Skeleton,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

interface NotificationRow {
  id: string;
  eventType: string;
  title: string;
  message: string;
  linkUrl: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationCenterPage() {
  const { user, activeOrg, refreshProfile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [prefs, setPrefs] = useState({
    incidentCreated: true,
    incidentAssigned: true,
    severityEscalated: true,
    investigationCompleted: true,
    approvalRequired: true,
    memoryFailed: true,
  });

  useEffect(() => {
    if (user?.notificationPrefs) {
      setPrefs(user.notificationPrefs);
    }
  }, [user]);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', activeOrg?.organizationId],
    queryFn: () => apiJson<{ notifications: NotificationRow[] }>('/api/v1/notifications'),
    enabled: Boolean(activeOrg),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiJson(`/api/v1/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiJson('/api/v1/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      toast({ title: 'All notifications marked read', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const savePrefsMutation = useMutation({
    mutationFn: () =>
      apiJson('/api/v1/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ notificationPrefs: prefs }),
      }),
    onSuccess: async () => {
      toast({ title: 'Notification preferences saved', variant: 'success' });
      await refreshProfile();
    },
    onError: (err: Error) => {
      toast({ title: 'Failed to save preferences', description: err.message, variant: 'error' });
    },
  });

  const rows = notificationsQuery.data?.notifications || [];
  const unreadCount = rows.filter((r) => !r.isRead).length;

  const prefItems: Array<{ key: keyof typeof prefs; label: string; description: string }> = [
    { key: 'incidentCreated', label: 'Incident Created', description: 'Alert when new incidents enter the active workspace.' },
    { key: 'incidentAssigned', label: 'Incident Assigned', description: 'Notify immediately when assigned as commander or owner.' },
    { key: 'severityEscalated', label: 'Severity Escalated', description: 'Trigger alert when incidents escalate to SEV-1 or SEV-2.' },
    { key: 'investigationCompleted', label: 'AI Investigation Completed', description: 'Notify when Groq + Hindsight orchestrator completes a run.' },
    { key: 'approvalRequired', label: 'Human Approval Required', description: 'Flag new mitigation recommendations awaiting review.' },
    { key: 'memoryFailed', label: 'Hindsight Memory Failures', description: 'Surface failed Retain or Recall operations for retry.' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Notification Center</h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Real-time operational alerts via Socket.IO and persistent notification preferences.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            variant="outline"
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending}
          >
            <CheckCheck className="w-4 h-4" />
            Mark All Read ({unreadCount})
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#2563EB]" />
                Event Feed ({rows.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {notificationsQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-16" />
                  <Skeleton className="h-16" />
                </div>
              ) : notificationsQuery.isError ? (
                <ErrorState
                  message={(notificationsQuery.error as Error).message}
                  onRetry={() => notificationsQuery.refetch()}
                />
              ) : rows.length === 0 ? (
                <EmptyState
                  title="No notifications yet"
                  description="Operational notifications appear here when incidents are created, assigned, escalated, or investigated."
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {rows.map((n) => (
                    <div
                      key={n.id}
                      className={`py-3.5 flex items-start justify-between gap-4 ${
                        n.isRead ? 'opacity-75' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!n.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />
                          )}
                          <span className="text-sm font-semibold">{n.title}</span>
                          <StatusBadge status={n.eventType} />
                        </div>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">{n.message}</p>
                        <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
                          <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                          {n.linkUrl && (
                            <Link to={n.linkUrl} className="text-[#2563EB] hover:underline font-medium">
                              Open Record
                            </Link>
                          )}
                        </div>
                      </div>
                      {!n.isRead && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => markReadMutation.mutate(n.id)}
                        >
                          Mark Read
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#14B8A6]" />
                Alert Preferences
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {prefItems.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium">{item.label}</div>
                    <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                      {item.description}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs[item.key]}
                    onChange={(e) =>
                      setPrefs((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300"
                  />
                </label>
              ))}
              <Button
                className="w-full"
                onClick={() => savePrefsMutation.mutate()}
                disabled={savePrefsMutation.isPending}
              >
                {savePrefsMutation.isPending ? 'Saving...' : 'Save Preferences'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
