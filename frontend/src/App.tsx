import { useEffect, useState } from 'react';
import { Snowflake } from 'lucide-react';
import { CoordinatorConsole } from './components/CoordinatorConsole';
import { PublicReportPage } from './components/PublicReportPage';
import { VolunteerPage } from './components/VolunteerPage';

type RouteState =
  | { view: 'console' }
  | { view: 'report' }
  | { view: 'volunteer'; volunteerId?: string };

function parseRoute(): RouteState {
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash || window.location.pathname;
  if (path.startsWith('/report')) {
    return { view: 'report' };
  }
  if (path.startsWith('/volunteer')) {
    const parts = path.split('/').filter(Boolean);
    return { view: 'volunteer', volunteerId: parts[1] };
  }
  return { view: 'console' };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(parseRoute);

  useEffect(() => {
    const onNav = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onNav);
    window.addEventListener('popstate', onNav);
    return () => {
      window.removeEventListener('hashchange', onNav);
      window.removeEventListener('popstate', onNav);
    };
  }, []);

  const navigate = (path: string) => {
    window.location.hash = path;
    setRoute(parseRoute());
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-300">
              <Snowflake className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white leading-none">
                WinterRescue
              </div>
              <div className="text-[11px] text-slate-400">
                Delhi NCR Cold-Wave NGO Dispatch Console
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                route.view === 'console'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Coordinator Console
            </button>
            <button
              type="button"
              onClick={() => navigate('/report')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                route.view === 'report'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Public Report (EN/HI)
            </button>
            <button
              type="button"
              onClick={() => navigate('/volunteer/VOL-02')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                route.view === 'volunteer'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Volunteer Mobile
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {route.view === 'console' && <CoordinatorConsole />}
        {route.view === 'report' && <PublicReportPage />}
        {route.view === 'volunteer' && (
          <VolunteerPage initialVolunteerId={route.volunteerId} />
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-slate-950 py-3 px-4 text-center text-[11px] text-slate-500">
        Simulated Delhi NCR operational data for hackathon demonstration • Designed for India DPDP Act alignment (data minimisation &amp; role-scoped phone visibility) • Built on AWS Serverless
      </footer>
    </div>
  );
}

export default App;
