import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { io, type Socket } from 'socket.io-client';
import { auth, apiJson, registerActiveOrgGetter } from '../lib/firebase.ts';
import type { PermissionKey, RoleName } from '../shared/types.ts';

export interface OrgMembership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  hindsightBankId: string;
  groqModel: string;
  roleName: RoleName;
  roleLabel: string;
  teamId: string | null;
  status: string;
  permissions: PermissionKey[];
}

export interface SyncedUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
  notificationPrefs: {
    incidentCreated: boolean;
    incidentAssigned: boolean;
    severityEscalated: boolean;
    investigationCompleted: boolean;
    approvalRequired: boolean;
    memoryFailed: boolean;
  };
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: SyncedUser | null;
  memberships: OrgMembership[];
  activeOrg: OrgMembership | null;
  setActiveOrgId: (orgId: string) => void;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  hasPermission: (perm: PermissionKey) => boolean;
  socket: Socket | null;
  darkMode: boolean;
  toggleDarkMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<SyncedUser | null>(null);
  const [memberships, setMemberships] = useState<OrgMembership[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(
    () => localStorage.getItem('mm_active_org_id'),
  );
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem('mm_theme') === 'dark',
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('mm_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    registerActiveOrgGetter(() => activeOrgId);
  }, [activeOrgId]);

  const loadBackendProfile = async () => {
    try {
      const data = await apiJson<{ user: SyncedUser; memberships: OrgMembership[] }>('/api/v1/auth/me');
      setUser(data.user);
      setMemberships(data.memberships);
      if (data.memberships.length > 0) {
        const stored = localStorage.getItem('mm_active_org_id');
        const valid = data.memberships.find((m) => m.organizationId === stored);
        const target = valid ? valid.organizationId : data.memberships[0].organizationId;
        setActiveOrgIdState(target);
        localStorage.setItem('mm_active_org_id', target);
      } else {
        setActiveOrgIdState(null);
      }
    } catch (err) {
      console.error('Failed to sync backend profile:', err);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUser(null);
        setMemberships([]);
        setActiveOrgIdState(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      await loadBackendProfile();
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const activeOrg = useMemo(
    () => memberships.find((m) => m.organizationId === activeOrgId) || memberships[0] || null,
    [memberships, activeOrgId],
  );

  useEffect(() => {
    if (!firebaseUser || !activeOrg) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      return;
    }

    let mounted = true;
    let instance: Socket | null = null;

    firebaseUser.getIdToken().then((token) => {
      if (!mounted) return;
      instance = io({
        path: '/socket.io',
        auth: {
          token,
          organizationId: activeOrg.organizationId,
        },
      });
      setSocket(instance);
    });

    return () => {
      mounted = false;
      instance?.disconnect();
    };
  }, [firebaseUser?.uid, activeOrg?.organizationId]);

  const setActiveOrgId = (orgId: string) => {
    setActiveOrgIdState(orgId);
    localStorage.setItem('mm_active_org_id', orgId);
    socket?.emit('org:join', orgId);
  };

  const hasPermission = (perm: PermissionKey) => {
    if (!activeOrg) return false;
    return activeOrg.permissions.includes(perm);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        memberships,
        activeOrg,
        setActiveOrgId,
        loading,
        refreshProfile: loadBackendProfile,
        hasPermission,
        socket,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
