import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Database, GitBranch, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { Button } from '../components/ui/Primitives.tsx';

export function LandingPage() {
  const { firebaseUser } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-lg font-display font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            MEMORY MATTERS
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#64748B]">
            <a href="#architecture" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <a href="#agents" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Multi-Agent AI
            </a>
            <a href="#hindsight" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Hindsight Memory
            </a>
            <a href="#governance" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Governance
            </a>
          </nav>

          <div className="shrink-0">
            <Link to={firebaseUser ? '/app' : '/login'}>
              <Button>{firebaseUser ? 'Open Command Center' : 'Sign In'}</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-mono font-medium text-[#14B8A6] mb-3">
              Enterprise AI Incident Intelligence Platform
            </p>
            <h1 className="text-4xl lg:text-5xl font-display font-bold tracking-tight text-[#111827] leading-[1.1] text-balance">
              Every Incident Teaches. Every Resolution Makes Us Smarter.
            </h1>
            <p className="mt-5 text-base text-[#64748B] leading-relaxed max-w-xl">
              MEMORY MATTERS transforms how engineering teams investigate, resolve, and learn from
              production incidents—combining coordinated multi-agent Groq reasoning with persistent
              Hindsight Cloud memory and PostgreSQL organizational governance.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={firebaseUser ? '/app' : '/register'}>
                <Button size="lg">
                  <span>{firebaseUser ? 'Launch Command Center' : 'Create Organization'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="outline" size="lg">
                  Engineer Sign In
                </Button>
              </Link>
            </div>
            <div className="mt-8 pt-6 border-t border-[#E2E8F0] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#64748B]">
              <span>Groq Structured Reasoning</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Hindsight Cloud Retain & Recall</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>PostgreSQL Tenant Isolation</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Human-Approved Mitigations</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#111827]">
              <img
                src="/src/assets/images/hero_incident_architecture_1797517492418.jpg"
                alt="Enterprise service topology and incident memory architecture"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section id="architecture" className="border-t border-[#E2E8F0] bg-white py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl font-display font-bold text-[#111827]">
              Closed-Loop Incident Intelligence Architecture
            </h2>
            <p className="mt-2 text-sm text-[#64748B]">
              From detection and triage through root cause hypotheses, human-approved mitigation,
              postmortem generation, and long-term Hindsight retention.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div id="agents" className="p-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <Bot className="w-5 h-5 text-[#2563EB] mb-3" />
              <h3 className="text-sm font-semibold text-[#111827]">6-Agent Orchestrator</h3>
              <p className="mt-2 text-xs text-[#64748B] leading-relaxed">
                Triage, Hindsight Memory, Root Cause Analysis, Resolution, Postmortem, and Memory
                Learning agents coordinate with schema-enforced Groq structured outputs.
              </p>
            </div>

            <div id="hindsight" className="p-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <Database className="w-5 h-5 text-[#14B8A6] mb-3" />
              <h3 className="text-sm font-semibold text-[#111827]">Hindsight Cloud Memory</h3>
              <p className="mt-2 text-xs text-[#64748B] leading-relaxed">
                Isolated per-organization memory banks retain verified fixes and failed attempts so
                future incidents surface proven solutions immediately.
              </p>
            </div>

            <div className="p-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <GitBranch className="w-5 h-5 text-[#2563EB] mb-3" />
              <h3 className="text-sm font-semibold text-[#111827]">Mode A vs Mode B Lab</h3>
              <p className="mt-2 text-xs text-[#64748B] leading-relaxed">
                Evaluate live investigations without memory against Hindsight-augmented reasoning to
                measure context retrieval and reused fixes transparently.
              </p>
            </div>

            <div id="governance" className="p-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
              <ShieldCheck className="w-5 h-5 text-[#22A06B] mb-3" />
              <h3 className="text-sm font-semibold text-[#111827]">Human-In-The-Loop Control</h3>
              <p className="mt-2 text-xs text-[#64748B] leading-relaxed">
                Role-based access across 6 engineering roles, cryptographic Firebase token checks,
                immutable audit logs, and explicit human approval before mitigation.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>MEMORY MATTERS · Enterprise AI Incident Intelligence Platform</span>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-[#111827]">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-[#111827]">
              Register
            </Link>
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="hover:text-[#111827]">
              OpenAPI Spec
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
