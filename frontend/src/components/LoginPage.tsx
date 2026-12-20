import { useState } from 'react';
import { ChevronDown, ChevronUp, Info, LogIn, Snowflake } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AuthUser } from '../types';

const FEATURED_DEMO_ACCOUNTS = [
  {
    label: 'Coordinator',
    name: 'Asha Verma',
    email: 'coordinator@demo.in',
    role: 'COORDINATOR',
    permissions:
      'Full console access: verify, merge, or reject reports; dispatch volunteers with backup; reserve shelter beds; adjust inventory; escalate P0 cases to 112; run demo scenario, seed reset, SLA timeout simulation, and weather alert mode.',
  },
  {
    label: 'Senior coordinator',
    name: 'Rohit Mehra',
    email: 'senior@demo.in',
    role: 'SENIOR',
    permissions:
      'Full console access identical to Coordinator: oversee triage, dispatch, SLA breach reassignments, shelter capacity, inventory, 112 escalations, and operational demo/weather controls.',
  },
  {
    label: 'Volunteer Priya (First aid)',
    name: 'Priya Sharma',
    email: 'vol01@demo.in',
    role: 'VOLUNTEER',
    permissions:
      'Mobile responder view for VOL-01 only (FIRST_AID, SHELTER_GUIDE). Can Accept/Decline offers, update rescue status, and share GPS. Reporter phone is visible only after accepting. Filtered out of animal rescues.',
  },
  {
    label: 'Volunteer Imran (Animal handler)',
    name: 'Imran Khan',
    email: 'vol02@demo.in',
    role: 'VOLUNTEER',
    permissions:
      'Mobile responder view for VOL-02 only (VET, ANIMAL_HANDLER, FIRST_AID). Top match for injured/cold animal and human cases. Can Accept/Decline, advance rescue steps, and share GPS.',
  },
  {
    label: 'Volunteer Neha (Fatigued)',
    name: 'Neha Gupta',
    email: 'vol03@demo.in',
    role: 'VOLUNTEER',
    permissions:
      'Mobile responder view for VOL-03 only (ANIMAL_HANDLER, FIRST_AID, high fatigue 85%). Ranked lower due to fatigue penalty; ideal for testing backup assignment after SLA timeout.',
  },
  {
    label: 'Shelter staff (Kashmiri Gate)',
    name: 'Shelter 1',
    email: 'shelter1@demo.in',
    role: 'SHELTER',
    permissions:
      'Scoped to Kashmiri Gate shelter (SHL-01) only. Can view/update bed occupancy (+/-), reserve beds (45m expiry), and adjust BLANKET / FOOD_PACKET stock. Cannot view reports, cases, or other shelters.',
  },
];

const EXTRA_VOLUNTEERS = Array.from({ length: 12 }, (_, idx) => {
  const num = idx + 4;
  const volId = `VOL-${num.toString().padStart(2, '0')}`;
  return {
    label: `Volunteer ${num.toString().padStart(2, '0')}`,
    email: `vol${num.toString().padStart(2, '0')}@demo.in`,
    permissions: `Mobile responder view for ${volId} only. Can view own offers, Accept/Decline, update rescue status (En route → Resolved), and share GPS. Reporter phone stays hidden until Accept.`,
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
  const [openInfoEmail, setOpenInfoEmail] = useState<string | null>(null);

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

  const toggleInfo = (acctEmail: string) => {
    setOpenInfoEmail((cur) => (cur === acctEmail ? null : acctEmail));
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
            {FEATURED_DEMO_ACCOUNTS.map((acct) => {
              const infoOpen = openInfoEmail === acct.email;
              return (
                <div
                  key={acct.email}
                  className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-[#2B2620] truncate">
                        {acct.label}
                      </div>
                      <div className="text-[13px] text-[#7A7164] truncate">{acct.email}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`What ${acct.label} can do`}
                        title="View account permissions"
                        aria-expanded={infoOpen}
                        onClick={() => toggleInfo(acct.email)}
                        className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition ${
                          infoOpen
                            ? 'bg-[#D7EFEA] border-[#0F766E] text-[#0F766E]'
                            : 'bg-[#FFFDF8] hover:bg-[#F3EDE0] border-[#E7DFCF] text-[#7A7164]'
                        }`}
                      >
                        <Info className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Sign in as ${acct.label}`}
                        title={`Sign in as ${acct.label}`}
                        onClick={() => doLogin(acct.email, 'Demo@123')}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] hover:bg-[#D7EFEA] border border-[#E7DFCF] hover:border-[#0F766E] text-[#0F766E] flex items-center justify-center transition"
                      >
                        <LogIn className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {infoOpen && (
                    <p className="text-[13px] text-[#2B2620] bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl p-2.5">
                      {acct.permissions}
                    </p>
                  )}
                </div>
              );
            })}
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
            <div className="space-y-2 pt-2 border-t border-[#E7DFCF]">
              {EXTRA_VOLUNTEERS.map((v) => {
                const infoOpen = openInfoEmail === v.email;
                return (
                  <div
                    key={v.email}
                    className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#2B2620] truncate">
                          {v.label}
                        </div>
                        <div className="text-[13px] text-[#7A7164] truncate">{v.email}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`What ${v.label} can do`}
                          title="View account permissions"
                          aria-expanded={infoOpen}
                          onClick={() => toggleInfo(v.email)}
                          className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition ${
                            infoOpen
                              ? 'bg-[#D7EFEA] border-[#0F766E] text-[#0F766E]'
                              : 'bg-[#FFFDF8] hover:bg-[#F3EDE0] border-[#E7DFCF] text-[#7A7164]'
                          }`}
                        >
                          <Info className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Sign in as ${v.label}`}
                          title={`Sign in as ${v.label}`}
                          onClick={() => doLogin(v.email, 'Demo@123')}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] hover:bg-[#D7EFEA] border border-[#E7DFCF] hover:border-[#0F766E] text-[#0F766E] flex items-center justify-center transition"
                        >
                          <LogIn className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {infoOpen && (
                      <p className="text-[13px] text-[#2B2620] bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl p-2">
                        {v.permissions}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
