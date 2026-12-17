import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { createIncidentSchema } from '../shared/schemas.ts';
import { INCIDENT_CATEGORIES, INCIDENT_SEVERITIES } from '../shared/constants.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  SelectField,
  Textarea,
} from '../components/ui/Primitives.tsx';

type CreateIncidentFormValues = z.input<typeof createIncidentSchema>;

export function IncidentCreatePage() {
  const { activeOrg } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: servicesData } = useQuery({
    queryKey: ['services-list', activeOrg?.organizationId],
    queryFn: () => apiJson<{ services: Array<{ id: string; name: string }> }>('/api/v1/services'),
    enabled: Boolean(activeOrg),
  });

  const { data: teamsData } = useQuery({
    queryKey: ['teams-list', activeOrg?.organizationId],
    queryFn: () => apiJson<{ teams: Array<{ id: string; name: string }> }>('/api/v1/teams'),
    enabled: Boolean(activeOrg),
  });

  const { data: membersData } = useQuery({
    queryKey: ['members-list', activeOrg?.organizationId],
    queryFn: () =>
      apiJson<{ members: Array<{ userId: string | null; displayName: string | null; email: string | null }> }>(
        '/api/v1/members',
      ),
    enabled: Boolean(activeOrg),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateIncidentFormValues>({
    resolver: zodResolver(createIncidentSchema),
    defaultValues: {
      environment: 'production',
      severity: 'SEV-2',
      category: 'API & Gateway',
      source: 'Manual Report',
    },
  });

  const onSubmit = async (values: CreateIncidentFormValues) => {
    try {
      const payload = {
        ...values,
        serviceId: values.serviceId || null,
        ownerId: values.ownerId || null,
        assignedTeamId: values.assignedTeamId || null,
      };
      const res = await apiJson<{
        incident: { id: string; incidentKey: string };
        potentialDuplicates: Array<{ incidentKey: string }>;
      }>('/api/v1/incidents', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      toast({
        title: `Created ${res.incident.incidentKey}`,
        description:
          res.potentialDuplicates.length > 0
            ? `Potential duplicate match: ${res.potentialDuplicates.map((d) => d.incidentKey).join(', ')}`
            : 'Incident persisted to PostgreSQL.',
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] });
      navigate(`/app/incidents/${res.incident.id}`);
    } catch (err) {
      toast({
        title: 'Creation failed',
        description: err instanceof Error ? err.message : 'Unable to save incident',
        variant: 'error',
      });
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-display font-bold">Report Production Incident</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Capture technical symptoms, error messages, logs, stack traces, and blast radius.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Core Classification & Impact</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label htmlFor="inc-title" className="block text-xs font-medium mb-1">
                Incident Title
              </label>
              <Input
                id="inc-title"
                {...register('title')}
                placeholder="e.g. Connection pool exhaustion in checkout-service PostgreSQL primary"
              />
              {errors.title && <p className="text-xs text-[#DC5252] mt-1">{errors.title.message}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="inc-sev" className="block text-xs font-medium mb-1">
                  Severity
                </label>
                <SelectField id="inc-sev" {...register('severity')}>
                  {INCIDENT_SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="inc-env" className="block text-xs font-medium mb-1">
                  Environment
                </label>
                <SelectField id="inc-env" {...register('environment')}>
                  <option value="production">production</option>
                  <option value="staging">staging</option>
                  <option value="development">development</option>
                  <option value="sandbox">sandbox</option>
                </SelectField>
              </div>
              <div>
                <label htmlFor="inc-cat" className="block text-xs font-medium mb-1">
                  Category
                </label>
                <SelectField id="inc-cat" {...register('category')}>
                  {INCIDENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="inc-source" className="block text-xs font-medium mb-1">
                  Detection Source
                </label>
                <Input id="inc-source" {...register('source')} placeholder="PagerDuty, Datadog, Manual..." />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="inc-svc" className="block text-xs font-medium mb-1">
                  Affected Service
                </label>
                <SelectField id="inc-svc" {...register('serviceId')}>
                  <option value="">Select service</option>
                  {(servicesData?.services || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="inc-team" className="block text-xs font-medium mb-1">
                  Assigned Team
                </label>
                <SelectField id="inc-team" {...register('assignedTeamId')}>
                  <option value="">Unassigned team</option>
                  {(teamsData?.teams || []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label htmlFor="inc-owner" className="block text-xs font-medium mb-1">
                  Incident Owner
                </label>
                <SelectField id="inc-owner" {...register('ownerId')}>
                  <option value="">Default to reporter</option>
                  {(membersData?.members || [])
                    .filter((m) => Boolean(m.userId))
                    .map((m) => (
                      <option key={m.userId!} value={m.userId!}>
                        {m.displayName || m.email}
                      </option>
                    ))}
                </SelectField>
              </div>
            </div>

            <div>
              <label htmlFor="inc-desc" className="block text-xs font-medium mb-1">
                Detailed Technical Description
              </label>
              <Textarea
                id="inc-desc"
                rows={4}
                {...register('description')}
                placeholder="Describe symptoms, timeline of onset, recent releases, and customer impact..."
              />
              {errors.description && (
                <p className="text-xs text-[#DC5252] mt-1">{errors.description.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="inc-impact" className="block text-xs font-medium mb-1">
                Impact Assessment
              </label>
              <Input
                id="inc-impact"
                {...register('impactDescription')}
                placeholder="e.g. 18% of US-East checkout requests returning HTTP 503"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Diagnostic Artifacts (Errors, Logs, Stack Traces)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label htmlFor="inc-err" className="block text-xs font-medium mb-1">
                Primary Error Message
              </label>
              <Input
                id="inc-err"
                className="font-mono text-xs"
                {...register('errorMessage')}
                placeholder="FATAL: remaining connection slots are reserved for superuser roles"
              />
            </div>
            <div>
              <label htmlFor="inc-logs" className="block text-xs font-medium mb-1">
                Relevant Logs
              </label>
              <Textarea
                id="inc-logs"
                rows={4}
                className="font-mono text-xs"
                {...register('logs')}
                placeholder="Paste JSON/structured log excerpts..."
              />
            </div>
            <div>
              <label htmlFor="inc-stack" className="block text-xs font-medium mb-1">
                Stack Trace
              </label>
              <Textarea
                id="inc-stack"
                rows={4}
                className="font-mono text-xs"
                {...register('stackTrace')}
                placeholder="Paste exception stack trace..."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="inc-att-name" className="block text-xs font-medium mb-1">
                  Attachment Filename (Optional)
                </label>
                <Input id="inc-att-name" {...register('attachmentName')} placeholder="thread-dump.txt" />
              </div>
              <div>
                <label htmlFor="inc-att-text" className="block text-xs font-medium mb-1">
                  Attachment Payload (Optional)
                </label>
                <Input id="inc-att-text" {...register('attachmentText')} placeholder="Diagnostic snippet..." />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" onClick={() => navigate('/app/incidents')}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating Incident...' : 'Submit Incident'}
          </Button>
        </div>
      </form>
    </div>
  );
}
