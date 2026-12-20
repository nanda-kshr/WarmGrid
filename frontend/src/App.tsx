import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, PlusCircle, Snowflake } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CoordinatorConsole } from './components/CoordinatorConsole';
import { LoadingBar } from './components/LoadingBar';
import { LoginPage } from './components/LoginPage';
import { PublicReportPage } from './components/PublicReportPage';
import { VolunteerPage } from './components/VolunteerPage';
import type { AuthUser } from './types';

type RouteState =
  | { view: 'login' }
  | { view: 'console'; initialTab?: 'home' | 'shelters' }
  | { view: 'report' }
  | { view: 'volunteer'; volunteerId?: string };

function parseRoute(): RouteState {
  const hash = window.location.hash.replace(/^#/, '');
  const path = hash || window.location.pathname;
  if (path.startsWith('/login')) {
    return { view: 'login' };
  }
  if (path.startsWith('/report')) {
    return { view: 'report' };
  }
  if (path.startsWith('/volunteer')) {
    const parts = path.split('/').filter(Boolean);
    return { view: 'volunteer', volunteerId: parts[1] };
  }
  if (path.startsWith('/shelters')) {
    return { view: 'console', initialTab: 'shelters' };
  }
  return { view: 'console', initialTab: 'home' };
}

function redirectPathForUser(user: AuthUser): string {
  if (user.role === 'VOLUNTEER' && user.volunteerId) {
    return `/volunteer/${user.volunteerId}`;
  }
  if (user.role === 'SHELTER') {
    return '/shelters';
  }
  return '/';
}

function AppShell() {
  const { user, loading, signingIn, logout } = useAuth();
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
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.view]);

  // Enforce route guards by auth state & role (and auto-redirect off /login once user is set)
  useEffect(() => {
    if (loading || signingIn) return;
    if (route.view === 'report') return;
    if (route.view === 'login') {
      if (user) {
        navigate(redirectPathForUser(user));
      }
      return;
    }
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.role === 'VOLUNTEER') {
      const ownId = user.volunteerId || 'VOL-01';
      if (route.view !== 'volunteer' || (route.volunteerId && route.volunteerId !== ownId)) {
        navigate(`/volunteer/${ownId}`);
      }
      return;
    }
    if (user.role === 'SHELTER' && route.view !== 'console') {
      navigate('/shelters');
    }
  }, [loading, signingIn, user, route]);

  if (route.view === 'report') {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#2B2620]">
        <header className="sticky top-0 z-30 h-14 border-b border-[#E7DFCF] bg-[#FFFDF8] px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#D7EFEA] border border-[#0F766E] flex items-center justify-center text-[#0F766E]">
              <Snowflake className="w-5 h-5" />
            </div>
            <span className="text-[18px] font-semibold text-[#2B2620]">WinterRescue</span>
          </div>
          <button
            type="button"
            onClick={() => navigate(user ? redirectPathForUser(user) : '/login')}
            className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            {user ? 'Console' : 'Sign in'}
          </button>
        </header>
        <main className="flex-1">
          <PublicReportPage />
        </main>
        <footer className="hidden md:block border-t border-[#E7DFCF] bg-[#FFFDF8] py-3 px-4 text-center text-[13px] text-[#7A7164]">
          Simulated Delhi NCR data • Designed for India DPDP Act alignment • Built on AWS Serverless
        </footer>
      </div>
    );
  }

  if (loading || signingIn) {
    return <LoadingBar fullScreen label={signingIn ? 'Signing in...' : 'Loading...'} />;
  }

  if (route.view === 'login' || !user) {
    return (
      <LoginPage
        onLoginSuccess={(loggedInUser) => navigate(redirectPathForUser(loggedInUser))}
        onNavigateReport={() => navigate('/report')}
      />
    );
  }

  if (route.view === 'volunteer') {
    const canSwitch = user.role === 'COORDINATOR' || user.role === 'SENIOR';
    const effectiveVolId = canSwitch ? route.volunteerId : user.volunteerId || undefined;
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#2B2620]">
        <header className="sticky top-0 z-30 h-14 border-b border-[#E7DFCF] bg-[#FFFDF8] px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#D7EFEA] border border-[#0F766E] flex items-center justify-center text-[#0F766E] shrink-0">
              <Snowflake className="w-5 h-5" />
            </div>
            <span className="text-[18px] font-semibold text-[#2B2620] truncate">WinterRescue</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline px-2.5 py-1 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
              {user.name} • {user.role}
            </span>
            {canSwitch && (
              <button
                type="button"
                onClick={() => navigate('/')}
                className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-4 h-4" />
                Console
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/report')}
              className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] inline-flex items-center gap-1"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Create report</span>
            </button>
            <button
              type="button"
              onClick={() => logout(true)}
              className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#2B2620] inline-flex items-center gap-1"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>
        <main className="flex-1">
          <VolunteerPage initialVolunteerId={effectiveVolId} allowSwitch={canSwitch} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#2B2620]">
      <div className="flex-1">
        <CoordinatorConsole
          onNavigateRoute={navigate}
          initialTab={user.role === 'SHELTER' ? 'shelters' : route.initialTab || 'home'}
        />
      </div>
      <footer className="hidden md:block border-t border-[#E7DFCF] bg-[#FFFDF8] py-3 px-4 text-center text-[13px] text-[#7A7164]">
        Simulated Delhi NCR data • Designed for India DPDP Act alignment • Built on AWS Serverless
      </footer>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

export default App;
