import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useToast } from '../hooks/useToast.tsx';
import { apiJson } from '../lib/firebase.ts';
import { GROQ_SUPPORTED_MODELS } from '../shared/constants.ts';
import { Button, Card, CardContent, Input, SelectField } from '../components/ui/Primitives.tsx';

export function OnboardingPage() {
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [groqModel, setGroqModel] = useState('openai/gpt-oss-120b');
  const [submitting, setSubmitting] = useState(false);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setSubmitting(true);
    try {
      await apiJson('/api/v1/organizations', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), groqModel }),
      });
      await refreshProfile();
      toast({
        title: 'Organization created',
        description: 'PostgreSQL tenant workspace and isolated Hindsight memory bank initialized.',
        variant: 'success',
      });
      navigate('/app');
    } catch (err) {
      toast({
        title: 'Onboarding failed',
        description: err instanceof Error ? err.message : 'Unable to create organization',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <Card>
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#111827] text-white flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-display font-bold">Organization Onboarding</h1>
                <p className="text-xs text-[#64748B]">
                  Signed in as {user?.email}. Provision your isolated incident intelligence tenant.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateOrg} className="space-y-4">
              <div>
                <label htmlFor="org-name" className="block text-xs font-medium mb-1">
                  Organization Name
                </label>
                <Input
                  id="org-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Acme Cloud Platform Engineering"
                  required
                />
              </div>

              <div>
                <label htmlFor="org-model" className="block text-xs font-medium mb-1">
                  Default Groq Reasoning Model
                </label>
                <SelectField
                  id="org-model"
                  value={groqModel}
                  onChange={(e) => setGroqModel(e.target.value)}
                >
                  {GROQ_SUPPORTED_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </SelectField>
              </div>

              <div className="p-3 rounded-md border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 text-xs text-[#64748B] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#22A06B] shrink-0 mt-0.5" />
                <span>
                  You will be assigned the Organization Admin role with full RBAC governance and a
                  dedicated Hindsight Cloud memory bank ID.
                </span>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Provisioning Tenant...' : 'Create Organization & Enter Command Center'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
