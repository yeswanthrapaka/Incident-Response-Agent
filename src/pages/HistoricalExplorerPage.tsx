import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Database, Search } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatDateTime } from '../lib/utils.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  SeverityBadge,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

export function HistoricalExplorerPage() {
  const { activeOrg } = useAuth();
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');

  const { data: resolvedData } = useQuery({
    queryKey: ['historical-resolved', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{
        incidents: Array<{
          id: string;
          incidentKey: string;
          title: string;
          severity: string;
          status: string;
          category: string;
          resolvedAt: string | null;
          detectedAt: string;
        }>;
      }>('/api/v1/incidents?limit=50'),
    enabled: Boolean(activeOrg),
  });

  const { data: searchData, isFetching } = useQuery({
    queryKey: ['historical-search', activeOrg?.organizationId, submittedQuery],
    queryFn: () =>
      apiJson<{
        transactional: {
          incidents: Array<{ id: string; incidentKey: string; title: string; severity: string; status: string }>;
        };
        hindsight: {
          status: string;
          results: Array<{ id: string; text: string; type: string; context: string | null }>;
          errorMessage?: string;
        } | null;
      }>(`/api/v1/search?q=${encodeURIComponent(submittedQuery)}&memory=true`),
    enabled: Boolean(activeOrg && submittedQuery.length >= 2),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedQuery(query.trim());
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Historical Incident Explorer</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Compare transactional PostgreSQL incident archives alongside Hindsight Cloud semantic recall
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Query historical symptoms, error codes, or root causes..."
                className="pl-9"
              />
            </div>
            <Button type="submit" disabled={query.trim().length < 2 || isFetching}>
              {isFetching ? 'Searching...' : 'Search Archive & Memory'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {submittedQuery && searchData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Transactional Database Matches (PostgreSQL)</CardTitle>
              <span className="text-xs text-[#64748B]">
                {searchData.transactional.incidents.length} matched
              </span>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {searchData.transactional.incidents.length === 0 ? (
                <p className="text-[#64748B]">No database incidents matched "{submittedQuery}".</p>
              ) : (
                searchData.transactional.incidents.map((inc) => (
                  <Link
                    key={inc.id}
                    to={`/app/incidents/${inc.id}`}
                    className="block p-3 rounded border border-[#E2E8F0] dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[#2563EB]">{inc.incidentKey}</span>
                      <div className="flex items-center gap-1.5">
                        <SeverityBadge severity={inc.severity} />
                        <StatusBadge status={inc.status} />
                      </div>
                    </div>
                    <p className="font-medium mt-1">{inc.title}</p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#14B8A6]" />
                <span>Hindsight Cloud Memory Recall</span>
              </CardTitle>
              {searchData.hindsight && <StatusBadge status={searchData.hindsight.status} />}
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {!searchData.hindsight?.results.length ? (
                <p className="text-[#64748B]">
                  {searchData.hindsight?.errorMessage || 'No semantic memories matched this query.'}
                </p>
              ) : (
                searchData.hindsight.results.map((m) => (
                  <div key={m.id} className="p-3 rounded border border-[#14B8A6]/30 bg-[#14B8A6]/5">
                    <p className="font-mono text-[11px] text-[#14B8A6] mb-1">
                      {m.type} · {m.id}
                    </p>
                    <p>{m.text}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Organizational Incident Archive</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                <th className="text-left px-4 py-2.5 font-medium">Key</th>
                <th className="text-left px-4 py-2.5 font-medium">Title</th>
                <th className="text-left px-3 py-2.5 font-medium">Category</th>
                <th className="text-left px-3 py-2.5 font-medium">Severity</th>
                <th className="text-left px-3 py-2.5 font-medium">Status</th>
                <th className="text-right px-4 py-2.5 font-medium">Detected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {(resolvedData?.incidents || []).map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                  <td className="px-4 py-2.5 font-mono">
                    <Link to={`/app/incidents/${inc.id}`} className="text-[#2563EB] hover:underline">
                      {inc.incidentKey}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 font-medium">{inc.title}</td>
                  <td className="px-3 py-2.5 text-[#64748B]">{inc.category}</td>
                  <td className="px-3 py-2.5">
                    <SeverityBadge severity={inc.severity} />
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={inc.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#64748B]">
                    {formatDateTime(inc.detectedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
