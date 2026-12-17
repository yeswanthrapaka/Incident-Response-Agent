import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, GitBranch, Plus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  SelectField,
  StatusBadge,
  Textarea,
} from '../components/ui/Primitives.tsx';

interface ServiceItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  environment: string;
  criticality: string;
  healthStatus: string;
  repositoryUrl: string;
  totalIncidents: number;
  activeIncidents: number;
}

export function ServiceInventoryPage() {
  const { activeOrg, hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState('production');
  const [criticality, setCriticality] = useState('HIGH');
  const [repositoryUrl, setRepositoryUrl] = useState('');

  const { data } = useQuery({
    queryKey: ['services-list', activeOrg?.organizationId],
    queryFn: () => apiJson<{ services: ServiceItem[] }>('/api/v1/services'),
    enabled: Boolean(activeOrg),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiJson('/api/v1/services', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          environment,
          criticality,
          healthStatus: 'UNKNOWN',
          repositoryUrl,
        }),
      });
      toast({ title: 'Service registered', variant: 'success' });
      setCreateOpen(false);
      setName('');
      setDescription('');
      setRepositoryUrl('');
      queryClient.invalidateQueries({ queryKey: ['services-list'] });
    } catch (err) {
      toast({
        title: 'Failed to create service',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold">Service Inventory</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Catalog production services, criticality tiers, and incident exposure
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/app/services/dependencies">
            <Button variant="outline">
              <GitBranch className="w-4 h-4" />
              Dependency Graph
            </Button>
          </Link>
          {hasPermission('service:write') && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" />
              Register Service
            </Button>
          )}
        </div>
      </div>

      {!data?.services.length ? (
        <EmptyState
          icon={Boxes}
          title="No services registered"
          description="Register your microservices, APIs, and databases to track incident blast radius and dependency graphs."
          action={
            hasPermission('service:write') ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Register First Service
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                <th className="text-left px-4 py-3 font-medium">Service</th>
                <th className="text-left px-3 py-3 font-medium">Environment</th>
                <th className="text-left px-3 py-3 font-medium">Criticality</th>
                <th className="text-left px-3 py-3 font-medium">Monitoring Status</th>
                <th className="text-right px-3 py-3 font-medium">Active Incidents</th>
                <th className="text-right px-4 py-3 font-medium">Total Incidents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {data.services.map((svc) => (
                <tr key={svc.id} className="hover:bg-slate-50 dark:hover:bg-slate-900">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-sm">{svc.name}</p>
                    <p className="text-[#64748B]">{svc.description || 'No description'}</p>
                  </td>
                  <td className="px-3 py-3 font-mono">{svc.environment}</td>
                  <td className="px-3 py-3 font-mono">{svc.criticality}</td>
                  <td className="px-3 py-3">
                    <StatusBadge status={svc.healthStatus} />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums font-semibold">
                    {svc.activeIncidents}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{svc.totalIncidents}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={createOpen} onOpenChange={setCreateOpen} title="Register Service">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="svc-name" className="block text-xs font-medium mb-1">
              Service Name
            </label>
            <Input
              id="svc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. checkout-api"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="svc-env" className="block text-xs font-medium mb-1">
                Environment
              </label>
              <SelectField
                id="svc-env"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
              >
                <option value="production">production</option>
                <option value="staging">staging</option>
                <option value="development">development</option>
              </SelectField>
            </div>
            <div>
              <label htmlFor="svc-crit" className="block text-xs font-medium mb-1">
                Criticality
              </label>
              <SelectField
                id="svc-crit"
                value={criticality}
                onChange={(e) => setCriticality(e.target.value)}
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </SelectField>
            </div>
          </div>
          <div>
            <label htmlFor="svc-desc" className="block text-xs font-medium mb-1">
              Description
            </label>
            <Textarea
              id="svc-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="svc-repo" className="block text-xs font-medium mb-1">
              Repository URL (Optional)
            </label>
            <Input
              id="svc-repo"
              value={repositoryUrl}
              onChange={(e) => setRepositoryUrl(e.target.value)}
              placeholder="https://github.com/org/repo"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Register</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
