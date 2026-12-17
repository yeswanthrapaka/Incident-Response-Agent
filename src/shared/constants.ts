import type {
  IncidentSeverity,
  IncidentStatus,
  PermissionKey,
  RoleName,
} from './types.ts';

export const INCIDENT_SEVERITIES: IncidentSeverity[] = [
  'SEV-1',
  'SEV-2',
  'SEV-3',
  'SEV-4',
];

export const SEVERITY_META: Record<
  IncidentSeverity,
  { label: string; description: string; badgeClass: string; color: string }
> = {
  'SEV-1': {
    label: 'SEV-1 · Critical',
    description: 'Full production outage or severe customer-facing data risk',
    badgeClass: 'text-[#DC5252] bg-[#DC5252]/10 border-[#DC5252]/30',
    color: '#DC5252',
  },
  'SEV-2': {
    label: 'SEV-2 · High',
    description: 'Major feature degradation affecting significant user traffic',
    badgeClass: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    color: '#F59E0B',
  },
  'SEV-3': {
    label: 'SEV-3 · Medium',
    description: 'Partial degradation with available workaround or localized impact',
    badgeClass: 'text-[#2563EB] bg-[#2563EB]/10 border-[#2563EB]/30',
    color: '#2563EB',
  },
  'SEV-4': {
    label: 'SEV-4 · Low',
    description: 'Minor issue, non-critical service alert, or cosmetic defect',
    badgeClass: 'text-[#64748B] bg-[#64748B]/10 border-[#64748B]/30',
    color: '#64748B',
  },
};

export const INCIDENT_STATUSES: IncidentStatus[] = [
  'NEW',
  'TRIAGED',
  'INVESTIGATING',
  'MITIGATING',
  'MONITORING',
  'RESOLVED',
  'CLOSED',
];

export const ALLOWED_STATUS_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  NEW: ['TRIAGED', 'INVESTIGATING', 'RESOLVED'],
  TRIAGED: ['INVESTIGATING', 'MITIGATING', 'RESOLVED'],
  INVESTIGATING: ['MITIGATING', 'MONITORING', 'RESOLVED'],
  MITIGATING: ['MONITORING', 'INVESTIGATING', 'RESOLVED'],
  MONITORING: ['RESOLVED', 'INVESTIGATING', 'MITIGATING'],
  RESOLVED: ['CLOSED', 'INVESTIGATING'], // Supports reopening to INVESTIGATING
  CLOSED: ['INVESTIGATING'], // Supports reopening closed incidents
};

export const INCIDENT_CATEGORIES = [
  'Database & Storage',
  'Network & DNS',
  'Compute & Kubernetes',
  'Authentication & IAM',
  'API & Gateway',
  'Deployment & CI/CD',
  'Third-Party Dependency',
  'Memory & Performance',
  'Security & Compliance',
] as const;

export const GROQ_SUPPORTED_MODELS = [
  { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b (Default Enterprise)' },
  { id: 'openai/gpt-oss-20b', label: 'openai/gpt-oss-20b (Fast Triage)' },
  { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile' },
] as const;

export const ALL_PERMISSIONS: PermissionKey[] = [
  'org:manage',
  'team:manage',
  'member:invite',
  'service:write',
  'incident:create',
  'incident:edit',
  'incident:assign',
  'incident:close',
  'ai:investigate',
  'recommendation:approve',
  'resolution:record',
  'runbook:write',
  'postmortem:write',
  'postmortem:approve',
  'memory:retain',
  'memory:recall',
  'integration:manage',
  'audit:read',
];

export const ROLE_DEFINITIONS: Record<
  RoleName,
  { label: string; description: string; permissions: PermissionKey[] }
> = {
  ORGANIZATION_ADMIN: {
    label: 'Organization Admin',
    description: 'Full tenant governance, RBAC, integrations, and security settings',
    permissions: ALL_PERMISSIONS,
  },
  SRE_LEAD: {
    label: 'SRE Lead',
    description: 'Reliability governance, incident command, approvals, postmortems, and Hindsight memory curation',
    permissions: [
      'team:manage',
      'member:invite',
      'service:write',
      'incident:create',
      'incident:edit',
      'incident:assign',
      'incident:close',
      'ai:investigate',
      'recommendation:approve',
      'resolution:record',
      'runbook:write',
      'postmortem:write',
      'postmortem:approve',
      'memory:retain',
      'memory:recall',
      'integration:manage',
      'audit:read',
    ],
  },
  INCIDENT_COMMANDER: {
    label: 'Incident Commander',
    description: 'Coordinates active response, escalations, AI investigations, and closure approvals',
    permissions: [
      'service:write',
      'incident:create',
      'incident:edit',
      'incident:assign',
      'incident:close',
      'ai:investigate',
      'recommendation:approve',
      'resolution:record',
      'runbook:write',
      'postmortem:write',
      'postmortem:approve',
      'memory:retain',
      'memory:recall',
      'audit:read',
    ],
  },
  DEVOPS_ENGINEER: {
    label: 'DevOps Engineer',
    description: 'Executes approved mitigations, manages services, runbooks, and resolutions',
    permissions: [
      'service:write',
      'incident:create',
      'incident:edit',
      'incident:assign',
      'ai:investigate',
      'recommendation:approve',
      'resolution:record',
      'runbook:write',
      'postmortem:write',
      'memory:retain',
      'memory:recall',
    ],
  },
  DEVELOPER: {
    label: 'Developer',
    description: 'Creates incidents, runs AI investigations, logs comments and resolutions',
    permissions: [
      'incident:create',
      'incident:edit',
      'ai:investigate',
      'resolution:record',
      'runbook:write',
      'postmortem:write',
      'memory:recall',
    ],
  },
  VIEWER: {
    label: 'Viewer',
    description: 'Read-only access to incidents, analytics, runbooks, and postmortems',
    permissions: ['memory:recall'],
  },
};

export const ANALYTICS_FORMULAS = {
  mtta: 'MTTA = AVG(acknowledged_at - detected_at) in minutes across acknowledged incidents in period',
  mttr: 'MTTR = AVG(resolved_at - detected_at) in minutes across resolved/closed incidents in period',
  recurrenceRate: 'Recurrence Rate = (Incidents marked recurring / Total incidents in period) × 100%',
  resolutionEffectiveness: 'Resolution Effectiveness = (Resolutions with outcome = SUCCESSFUL / Total recorded resolutions) × 100%',
};
