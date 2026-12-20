import { useState } from 'react';
import { ChevronDown, ChevronUp, Snowflake } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AuthUser } from '../types';

const FEATURED_DEMO_ACCOUNTS = [
  { label: 'Coordinator', name: 'Asha Verma', email: 'coordinator@demo.in', role: 'COORDINATOR' },
  { label: 'Senior coordinator', name: 'Rohit Mehra', email: 'senior@demo.in', role: 'SENIOR' },
  { label: 'Volunteer Priya (First aid)', name: 'Priya Sharma', email: 'vol01@demo.in', role: 'VOLUNTEER' },
  { label: 'Volunteer Imran (Animal handler)', name: 'Imran Khan', email: 'vol02@demo.in', role: 'VOLUNTEER' },
  { label: 'Volunteer Neha (Fatigued)', name: 'Neha Gupta', email: 'vol03@demo.in', role: 'VOLUNTEER' },
  { label: 'Shelter staff (Kashmiri Gate)', name: 'Shelter 1', email: 'shelter1@demo.in', role: 'SHELTER' },
];

const EXTRA_VOLUNTEERS = Array.from({ length: 12 }, (_, idx) => {
  const num = idx + 4;
  return {
    label: `Volunteer ${num.toString().padStart(2, '0')}`,
    email: `vol${num.toString().padStart(2, '0')}@demo.in`,
  };
});

export function LoginPage({
  onLoginSuccess,
  onNavigateReport,
}: {
  onLoginSuccess: (user: AuthUser) => void;
  onNavigateReport: () => void;
}) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAllVols, setShowAllVols] = useState(false);

  const doLogin = async (targetEmail: string, targetPassword: string) => {
    setError(null);
    setBusy(true);
    try {
      const user = await login(targetEmail, targetPassword);
      onLoginSuccess(user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid email or password');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await doLogin(email, password);
  };

  return (
    <div className="min-h-screen bg-[#FAF6EE] px-4 py-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-md space-y-4">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-11 h-11 rounded-xl bg-[#D7EFEA] border border-[#0F766E] flex items-center justify-center text-[#0F766E]">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="text-[28px] font-semibold text-[#2B2620] leading-tight">WinterRescue</h1>
          <p className="text-[15px] text-[#7A7164]">Delhi NCR Cold-Wave Dispatch Console</p>
        </div>

        {/* Sign-in Card */}
        <form onSubmit={handleSubmit} className="wr-card p-6 space-y-4">
          <h2 className="text-[18px] font-semibold text-[#2B2620]">Sign in</h2>

          <div>
            <label htmlFor="login-email" className="block text-[13px] font-semibold text-[#2B2620] mb-1">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="coordinator@demo.in"
              className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620] placeholder:text-[#7A7164] focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-[13px] font-semibold text-[#2B2620] mb-1">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620] placeholder:text-[#7A7164] focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#FBE4E0] border border-[#B42318] px-3 py-2 text-[13px] font-medium text-[#B42318]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-[#FFFDF8] text-[15px] font-semibold"
          >
            {busy ? 'Signing in...' : 'Sign in'}
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={onNavigateReport}
              className="min-h-[44px] text-[13px] font-semibold text-[#0F766E] hover:text-[#115E59] underline"
            >
              Report an emergency (no login required)
            </button>
          </div>
        </form>

        {/* Demo Accounts Card */}
        <div className="wr-card p-4 space-y-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#2B2620]">
              Demo accounts (hackathon only)
            </h2>
            <p className="text-[13px] text-[#7A7164] mt-0.5">
              Demo data only. Passwords are public on purpose for the hackathon.
            </p>
          </div>

          <div className="space-y-2">
            {FEATURED_DEMO_ACCOUNTS.map((acct) => (
              <div
                key={acct.email}
                className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[#2B2620] truncate">
                    {acct.label}
                  </div>
                  <div className="text-[13px] text-[#7A7164] truncate">{acct.email}</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => doLogin(acct.email, 'Demo@123')}
                  className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] shrink-0"
                >
                  Use this account
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAllVols((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#0F766E] hover:text-[#115E59]"
          >
            <span>{showAllVols ? 'Hide extra volunteers' : 'Show all 15 volunteers'}</span>
            {showAllVols ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAllVols && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E7DFCF]">
              {EXTRA_VOLUNTEERS.map((v) => (
                <button
                  key={v.email}
                  type="button"
                  disabled={busy}
                  onClick={() => doLogin(v.email, 'Demo@123')}
                  className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-left text-[13px] font-semibold text-[#2B2620]"
                >
                  {v.label} ({v.email})
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
