import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  LogOut,
  Map as MapIcon,
  MoreHorizontal,
  Navigation,
  Play,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Snowflake,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type {
  CaseEvent,
  DashboardData,
  EligibleCandidate,
  RejectedCandidate,
  RescueRecord,
} from '../types';
import { CasesView } from './CasesView';
import { CommandCentreView } from './CommandCentreView';
import { LiveMapView } from './LiveMapView';
import { LoadingBar } from './LoadingBar';
import { ReportsView } from './ReportsView';
import { SheltersView } from './SheltersView';

type TabId = 'home' | 'reports' | 'cases' | 'map' | 'shelters';

export function CoordinatorConsole({
  onNavigateRoute,
  initialTab = 'home',
}: {
  onNavigateRoute: (path: string) => void;
  initialTab?: TabId;
}) {
  const { user, logout } = useAuth();
  const isCoord = user?.role === 'COORDINATOR' || user?.role === 'SENIOR';
  const [tab, setTab] = useState<TabId>(isCoord ? initialTab : 'shelters');
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [caseSubTab, setCaseSubTab] = useState<'overview' | 'dispatch' | 'timeline'>('overview');
  const [caseDetail, setCaseDetail] = useState<{ case: RescueRecord; events: CaseEvent[] } | null>(
    null
  );
  const [candidates, setCandidates] = useState<{
    eligible: EligibleCandidate[];
    rejected: RejectedCandidate[];
  } | null>(null);

  const [showAlertSheet, setShowAlertSheet] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const [demoVolunteerId, setDemoVolunteerId] = useState('VOL-02');

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  };

  const refresh = useCallback(async () => {
    try {
      const d = await api.getDashboard();
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dashboard');
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 3000);
    const clk = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clk);
    };
  }, [refresh]);

  const incomingReports = useMemo(
    () => (data?.reports || []).filter((r) => r.status === 'RECEIVED' && !r.mergedInto),
    [data]
  );

  const activeCases = useMemo(
    () => (data?.cases || []).filter((c) => c.status !== 'CLOSED' && c.status !== 'REJECTED'),
    [data]
  );

  const selectedReport = useMemo(
    () => incomingReports.find((r) => r.id === selectedReportId) || incomingReports[0] || null,
    [incomingReports, selectedReportId]
  );

  const selectedCaseMeta = useMemo(
    () => activeCases.find((c) => c.id === selectedCaseId) || activeCases[0] || null,
    [activeCases, selectedCaseId]
  );

  const loadCaseExtras = useCallback(async (caseId: string) => {
    try {
      const [det, cand] = await Promise.all([api.getCaseDetail(caseId), api.getCandidates(caseId)]);
      setCaseDetail(det);
      setCandidates({ eligible: cand.eligible, rejected: cand.rejected });
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    if (selectedCaseMeta?.id) {
      loadCaseExtras(selectedCaseMeta.id);
    } else {
      setCaseDetail(null);
      setCandidates(null);
    }
  }, [selectedCaseMeta?.id, selectedCaseMeta?.version, loadCaseExtras]);

  const handleVerify = useCallback(
    async (reportId: string) => {
      setBusy(true);
      try {
        const res = await api.verifyReport(reportId);
        notify(`Verified -> Case ${res.case.id}`);
        setSelectedCaseId(res.case.id);
        setCaseSubTab('dispatch');
        setTab('cases');
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Verify failed');
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  // Desktop keyboard shortcuts in Reports queue: J/K move, V verify, R reject, D dispatch
  useEffect(() => {
    if (tab !== 'reports') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if (key === 'j' && incomingReports.length > 0) {
        const idx = incomingReports.findIndex((r) => r.id === selectedReport?.id);
        const next = incomingReports[Math.min(incomingReports.length - 1, idx + 1)];
        if (next) setSelectedReportId(next.id);
      } else if (key === 'k' && incomingReports.length > 0) {
        const idx = incomingReports.findIndex((r) => r.id === selectedReport?.id);
        const prev = incomingReports[Math.max(0, idx - 1)];
        if (prev) setSelectedReportId(prev.id);
      } else if (key === 'v' && selectedReport) {
        handleVerify(selectedReport.id);
      } else if (key === 'd') {
        setCaseSubTab('dispatch');
        setTab('cases');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, incomingReports, selectedReport, handleVerify]);

  if (!data) {
    return <LoadingBar fullScreen label="Connecting to WinterRescue Ops API..." />;
  }

  const weather = data.weather;
  const allNavItems = [
    { id: 'home' as const, label: 'Home', Icon: Activity, badge: data.needsAttention.length, href: null },
    { id: 'reports' as const, label: 'Reports', Icon: ShieldAlert, badge: incomingReports.length, href: null },
    { id: 'cases' as const, label: 'Cases', Icon: Users, badge: activeCases.length, href: null },
    { id: 'map' as const, label: 'Map', Icon: MapIcon, badge: null, href: null },
    { id: 'shelters' as const, label: 'Shelters', Icon: BedDouble, badge: data.kpis.freeBeds, href: null },
  ];
  const navItems = isCoord
    ? allNavItems
    : allNavItems.filter((item) => item.id === 'shelters');

  const offeredCase = activeCases.find((c) => c.status === 'OFFERED');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EE] text-[#2B2620]">
      {/* Compact Global Top Bar: Logo + Alert Chip + User/Role/Sign out + "..." Demo Menu */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E7DFCF] bg-[#FFFDF8] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#D7EFEA] border border-[#0F766E] flex items-center justify-center text-[#0F766E] shrink-0">
            <Snowflake className="w-5 h-5" />
          </div>
          <span className="text-[18px] font-semibold text-[#2B2620] truncate">WinterRescue</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label="Create report"
            title="Create report"
            onClick={() => onNavigateRoute('/report')}
            className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#0F766E] text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Report</span>
          </button>

          {isCoord && (
            <button
              type="button"
              onClick={() => setShowAlertSheet(true)}
              className="min-h-[44px] px-3 rounded-xl bg-[#FCE9D4] hover:bg-[#F8DFC0] border border-[#F0C896] text-[13px] font-semibold text-[#7C3A06] inline-flex items-center gap-1.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Alert:</span>
              <span>{weather.alertMode}</span>
            </button>
          )}

          {user && (
            <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
              {user.name} • {user.role}
            </span>
          )}

          <button
            type="button"
            aria-label="Sign out"
            onClick={() => logout(true)}
            className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>

          <button
            type="button"
            aria-label="Demo and navigation menu"
            onClick={() => setShowDemoMenu(true)}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] inline-flex items-center justify-center"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Body with 64px Left Rail (>=768px) + Main Content */}
      <div className="flex-1 flex">
        <aside
          aria-label="Primary rail navigation"
          className="hidden md:flex flex-col w-16 shrink-0 border-r border-[#E7DFCF] bg-[#FFFDF8] py-3 gap-2 items-center"
        >
          {navItems.map(({ id, label, Icon, badge, href }) => (
            <button
              key={id}
              type="button"
              onClick={() => (href ? onNavigateRoute(href) : setTab(id as TabId))}
              title={href ? 'Create report' : label}
              className={`relative w-12 min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[13px] font-semibold transition ${
                tab === id
                  ? 'bg-[#0F766E] text-[#FFFDF8]'
                  : 'text-[#2B2620] hover:bg-[#F3EDE0]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="sr-only">{label}</span>
              {badge !== null && badge > 0 && (
                <span
                  className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[13px] leading-none font-semibold flex items-center justify-center tabular-nums ${
                    tab === id
                      ? 'bg-[#FFFDF8] text-[#0F766E] border border-[#0F766E]'
                      : 'bg-[#D7EFEA] text-[#0F766E] border border-[#0F766E]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </aside>

        <main className="flex-1 min-w-0 p-3 sm:p-4 pb-24 md:pb-6">
          {toast && (
            <div className="mb-3 rounded-xl bg-[#E0F2E4] border border-[#15803D] p-3 text-[13px] font-semibold text-[#15803D] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}
          {error && (
            <div className="mb-3 rounded-xl bg-[#FBE4E0] border border-[#B42318] p-3 text-[13px] text-[#B42318] flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="min-h-[44px] px-2 text-[13px] font-semibold text-[#B42318] underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {tab === 'home' && (
            <CommandCentreView
              data={data}
              onOpenReport={(id) => {
                setSelectedReportId(id);
                setTab('reports');
              }}
              onOpenCase={(id) => {
                setSelectedCaseId(id);
                setCaseSubTab('overview');
                setTab('cases');
              }}
              onNavigateTab={(t) => setTab(t)}
            />
          )}

          {tab === 'reports' && (
            <ReportsView
              reports={incomingReports}
              shelters={data.shelters}
              selectedReportId={selectedReport?.id || null}
              onSelectReport={setSelectedReportId}
              onVerify={handleVerify}
              onReject={async (id, reason) => {
                setBusy(true);
                try {
                  await api.rejectReport(id, reason);
                  notify('Report rejected');
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Reject failed');
                } finally {
                  setBusy(false);
                }
              }}
              onRequestInfo={async (id, note) => {
                setBusy(true);
                try {
                  await api.requestInfoReport(id, note);
                  notify('Info request logged');
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Request info failed');
                } finally {
                  setBusy(false);
                }
              }}
              onMerge={async (srcId, targetId) => {
                setBusy(true);
                try {
                  const res = await api.mergeReport(srcId, targetId);
                  notify(`Merged into ${targetId} (score ${res.updatedTarget.priorityScore})`);
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Merge failed');
                } finally {
                  setBusy(false);
                }
              }}
              busy={busy}
            />
          )}

          {tab === 'cases' && (
            <CasesView
              cases={activeCases}
              shelters={data.shelters}
              selectedCaseId={selectedCaseMeta?.id || null}
              onSelectCase={setSelectedCaseId}
              caseDetail={caseDetail}
              candidates={candidates}
              initialSubTab={caseSubTab}
              onDispatch={async (payload) => {
                setBusy(true);
                try {
                  await api.dispatchCase(payload.caseId, {
                    volunteerId: payload.volunteerId,
                    backupVolunteerId: payload.backupVolunteerId,
                    shelterId: payload.shelterId,
                    deductBlankets: payload.deductBlankets,
                    deductFood: payload.deductFood,
                    version: payload.version,
                  });
                  notify(`Dispatched ${payload.volunteerId}`);
                  await refresh();
                  await loadCaseExtras(payload.caseId);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Dispatch failed');
                } finally {
                  setBusy(false);
                }
              }}
              onSimulateTimeout={async (caseId) => {
                setBusy(true);
                try {
                  const res = await api.simulateTimeout(caseId);
                  const next = res.reassigned[0]?.newVolunteerId;
                  notify(
                    next
                      ? `SLA Timeout -> Auto-reassigned to ${next}`
                      : 'SLA Timeout -> Returned to VERIFIED'
                  );
                  await refresh();
                  await loadCaseExtras(caseId);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Timeout failed');
                } finally {
                  setBusy(false);
                }
              }}
              onEscalate112={async (caseId) => {
                setBusy(true);
                try {
                  const res = await api.escalate112(caseId);
                  notify(`112 escalation logged on ${caseId}`);
                  await refresh();
                  await loadCaseExtras(caseId);
                  return { summary: res.summary, telHref: res.telHref };
                } catch (e) {
                  setError(e instanceof Error ? e.message : '112 failed');
                  return null;
                } finally {
                  setBusy(false);
                }
              }}
              onCloseCase={async (caseId, version) => {
                setBusy(true);
                try {
                  await api.transitionCase(caseId, 'CLOSED', 'Coordinator closed case', version);
                  notify(`Closed ${caseId}`);
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Close failed');
                } finally {
                  setBusy(false);
                }
              }}
              busy={busy}
              nowMs={nowMs}
            />
          )}

          {tab === 'map' && (
            <LiveMapView
              items={data.needsAttention}
              volunteers={data.volunteers}
              shelters={data.shelters}
              weather={weather}
              onOpenReport={(id) => {
                setSelectedReportId(id);
                setTab('reports');
              }}
              onOpenCase={(id) => {
                setSelectedCaseId(id);
                setCaseSubTab('overview');
                setTab('cases');
              }}
              onOpenShelters={() => setTab('shelters')}
              onOpenVolunteer={(id) => onNavigateRoute(`/volunteer/${id}`)}
            />
          )}

          {tab === 'shelters' && (
            <SheltersView
              shelters={data.shelters}
              onAdjustOccupancy={async (id, subjectType, delta) => {
                setBusy(true);
                try {
                  await api.adjustShelterOccupancy(id, subjectType, delta);
                  await refresh();
                } finally {
                  setBusy(false);
                }
              }}
              onReserveBed={async (id, subjectType) => {
                setBusy(true);
                try {
                  await api.reserveShelterBed(id, subjectType);
                  notify(`Reserved 1 ${subjectType} bed (45m expiry)`);
                  await refresh();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Reserve failed');
                } finally {
                  setBusy(false);
                }
              }}
              onAdjustInventory={async (id, blanketDelta, foodDelta) => {
                setBusy(true);
                try {
                  await api.adjustShelterInventory(id, blanketDelta, foodDelta);
                  await refresh();
                } finally {
                  setBusy(false);
                }
              }}
              busy={busy}
            />
          )}
        </main>
      </div>

      {/* Phone (<768px) Fixed Bottom Tab Bar — centered automatically for 1, 2, or 5 tabs */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#FFFDF8] border-t border-[#E7DFCF] flex items-center justify-around px-2"
      >
        {navItems.map(({ id, label, Icon, badge, href }) => (
          <button
            key={id}
            type="button"
            onClick={() => (href ? onNavigateRoute(href) : setTab(id as TabId))}
            className={`relative min-w-[52px] min-h-[48px] px-2 flex flex-col items-center justify-center gap-0.5 text-[13px] font-semibold ${
              tab === id ? 'text-[#0F766E]' : 'text-[#2B2620]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
            {badge !== null && badge > 0 && (
              <span className="absolute top-0.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7EFEA] text-[#0F766E] border border-[#0F766E] text-[13px] leading-none font-semibold flex items-center justify-center tabular-nums">
                {badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Alert Sheet Modal */}
      {showAlertSheet && (
        <div className="fixed inset-0 z-50 bg-[#2B2620]/40 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md wr-card p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#2B2620]">Cold Wave Weather Alert</h2>
              <button
                type="button"
                aria-label="Close weather sheet"
                onClick={() => setShowAlertSheet(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] flex items-center justify-center text-[#2B2620]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#FCE9D4] border border-[#F0C896] rounded-xl p-3 space-y-1.5 text-[13px] text-[#7C3A06]">
              <div className="font-semibold text-[15px]">
                {weather.alerts?.[0]?.title || 'Delhi NCR Monitoring'}
              </div>
              <div>Source: {weather.source}</div>
              <div className="tabular-nums">
                Last poll:{' '}
                {weather.lastSuccessfulPoll
                  ? new Date(weather.lastSuccessfulPoll).toLocaleTimeString()
                  : 'Never'}{' '}
                ({weather.lastPollStatus})
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-[#2B2620] mb-1">
                Alert Mode (re-scores open cases)
              </label>
              <select
                aria-label="Cold Wave Alert Mode"
                value={weather.alertMode}
                onChange={async (e) => {
                  setBusy(true);
                  try {
                    await api.setWeatherMode(e.target.value, true);
                    notify(`Alert Mode -> ${e.target.value}`);
                    await refresh();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
              >
                <option value="SEVERE">SEVERE (1.0)</option>
                <option value="ORANGE">ORANGE (0.75)</option>
                <option value="YELLOW">YELLOW (0.45)</option>
                <option value="NONE">OFF (0.1)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api.pollWeather();
                  notify('Polled NDMA SACHET RSS');
                  await refresh();
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px] inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Poll SACHET Now
            </button>
          </div>
        </div>
      )}

      {/* "..." Demo & Role Menu */}
      {showDemoMenu && (
        <div className="fixed inset-0 z-50 bg-[#2B2620]/40 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md wr-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#2B2620]">Demo &amp; Field Views</h2>
              <button
                type="button"
                aria-label="Close demo menu"
                onClick={() => setShowDemoMenu(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] flex items-center justify-center text-[#2B2620]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowDemoMenu(false);
                logout(true);
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#0F766E] text-[#0F766E] font-semibold text-[15px] text-left"
            >
              Switch demo account
            </button>

            {isCoord && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setShowDemoMenu(false);
                    setBusy(true);
                    try {
                      await api.runDemoScenario();
                      notify('Demo scenario injected 2 Kashmiri Gate reports');
                      await refresh();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px] inline-flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  Run demo scenario
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setShowDemoMenu(false);
                    setBusy(true);
                    try {
                      await api.seedData();
                      notify('Seeded Delhi NCR dataset');
                      await refresh();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] font-semibold text-[15px] text-left"
                >
                  Seed Delhi NCR (Reset)
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setShowDemoMenu(false);
                    setBusy(true);
                    try {
                      if (offeredCase) {
                        await api.simulateTimeout(offeredCase.id);
                        notify(`Simulated SLA timeout on ${offeredCase.id}`);
                      } else {
                        await api.runSlaSweep();
                        notify('Ran SLA sweep');
                      }
                      await refresh();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] font-semibold text-[15px] text-left"
                >
                  Simulate timeout {offeredCase ? `(${offeredCase.id})` : '(SLA sweep)'}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setShowDemoMenu(false);
                onNavigateRoute('/report');
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#0F766E] font-semibold text-[15px] text-left"
            >
              Open Public Report (EN / हिन्दी)
            </button>

            {isCoord && (
              <div className="pt-2 border-t border-[#E7DFCF] space-y-2">
                <div className="text-[13px] font-semibold text-[#7A7164]">Volunteer Switcher</div>
                <div className="flex gap-2">
                  <select
                    value={demoVolunteerId}
                    onChange={(e) => setDemoVolunteerId(e.target.value)}
                    className="min-w-0 flex-1 min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
                  >
                    {data.volunteers.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.id} — {v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDemoMenu(false);
                      onNavigateRoute(`/volunteer/${demoVolunteerId}`);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#0F766E] text-[#0F766E] font-semibold text-[15px] shrink-0"
                  >
                    Open
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setShowDemoMenu(false);
                    const vol = data.volunteers.find((v) => v.id === demoVolunteerId);
                    if (!vol) return;
                    await api.volunteerAction(vol.id, {
                      action: 'LOCATION',
                      lat: Number((vol.lat + 0.0005).toFixed(5)),
                      lon: Number((vol.lon + 0.0005).toFixed(5)),
                    });
                    notify(`Shared location for ${vol.id}`);
                    await refresh();
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#F3EDE0] hover:bg-[#E7DFCF] border border-[#E7DFCF] text-[#2B2620] font-semibold text-[15px] inline-flex items-center gap-2"
                >
                  <Navigation className="w-4 h-4 text-[#0F766E]" />
                  Share location ({demoVolunteerId})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
