import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { permissions, rolePermissions, roles } from '../../db/schema.ts';
import { ALL_PERMISSIONS, ROLE_DEFINITIONS } from '../../shared/constants.ts';
import type { PermissionKey, RoleName } from '../../shared/types.ts';

let rbacSeeded = false;
let rbacSeedPromise: Promise<void> | null = null;

export async function ensureRbacSeeded(): Promise<void> {
  if (rbacSeeded) return;
  if (rbacSeedPromise) return rbacSeedPromise;

  rbacSeedPromise = (async () => {
    try {
      for (const permKey of ALL_PERMISSIONS) {
        await db
          .insert(permissions)
          .values({ key: permKey, description: `Permission to ${permKey.replace(':', ' ')}` })
          .onConflictDoNothing({ target: permissions.key });
      }

      const allPermRows = await db.select().from(permissions);
      const permByKey = new Map(allPermRows.map((p) => [p.key, p.id]));

      for (const [roleName, def] of Object.entries(ROLE_DEFINITIONS) as Array<
        [RoleName, (typeof ROLE_DEFINITIONS)[RoleName]]
      >) {
        await db
          .insert(roles)
          .values({
            name: roleName,
            label: def.label,
            description: def.description,
          })
          .onConflictDoUpdate({
            target: roles.name,
            set: { label: def.label, description: def.description },
          });

        const [roleRow] = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);
        if (!roleRow) continue;

        for (const permKey of def.permissions) {
          const permId = permByKey.get(permKey);
          if (!permId) continue;
          await db
            .insert(rolePermissions)
            .values({ roleId: roleRow.id, permissionId: permId })
            .onConflictDoNothing();
        }
      }
      rbacSeeded = true;
    } catch (error) {
      rbacSeedPromise = null;
      console.error('RBAC seed error:', error);
      throw new Error('Failed to initialize RBAC definitions', { cause: error });
    }
  })();

  return rbacSeedPromise;
}

export function getPermissionsForRole(roleName: string): PermissionKey[] {
  const def = ROLE_DEFINITIONS[roleName as RoleName];
  return def ? def.permissions : [];
}

export function hasPermission(userPermissions: PermissionKey[], required: PermissionKey): boolean {
  return userPermissions.includes(required);
}
