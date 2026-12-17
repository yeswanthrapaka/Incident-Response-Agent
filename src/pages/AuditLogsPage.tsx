import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
} from '../components/ui/Primitives.tsx';

interface AuditLogRow {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  actorName: string;
  ipAddress: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export default function AuditLogsPage() {
  const { activeOrg, hasPermission } = useAuth();
  const [actionFilter, setActionFilter] = useState('');

  const auditQuery = useQuery({
    queryKey: ['audit-logs', activeOrg?.organizationId, actionFilter],
    queryFn: () =>
      apiJson<{ auditLogs: AuditLogRow[] }>(
        `/api/v1/audit-logs${actionFilter.trim() ? `?action=${encodeURIComponent(actionFilter.trim())}` : ''}`,
      ),
    enabled: Boolean(activeOrg) && hasPermission('audit:read'),
  });

  if (!hasPermission('audit:read')) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Audit Log Access Restricted"
        description="Viewing immutable audit trails requires the audit:read permission (granted to Organization Admin, SRE Lead, and Incident Commander roles)."
      />
    );
  }

  const rows = auditQuery.data?.auditLogs || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Security & Audit Logs</h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Immutable tenant-isolated audit trail for incident updates, AI runs, Hindsight operations, and RBAC changes.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Input
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            placeholder="Filter by action (e.g. INCIDENT, AI, MEMBER)..."
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#14B8A6]" />
            Audit Events ({rows.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {auditQuery.isLoading ? (
            <div className="p-5 space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : auditQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={(auditQuery.error as Error).message}
                onRetry={() => auditQuery.refetch()}
              />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching audit events"
                description="Audit records are generated automatically as operators create incidents, trigger investigations, and configure governance."
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                  <th className="py-3 px-5 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Resource</th>
                  <th className="py-3 px-5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {rows.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                    <td className="py-2.5 px-5 text-[#64748B] whitespace-nowrap tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 font-medium">{log.actorName}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#2563EB]">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {log.resourceType}
                      {log.resourceId ? ` · ${log.resourceId.slice(0, 8)}` : ''}
                    </td>
                    <td className="py-2.5 px-5 font-mono text-[11px] text-[#64748B] max-w-md truncate">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
