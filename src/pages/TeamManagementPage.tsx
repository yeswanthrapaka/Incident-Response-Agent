import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Shield, Trash2, UserPlus, Users } from 'lucide-react';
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
  EmptyState,
  ErrorState,
  Input,
  Modal,
  SelectField,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../components/ui/Primitives.tsx';
import { ALL_PERMISSIONS, ROLE_DEFINITIONS } from '../shared/constants.ts';
import type { RoleName } from '../shared/types.ts';

interface TeamRow {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

interface MemberRow {
  membershipId: string;
  status: string;
  invitedEmail: string | null;
  teamId: string | null;
  createdAt: string;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  photoUrl: string | null;
  roleName: RoleName;
  roleLabel: string;
}

export default function TeamManagementPage() {
  const { activeOrg, hasPermission, refreshProfile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamDescription, setTeamDescription] = useState('');

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<RoleName>('DEVOPS_ENGINEER');
  const [inviteTeamId, setInviteTeamId] = useState<string>('');

  const teamsQuery = useQuery({
    queryKey: ['teams', activeOrg?.organizationId],
    queryFn: () => apiJson<{ teams: TeamRow[] }>('/api/v1/teams'),
    enabled: Boolean(activeOrg),
  });

  const membersQuery = useQuery({
    queryKey: ['members', activeOrg?.organizationId],
    queryFn: () => apiJson<{ members: MemberRow[] }>('/api/v1/members'),
    enabled: Boolean(activeOrg),
  });

  const createTeamMutation = useMutation({
    mutationFn: () =>
      apiJson<{ team: TeamRow }>('/api/v1/teams', {
        method: 'POST',
        body: JSON.stringify({ name: teamName.trim(), description: teamDescription.trim() }),
      }),
    onSuccess: () => {
      toast({ title: 'Team created', variant: 'success' });
      setTeamModalOpen(false);
      setTeamName('');
      setTeamDescription('');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Failed to create team', description: err.message, variant: 'error' });
    },
  });

  const deleteTeamMutation = useMutation({
    mutationFn: (id: string) => apiJson(`/api/v1/teams/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ title: 'Team removed', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Failed to remove team', description: err.message, variant: 'error' });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiJson('/api/v1/members/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          roleName: inviteRole,
          teamId: inviteTeamId || null,
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Member invitation recorded', variant: 'success' });
      setInviteModalOpen(false);
      setInviteEmail('');
      setInviteTeamId('');
      queryClient.invalidateQueries({ queryKey: ['members'] });
    },
    onError: (err: Error) => {
      toast({ title: 'Failed to invite member', description: err.message, variant: 'error' });
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: (payload: { membershipId: string; roleName: RoleName; teamId: string | null }) =>
      apiJson(`/api/v1/members/${payload.membershipId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ roleName: payload.roleName, teamId: payload.teamId }),
      }),
    onSuccess: async () => {
      toast({ title: 'Role assignment updated', variant: 'success' });
      queryClient.invalidateQueries({ queryKey: ['members'] });
      await refreshProfile();
    },
    onError: (err: Error) => {
      toast({ title: 'Role update failed', description: err.message, variant: 'error' });
    },
  });

  const teams = teamsQuery.data?.teams || [];
  const members = membersQuery.data?.members || [];
  const teamNameMap = new Map(teams.map((t) => [t.id, t.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Teams & RBAC Governance</h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
            Manage engineering squads, member invitations, and 6-tier role-based permissions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('team:manage') && (
            <Button variant="outline" onClick={() => setTeamModalOpen(true)}>
              <Plus className="w-4 h-4" />
              New Team
            </Button>
          )}
          {hasPermission('member:invite') && (
            <Button onClick={() => setInviteModalOpen(true)}>
              <UserPlus className="w-4 h-4" />
              Invite Member
            </Button>
          )}
        </div>
      </div>

      {/* Teams Grid */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2563EB]" />
            Engineering Teams ({teams.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {teamsQuery.isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : teamsQuery.isError ? (
            <ErrorState message={(teamsQuery.error as Error).message} onRetry={() => teamsQuery.refetch()} />
          ) : teams.length === 0 ? (
            <EmptyState
              title="No engineering teams configured"
              description="Create teams such as Platform SRE, Core API, or Payments Infrastructure to route incident assignments."
              action={
                hasPermission('team:manage') ? (
                  <Button size="sm" onClick={() => setTeamModalOpen(true)}>
                    Create First Team
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {teams.map((t) => {
                const count = members.filter((m) => m.teamId === t.id).length;
                return (
                  <div
                    key={t.id}
                    className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-semibold">{t.name}</h4>
                        {hasPermission('team:manage') && (
                          <button
                            type="button"
                            aria-label={`Delete ${t.name}`}
                            onClick={() => deleteTeamMutation.mutate(t.id)}
                            className="text-[#64748B] hover:text-[#DC5252] p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                        {t.description || 'No description provided.'}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#64748B] pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
                      <span className="tabular-nums">{count} assigned members</span>
                      <span>{formatDateTime(t.createdAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Organization Members */}
      <Card>
        <CardHeader>
          <CardTitle>Organization Members & Role Assignments ({members.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {membersQuery.isLoading ? (
            <div className="p-5 space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : membersQuery.isError ? (
            <div className="p-5">
              <ErrorState message={(membersQuery.error as Error).message} onRetry={() => membersQuery.refetch()} />
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-xs text-[#64748B]">
                  <th className="py-3 px-5 font-medium">Member</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Team</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-5 font-medium text-right">Joined / Invited</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {members.map((m) => (
                  <tr key={m.membershipId} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                    <td className="py-3 px-5">
                      <div className="font-medium">{m.displayName || m.email || m.invitedEmail}</div>
                      <div className="text-xs text-[#64748B]">{m.email || m.invitedEmail}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={m.status === 'ACTIVE' ? 'CONNECTED' : 'PENDING'} />
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {hasPermission('org:manage') ? (
                        <SelectField
                          aria-label={`Team for ${m.email || m.invitedEmail}`}
                          value={m.teamId || ''}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              membershipId: m.membershipId,
                              roleName: m.roleName,
                              teamId: e.target.value || null,
                            })
                          }
                          className="h-8 text-xs w-40"
                        >
                          <option value="">Unassigned</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </SelectField>
                      ) : (
                        <span>{m.teamId ? teamNameMap.get(m.teamId) || 'Assigned' : 'Unassigned'}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {hasPermission('org:manage') ? (
                        <SelectField
                          aria-label={`Role for ${m.email || m.invitedEmail}`}
                          value={m.roleName}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              membershipId: m.membershipId,
                              roleName: e.target.value as RoleName,
                              teamId: m.teamId,
                            })
                          }
                          className="h-8 text-xs w-44"
                        >
                          {(Object.keys(ROLE_DEFINITIONS) as RoleName[]).map((rn) => (
                            <option key={rn} value={rn}>
                              {ROLE_DEFINITIONS[rn].label}
                            </option>
                          ))}
                        </SelectField>
                      ) : (
                        <span className="font-medium">{m.roleLabel}</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right text-xs text-[#64748B] tabular-nums">
                      {formatDateTime(m.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* RBAC Matrix */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#14B8A6]" />
            Role-Based Access Control Matrix (Enforced Server-Side)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-[#64748B]">
                <th className="py-2.5 px-4 font-medium">Permission</th>
                {(Object.keys(ROLE_DEFINITIONS) as RoleName[]).map((rn) => (
                  <th key={rn} className="py-2.5 px-3 font-medium text-center">
                    {ROLE_DEFINITIONS[rn].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {ALL_PERMISSIONS.map((perm) => (
                <tr key={perm}>
                  <td className="py-2 px-4 font-mono text-[11px]">{perm}</td>
                  {(Object.keys(ROLE_DEFINITIONS) as RoleName[]).map((rn) => {
                    const allowed = ROLE_DEFINITIONS[rn].permissions.includes(perm);
                    return (
                      <td key={rn} className="py-2 px-3 text-center">
                        <span
                          className={
                            allowed
                              ? 'inline-block w-2.5 h-2.5 rounded-full bg-[#22A06B]'
                              : 'inline-block w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800'
                          }
                          title={allowed ? 'Allowed' : 'Denied'}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Create Team Modal */}
      <Modal
        open={teamModalOpen}
        onOpenChange={setTeamModalOpen}
        title="Create Engineering Team"
        description="Teams group engineers for incident assignment and workload analytics."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTeamMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="team-name" className="block text-xs font-medium mb-1">
              Team Name
            </label>
            <Input
              id="team-name"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. Core Checkout SRE"
              required
            />
          </div>
          <div>
            <label htmlFor="team-desc" className="block text-xs font-medium mb-1">
              Responsibilities
            </label>
            <Textarea
              id="team-desc"
              rows={3}
              value={teamDescription}
              onChange={(e) => setTeamDescription(e.target.value)}
              placeholder="Services owned, escalation rotation scope..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTeamModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createTeamMutation.isPending}>
              {createTeamMutation.isPending ? 'Creating...' : 'Create Team'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invite Member Modal */}
      <Modal
        open={inviteModalOpen}
        onOpenChange={setInviteModalOpen}
        title="Invite Organization Member"
        description="Invited users gain organization access immediately upon signing in with Firebase Authentication using this email."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            inviteMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="invite-email" className="block text-xs font-medium mb-1">
              Engineer Email Address
            </label>
            <Input
              id="invite-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="sre.lead@company.com"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="invite-role" className="block text-xs font-medium mb-1">
                RBAC Role
              </label>
              <SelectField
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as RoleName)}
              >
                {(Object.keys(ROLE_DEFINITIONS) as RoleName[]).map((rn) => (
                  <option key={rn} value={rn}>
                    {ROLE_DEFINITIONS[rn].label}
                  </option>
                ))}
              </SelectField>
            </div>
            <div>
              <label htmlFor="invite-team" className="block text-xs font-medium mb-1">
                Team (Optional)
              </label>
              <SelectField
                id="invite-team"
                value={inviteTeamId}
                onChange={(e) => setInviteTeamId(e.target.value)}
              >
                <option value="">No specific team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setInviteModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? 'Inviting...' : 'Send Invite'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
