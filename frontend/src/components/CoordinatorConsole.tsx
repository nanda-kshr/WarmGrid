import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Clock,
  GitMerge,
  Map as MapIcon,
  MessageSquarePlus,
  Package,
  PhoneCall,
  Play,
  RefreshCw,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type {
  CaseEvent,
  DashboardData,
  EligibleCandidate,
  RejectedCandidate,
  RescueRecord,
  Shelter,
} from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

type TabId = 'command' | 'queue' | 'cases' | 'map' | 'shelters';

export function CoordinatorConsole() {
  const [tab, setTab] = useState<TabId>('command');
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [caseDetail, setCaseDetail] = useState<{ case: RescueRecord; events: CaseEvent[] } | null>(null);
  const [candidates, setCandidates] = useState<{
    eligible: EligibleCandidate[];
    rejected: RejectedCandidate[];
  } | null>(null);

  const [primaryVolId, setPrimaryVolId] = useState('');
  const [backupVolId, setBackupVolId] = useState('');
  const [dispatchShelterId, setDispatchShelterId] = useState('');
  const [deductBlankets, setDeductBlankets] = useState(1);
  const [deductFood, setDeductFood] = useState(1);
  const [explainVolId, setExplainVolId] = useState<string | null>(null);

  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [infoNote, setInfoNote] = useState('');
  const [showInfoBox, setShowInfoBox] = useState(false);
  const [escalateInfo, setEscalateInfo] = useState<{ summary: string; telHref: string } | null>(null);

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
      if (cand.eligible.length > 0) {
        setPrimaryVolId((prev) =>
          cand.eligible.some((v) => v.volunteerId === prev) ? prev : cand.eligible[0].volunteerId
        );
        setBackupVolId((prev) =>
          cand.eligible.some((v) => v.volunteerId === prev)
            ? prev
            : cand.eligible[1]?.volunteerId || ''
        );
      } else {
        setPrimaryVolId('');
        setBackupVolId('');
      }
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
        notify(`Verified report -> Created Case ${res.case.id}`);
        setSelectedCaseId(res.case.id);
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

  // Keyboard shortcuts in Queue: J/K move, V verify, R reject, D dispatch
  useEffect(() => {
    if (tab !== 'queue') return;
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
      } else if (key === 'r' && selectedReport) {
        setShowRejectBox(true);
      } else if (key === 'd') {
        setTab('cases');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, incomingReports, selectedReport, handleVerify]);

  const handleReject = async () => {
    if (!selectedReport) return;
    if (!rejectReason.trim()) {
      setError('Rejection reason is required');
      return;
    }
    setBusy(true);
    try {
      await api.rejectReport(selectedReport.id, rejectReason);
      setRejectReason('');
      setShowRejectBox(false);
      notify(`Rejected ${selectedReport.trackingCode}`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Reject failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestInfo = async () => {
    if (!selectedReport || !infoNote.trim()) return;
    setBusy(true);
    try {
      await api.requestInfoReport(selectedReport.id, infoNote);
      setInfoNote('');
      setShowInfoBox(false);
      notify(`Info request logged on ${selectedReport.trackingCode}`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request info failed');
    } finally {
      setBusy(false);
    }
  };

  const handleMerge = async (sourceId: string, targetId: string) => {
    setBusy(true);
    try {
      const res = await api.mergeReport(sourceId, targetId);
      notify(
        `Merged ${sourceId} into ${targetId}. Priority re-scored to ${res.updatedTarget.priorityScore}`
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Merge failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async () => {
    if (!selectedCaseMeta || !primaryVolId) return;
    setBusy(true);
    try {
      await api.dispatchCase(selectedCaseMeta.id, {
        volunteerId: primaryVolId,
        backupVolunteerId: backupVolId || null,
        shelterId: dispatchShelterId || null,
        deductBlankets: dispatchShelterId ? deductBlankets : 0,
        deductFood: dispatchShelterId ? deductFood : 0,
        version: selectedCaseMeta.version,
      });
      notify(`Dispatched ${primaryVolId} (backup: ${backupVolId || 'none'})`);
      await refresh();
      await loadCaseExtras(selectedCaseMeta.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dispatch failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateTimeout = async () => {
    if (!selectedCaseMeta) return;
    setBusy(true);
    try {
      const res = await api.simulateTimeout(selectedCaseMeta.id);
      const next = res.reassigned[0]?.newVolunteerId;
      notify(
        next
          ? `SLA Timeout simulated -> Auto-reassigned to backup ${next}`
          : 'SLA Timeout simulated -> Returned to VERIFIED'
      );
      await refresh();
      await loadCaseExtras(selectedCaseMeta.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Timeout simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEscalate112 = async () => {
    if (!selectedCaseMeta) return;
    setBusy(true);
    try {
      const res = await api.escalate112(selectedCaseMeta.id);
      setEscalateInfo({ summary: res.summary, telHref: res.telHref });
      notify(`112 escalation logged on ${selectedCaseMeta.id}`);
      await refresh();
      await loadCaseExtras(selectedCaseMeta.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '112 escalation failed');
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return <div className="p-8 text-center text-slate-400">Connecting to WinterRescue Ops API...</div>;
  }

  const weather = data.weather;
  const kpis = data.kpis;

  const renderShelterFree = (s: Shelter) =>
    s.shelterType === 'ANIMAL'
      ? `${s.animalFree}/${s.animalCapacity} animal kennels free`
      : `${s.humanFree}/${s.humanCapacity} human beds free`;

  return (
    <div className="max-w-7xl mx-auto px-4 py-4 space-y-4">
      {/* Weather Alert Banner */}
      <div
        className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
          weather.alertMode === 'SEVERE'
            ? 'bg-red-950/70 border-red-500/70 text-red-100'
            : weather.alertMode === 'ORANGE'
              ? 'bg-orange-950/70 border-orange-500/70 text-orange-100'
              : weather.alertMode === 'YELLOW'
                ? 'bg-amber-950/60 border-amber-500/60 text-amber-100'
                : 'bg-slate-900 border-slate-800 text-slate-200'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold flex flex-wrap items-center gap-2">
              <span>
                {weather.alertMode === 'NONE'
                  ? 'No Active Cold Wave Alert'
                  : `COLD WAVE ALERT MODE: ${weather.alertMode}`}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/30 border border-white/10">
                Source: {weather.source}
              </span>
            </div>
            <div className="text-xs opacity-85 mt-0.5">
              {weather.alerts?.[0]?.title || 'Delhi NCR monitoring'} • Last successful poll:{' '}
              {weather.lastSuccessfulPoll
                ? new Date(weather.lastSuccessfulPoll).toLocaleTimeString()
                : 'Never'}{' '}
              ({weather.lastPollStatus})
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.pollWeather();
                notify('Polled NDMA SACHET RSS feed');
                await refresh();
              } finally {
                setBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-black/40 hover:bg-black/60 border border-white/15 text-xs font-semibold inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Poll SACHET
          </button>
          <select
            aria-label="Cold Wave Alert Mode"
            value={weather.alertMode}
            onChange={async (e) => {
              setBusy(true);
              try {
                await api.setWeatherMode(e.target.value, true);
                notify(`Alert Mode set to ${e.target.value} (open cases re-scored)`);
                await refresh();
              } finally {
                setBusy(false);
              }
            }}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/20 text-xs font-semibold text-white"
          >
            <option value="SEVERE">Alert: SEVERE (1.0)</option>
            <option value="ORANGE">Alert: ORANGE (0.75)</option>
            <option value="YELLOW">Alert: YELLOW (0.45)</option>
            <option value="NONE">Alert: OFF (0.1)</option>
          </select>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-emerald-950/90 border border-emerald-500/60 px-4 py-2.5 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-950/90 border border-red-500/60 px-4 py-2.5 text-sm text-red-200 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['command', 'Command Centre', Activity],
              ['queue', `Incoming Reports (${incomingReports.length})`, ShieldAlert],
              ['cases', `Active Cases & Dispatch (${activeCases.length})`, Users],
              ['map', 'Live Map', MapIcon],
              ['shelters', 'Shelters & Blankets', BedDouble],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition ${
                tab === id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.runDemoScenario();
                notify('Demo scenario injected 2 Hindi/English Kashmiri Gate duplicate reports');
                await refresh();
              } finally {
                setBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Play className="w-3.5 h-3.5" />
            Run demo scenario
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.seedData();
                notify('Seeded Delhi NCR dataset');
                await refresh();
              } finally {
                setBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            Seed Delhi NCR
          </button>
        </div>
      </div>

      {/* TAB 1: COMMAND CENTRE */}
      {tab === 'command' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Pending Reports', value: kpis.pendingReports, accent: 'text-amber-300' },
              { label: 'Active Cases', value: kpis.activeCases, accent: 'text-cyan-300' },
              {
                label: 'Free Volunteers',
                value: `${kpis.freeVolunteers}/${kpis.totalVolunteers}`,
                accent: 'text-emerald-300',
              },
              {
                label: 'Free Shelter Beds',
                value: `${kpis.freeHumanBeds}H / ${kpis.freeAnimalBeds}A`,
                accent: 'text-sky-300',
              },
              { label: 'Blankets in Stock', value: kpis.blanketsInStock, accent: 'text-indigo-300' },
              {
                label: 'SLA Breaches',
                value: kpis.slaBreaches,
                accent: kpis.slaBreaches > 0 ? 'text-red-400' : 'text-slate-300',
              },
            ].map((tile) => (
              <div
                key={tile.label}
                className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5"
              >
                <div className="text-xs text-slate-400">{tile.label}</div>
                <div className={`text-2xl font-bold mt-1 ${tile.accent}`}>{tile.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Needs Attention (Priority Sorted)</h2>
                <span className="text-xs text-slate-400">
                  Historical closed cases: {kpis.closedCases}
                </span>
              </div>
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {data.needsAttention.length === 0 && (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    No open reports or cases. Click "Seed Delhi NCR" or "Run demo scenario".
                  </p>
                )}
                {data.needsAttention.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.entityType === 'REPORT') {
                        setSelectedReportId(item.id);
                        setTab('queue');
                      } else {
                        setSelectedCaseId(item.id);
                        setTab('cases');
                      }
                    }}
                    className="w-full text-left rounded-xl bg-slate-950/90 hover:bg-slate-800/70 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 transition"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <PriorityBadge band={item.priorityBand} score={item.priorityScore} />
                        <span className="text-xs font-mono text-slate-400">
                          {item.entityType} • {item.trackingCode}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-cyan-200 font-semibold">
                          {item.status}
                        </span>
                        {item.slaBreached && (
                          <span className="text-xs px-2 py-0.5 rounded bg-red-950 border border-red-500 text-red-200 font-bold">
                            SLA BREACH
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-100 truncate">{item.translatedText}</p>
                    </div>
                    <span className="text-xs text-cyan-400 font-semibold">Open &rarr;</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-white">Delhi NCR Live Snapshot</h2>
              <LiveMap
                items={data.needsAttention}
                volunteers={data.volunteers}
                shelters={data.shelters}
                weather={weather}
                heightClass="h-[360px]"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INCOMING REPORTS QUEUE */}
      {tab === 'queue' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-slate-900/70 border border-slate-800 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold text-white">Incoming Reports Queue</h2>
              <span className="text-[11px] font-mono text-slate-400">
                Keys: J/K move • V verify • R reject • D dispatch
              </span>
            </div>
            {incomingReports.length === 0 && (
              <p className="text-xs text-slate-400 p-4 text-center">No pending reports.</p>
            )}
            <div className="space-y-2">
              {incomingReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedReportId(r.id)}
                  className={`w-full text-left rounded-xl p-3 border transition ${
                    selectedReport?.id === r.id
                      ? 'bg-cyan-950/40 border-cyan-500'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <PriorityBadge band={r.priorityBand} score={r.priorityScore} />
                    <span className="text-xs font-mono text-slate-400">{r.trackingCode}</span>
                  </div>
                  <p className="text-sm text-white mt-1.5 line-clamp-2">{r.translatedText}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                    <span>{r.category}</span>
                    <span>• n={r.nReporters}</span>
                    {r.possibleDuplicates?.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-500/50 text-amber-200 font-semibold">
                        {r.possibleDuplicates.length} possible duplicate
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-4">
            {!selectedReport ? (
              <div className="p-8 text-center text-slate-400 text-sm">
                Select an incoming report to inspect translation, score breakdown, and duplicates.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PriorityBadge
                      band={selectedReport.priorityBand}
                      score={selectedReport.priorityScore}
                    />
                    <span className="font-mono text-xs text-slate-400">
                      {selectedReport.id} ({selectedReport.trackingCode})
                    </span>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                    Reporters: {selectedReport.nReporters}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                      Original ({selectedReport.detectedLanguage})
                    </div>
                    <p className="text-sm text-slate-100">{selectedReport.originalText}</p>
                  </div>
                  <div className="rounded-xl bg-slate-950 border border-cyan-900/70 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-cyan-400 mb-1">
                      English Translation ({selectedReport.translationSource})
                    </div>
                    <p className="text-sm text-white font-medium">{selectedReport.translatedText}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-300 bg-slate-950/70 rounded-xl p-3 border border-slate-800">
                  <span>
                    Location: <strong className="text-white">{selectedReport.locationLabel}</strong>{' '}
                    ({selectedReport.lat.toFixed(4)}, {selectedReport.lon.toFixed(4)})
                  </span>
                  <span>
                    Reporter Phone:{' '}
                    <strong className="text-emerald-300">
                      {selectedReport.phone || 'Not provided'}
                    </strong>
                  </span>
                  <span>Photo: {selectedReport.hasPhoto ? 'Attached' : 'None'}</span>
                </div>

                {selectedReport.photoUrl && (
                  <img
                    src={selectedReport.photoUrl}
                    alt="Report evidence"
                    className="max-h-48 rounded-xl border border-slate-700 object-cover"
                  />
                )}

                {/* Explainable 7-term Score Breakdown */}
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-200">
                    Explainable Priority Score Breakdown (Total: {selectedReport.priorityScore}/100)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedReport.breakdown.map((b) => (
                      <div key={b.term} className="text-xs bg-slate-900/80 rounded-lg p-2">
                        <div className="flex justify-between font-semibold">
                          <span className="uppercase text-cyan-300">
                            {b.term} (w={b.weight})
                          </span>
                          <span className="text-white">+{b.points} pts</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{b.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Possible Duplicates & Merge */}
                {selectedReport.possibleDuplicates?.length > 0 && (
                  <div className="rounded-xl bg-amber-950/30 border border-amber-500/50 p-3 space-y-2">
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <GitMerge className="w-4 h-4" />
                      Possible Duplicate Reports (&le;300m, &le;3h, same subject)
                    </div>
                    {selectedReport.possibleDuplicates.map((dup) => (
                      <div
                        key={dup.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/90 rounded-lg p-2.5 border border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">
                            {dup.trackingCode || dup.id} • {dup.distanceM}m away • overlap{' '}
                            {(dup.similarity * 100).toFixed(0)}%
                          </div>
                          <div className="text-slate-400">{dup.summary}</div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMerge(dup.id, selectedReport.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                        >
                          Merge into this
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Coordinator Actions */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerify(selectedReport.id)}
                    className="px-4 min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Verify &amp; Create Case (V)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowRejectBox((v) => !v)}
                    className="px-4 min-h-[44px] rounded-xl bg-red-900/80 hover:bg-red-800 border border-red-500/60 text-red-100 font-bold text-sm inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject (R)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowInfoBox((v) => !v)}
                    className="px-4 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm inline-flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    Request info
                  </button>
                </div>

                {showRejectBox && (
                  <div className="flex gap-2 bg-red-950/40 border border-red-500/50 rounded-xl p-3">
                    <input
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Rejection reason (required, e.g. Duplicate / False alarm)"
                      className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleReject}
                      className="px-3 py-2 rounded-lg bg-red-500 text-white text-xs font-bold"
                    >
                      Confirm Reject
                    </button>
                  </div>
                )}

                {showInfoBox && (
                  <div className="flex gap-2 bg-slate-950 border border-slate-700 rounded-xl p-3">
                    <input
                      value={infoNote}
                      onChange={(e) => setInfoNote(e.target.value)}
                      placeholder="What info to request from reporter?"
                      className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleRequestInfo}
                      className="px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
                    >
                      Log Request
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVE CASES, DISPATCH & TIMELINE */}
      {tab === 'cases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-3 space-y-2">
            <h2 className="text-sm font-bold text-white px-1">Active Cases</h2>
            {activeCases.length === 0 && (
              <p className="text-xs text-slate-400 p-4 text-center">
                No active cases yet. Verify a report in Incoming Reports to create a case.
              </p>
            )}
            <div className="space-y-2">
              {activeCases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCaseId(c.id)}
                  className={`w-full text-left rounded-xl p-3 border transition ${
                    selectedCaseMeta?.id === c.id
                      ? 'bg-cyan-950/40 border-cyan-500'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <PriorityBadge band={c.priorityBand} score={c.priorityScore} />
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-cyan-200">
                      {c.status}
                    </span>
                  </div>
                  <p className="text-xs text-white mt-1.5 line-clamp-2">{c.translatedText}</p>
                  <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                    <span>{c.id}</span>
                    {c.slaBreached && <span className="text-red-400 font-bold">SLA BREACHED</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {!selectedCaseMeta ? (
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center text-slate-400 text-sm">
                Select or verify a case to dispatch a volunteer, simulate timeout, or view timeline.
              </div>
            ) : (
              <>
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PriorityBadge
                        band={selectedCaseMeta.priorityBand}
                        score={selectedCaseMeta.priorityScore}
                      />
                      <span className="font-mono text-xs text-slate-300">
                        {selectedCaseMeta.id} • {selectedCaseMeta.category}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-200 text-xs font-bold">
                        {selectedCaseMeta.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedCaseMeta.priorityBand === 'P0' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleEscalate112}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          Escalate to 112
                        </button>
                      )}
                      {selectedCaseMeta.status === 'OFFERED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleSimulateTimeout}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Simulate timeout
                        </button>
                      )}
                      {selectedCaseMeta.status === 'RESOLVED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            await api.transitionCase(
                              selectedCaseMeta.id,
                              'CLOSED',
                              'Coordinator closed resolved case',
                              selectedCaseMeta.version
                            );
                            notify(`Closed case ${selectedCaseMeta.id}`);
                            await refresh();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                        >
                          Close Case
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-white">{selectedCaseMeta.translatedText}</p>

                  {selectedCaseMeta.currentAssignment && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        Assigned/Offered:{' '}
                        <strong className="text-cyan-300">
                          {selectedCaseMeta.currentAssignment.volunteerName} (
                          {selectedCaseMeta.currentAssignment.volunteerId})
                        </strong>
                        {selectedCaseMeta.currentAssignment.backupVolunteerId && (
                          <span className="text-slate-400">
                            {' '}
                            • Backup: {selectedCaseMeta.currentAssignment.backupVolunteerName}
                          </span>
                        )}
                      </div>
                      {selectedCaseMeta.status === 'OFFERED' && (
                        <span className="font-mono text-amber-300">
                          SLA countdown:{' '}
                          {Math.max(
                            0,
                            Math.floor(
                              (new Date(selectedCaseMeta.currentAssignment.expiresAt).getTime() -
                                nowMs) /
                                1000
                            )
                          )}
                          s
                        </span>
                      )}
                    </div>
                  )}

                  {escalateInfo && (
                    <div className="rounded-xl bg-red-950/70 border border-red-500 p-3 space-y-2 text-xs">
                      <div className="font-bold text-red-200">
                        112 Emergency Escalation Ready (Manual Operator Call)
                      </div>
                      <p className="text-slate-200 font-mono">{escalateInfo.summary}</p>
                      <a
                        href={escalateInfo.telHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 text-white font-bold"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Call 112 Now (tel:112)
                      </a>
                    </div>
                  )}
                </div>

                {/* Dispatch Panel */}
                {(selectedCaseMeta.status === 'VERIFIED' ||
                  selectedCaseMeta.status === 'OFFERED') &&
                  candidates && (
                    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                      <h3 className="text-sm font-bold text-white">
                        Smart Dispatch Matching &amp; Explanation
                      </h3>

                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-emerald-300">
                          Ranked Eligible Volunteers ({candidates.eligible.length})
                        </div>
                        {candidates.eligible.map((v, idx) => (
                          <div
                            key={v.volunteerId}
                            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                              primaryVolId === v.volunteerId
                                ? 'bg-cyan-950/40 border-cyan-500'
                                : 'bg-slate-950 border-slate-800'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center gap-2 font-semibold text-white cursor-pointer">
                                <input
                                  type="radio"
                                  name="primaryVol"
                                  checked={primaryVolId === v.volunteerId}
                                  onChange={() => setPrimaryVolId(v.volunteerId)}
                                />
                                <span>
                                  #{idx + 1} {v.name} ({v.volunteerId})
                                </span>
                              </label>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-cyan-300">Cost {v.cost}</span>
                                <span className="text-slate-300">
                                  ETA {v.etaMinutes}m ({v.distanceKm}km)
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExplainVolId((cur) =>
                                      cur === v.volunteerId ? null : v.volunteerId
                                    )
                                  }
                                  className="text-cyan-400 underline"
                                >
                                  Explain this match
                                </button>
                              </div>
                            </div>
                            <div className="text-slate-400 flex flex-wrap gap-3">
                              <span>Skills: {v.skills.join(', ')}</span>
                              <span>Fit: {v.skillFit}</span>
                              <span>Reliability: {(v.reliability * 100).toFixed(0)}%</span>
                              <span>Fatigue: {(v.fatigue * 100).toFixed(0)}%</span>
                            </div>
                            {explainVolId === v.volunteerId && (
                              <div className="rounded-lg bg-slate-900 p-2 font-mono text-[11px] text-slate-300">
                                Cost = 0.35*ETA({v.explanation.etaTerm}) + 0.25*(1-skill)(
                                {v.explanation.skillTerm}) + 0.15*load({v.explanation.loadTerm}) +
                                0.15*(1-rel)({v.explanation.reliabilityTerm}) + 0.10*fatigue(
                                {v.explanation.fatigueTerm}) = {v.cost} ({v.skillNote})
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {candidates.rejected.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-xs font-semibold text-red-300">
                            Filtered / Rejected Candidates ({candidates.rejected.length})
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1.5">
                            {candidates.rejected.map((r) => (
                              <div
                                key={r.volunteerId}
                                className="rounded-lg bg-red-950/30 border border-red-900/50 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="text-slate-200 font-medium">
                                  {r.name} ({r.etaMinutes}m / {r.distanceKm}km)
                                </span>
                                <span className="text-red-300 font-semibold">
                                  Rejected: {r.primaryReason}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Backup Volunteer (Auto-reassign on SLA timeout)
                          </label>
                          <select
                            value={backupVolId}
                            onChange={(e) => setBackupVolId(e.target.value)}
                            className="w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2.5 text-xs text-white"
                          >
                            <option value="">None</option>
                            {candidates.eligible
                              .filter((v) => v.volunteerId !== primaryVolId)
                              .map((v) => (
                                <option key={v.volunteerId} value={v.volunteerId}>
                                  {v.name} (ETA {v.etaMinutes}m)
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Reserve Shelter Bed (45m expiry)
                          </label>
                          <select
                            value={dispatchShelterId}
                            onChange={(e) => setDispatchShelterId(e.target.value)}
                            className="w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2.5 text-xs text-white"
                          >
                            <option value="">Do not reserve bed</option>
                            {data.shelters.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({renderShelterFree(s)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Deduct Blankets
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={deductBlankets}
                              onChange={(e) => setDeductBlankets(Number(e.target.value))}
                              className="w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Deduct Food
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={deductFood}
                              onChange={(e) => setDeductFood(Number(e.target.value))}
                              className="w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-2.5 text-xs text-white"
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy || !primaryVolId}
                        onClick={handleDispatch}
                        className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-sm"
                      >
                        Dispatch Volunteer with Backup
                      </button>
                    </div>
                  )}

                {/* Immutable Event Timeline */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-white">Immutable Audit Timeline</h3>
                  {!caseDetail?.events?.length ? (
                    <p className="text-xs text-slate-400">No events recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {caseDetail.events.map((ev) => (
                        <div
                          key={ev.eventId}
                          className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-mono text-cyan-300 font-semibold">
                              {ev.from} &rarr; {ev.to}
                            </span>{' '}
                            <span className="text-slate-300">• {ev.reason}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {ev.who} • {new Date(ev.when).toLocaleTimeString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE MAP */}
      {tab === 'map' && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">
              Delhi NCR Live Operations Map (polls every 3s)
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <PriorityBadge band="P0" />
              <PriorityBadge band="P1" />
              <PriorityBadge band="P2" />
              <PriorityBadge band="P3" />
              <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300">V: Volunteer</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                Grey: Stale (&gt;5m)
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                SHL/ANIM: Shelters
              </span>
            </div>
          </div>
          <LiveMap
            items={data.needsAttention}
            volunteers={data.volunteers}
            shelters={data.shelters}
            weather={weather}
            heightClass="h-[540px]"
          />
        </div>
      )}

      {/* TAB 5: SHELTERS & RESOURCES */}
      {tab === 'shelters' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.shelters.map((s) => (
            <div
              key={s.id}
              className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">{s.name}</h3>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-200 font-semibold">
                      {s.shelterType}
                    </span>
                    {s.facilities.map((f) => (
                      <span
                        key={f}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                      >
                        {f}
                      </span>
                    ))}
                    {s.isStale && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950 border border-amber-500/60 text-amber-200 font-bold">
                        STALE (&gt;4h)
                      </span>
                    )}
                    {s.lowStock && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-red-950 border border-red-500/60 text-red-200 font-bold">
                        LOW STOCK
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await api.reserveShelterBed(s.id, s.shelterType);
                      notify(`Reserved 1 ${s.shelterType} bed at ${s.name} (45-min expiry)`);
                      await refresh();
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Reserve failed');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
                >
                  Reserve bed (45m)
                </button>
              </div>

              {/* Capacity row */}
              {s.humanCapacity > 0 && (
                <div className="flex items-center justify-between bg-slate-950 rounded-xl p-2.5 border border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-400">Human Beds:</span>{' '}
                    <strong className="text-white">
                      {s.humanOccupied} occupied / {s.humanReserved} reserved / {s.humanFree} free
                    </strong>{' '}
                    (cap {s.humanCapacity})
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adjustShelterOccupancy(s.id, 'HUMAN', -1);
                        await refresh();
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adjustShelterOccupancy(s.id, 'HUMAN', 1);
                        await refresh();
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {s.animalCapacity > 0 && (
                <div className="flex items-center justify-between bg-slate-950 rounded-xl p-2.5 border border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-400">Animal Kennels:</span>{' '}
                    <strong className="text-white">
                      {s.animalOccupied} occupied / {s.animalReserved} reserved / {s.animalFree} free
                    </strong>{' '}
                    (cap {s.animalCapacity})
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adjustShelterOccupancy(s.id, 'ANIMAL', -1);
                        await refresh();
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adjustShelterOccupancy(s.id, 'ANIMAL', 1);
                        await refresh();
                      }}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {/* Inventory counters */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 rounded-xl p-2.5 border border-slate-800 text-xs">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-indigo-400" />
                  <span>
                    BLANKET: <strong>{s.inventory.BLANKET}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.adjustShelterInventory(s.id, -1, 0);
                      await refresh();
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.adjustShelterInventory(s.id, 5, 0);
                      await refresh();
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800"
                  >
                    +5
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span>
                    FOOD_PACKET: <strong>{s.inventory.FOOD_PACKET}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.adjustShelterInventory(s.id, 0, -1);
                      await refresh();
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.adjustShelterInventory(s.id, 0, 5);
                      await refresh();
                    }}
                    className="px-2 py-0.5 rounded bg-slate-800"
                  >
                    +5
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
