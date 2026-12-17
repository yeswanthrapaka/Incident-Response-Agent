import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, RefreshCw, Search, Upload } from 'lucide-react';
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
  Input,
  StatusBadge,
  Textarea,
} from '../components/ui/Primitives.tsx';

export function HindsightMemoryPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [recallQuery, setRecallQuery] = useState('');
  const [recallResults, setRecallResults] = useState<{
    status: string;
    results: Array<{ id: string; text: string; type: string; context: string | null }>;
    errorMessage?: string;
    latencyMs?: number;
  } | null>(null);
  const [recalling, setRecalling] = useState(false);

  const [retainDocId, setRetainDocId] = useState('');
  const [retainContext, setRetainContext] = useState('');
  const [retainContent, setRetainContent] = useState('');
  const [retaining, setRetaining] = useState(false);

  const { data: statusData, refetch: refetchStatus } = useQuery({
    queryKey: ['hindsight-status', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{
        status: string;
        baseUrl: string;
        apiVersion?: string;
        detail: string;
        bankId: string;
      }>('/api/v1/memory/status'),
    enabled: Boolean(activeOrg),
  });

  const { data: opsData } = useQuery({
    queryKey: ['memory-operations', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{
        operations: Array<{
          id: string;
          operationType: string;
          bankId: string;
          queryOrDocumentId: string;
          status: string;
          resultsCount: number;
          latencyMs: number;
          errorMessage: string;
          createdAt: string;
        }>;
      }>('/api/v1/memory/operations'),
    enabled: Boolean(activeOrg),
  });

  const handleRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recallQuery.trim().length < 3) return;
    setRecalling(true);
    try {
      const res = await apiJson<{
        status: string;
        results: Array<{ id: string; text: string; type: string; context: string | null }>;
        errorMessage?: string;
        latencyMs: number;
      }>('/api/v1/memory/recall', {
        method: 'POST',
        body: JSON.stringify({ query: recallQuery.trim(), budget: 'mid' }),
      });
      setRecallResults(res);
      queryClient.invalidateQueries({ queryKey: ['memory-operations'] });
    } catch (err) {
      toast({
        title: 'Recall error',
        description: err instanceof Error ? err.message : 'Unable to execute recall',
        variant: 'error',
      });
    } finally {
      setRecalling(false);
    }
  };

  const handleRetain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (retainContent.trim().length < 10) return;
    setRetaining(true);
    try {
      const res = await apiJson<{ status: string; errorMessage?: string }>('/api/v1/memory/retain', {
        method: 'POST',
        body: JSON.stringify({
          documentId: retainDocId.trim() || `manual-${Date.now()}`,
          context: retainContext.trim() || 'Manual engineering knowledge retention',
          content: retainContent.trim(),
        }),
      });
      toast({
        title: `Retain status: ${res.status}`,
        description: res.errorMessage || 'Knowledge persisted to Hindsight bank.',
        variant: res.status === 'SUCCESS' ? 'success' : 'error',
      });
      if (res.status === 'SUCCESS') {
        setRetainDocId('');
        setRetainContext('');
        setRetainContent('');
      }
      queryClient.invalidateQueries({ queryKey: ['memory-operations'] });
    } catch (err) {
      toast({
        title: 'Retain failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setRetaining(false);
    }
  };

  const handleRetry = async (opId: string) => {
    try {
      const res = await apiJson<{ status: string; errorMessage?: string }>(
        `/api/v1/memory/operations/${opId}/retry`,
        { method: 'POST' },
      );
      toast({
        title: `Retry finished: ${res.status}`,
        description: res.errorMessage,
        variant: res.status === 'SUCCESS' ? 'success' : 'error',
      });
      queryClient.invalidateQueries({ queryKey: ['memory-operations'] });
    } catch (err) {
      toast({
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Hindsight Cloud Memory Insights</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tenant-isolated organizational memory bank, Recall/Retain operations, and audit trail
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetchStatus()}>
          <RefreshCw className="w-3.5 h-3.5" />
          Check Hindsight Health
        </Button>
      </div>

      {/* Connection Status Card */}
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[#14B8A6] shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">Hindsight Cloud Service</span>
                {statusData && <StatusBadge status={statusData.status} />}
              </div>
              <p className="text-[#64748B] mt-1">{statusData?.detail}</p>
            </div>
          </div>
          <div className="text-right font-mono text-[11px] text-[#64748B]">
            <p>Bank ID: {statusData?.bankId || activeOrg?.hindsightBankId}</p>
            <p>Endpoint: {statusData?.baseUrl}</p>
          </div>
        </CardContent>
      </Card>

      {/* Interactive Recall & Retain Console */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#14B8A6]" />
              <span>Live Hindsight Recall</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleRecall} className="flex gap-2">
              <Input
                value={recallQuery}
                onChange={(e) => setRecallQuery(e.target.value)}
                placeholder="Recall root causes, fixes, or service patterns..."
                required
              />
              <Button type="submit" variant="teal" disabled={recalling}>
                {recalling ? 'Recalling...' : 'Recall'}
              </Button>
            </form>

            {recallResults && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <StatusBadge status={recallResults.status} />
                  {recallResults.latencyMs !== undefined && (
                    <span className="font-mono text-[#64748B] tabular-nums">
                      {recallResults.latencyMs}ms
                    </span>
                  )}
                </div>
                {recallResults.errorMessage && (
                  <p className="text-[#D97706]">{recallResults.errorMessage}</p>
                )}
                {recallResults.results.map((r) => (
                  <div key={r.id} className="p-2.5 rounded border border-[#14B8A6]/30 bg-[#14B8A6]/5">
                    <p className="font-mono text-[11px] text-[#14B8A6] mb-1">
                      {r.type} · {r.id}
                    </p>
                    <p>{r.text}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#2563EB]" />
              <span>Retain Engineering Knowledge</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRetain} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  value={retainDocId}
                  onChange={(e) => setRetainDocId(e.target.value)}
                  placeholder="Document ID (e.g. kb-redis-failover)"
                />
                <Input
                  value={retainContext}
                  onChange={(e) => setRetainContext(e.target.value)}
                  placeholder="Context (e.g. Redis Cluster Runbook)"
                />
              </div>
              <Textarea
                rows={3}
                value={retainContent}
                onChange={(e) => setRetainContent(e.target.value)}
                placeholder="Structured root cause, successful fix, or failed troubleshooting steps to retain..."
                required
              />
              <Button
                type="submit"
                disabled={retaining || !hasPermission('memory:retain')}
                className="w-full"
              >
                {retaining ? 'Retaining...' : 'Retain to Hindsight Cloud'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Audit History Table */}
      <Card>
        <CardHeader>
          <CardTitle>Memory Operations Audit Trail (PostgreSQL)</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                <th className="text-left px-4 py-2.5 font-medium">Operation</th>
                <th className="text-left px-3 py-2.5 font-medium">Query / Document ID</th>
                <th className="text-left px-3 py-2.5 font-medium">Status</th>
                <th className="text-right px-3 py-2.5 font-medium">Results</th>
                <th className="text-right px-3 py-2.5 font-medium">Latency</th>
                <th className="text-left px-3 py-2.5 font-medium">Detail</th>
                <th className="text-right px-4 py-2.5 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {(opsData?.operations || []).map((op) => (
                <tr key={op.id} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                  <td className="px-4 py-2.5 font-mono font-semibold">{op.operationType}</td>
                  <td className="px-3 py-2.5 max-w-xs truncate font-mono">{op.queryOrDocumentId}</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={op.status} />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{op.resultsCount}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{op.latencyMs}ms</td>
                  <td className="px-3 py-2.5 max-w-xs truncate text-[#64748B]">
                    {op.errorMessage || 'OK'}
                    {op.status === 'FAILED' && (
                      <button
                        type="button"
                        onClick={() => handleRetry(op.id)}
                        className="ml-2 text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#64748B] whitespace-nowrap">
                    {formatDateTime(op.createdAt)}
                  </td>
                </tr>
              ))}
              {!opsData?.operations.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                    No Hindsight Retain or Recall operations recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
