import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerWithEmail, signInWithGoogle } from '../lib/firebase.ts';
import { useToast } from '../hooks/useToast.tsx';
import { Button, Card, CardContent, Input } from '../components/ui/Primitives.tsx';

export function RegisterPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await registerWithEmail(email.trim(), password, displayName.trim());
      toast({
        title: 'Account created',
        description: 'Verification email sent. Proceed to organization onboarding.',
        variant: 'success',
      });
      navigate('/onboarding');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      setErrorMsg(
        message.includes('operation-not-allowed')
          ? 'Email/Password registration is disabled in Firebase Console. Please register with Google or enable Email/Password provider in Firebase Auth.'
          : message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate('/app');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex flex-col justify-center items-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Link to="/" className="text-xl font-display font-bold text-[#111827] dark:text-white">
            MEMORY MATTERS
          </Link>
          <p className="text-xs text-[#64748B] mt-1">Create your engineering workspace</p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-5">
            <div>
              <h1 className="text-lg font-display font-bold">Register Account</h1>
              <p className="text-xs text-[#64748B] mt-1">
                Verify your identity and provision your tenant-isolated incident command center.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-md border border-[#DC5252]/30 bg-[#DC5252]/5 text-xs text-[#DC5252]">
                {errorMsg}
              </div>
            )}

            <Button variant="outline" className="w-full" onClick={handleGoogle} disabled={submitting}>
              Continue with Google
            </Button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#E2E8F0] dark:border-slate-800" />
              <span className="shrink mx-3 text-[11px] text-[#64748B]">or register with email</span>
              <div className="flex-grow border-t border-[#E2E8F0] dark:border-slate-800" />
            </div>

            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium mb-1">
                  Full Name
                </label>
                <Input
                  id="reg-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  required
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium mb-1">
                  Work Email
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@company.com"
                  required
                />
              </div>
              <div>
                <label htmlFor="reg-password" className="block text-xs font-medium mb-1">
                  Password (8+ characters)
                </label>
                <Input
                  id="reg-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Creating account...' : 'Create Account'}
              </Button>
            </form>

            <p className="text-xs text-center text-[#64748B]">
              Already registered?{' '}
              <Link to="/login" className="text-[#2563EB] font-medium hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
