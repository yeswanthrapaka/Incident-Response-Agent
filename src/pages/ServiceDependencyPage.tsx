import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Plus, Trash2 } from 'lucide-react';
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
  SelectField,
} from '../components/ui/Primitives.tsx';

interface ServiceNode {
  id: string;
  name: string;
  criticality: string;
  activeIncidents: number;
}

interface DependencyEdge {
  id: string;
  sourceServiceId: string;
  targetServiceId: string;
  dependencyType: string;
  criticality: string;
}

export function ServiceDependencyPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [sourceServiceId, setSourceServiceId] = useState('');
  const [targetServiceId, setTargetServiceId] = useState('');
  const [dependencyType, setDependencyType] = useState('SYNCHRONOUS_API');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['services-list', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ services: ServiceNode[]; dependencies: DependencyEdge[] }>('/api/v1/services'),
    enabled: Boolean(activeOrg),
  });

  const services = data?.services || [];
  const dependencies = data?.dependencies || [];

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceServiceId || !targetServiceId || sourceServiceId === targetServiceId) return;
    try {
      await apiJson('/api/v1/services/dependencies', {
        method: 'POST',
        body: JSON.stringify({ sourceServiceId, targetServiceId, dependencyType, criticality: 'HARD' }),
      });
      toast({ title: 'Dependency link added', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['services-list'] });
    } catch (err) {
      toast({
        title: 'Failed to add dependency',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  const handleDeleteDep = async (id: string) => {
    try {
      await apiJson(`/api/v1/services/dependencies/${id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['services-list'] });
    } catch {
      toast({ title: 'Failed to remove dependency', variant: 'error' });
    }
  };

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const count = services.length || 1;
    const cx = 360;
    const cy = 190;
    const rx = 240;
    const ry = 130;
    services.forEach((s, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      map.set(s.id, {
        x: Math.round(cx + rx * Math.cos(angle)),
        y: Math.round(cy + ry * Math.sin(angle)),
      });
    });
    return map;
  }, [services]);

  const serviceNameById = new Map(services.map((s) => [s.id, s.name]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold">Service Dependency Explorer</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Interactive blast-radius topology showing upstream callers and downstream dependencies
        </p>
      </div>

      {hasPermission('service:write') && services.length >= 2 && (
        <Card>
          <CardContent className="p-4">
            <form onSubmit={handleAddDependency} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="dep-src" className="block text-xs font-medium mb-1">
                  Upstream Service
                </label>
                <SelectField
                  id="dep-src"
                  value={sourceServiceId}
                  onChange={(e) => setSourceServiceId(e.target.value)}
                >
                  <option value="">Select source...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="dep-tgt" className="block text-xs font-medium mb-1">
                  Depends On (Target)
                </label>
                <SelectField
                  id="dep-tgt"
                  value={targetServiceId}
                  onChange={(e) => setTargetServiceId(e.target.value)}
                >
                  <option value="">Select target...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="dep-type" className="block text-xs font-medium mb-1">
                  Dependency Type
                </label>
                <SelectField
                  id="dep-type"
                  value={dependencyType}
                  onChange={(e) => setDependencyType(e.target.value)}
                >
                  <option value="SYNCHRONOUS_API">SYNCHRONOUS_API</option>
                  <option value="ASYNC_QUEUE">ASYNC_QUEUE</option>
                  <option value="DATABASE">DATABASE</option>
                  <option value="CACHE">CACHE</option>
                  <option value="AUTH">AUTH</option>
                </SelectField>
              </div>
              <Button type="submit">
                <Plus className="w-4 h-4" />
                Link Dependency
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {services.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="No services registered to visualize"
          description="Register at least two services in Service Inventory to map dependencies and blast radius."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Interactive Topology Canvas</CardTitle>
              <span className="text-xs text-[#64748B]">Click a node to inspect blast radius</span>
            </CardHeader>
            <CardContent className="p-2 overflow-x-auto">
              <svg viewBox="0 0 720 380" className="w-full h-[360px] bg-[#F8FAFC] dark:bg-slate-950 rounded">
                <defs>
                  <marker
                    id="dep-arrow"
                    markerWidth="8"
                    markerHeight="8"
                    refX="20"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,0 L8,4 L0,8 Z" fill="#2563EB" />
                  </marker>
                </defs>
                {dependencies.map((dep) => {
                  const p1 = nodePositions.get(dep.sourceServiceId);
                  const p2 = nodePositions.get(dep.targetServiceId);
                  if (!p1 || !p2) return null;
                  const highlighted =
                    selectedNodeId === dep.sourceServiceId ||
                    selectedNodeId === dep.targetServiceId;
                  return (
                    <line
                      key={dep.id}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={highlighted ? '#14B8A6' : '#94A3B8'}
                      strokeWidth={highlighted ? 2.5 : 1.5}
                      markerEnd="url(#dep-arrow)"
                    />
                  );
                })}
                {services.map((svc) => {
                  const pos = nodePositions.get(svc.id);
                  if (!pos) return null;
                  const isSelected = selectedNodeId === svc.id;
                  const hasActive = svc.activeIncidents > 0;
                  return (
                    <g
                      key={svc.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={() => setSelectedNodeId(svc.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={-68}
                        y={-22}
                        width={136}
                        height={44}
                        rx={8}
                        fill={isSelected ? '#111827' : '#FFFFFF'}
                        stroke={hasActive ? '#DC5252' : isSelected ? '#14B8A6' : '#2563EB'}
                        strokeWidth={isSelected || hasActive ? 2.5 : 1.5}
                      />
                      <text
                        textAnchor="middle"
                        y={-2}
                        fontSize={11}
                        fontWeight={600}
                        fill={isSelected ? '#FFFFFF' : '#111827'}
                      >
                        {svc.name.slice(0, 18)}
                      </text>
                      <text
                        textAnchor="middle"
                        y={13}
                        fontSize={10}
                        fill={hasActive ? '#DC5252' : '#64748B'}
                      >
                        {svc.activeIncidents} active
                      </text>
                    </g>
                  );
                })}
              </svg>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Mapped Edges ({dependencies.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs max-h-96 overflow-y-auto">
              {dependencies.length === 0 ? (
                <p className="text-[#64748B]">No dependencies linked yet.</p>
              ) : (
                dependencies.map((dep) => (
                  <div
                    key={dep.id}
                    className="p-2.5 rounded border border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {serviceNameById.get(dep.sourceServiceId)} →{' '}
                        {serviceNameById.get(dep.targetServiceId)}
                      </p>
                      <p className="text-[11px] font-mono text-[#64748B]">{dep.dependencyType}</p>
                    </div>
                    {hasPermission('service:write') && (
                      <button
                        type="button"
                        aria-label="Remove dependency"
                        onClick={() => handleDeleteDep(dep.id)}
                        className="text-[#64748B] hover:text-[#DC5252]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
