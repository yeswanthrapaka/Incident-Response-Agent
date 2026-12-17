import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  SelectField,
  Textarea,
} from '../components/ui/Primitives.tsx';

interface RunbookItem {
  id: string;
  title: string;
  category: string;
  serviceId: string | null;
  serviceName: string | null;
  contentMarkdown: string;
  version: number;
  executionCount: number;
  successCount: number;
}

export function RunbookLibraryPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [q, setQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedRunbook, setSelectedRunbook] = useState<RunbookItem | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Database & Storage');
  const [serviceId, setServiceId] = useState('');
  const [contentMarkdown, setContentMarkdown] = useState('');

  const { data } = useQuery({
    queryKey: ['runbooks', activeOrg?.organizationId, q],
    queryFn: () =>
      apiJson<{ runbooks: RunbookItem[] }>(`/api/v1/runbooks?q=${encodeURIComponent(q)}`),
    enabled: Boolean(activeOrg),
  });

  const { data: servicesData } = useQuery({
    queryKey: ['services-list', activeOrg?.organizationId],
    queryFn: () => apiJson<{ services: Array<{ id: string; name: string }> }>('/api/v1/services'),
    enabled: Boolean(activeOrg),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/v1/runbooks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          serviceId: serviceId || null,
          contentMarkdown,
        }),
      });
      toast({ title: 'Runbook saved', variant: 'success' });
      setCreateOpen(false);
      setTitle('');
      setContentMarkdown('');
      queryClient.invalidateQueries({ queryKey: ['runbooks'] });
    } catch (err) {
      toast({
        title: 'Failed to save runbook',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiJson(`/api/v1/runbooks/${id}`, { method: 'DELETE' });
      toast({ title: 'Runbook deleted', variant: 'info' });
      setSelectedRunbook(null);
      queryClient.invalidateQueries({ queryKey: ['runbooks'] });
    } catch (err) {
      toast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  const handleLogExecution = async (id: string, outcome: 'SUCCESSFUL' | 'FAILED') => {
    try {
      await apiJson(`/api/v1/runbooks/${id}/execute`, {
        method: 'POST',
        body: JSON.stringify({ outcome, notes: `Manual verification logged as ${outcome}` }),
      });
      toast({ title: `Runbook execution logged (${outcome})`, variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['runbooks'] });
    } catch (err) {
      toast({ title: 'Failed to log execution', variant: 'error' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Runbook Intelligence Library</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Markdown remediation procedures linked to services with effectiveness tracking (never auto-executed)
          </p>
        </div>
        {hasPermission('runbook:write') && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            New Runbook
          </Button>
        )}
      </div>

      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search runbooks by title, category, or Markdown content..."
        className="max-w-md"
      />

      {!data?.runbooks.length ? (
        <EmptyState
          icon={BookOpen}
          title="No runbooks created yet"
          description="Document recovery procedures in Markdown so engineers and the Hindsight Memory Agent can surface proven mitigation steps."
          action={
            hasPermission('runbook:write') ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Create First Runbook
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3">
            {data.runbooks.map((rb) => {
              const rate =
                rb.executionCount > 0
                  ? `${Math.round((rb.successCount / rb.executionCount) * 100)}% effective`
                  : 'No executions';
              return (
                <button
                  key={rb.id}
                  type="button"
                  onClick={() => setSelectedRunbook(rb)}
                  className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                    selectedRunbook?.id === rb.id
                      ? 'border-[#2563EB] bg-[#2563EB]/5'
                      : 'border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>{rb.category}</span>
                    <span className="tabular-nums">v{rb.version} · {rate}</span>
                  </div>
                  <p className="text-sm font-semibold mt-1">{rb.title}</p>
                  {rb.serviceName && (
                    <p className="text-xs text-[#2563EB] mt-1">Service: {rb.serviceName}</p>
                  )}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selectedRunbook ? (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>{selectedRunbook.title}</CardTitle>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {selectedRunbook.category} · Executed {selectedRunbook.executionCount} times (
                      {selectedRunbook.successCount} successful)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleLogExecution(selectedRunbook.id, 'SUCCESSFUL')}
                    >
                      Log Success
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleLogExecution(selectedRunbook.id, 'FAILED')}
                    >
                      Log Failed
                    </Button>
                    {hasPermission('runbook:write') && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Delete runbook"
                        onClick={() => handleDelete(selectedRunbook.id)}
                      >
                        <Trash2 className="w-4 h-4 text-[#DC5252]" />
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <pre className="whitespace-pre-wrap font-mono text-xs bg-slate-50 dark:bg-slate-900 p-4 rounded border border-[#E2E8F0] dark:border-slate-800">
                    {selectedRunbook.contentMarkdown}
                  </pre>
                </CardContent>
              </Card>
            ) : (
              <EmptyState
                title="Select a runbook"
                description="Choose a runbook on the left to inspect procedures or record execution outcomes."
              />
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onOpenChange={setCreateOpen} title="Create Markdown Runbook">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="rb-title" className="block text-xs font-medium mb-1">
              Runbook Title
            </label>
            <Input
              id="rb-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. PostgreSQL Primary Failover & PgBouncer Drain"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rb-cat" className="block text-xs font-medium mb-1">
                Category
              </label>
              <Input id="rb-cat" value={category} onChange={(e) => setCategory(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="rb-svc" className="block text-xs font-medium mb-1">
                Linked Service
              </label>
              <SelectField id="rb-svc" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                <option value="">General / All Services</option>
                {(servicesData?.services || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <div>
            <label htmlFor="rb-md" className="block text-xs font-medium mb-1">
              Markdown Procedure
            </label>
            <Textarea
              id="rb-md"
              rows={8}
              className="font-mono text-xs"
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              placeholder="## Verification&#10;1. Check replication lag...&#10;&#10;## Mitigation&#10;1. Drain active connections..."
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Runbook</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
