import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api';
import type { RescueRecord, Volunteer } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

const SLA_TOTAL_SECONDS = 120;

const VOLUNTEER_STEPS = [
  { key: 'OFFERED', label: 'Offered' },
  { key: 'ASSIGNED', label: 'Accepted' },
  { key: 'EN_ROUTE', label: 'En route' },
  { key: 'ON_SCENE', label: 'On scene' },
  { key: 'RESCUED', label: 'Rescued' },
];

function stepIndex(status: string): number {
  if (status === 'OFFERED') return 0;
  if (status === 'ASSIGNED') return 1;
  if (status === 'EN_ROUTE') return 2;
  if (status === 'ON_SCENE') return 3;
  return 4;
}

function CountdownRing({ expiresAt, nowMs }: { expiresAt?: string; nowMs: number }) {
  if (!expiresAt) return null;
  const rem = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const pct = Math.min(1, rem / SLA_TOTAL_SECONDS);
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct);

  return (
    <div className="flex items-center gap-3 bg-[#F3EDE0] border border-[#E7DFCF] rounded-xl p-3">
      <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
        <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
          <circle cx="28" cy="28" r={r} fill="none" stroke="#E7DFCF" strokeWidth="4" />
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            stroke="#0F766E"
            strokeWidth="4"
            strokeDasharray={c}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-[13px] font-semibold text-[#2B2620] tabular-nums">
          {rem}s
        </span>
      </div>
      <div>
        <div className="text-[15px] font-semibold text-[#2B2620]">Respond before SLA expires</div>
        <div className="text-[13px] text-[#7A7164]">Auto-reassigns to backup if ignored</div>
      </div>
    </div>
  );
}

const NEXT_STEP_MAP: Record<string, { action: string; label: string } | undefined> = {
  OFFERED: { action: 'ACCEPT', label: 'Accept Offer' },
  ASSIGNED: { action: 'EN_ROUTE', label: 'Mark En Route' },
  EN_ROUTE: { action: 'ON_SCENE', label: 'Mark On Scene' },
  ON_SCENE: { action: 'RESCUED', label: 'Mark Rescued' },
  RESCUED: { action: 'TRANSPORTING', label: 'Start Transport to Shelter' },
  TRANSPORTING: { action: 'HANDED_OVER', label: 'Mark Handed Over' },
  HANDED_OVER: { action: 'RESOLVED', label: 'Mark Resolved' },
};

export function VolunteerPage({
  initialVolunteerId,
  allowSwitch = false,
}: {
  initialVolunteerId?: string;
  allowSwitch?: boolean;
}) {
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [selectedId, setSelectedId] = useState(initialVolunteerId || 'VOL-02');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const load = async () => {
    try {
      const res = await api.getVolunteers();
      setVolunteers(res.volunteers);
      if (initialVolunteerId) setSelectedId(initialVolunteerId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load volunteers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    const clk = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(t);
      clearInterval(clk);
    };
  }, [initialVolunteerId]);

  const currentVol = volunteers.find((v) => v.id === selectedId) || volunteers[0];
  const activeCase: RescueRecord | undefined = currentVol?.assignedCases?.[0];

  const act = async (caseId: string, action: string) => {
    if (!currentVol) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.volunteerAction(currentVol.id, { caseId, action });
      setMsg(`Updated to ${action}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const shareLocation = async () => {
    if (!currentVol) return;
    setBusy(true);
    setErr(null);
    const sendCoords = async (lat: number, lon: number, label: string) => {
      await api.volunteerAction(currentVol.id, { action: 'LOCATION', lat, lon });
      setMsg(`Location shared (${label})`);
      await load();
      setBusy(false);
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude, 'GPS'),
        () =>
          sendCoords(
            Number((currentVol.lat + (Math.random() - 0.5) * 0.002).toFixed(5)),
            Number((currentVol.lon + (Math.random() - 0.5) * 0.002).toFixed(5)),
            'Simulated'
          )
      );
    } else {
      await sendCoords(currentVol.lat, currentVol.lon, 'Simulated');
    }
  };

  if (loading && volunteers.length === 0) {
    return (
      <div className="p-8 text-center text-[15px] text-[#7A7164]">Loading volunteer view...</div>
    );
  }

  const nextStep = activeCase ? NEXT_STEP_MAP[activeCase.status] : undefined;
  const curIdx = activeCase ? stepIndex(activeCase.status) : 0;
  const fatiguePct = currentVol ? Math.round(currentVol.fatigue * 100) : 0;
  const fatigueColor = fatiguePct > 70 ? '#DC2626' : fatiguePct > 40 ? '#CA8A04' : '#0F766E';

  return (
    <div className="max-w-2xl mx-auto px-4 py-4 pb-28 sm:pb-8 space-y-4">
      {/* Responder Profile & Status Header Card */}
      <div className="wr-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            {allowSwitch ? (
              <select
                aria-label="Select volunteer"
                value={currentVol?.id || selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] px-3 text-[15px] font-semibold text-[#2B2620] truncate"
              >
                {volunteers.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} — {v.name} ({v.status})
                  </option>
                ))}
              </select>
            ) : (
              <>
                <div className="text-[18px] font-semibold text-[#2B2620] truncate">
                  {currentVol?.name || 'Volunteer'}
                </div>
                <div className="text-[13px] text-[#7A7164] tabular-nums">
                  {currentVol?.id} • Last seen{' '}
                  {currentVol?.lastSeenAt
                    ? new Date(currentVol.lastSeenAt).toLocaleTimeString()
                    : '—'}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={busy || !currentVol}
            onClick={shareLocation}
            className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#0F766E] inline-flex items-center gap-1.5 shrink-0"
          >
            <Navigation className="w-4 h-4" />
            Share GPS
          </button>
        </div>

        {currentVol && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-xl text-[13px] font-semibold border ${
                  currentVol.status === 'AVAILABLE'
                    ? 'bg-[#E0F2E4] border-[#15803D] text-[#15803D]'
                    : 'bg-[#F3EDE0] border-[#E7DFCF] text-[#2B2620]'
                }`}
              >
                {currentVol.status}
              </span>
              {currentVol.skills.map((s) => (
                <span
                  key={s}
                  className="px-2.5 py-0.5 rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] text-[13px] text-[#2B2620]"
                >
                  {s}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-2.5">
                <div className="text-[13px] text-[#7A7164]">Load</div>
                <div className="text-[18px] font-semibold text-[#2B2620] tabular-nums">
                  {currentVol.activeLoad}/{currentVol.maxLoad}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-2.5">
                <div className="text-[13px] text-[#7A7164]">Reliability</div>
                <div className="text-[18px] font-semibold text-[#2B2620] tabular-nums">
                  {Math.round(currentVol.reliability * 100)}%
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[13px] text-[#7A7164]">
                  <span>Fatigue</span>
                  <span className="font-semibold text-[#2B2620] tabular-nums">{fatiguePct}%</span>
                </div>
                <div className="h-2 rounded-xl bg-[#E7DFCF] overflow-hidden">
                  <div
                    className="h-full"
                    style={{ width: `${fatiguePct}%`, backgroundColor: fatigueColor }}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {msg && (
        <div className="rounded-xl bg-[#E0F2E4] border border-[#15803D] p-3 text-[13px] font-semibold text-[#15803D] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-[#FBE4E0] border border-[#B42318] p-3 text-[13px] text-[#B42318]">
          {err}
        </div>
      )}

      {/* Standby State */}
      {!activeCase ? (
        <div className="wr-card p-6 space-y-3 text-center">
          <div className="w-11 h-11 rounded-xl bg-[#D7EFEA] border border-[#0F766E] text-[#0F766E] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="text-[18px] font-semibold text-[#2B2620]">On standby for dispatch</div>
          <p className="text-[15px] text-[#7A7164]">
            No active rescue offer right now. This screen checks for new assignments every 3 seconds.
          </p>
        </div>
      ) : (
        /* Active Mission Card */
        <div className="wr-card p-4 space-y-4">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7DFCF]">
            <PriorityBadge band={activeCase.priorityBand} score={activeCase.priorityScore} />
            <span className="px-3 py-1 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
              {activeCase.status}
            </span>
          </div>

          {/* 5-step Responder Progress */}
          <div className="grid grid-cols-5 gap-1.5">
            {VOLUNTEER_STEPS.map((st, idx) => (
              <div
                key={st.key}
                className={`rounded-xl px-1 py-1.5 text-center text-[13px] border ${
                  idx <= curIdx
                    ? 'bg-[#D7EFEA] border-[#0F766E] text-[#0F766E] font-semibold'
                    : 'bg-[#F3EDE0] border-[#E7DFCF] text-[#7A7164]'
                }`}
              >
                {st.label}
              </div>
            ))}
          </div>

          {activeCase.status === 'OFFERED' && (
            <CountdownRing expiresAt={activeCase.currentAssignment?.expiresAt} nowMs={nowMs} />
          )}

          {activeCase.slaBreached && (
            <div className="flex items-center gap-2 text-[13px] text-[#7C3A06] bg-[#FCE9D4] border border-[#F0C896] rounded-xl p-3">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Reassigned after prior offer SLA timeout</span>
            </div>
          )}

          {/* Description & Location */}
          <div className="space-y-2">
            <div className="text-[13px] text-[#7A7164] tabular-nums">
              {activeCase.id} • {activeCase.trackingCode}
            </div>
            <p className="text-[15px] font-semibold text-[#2B2620] leading-relaxed">
              {activeCase.translatedText}
            </p>
            <div className="text-[13px] text-[#2B2620] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>{activeCase.locationLabel || `${activeCase.lat}, ${activeCase.lon}`}</span>
            </div>
          </div>

          {/* Mini CARTO Positron Map */}
          <LiveMap
            items={[activeCase]}
            volunteers={currentVol ? [currentVol] : []}
            shelters={[]}
            heightClass="h-[180px]"
            selectedPin={{ lat: activeCase.lat, lon: activeCase.lon }}
          />

          {/* Details + Privacy-Scoped Phone Accordion */}
          <div className="border border-[#E7DFCF] rounded-xl bg-[#FAF6EE]">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="w-full min-h-[44px] px-3 flex items-center justify-between text-[15px] font-semibold text-[#2B2620]"
            >
              <span>Details &amp; reporter phone</span>
              {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showDetails && (
              <div className="p-3 pt-2 border-t border-[#E7DFCF] space-y-2 text-[13px]">
                <div className="flex items-center gap-2 text-[#2B2620]">
                  <Phone className="w-4 h-4 text-[#0F766E] shrink-0" />
                  {activeCase.status === 'OFFERED' ? (
                    <span className="text-[#7A7164]">
                      Hidden until you accept (privacy minimisation)
                    </span>
                  ) : (
                    <span className="font-semibold tabular-nums">
                      {activeCase.phone || 'Not provided'}
                    </span>
                  )}
                </div>
                {activeCase.originalText !== activeCase.translatedText && (
                  <div className="text-[#7A7164]">Original: {activeCase.originalText}</div>
                )}
                <div className="text-[#7A7164] tabular-nums">
                  {activeCase.lat.toFixed(5)}, {activeCase.lon.toFixed(5)}
                </div>
              </div>
            )}
          </div>

          {/* Desktop Giant Next-Step Button */}
          {nextStep && (
            <div className="hidden sm:block pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, nextStep.action)}
                className="w-full min-h-[56px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-[#FFFDF8] font-semibold text-[15px]"
              >
                {nextStep.label}
              </button>
            </div>
          )}

          {/* Secondary / Decline Links */}
          <div className="flex items-center justify-between pt-1">
            {activeCase.status === 'OFFERED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, 'DECLINE')}
                className="min-h-[44px] px-2 text-[13px] text-[#B42318] hover:underline font-semibold"
              >
                Decline offer
              </button>
            ) : activeCase.status === 'RESCUED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, 'RESOLVED')}
                className="min-h-[44px] px-2 text-[13px] text-[#0F766E] hover:text-[#115E59] underline font-semibold"
              >
                Skip transport &amp; mark resolved
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Primary Action Bar */}
      {activeCase && nextStep && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-[#FAF6EE] border-t border-[#E7DFCF] p-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => act(activeCase.id, nextStep.action)}
            className="w-full min-h-[52px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-[#FFFDF8] font-semibold text-[15px]"
          >
            {nextStep.label}
          </button>
        </div>
      )}
    </div>
  );
}
