import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_PERMISSIONS, ROLE_DEFINITIONS } from '../../src/shared/constants.ts';
import { getPermissionsForRole, hasPermission } from '../../src/server/services/rbacBootstrap.ts';
import {
  createIncidentSchema,
  inviteMemberSchema,
  recordResolutionSchema,
  runbookSchema,
} from '../../src/shared/schemas.ts';

describe('6-Role RBAC Permissions Matrix', () => {
  it('grants Organization Admin all 18 defined permissions', () => {
    const adminPerms = getPermissionsForRole('ORGANIZATION_ADMIN');
    assert.equal(adminPerms.length, ALL_PERMISSIONS.length);
    for (const perm of ALL_PERMISSIONS) {
      assert.equal(hasPermission(adminPerms, perm), true);
    }
  });

  it('enforces least-privilege boundaries across operational roles', () => {
    const viewerPerms = getPermissionsForRole('VIEWER');
    assert.equal(hasPermission(viewerPerms, 'memory:recall'), true);
    assert.equal(hasPermission(viewerPerms, 'incident:create'), false);
    assert.equal(hasPermission(viewerPerms, 'recommendation:approve'), false);

    const devPerms = getPermissionsForRole('DEVELOPER');
    assert.equal(hasPermission(devPerms, 'incident:create'), true);
    assert.equal(hasPermission(devPerms, 'ai:investigate'), true);
    assert.equal(hasPermission(devPerms, 'incident:close'), false);
    assert.equal(hasPermission(devPerms, 'org:manage'), false);

    const sreLeadPerms = getPermissionsForRole('SRE_LEAD');
    assert.equal(hasPermission(sreLeadPerms, 'postmortem:approve'), true);
    assert.equal(hasPermission(sreLeadPerms, 'memory:retain'), true);
    assert.equal(hasPermission(sreLeadPerms, 'org:manage'), false);
  });

  it('defines labels and descriptions for all 6 expected roles', () => {
    const keys = Object.keys(ROLE_DEFINITIONS);
    assert.deepEqual(keys.sort(), [
      'DEVELOPER',
      'DEVOPS_ENGINEER',
      'INCIDENT_COMMANDER',
      'ORGANIZATION_ADMIN',
      'SRE_LEAD',
      'VIEWER',
    ]);
  });
});

describe('Zod API Payload Validation', () => {
  it('validates incident creation payloads and rejects short descriptions', () => {
    const ok = createIncidentSchema.safeParse({
      title: 'Checkout API 504 timeouts',
      description: 'Gateway returning HTTP 504 for 18% of requests after deploy v2.4.1',
      severity: 'SEV-1',
      environment: 'production',
    });
    assert.equal(ok.success, true);

    const bad = createIncidentSchema.safeParse({
      title: 'Bug',
      description: 'Broken',
      severity: 'SEV-9',
    });
    assert.equal(bad.success, false);
  });

  it('validates resolution recording and member invitation payloads', () => {
    const resOk = recordResolutionSchema.safeParse({
      summary: 'Rolled back pgBouncer config and increased pool max_client_conn to 400.',
      stepsExecuted: ['Increased max_client_conn', 'Restarted pgBouncer pods'],
      outcome: 'SUCCESSFUL',
      failedApproaches: ['Scaling API replicas alone did not relieve DB locks'],
    });
    assert.equal(resOk.success, true);

    const inviteBad = inviteMemberSchema.safeParse({
      email: 'not-an-email',
      roleName: 'SRE_LEAD',
    });
    assert.equal(inviteBad.success, false);

    const runbookBad = runbookSchema.safeParse({
      title: 'DB Failover',
      category: 'Database & Storage',
      contentMarkdown: 'too short',
    });
    assert.equal(runbookBad.success, false);
  });
});
