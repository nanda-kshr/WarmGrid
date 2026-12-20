import { useEffect, useState } from 'react';
import { ArrowLeft, Snowflake } from 'lucide-react';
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
      {route.view === 'console' ? (
        <div className="flex-1">
          <CoordinatorConsole onNavigateRoute={navigate} />
        </div>
      ) : (
        <>
          <header className="sticky top-0 z-30 h-14 border-b border-slate-800 bg-slate-950/95 backdrop-blur px-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                <Snowflake className="w-5 h-5" />
              </div>
              <span className="text-base font-bold text-white">WinterRescue</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-sm font-semibold text-cyan-400 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Console
            </button>
          </header>
          <main className="flex-1">
            {route.view === 'report' && <PublicReportPage />}
            {route.view === 'volunteer' && (
              <VolunteerPage initialVolunteerId={route.volunteerId} />
            )}
          </main>
        </>
      )}

      <footer className="hidden md:block border-t border-slate-800/80 bg-slate-950 py-3 px-4 text-center text-sm text-slate-500">
        Simulated Delhi NCR data • Designed for India DPDP Act alignment • Built on AWS Serverless
      </footer>
    </div>
  );
}

export default App;
