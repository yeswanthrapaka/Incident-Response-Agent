import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Building2, CheckCircle2, Mail, Shield, User } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson, resendVerificationEmail } from '../lib/firebase.ts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  StatusBadge,
} from '../components/ui/Primitives.tsx';

export default function UserProfilePage() {
  const { user, firebaseUser, memberships, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (user?.displayName) setDisplayName(user.displayName);
  }, [user]);

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      apiJson('/api/v1/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: displayName.trim() }),
      }),
    onSuccess: async () => {
      toast({ title: 'Profile updated', variant: 'success' });
      await refreshProfile();
    },
    onError: (err: Error) => {
      toast({ title: 'Update failed', description: err.message, variant: 'error' });
    },
  });

  const handleResendVerification = async () => {
    setResending(true);
    try {
      await resendVerificationEmail();
      toast({
        title: 'Verification email dispatched',
        description: `Sent via Firebase Authentication to ${user?.email}.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Unable to send email',
        description: err instanceof Error ? err.message : 'Firebase error',
        variant: 'error',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Engineer Profile</h1>
        <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
          Manage your identity, Firebase email verification, and active organization memberships.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="w-4 h-4 text-[#2563EB]" />
            Account Identity
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-4">
            <img
              src={user?.photoUrl || '/src/assets/images/avatar_sre_lead_1797517489393.jpg'}
              alt={user?.displayName || 'Profile avatar'}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border border-[#E2E8F0] dark:border-slate-700"
            />
            <div>
              <h3 className="text-base font-semibold">{user?.displayName || user?.email}</h3>
              <p className="text-xs text-[#64748B] font-mono">{user?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                {firebaseUser?.emailVerified || user?.emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-xs text-[#22A06B] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Email Verified
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <StatusBadge status="PENDING" />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleResendVerification}
                      disabled={resending}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {resending ? 'Sending...' : 'Resend Verification Email'}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateProfileMutation.mutate();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2E8F0] dark:border-slate-800"
          >
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium mb-1">
                Display Name
              </label>
              <Input
                id="profile-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Firebase UID</label>
              <Input value={user?.uid || ''} readOnly className="font-mono text-xs opacity-75" />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Button type="submit" disabled={updateProfileMutation.isPending}>
                {updateProfileMutation.isPending ? 'Saving...' : 'Save Profile'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#14B8A6]" />
            Organization Memberships ({memberships.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {memberships.map((m) => (
            <div
              key={m.membershipId}
              className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <h4 className="text-sm font-semibold">{m.organizationName}</h4>
                <p className="text-xs font-mono text-[#64748B] mt-0.5">
                  Hindsight Bank: {m.hindsightBankId} · Model: {m.groqModel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#2563EB]/30 bg-[#2563EB]/10 text-[#2563EB] text-xs font-medium">
                  <Shield className="w-3.5 h-3.5" />
                  {m.roleLabel}
                </span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
