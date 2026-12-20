import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  PhoneCall,
} from 'lucide-react';
import type {
  CaseEvent,
  EligibleCandidate,
  RejectedCandidate,
  RescueRecord,
  Shelter,
} from '../types';
import { PriorityBadge } from './PriorityBadge';

interface CasesViewProps {
  cases: RescueRecord[];
  shelters: Shelter[];
  selectedCaseId: string | null;
  onSelectCase: (id: string) => void;
  caseDetail: { case: RescueRecord; events: CaseEvent[] } | null;
  candidates: { eligible: EligibleCandidate[]; rejected: RejectedCandidate[] } | null;
  onDispatch: (payload: {
    caseId: string;
    volunteerId: string;
    backupVolunteerId: string | null;
    shelterId: string | null;
    deductBlankets: number;
    deductFood: number;
    version: number;
  }) => Promise<void>;
  onSimulateTimeout: (caseId: string) => Promise<void>;
  onEscalate112: (caseId: string) => Promise<{ summary: string; telHref: string } | null>;
  onCloseCase: (caseId: string, version: number) => Promise<void>;
  busy: boolean;
  nowMs: number;
  initialSubTab?: 'overview' | 'dispatch' | 'timeline';
}

const STEPPER_STEPS = [
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'ON_SCENE', label: 'On scene' },
  { key: 'RESCUED', label: 'Rescued' },
  { key: 'CLOSED', label: 'Closed' },
];

function stepIndexForStatus(status: string): number {
  if (status === 'VERIFIED' || status === 'OFFERED') return 0;
  if (status === 'ASSIGNED' || status === 'EN_ROUTE') return 1;
  if (status === 'ON_SCENE') return 2;
  if (status === 'RESCUED' || status === 'TRANSPORTING' || status === 'HANDED_OVER' || status === 'RESOLVED') return 3;
  if (status === 'CLOSED') return 4;
  return 0;
}

export function CasesView({
  cases,
  shelters,
  selectedCaseId,
  onSelectCase,
  caseDetail,
  candidates,
  onDispatch,
  onSimulateTimeout,
  onEscalate112,
  onCloseCase,
  busy,
  nowMs,
  initialSubTab = 'overview',
}: CasesViewProps) {
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [subTab, setSubTab] = useState<'overview' | 'dispatch' | 'timeline'>(initialSubTab);
  const [showWhyPick, setShowWhyPick] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [showFilteredOut, setShowFilteredOut] = useState(false);
  const [escalateInfo, setEscalateInfo] = useState<{ summary: string; telHref: string } | null>(null);

  const selected = cases.find((c) => c.id === selectedCaseId) || cases[0] || null;
  const eligible = candidates?.eligible || [];
  const rejected = candidates?.rejected || [];

  const [primaryVolId, setPrimaryVolId] = useState('');
  const [backupVolId, setBackupVolId] = useState('');
  const [shelterId, setShelterId] = useState('');
  const [deductBlankets, setDeductBlankets] = useState(1);
  const [deductFood, setDeductFood] = useState(1);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Preselect top pick, backup, and matching shelter
  useEffect(() => {
    if (eligible.length > 0) {
      setPrimaryVolId(eligible[0].volunteerId);
      setBackupVolId(eligible[1]?.volunteerId || '');
    } else {
      setPrimaryVolId('');
      setBackupVolId('');
    }
    if (selected) {
      const wantAnimal = selected.category.startsWith('ANIMAL');
      const matching = shelters.find((s) =>
        wantAnimal ? s.animalFree > 0 : s.humanFree > 0
      );
      setShelterId(matching?.id || '');
    }
    setEscalateInfo(null);
  }, [selected?.id, eligible.length]);

  const topPick = eligible.find((v) => v.volunteerId === primaryVolId) || eligible[0] || null;
  const curStep = selected ? stepIndexForStatus(selected.status) : 0;

  const remSec =
    selected?.status === 'OFFERED' && selected.currentAssignment?.expiresAt
      ? Math.max(
          0,
          Math.floor((new Date(selected.currentAssignment.expiresAt).getTime() - nowMs) / 1000)
        )
      : null;

  const renderTimelineList = () => {
    const events = caseDetail?.events || [];
    if (events.length === 0) {
      return <p className="text-sm text-slate-400">No events recorded yet.</p>;
    }
    return (
      <div className="space-y-2">
        {events.map((ev) => (
          <div
            key={ev.eventId}
            className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm space-y-1"
          >
            <div className="font-mono text-cyan-300 font-semibold">
              {ev.from} &rarr; {ev.to}
            </div>
            <div className="text-slate-200">{ev.reason}</div>
            <div className="text-slate-400 font-mono">
              {ev.who} • {new Date(ev.when).toLocaleTimeString()}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
      {/* PANE 1: Active Cases List */}
      <div
        className={`${
          mobileDetailOpen ? 'hidden md:block' : 'block'
        } md:col-span-5 min-[1200px]:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2`}
      >
        <h2 className="text-base font-bold text-white px-1">Active Cases ({cases.length})</h2>
        {cases.length === 0 && (
          <p className="text-sm text-slate-400 p-4 text-center">
            No active cases. Verify a report to create one.
          </p>
        )}
        <div className="space-y-2">
          {cases.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelectCase(c.id);
                setMobileDetailOpen(true);
              }}
              className={`w-full min-h-[64px] text-left rounded-xl p-3 border transition space-y-1.5 ${
                selected?.id === c.id
                  ? 'bg-cyan-950/30 border-cyan-500'
                  : 'bg-slate-950 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <PriorityBadge band={c.priorityBand} score={c.priorityScore} />
                <span className="text-sm font-semibold px-2 py-0.5 rounded-xl bg-slate-800 text-cyan-300">
                  {c.status}
                </span>
              </div>
              <p className="text-sm text-slate-100 truncate">{c.translatedText}</p>
              <div className="flex items-center justify-between text-sm text-slate-400">
                <span className="font-mono">{c.id}</span>
                {c.slaBreached && <span className="text-cyan-300 font-semibold">SLA BREACH</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* PANE 2: Stepper + Tabs (Overview / Dispatch / Timeline) */}
      <div
        className={`${
          mobileDetailOpen ? 'block' : 'hidden md:block'
        } md:col-span-7 min-[1200px]:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4`}
      >
        {!selected ? (
          <div className="p-6 text-center text-sm text-slate-400">
            Select an active case to inspect or dispatch.
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="md:hidden min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-400"
            >
              <ChevronLeft className="w-4 h-4" />
              Back to Cases
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PriorityBadge band={selected.priorityBand} score={selected.priorityScore} />
                <span className="font-mono text-sm text-slate-300">{selected.id}</span>
              </div>
              <span className="px-3 py-1 rounded-xl bg-slate-800 text-cyan-300 text-sm font-bold">
                {selected.status}
              </span>
            </div>

            {/* 5-Step Case Stepper */}
            <div className="grid grid-cols-5 gap-1.5">
              {STEPPER_STEPS.map((st, idx) => (
                <div
                  key={st.key}
                  className={`rounded-xl px-2 py-2 text-center text-sm border ${
                    idx <= curStep
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200 font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-500'
                  }`}
                >
                  {st.label}
                </div>
              ))}
            </div>

            {/* Tabs: Overview | Dispatch | Timeline */}
            <div className="grid grid-cols-3 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {(['overview', 'dispatch', 'timeline'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSubTab(t)}
                  className={`min-h-[44px] rounded-xl text-sm font-semibold capitalize ${
                    subTab === t ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* SUB-TAB: OVERVIEW */}
            {subTab === 'overview' && (
              <div className="space-y-4">
                <p className="text-base text-white">{selected.translatedText}</p>

                {/* ONE "Next step" card */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-cyan-300">Next Step</span>
                    {remSec !== null && (
                      <span className="font-mono text-sm text-white inline-flex items-center gap-1">
                        <Clock className="w-4 h-4 text-cyan-400" />
                        {remSec}s left
                      </span>
                    )}
                  </div>

                  {selected.currentAssignment && (
                    <div className="text-sm text-slate-300">
                      Volunteer:{' '}
                      <strong className="text-white">
                        {selected.currentAssignment.volunteerName}
                      </strong>
                      {selected.currentAssignment.backupVolunteerName && (
                        <span> (Backup: {selected.currentAssignment.backupVolunteerName})</span>
                      )}
                    </div>
                  )}

                  {selected.status === 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => setSubTab('dispatch')}
                      className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base"
                    >
                      Go to Dispatch
                    </button>
                  )}

                  {selected.status === 'OFFERED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSimulateTimeout(selected.id)}
                      className="w-full min-h-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/60 text-white font-bold text-sm"
                    >
                      Simulate timeout (reassign to backup)
                    </button>
                  )}

                  {selected.status === 'RESOLVED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onCloseCase(selected.id, selected.version)}
                      className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base"
                    >
                      Close Case
                    </button>
                  )}

                  {!['VERIFIED', 'OFFERED', 'RESOLVED'].includes(selected.status) && (
                    <div className="text-sm text-slate-400">
                      Waiting for field volunteer update ({selected.status}).
                    </div>
                  )}
                </div>

                {/* Escalate to 112 ONLY on P0 */}
                {selected.priorityBand === 'P0' && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await onEscalate112(selected.id);
                        if (res) setEscalateInfo(res);
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2"
                    >
                      <PhoneCall className="w-4 h-4 text-cyan-400" />
                      Escalate to 112
                    </button>

                    {escalateInfo && (
                      <div className="rounded-xl bg-slate-950 border border-cyan-500/50 p-3 space-y-2 text-sm">
                        <div className="font-mono text-slate-200">{escalateInfo.summary}</div>
                        <a
                          href={escalateInfo.telHref}
                          className="min-h-[44px] px-4 rounded-xl bg-slate-800 border border-cyan-500 text-cyan-300 font-bold inline-flex items-center gap-2"
                        >
                          <PhoneCall className="w-4 h-4" />
                          Call 112 (tel:112)
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: DISPATCH */}
            {subTab === 'dispatch' && (
              <div className="space-y-4">
                {!topPick ? (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-sm text-slate-400">
                    No eligible volunteers currently available for {selected.category}.
                  </div>
                ) : (
                  <div className="bg-slate-950 border border-cyan-500/50 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-cyan-400">Top Pick</div>
                        <div className="text-base font-bold text-white">
                          {topPick.name} ({topPick.volunteerId})
                        </div>
                        <div className="text-sm text-slate-300">
                          ETA {topPick.etaMinutes}m ({topPick.distanceKm}km) • Cost {topPick.cost}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowWhyPick((v) => !v)}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm font-semibold text-cyan-300"
                      >
                        Why?
                      </button>
                    </div>

                    {showWhyPick && (
                      <div className="rounded-xl bg-slate-900 p-3 text-sm font-mono text-slate-300">
                        Cost = 0.35*ETA({topPick.explanation.etaTerm}) + 0.25*(1-skill)(
                        {topPick.explanation.skillTerm}) + 0.15*load({topPick.explanation.loadTerm}) +
                        0.15*(1-rel)({topPick.explanation.reliabilityTerm}) + 0.10*fatigue(
                        {topPick.explanation.fatigueTerm}) = {topPick.cost} ({topPick.skillNote})
                      </div>
                    )}

                    <div className="text-sm text-slate-400">
                      Backup:{' '}
                      <span className="text-slate-200">
                        {eligible.find((v) => v.volunteerId === backupVolId)?.name || 'None'}
                      </span>{' '}
                      • Shelter:{' '}
                      <span className="text-slate-200">
                        {shelters.find((s) => s.id === shelterId)?.name || 'None'}
                      </span>
                    </div>

                    {/* ONE Dispatch Button */}
                    <button
                      type="button"
                      disabled={busy || !['VERIFIED', 'OFFERED'].includes(selected.status)}
                      onClick={() =>
                        onDispatch({
                          caseId: selected.id,
                          volunteerId: topPick.volunteerId,
                          backupVolunteerId: backupVolId || null,
                          shelterId: shelterId || null,
                          deductBlankets: shelterId ? deductBlankets : 0,
                          deductFood: shelterId ? deductFood : 0,
                          version: selected.version,
                        })
                      }
                      className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base"
                    >
                      Dispatch with Backup
                    </button>
                  </div>
                )}

                {/* Customize Accordion */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setShowCustomize((v) => !v)}
                    className="w-full min-h-[44px] px-3 flex items-center justify-between text-sm font-semibold text-slate-200"
                  >
                    <span>Customize volunteer, shelter &amp; supplies</span>
                    {showCustomize ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {showCustomize && (
                    <div className="p-3 pt-2 border-t border-slate-800 space-y-3 text-sm">
                      <div>
                        <label className="block text-slate-400 mb-1">Ranked Volunteer</label>
                        <select
                          value={primaryVolId}
                          onChange={(e) => setPrimaryVolId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 text-white"
                        >
                          {eligible.map((v, i) => (
                            <option key={v.volunteerId} value={v.volunteerId}>
                              #{i + 1} {v.name} (ETA {v.etaMinutes}m, Cost {v.cost})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Backup Volunteer</label>
                        <select
                          value={backupVolId}
                          onChange={(e) => setBackupVolId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 text-white"
                        >
                          <option value="">None</option>
                          {eligible
                            .filter((v) => v.volunteerId !== primaryVolId)
                            .map((v) => (
                              <option key={v.volunteerId} value={v.volunteerId}>
                                {v.name} (ETA {v.etaMinutes}m)
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Reserve Shelter Bed (45m)</label>
                        <select
                          value={shelterId}
                          onChange={(e) => setShelterId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 text-white"
                        >
                          <option value="">Do not reserve</option>
                          {shelters.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} (
                              {s.shelterType === 'ANIMAL'
                                ? `${s.animalFree}/${s.animalCapacity} free`
                                : `${s.humanFree}/${s.humanCapacity} free`}
                              )
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-400 mb-1">Blankets</label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={deductBlankets}
                            onChange={(e) => setDeductBlankets(Number(e.target.value))}
                            className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Food Packets</label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={deductFood}
                            onChange={(e) => setDeductFood(Number(e.target.value))}
                            className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsed "N filtered out" */}
                {rejected.length > 0 && (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setShowFilteredOut((v) => !v)}
                      className="w-full min-h-[44px] px-3 flex items-center justify-between text-sm font-semibold text-slate-300"
                    >
                      <span>{rejected.length} filtered out (reasons)</span>
                      {showFilteredOut ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {showFilteredOut && (
                      <div className="p-3 pt-2 border-t border-slate-800 space-y-2 max-h-56 overflow-y-auto text-sm">
                        {rejected.map((r) => (
                          <div
                            key={r.volunteerId}
                            className="rounded-xl bg-slate-900 p-2.5 flex flex-wrap justify-between gap-2"
                          >
                            <span className="text-slate-200 font-medium">
                              {r.name} ({r.etaMinutes}m)
                            </span>
                            <span className="text-slate-400">{r.primaryReason}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: TIMELINE */}
            {subTab === 'timeline' && renderTimelineList()}
          </>
        )}
      </div>

      {/* PANE 3 (>=1200px Desktop Third Pane: Live Audit Timeline) */}
      <div className="hidden min-[1200px]:block min-[1200px]:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <h3 className="text-base font-bold text-white">Audit Timeline</h3>
        {renderTimelineList()}
      </div>
    </div>
  );
}
