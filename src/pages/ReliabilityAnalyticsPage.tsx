import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiJson } from '../lib/firebase.ts';
import { formatMinutes } from '../lib/utils.ts';
import { INCIDENT_CATEGORIES, INCIDENT_SEVERITIES } from '../shared/constants.ts';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  SelectField,
  Skeleton,
} from '../components/ui/Primitives.tsx';

export function ReliabilityAnalyticsPage() {
  const { activeOrg } = useAuth();
  const [range, setRange] = useState('30d');
  const [severity, setSeverity] = useState('');
  const [environment, setEnvironment] = useState('');
  const [category, setCategory] = useState('');

  const qs = new URLSearchParams({ range });
  if (severity) qs.set('severity', severity);
  if (environment) qs.set('environment', environment);
  if (category) qs.set('category', category);

  const { data, isLoading } = useQuery({
    queryKey: ['reliability-analytics', activeOrg?.organizationId, qs.toString()],
    queryFn: () =>
      apiJson<{
        kpis: {
          totalIncidents: number;
          avgMttaMinutes: number | null;
          avgMttrMinutes: number | null;
          recurrenceRatePct: number;
          resolutionEffectivenessPct: number | null;
          categoryDistribution: Array<{ category: string; count: number }>;
        };
        formulas: Record<string, string>;
        trends: Array<{ date: string; total: number; resolved: number }>;
      }>(`/api/v1/analytics/overview?${qs.toString()}`),
    enabled: Boolean(activeOrg),
  });

  if (isLoading) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Reliability Analytics</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Transparent MTTA, MTTR, recurrence, and resolution effectiveness computed strictly from PostgreSQL records
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <SelectField aria-label="Time window" value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </SelectField>
          <SelectField aria-label="Severity filter" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">All severities</option>
            {INCIDENT_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectField>
          <SelectField
            aria-label="Environment filter"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
          >
            <option value="">All environments</option>
            <option value="production">production</option>
            <option value="staging">staging</option>
            <option value="development">development</option>
          </SelectField>
          <SelectField aria-label="Category filter" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {INCIDENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
        </CardContent>
      </Card>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Average MTTA</p>
            <p className="text-2xl font-display font-bold mt-1 tabular-nums">
              {formatMinutes(data?.kpis.avgMttaMinutes)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Average MTTR</p>
            <p className="text-2xl font-display font-bold mt-1 tabular-nums">
              {formatMinutes(data?.kpis.avgMttrMinutes)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Recurrence Rate</p>
            <p className="text-2xl font-display font-bold mt-1 tabular-nums">
              {data?.kpis.recurrenceRatePct ?? 0}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B]">Resolution Effectiveness</p>
            <p className="text-2xl font-display font-bold mt-1 tabular-nums">
              {data?.kpis.resolutionEffectivenessPct !== null &&
              data?.kpis.resolutionEffectivenessPct !== undefined
                ? `${data.kpis.resolutionEffectivenessPct}%`
                : '—'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Incident Frequency & Resolution Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.trends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="total" name="Detected" stroke="#2563EB" strokeWidth={2} />
                <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#22A06B" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Incident Category Distribution</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.kpis.categoryDistribution || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Incidents" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Transparent Formulas */}
      <Card>
        <CardHeader>
          <CardTitle>Calculation Transparency</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs font-mono text-[#64748B]">
          {Object.entries(data?.formulas || {}).map(([key, formula]) => (
            <div key={key}>
              <strong className="text-[#111827] dark:text-slate-200 uppercase">{key}:</strong> {formula}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
