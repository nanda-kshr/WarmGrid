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
  if (
    status === 'RESCUED' ||
    status === 'TRANSPORTING' ||
    status === 'HANDED_OVER' ||
    status === 'RESOLVED'
  ) {
    return 3;
  }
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [subTab]);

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
      return <p className="text-[15px] text-[#7A7164]">No events recorded yet.</p>;
    }
    return (
      <div className="space-y-2">
        {events.map((ev) => (
          <div
            key={ev.eventId}
            className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3 text-[13px] space-y-1"
          >
            <div className="text-[#0F766E] font-semibold">
              {ev.from} &rarr; {ev.to}
            </div>
            <div className="text-[#2B2620] text-[15px]">{ev.reason}</div>
            <div className="text-[#2B2620] tabular-nums">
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
        } md:col-span-5 min-[1200px]:col-span-4 wr-card p-3 space-y-2`}
      >
        <h2 className="text-[18px] font-semibold text-[#2B2620] px-1 tabular-nums">
          Active Cases ({cases.length})
        </h2>
        {cases.length === 0 && (
          <p className="text-[15px] text-[#7A7164] p-4 text-center">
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
                  ? 'bg-[#D7EFEA] border-[#0F766E]'
                  : 'bg-[#FFFDF8] border-[#E7DFCF] hover:bg-[#F3EDE0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <PriorityBadge band={c.priorityBand} score={c.priorityScore} />
                <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620]">
                  {c.status}
                </span>
              </div>
              <p className="text-[15px] text-[#2B2620] truncate">{c.translatedText}</p>
              <div className="flex items-center justify-between text-[13px] text-[#2B2620]">
                <span className="tabular-nums">{c.id}</span>
                {c.slaBreached && <span className="text-[#0F766E] font-semibold">SLA BREACH</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* PANE 2: Stepper + Tabs */}
      <div
        className={`${
          mobileDetailOpen ? 'block' : 'hidden md:block'
        } md:col-span-7 min-[1200px]:col-span-5 wr-card p-4 space-y-4`}
      >
        {!selected ? (
          <div className="p-6 text-center text-[15px] text-[#7A7164]">
            Select an active case to inspect or dispatch.
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="md:hidden min-h-[44px] inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0F766E]"
            >
              <ChevronLeft className="w-4 h-4" />
              Back to Cases
            </button>

            {/* Case Header (priority badge allowed here) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PriorityBadge band={selected.priorityBand} score={selected.priorityScore} />
                <span className="text-[13px] text-[#7A7164] tabular-nums">{selected.id}</span>
              </div>
              <span className="px-3 py-1 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
                {selected.status}
              </span>
            </div>

            {/* 5-Step Case Stepper */}
            <div className="grid grid-cols-5 gap-1.5">
              {STEPPER_STEPS.map((st, idx) => (
                <div
                  key={st.key}
                  className={`rounded-xl px-1.5 py-2 text-center text-[13px] border ${
                    idx <= curStep
                      ? 'bg-[#D7EFEA] border-[#0F766E] text-[#0F766E] font-semibold'
                      : 'bg-[#F3EDE0] border-[#E7DFCF] text-[#2B2620]'
                  }`}
                >
                  {st.label}
                </div>
              ))}
            </div>

            {/* Tabs: Overview | Dispatch | Timeline */}
            <div className="grid grid-cols-3 gap-2 bg-[#F3EDE0] p-1 rounded-xl border border-[#E7DFCF]">
              {(['overview', 'dispatch', 'timeline'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSubTab(t)}
                  className={`min-h-[44px] rounded-xl text-[13px] font-semibold capitalize ${
                    subTab === t ? 'bg-[#0F766E] text-[#FFFDF8]' : 'text-[#2B2620]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* SUB-TAB: OVERVIEW */}
            {subTab === 'overview' && (
              <div className="space-y-4">
                <p className="text-[15px] text-[#2B2620]">{selected.translatedText}</p>

                <div className="bg-[#FAF6EE] border border-[#E7DFCF] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[15px] font-semibold text-[#0F766E]">Next Step</span>
                    {remSec !== null && (
                      <span className="text-[13px] font-semibold text-[#2B2620] inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-4 h-4 text-[#0F766E]" />
                        {remSec}s left
                      </span>
                    )}
                  </div>

                  {selected.currentAssignment && (
                    <div className="text-[13px] text-[#2B2620]">
                      Volunteer:{' '}
                      <span className="font-semibold">
                        {selected.currentAssignment.volunteerName}
                      </span>
                      {selected.currentAssignment.backupVolunteerName && (
                        <span> (Backup: {selected.currentAssignment.backupVolunteerName})</span>
                      )}
                    </div>
                  )}

                  {selected.status === 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => setSubTab('dispatch')}
                      className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
                    >
                      Go to Dispatch
                    </button>
                  )}

                  {selected.status === 'OFFERED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSimulateTimeout(selected.id)}
                      className="w-full min-h-[48px] rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] font-semibold text-[15px]"
                    >
                      Simulate timeout (reassign to backup)
                    </button>
                  )}

                  {selected.status === 'RESOLVED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onCloseCase(selected.id, selected.version)}
                      className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
                    >
                      Close Case
                    </button>
                  )}

                  {!['VERIFIED', 'OFFERED', 'RESOLVED'].includes(selected.status) && (
                    <div className="text-[13px] text-[#2B2620]">
                      Waiting for field volunteer update ({selected.status}).
                    </div>
                  )}
                </div>

                {/* Escalate to 112 ONLY on P0 (ONLY button allowed to be filled red) */}
                {selected.priorityBand === 'P0' && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await onEscalate112(selected.id);
                        if (res) setEscalateInfo(res);
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#B42318] hover:bg-[#991B1B] text-[#FFFDF8] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                    >
                      <PhoneCall className="w-4 h-4" />
                      Escalate to 112
                    </button>

                    {escalateInfo && (
                      <div className="rounded-xl bg-[#FBE4E0] border border-[#B42318] p-3 space-y-2 text-[13px]">
                        <div className="text-[#2B2620]">{escalateInfo.summary}</div>
                        <a
                          href={escalateInfo.telHref}
                          className="min-h-[44px] px-4 rounded-xl bg-[#B42318] text-[#FFFDF8] font-semibold inline-flex items-center gap-2"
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
                  <div className="bg-[#FAF6EE] border border-[#E7DFCF] rounded-xl p-4 text-[15px] text-[#7A7164]">
                    No eligible volunteers currently available for {selected.category}.
                  </div>
                ) : (
                  <div className="bg-[#FAF6EE] border border-[#0F766E] rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-semibold text-[#0F766E]">Top Pick</div>
                        <div className="text-[18px] font-semibold text-[#2B2620]">
                          {topPick.name} ({topPick.volunteerId})
                        </div>
                        <div className="text-[13px] text-[#2B2620] tabular-nums">
                          ETA {topPick.etaMinutes}m ({topPick.distanceKm}km) • Cost {topPick.cost}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowWhyPick((v) => !v)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E]"
                      >
                        Why?
                      </button>
                    </div>

                    {showWhyPick && (
                      <div className="rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] p-3 text-[13px] text-[#2B2620] tabular-nums">
                        Cost = 0.35*ETA({topPick.explanation.etaTerm}) + 0.25*(1-skill)(
                        {topPick.explanation.skillTerm}) + 0.15*load({topPick.explanation.loadTerm}) +
                        0.15*(1-rel)({topPick.explanation.reliabilityTerm}) + 0.10*fatigue(
                        {topPick.explanation.fatigueTerm}) = {topPick.cost} ({topPick.skillNote})
                      </div>
                    )}

                    <div className="text-[13px] text-[#2B2620]">
                      Backup:{' '}
                      <span className="font-semibold">
                        {eligible.find((v) => v.volunteerId === backupVolId)?.name || 'None'}
                      </span>{' '}
                      • Shelter:{' '}
                      <span className="font-semibold">
                        {shelters.find((s) => s.id === shelterId)?.name || 'None'}
                      </span>
                    </div>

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
                      className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-[#FFFDF8] font-semibold text-[15px]"
                    >
                      Dispatch with Backup
                    </button>
                  </div>
                )}

                {/* Customize Accordion */}
                <div className="bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl">
                  <button
                    type="button"
                    onClick={() => setShowCustomize((v) => !v)}
                    className="w-full min-h-[44px] px-3 flex items-center justify-between text-[15px] font-semibold text-[#2B2620]"
                  >
                    <span>Customize volunteer, shelter &amp; supplies</span>
                    {showCustomize ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {showCustomize && (
                    <div className="p-3 pt-2 border-t border-[#E7DFCF] space-y-3 text-[13px]">
                      <div>
                        <label className="block text-[#7A7164] mb-1">Ranked Volunteer</label>
                        <select
                          value={primaryVolId}
                          onChange={(e) => setPrimaryVolId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
                        >
                          {eligible.map((v, i) => (
                            <option key={v.volunteerId} value={v.volunteerId}>
                              #{i + 1} {v.name} (ETA {v.etaMinutes}m, Cost {v.cost})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[#7A7164] mb-1">Backup Volunteer</label>
                        <select
                          value={backupVolId}
                          onChange={(e) => setBackupVolId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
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
                        <label className="block text-[#7A7164] mb-1">Reserve Shelter Bed (45m)</label>
                        <select
                          value={shelterId}
                          onChange={(e) => setShelterId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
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
                          <label className="block text-[#7A7164] mb-1">Blankets</label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={deductBlankets}
                            onChange={(e) => setDeductBlankets(Number(e.target.value))}
                            className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[#7A7164] mb-1">Food Packets</label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={deductFood}
                            onChange={(e) => setDeductFood(Number(e.target.value))}
                            className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620] tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsed "N filtered out" */}
                {rejected.length > 0 && (
                  <div className="bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl">
                    <button
                      type="button"
                      onClick={() => setShowFilteredOut((v) => !v)}
                      className="w-full min-h-[44px] px-3 flex items-center justify-between text-[15px] font-semibold text-[#2B2620]"
                    >
                      <span className="tabular-nums">{rejected.length} filtered out (reasons)</span>
                      {showFilteredOut ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {showFilteredOut && (
                      <div className="p-3 pt-2 border-t border-[#E7DFCF] space-y-2 max-h-56 overflow-y-auto text-[13px]">
                        {rejected.map((r) => (
                          <div
                            key={r.volunteerId}
                            className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-2.5 flex flex-wrap justify-between gap-2"
                          >
                            <span className="text-[#2B2620] font-semibold tabular-nums">
                              {r.name} ({r.etaMinutes}m)
                            </span>
                            <span className="text-[#7A7164]">{r.primaryReason}</span>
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

      {/* PANE 3 (>=1200px Desktop Third Pane) */}
      <div className="hidden min-[1200px]:block min-[1200px]:col-span-3 wr-card p-4 space-y-3">
        <h3 className="text-[18px] font-semibold text-[#2B2620]">Audit Timeline</h3>
        {renderTimelineList()}
      </div>
    </div>
  );
}
