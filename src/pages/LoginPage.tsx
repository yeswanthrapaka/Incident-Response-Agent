import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginWithEmail, resetPassword, signInWithGoogle } from '../lib/firebase.ts';
import { useToast } from '../hooks/useToast.tsx';
import { Button, Card, CardContent, Input } from '../components/ui/Primitives.tsx';

export function LoginPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await loginWithEmail(email.trim(), password);
      toast({ title: 'Signed in', description: 'Welcome back to MEMORY MATTERS.', variant: 'success' });
      navigate('/app');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign in';
      setErrorMsg(
        message.includes('operation-not-allowed')
          ? 'Email/Password sign-in is not yet enabled in Firebase Console. Please sign in with Google or enable Email/Password in Firebase Auth.'
          : message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await resetPassword(email.trim());
      toast({
        title: 'Password reset email sent',
        description: `Check ${email.trim()} for instructions.`,
        variant: 'success',
      });
      setResetMode(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send password reset email');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      navigate('/app');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in cancelled or failed');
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
          <p className="text-xs text-[#64748B] mt-1">
            Enterprise AI Incident Intelligence & Response
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-5">
            <div>
              <h1 className="text-lg font-display font-bold">
                {resetMode ? 'Reset Password' : 'Sign in to Workspace'}
              </h1>
              <p className="text-xs text-[#64748B] mt-1">
                {resetMode
                  ? 'Enter your engineering email to receive a password reset link.'
                  : 'Authenticate with Google SSO or your organization email.'}
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-md border border-[#DC5252]/30 bg-[#DC5252]/5 text-xs text-[#DC5252]">
                {errorMsg}
              </div>
            )}

            {!resetMode ? (
              <>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={handleGoogleSignIn}
                  disabled={submitting}
                >
                  Continue with Google
                </Button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-[#E2E8F0] dark:border-slate-800" />
                  <span className="shrink mx-3 text-[11px] text-[#64748B]">or email</span>
                  <div className="flex-grow border-t border-[#E2E8F0] dark:border-slate-800" />
                </div>

                <form onSubmit={handleEmailLogin} className="space-y-3.5">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-medium mb-1">
                      Work Email
                    </label>
                    <Input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="sre@company.com"
                      required
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="login-password" className="text-xs font-medium">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setResetMode(true)}
                        className="text-xs text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <Input
                      id="login-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Sign In'}
                  </Button>
                </form>
              </>
            ) : (
              <form onSubmit={handlePasswordReset} className="space-y-4">
                <div>
                  <label htmlFor="reset-email" className="block text-xs font-medium mb-1">
                    Work Email
                  </label>
                  <Input
                    id="reset-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setResetMode(false)}>
                    Back
                  </Button>
                  <Button type="submit" className="flex-1" disabled={submitting}>
                    Send Reset Link
                  </Button>
                </div>
              </form>
            )}

            <p className="text-xs text-center text-[#64748B] pt-2">
              Need an engineering account?{' '}
              <Link to="/register" className="text-[#2563EB] font-medium hover:underline">
                Register
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
