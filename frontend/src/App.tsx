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
    <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#2B2620]">
      {route.view === 'console' ? (
        <div className="flex-1">
          <CoordinatorConsole onNavigateRoute={navigate} />
        </div>
      ) : (
        <>
          <header className="sticky top-0 z-30 h-14 border-b border-[#E7DFCF] bg-[#FFFDF8] px-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#D7EFEA] border border-[#0F766E] flex items-center justify-center text-[#0F766E]">
                <Snowflake className="w-5 h-5" />
              </div>
              <span className="text-[18px] font-semibold text-[#2B2620]">WinterRescue</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] inline-flex items-center gap-1.5"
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

      <footer className="hidden md:block border-t border-[#E7DFCF] bg-[#FFFDF8] py-3 px-4 text-center text-[13px] text-[#7A7164]">
        Simulated Delhi NCR data • Designed for India DPDP Act alignment • Built on AWS Serverless
      </footer>
    </div>
  );
}

export default App;
