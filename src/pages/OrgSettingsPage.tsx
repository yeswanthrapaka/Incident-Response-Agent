import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Bot, Building2, Database, ExternalLink, FileCode2, Settings } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  SelectField,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { GROQ_SUPPORTED_MODELS } from '../shared/constants.ts';
import type { IntegrationHealthReport } from '../shared/types.ts';

export default function OrgSettingsPage() {
  const { activeOrg, hasPermission, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [orgName, setOrgName] = useState('');
  const [groqModel, setGroqModel] = useState('openai/gpt-oss-120b');

  useEffect(() => {
    if (activeOrg) {
      setOrgName(activeOrg.organizationName);
      setGroqModel(activeOrg.groqModel || 'openai/gpt-oss-120b');
    }
  }, [activeOrg]);

  const healthQuery = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiJson<{ health: IntegrationHealthReport }>('/api/v1/system/health'),
  });

  const saveOrgMutation = useMutation({
    mutationFn: () =>
      apiJson('/api/v1/organizations/current', {
        method: 'PATCH',
        body: JSON.stringify({
          name: orgName.trim(),
          groqModel,
        }),
      }),
    onSuccess: async () => {
      toast({ title: 'Organization settings updated', variant: 'success' });
      await refreshProfile();
    },
    onError: (err: Error) => {
      toast({ title: 'Failed to save settings', description: err.message, variant: 'error' });
    },
  });

  const health = healthQuery.data?.health;
  const canManage = hasPermission('org:manage');

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Organization Settings</h1>
        <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
          Configure tenant identity, Groq reasoning model selection, Hindsight bank isolation, and API documentation.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#2563EB]" />
            Workspace & AI Engine Configuration
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveOrgMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="org-name" className="block text-xs font-medium mb-1">
                  Organization Name
                </label>
                <Input
                  id="org-name"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  disabled={!canManage}
                  required
                />
              </div>
              <div>
                <label htmlFor="org-slug" className="block text-xs font-medium mb-1">
                  Tenant Slug
                </label>
                <Input
                  id="org-slug"
                  value={activeOrg?.organizationSlug || ''}
                  readOnly
                  className="font-mono text-xs opacity-75"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="org-groq-model" className="block text-xs font-medium mb-1">
                  Default Groq AI Model
                </label>
                <SelectField
                  id="org-groq-model"
                  value={groqModel}
                  onChange={(e) => setGroqModel(e.target.value)}
                  disabled={!canManage}
                >
                  {GROQ_SUPPORTED_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </SelectField>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Used across all 6 coordinated investigation agents with strict JSON schema output.
                </p>
              </div>
              <div>
                <label htmlFor="org-bank" className="block text-xs font-medium mb-1">
                  Isolated Hindsight Cloud Bank ID
                </label>
                <Input
                  id="org-bank"
                  value={activeOrg?.hindsightBankId || ''}
                  readOnly
                  className="font-mono text-xs text-[#14B8A6]"
                />
                <p className="text-[11px] text-[#64748B] mt-1">
                  Enforces strict per-organization memory isolation in Hindsight Cloud.
                </p>
              </div>
            </div>

            {canManage ? (
              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saveOrgMutation.isPending}>
                  {saveOrgMutation.isPending ? 'Saving...' : 'Save Organization Settings'}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                Only Organization Admins can modify workspace settings.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#14B8A6]" />
              Platform Connectivity Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {health && (
              <>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Building2 className="w-3.5 h-3.5 text-[#64748B]" />
                    Cloud SQL PostgreSQL
                  </span>
                  <StatusBadge status={health.postgresql.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Bot className="w-3.5 h-3.5 text-[#64748B]" />
                    Groq AI Engine
                  </span>
                  <StatusBadge status={health.groqAi.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-[#64748B]" />
                    Hindsight Cloud Memory
                  </span>
                  <StatusBadge status={health.hindsightCloud.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                    Redis Job Queue
                  </span>
                  <StatusBadge status={health.redis.status} />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#2563EB]" />
              API Specification & Observability
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[#64748B] dark:text-slate-400">
            <p>
              Versioned REST API endpoints follow OpenAPI 3.1 conventions with Firebase ID token verification and organization isolation.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <a
                href="/api/v1/openapi.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2E8F0] dark:border-slate-700 text-[#111827] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View OpenAPI 3.1 JSON
              </a>
              <a
                href="/api/health"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2E8F0] dark:border-slate-700 text-[#111827] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Health Probe
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
