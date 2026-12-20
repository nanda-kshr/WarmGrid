import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, Navigation, Phone, ShieldAlert } from 'lucide-react';
import { api } from '../api';
import type { RescueRecord, Volunteer } from '../types';
import { PriorityBadge } from './PriorityBadge';

const SLA_TOTAL_SECONDS = 120;

function CountdownRing({ expiresAt, nowMs }: { expiresAt?: string; nowMs: number }) {
  if (!expiresAt) return null;
  const rem = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const pct = Math.min(1, rem / SLA_TOTAL_SECONDS);
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct);

  return (
    <div className="flex items-center gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3">
      <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
        <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
          <circle cx="28" cy="28" r={r} fill="none" stroke="#1e293b" strokeWidth="4" />
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="4"
            strokeDasharray={c}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-sm font-mono font-bold text-white">{rem}s</span>
      </div>
      <div>
        <div className="text-sm font-semibold text-white">Respond before SLA expires</div>
        <div className="text-sm text-slate-400">Auto-reassigns to backup if ignored</div>
      </div>
    </div>
  );
}

const NEXT_STEP_MAP: Record<string, { action: string; label: string } | undefined> = {
  OFFERED: { action: 'ACCEPT', label: 'Accept Offer' },
  ASSIGNED: { action: 'EN_ROUTE', label: 'Mark En Route' },
  EN_ROUTE: { action: 'ON_SCENE', label: 'Mark On Scene' },
  ON_SCENE: { action: 'RESCUED', label: 'Mark Rescued' },
  RESCUED: { action: 'TRANSPORTING', label: 'Handed Over / Transporting' },
  TRANSPORTING: { action: 'HANDED_OVER', label: 'Mark Handed Over' },
  HANDED_OVER: { action: 'RESOLVED', label: 'Mark Resolved' },
};

export function VolunteerPage({ initialVolunteerId }: { initialVolunteerId?: string }) {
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
    return <div className="p-6 text-center text-sm text-slate-400">Loading volunteer view...</div>;
  }

  const nextStep = activeCase ? NEXT_STEP_MAP[activeCase.status] : undefined;

  return (
    <div className="max-w-lg mx-auto px-4 py-4 pb-24 sm:pb-6 space-y-4">
      {/* Compact Volunteer Switcher & Location row */}
      <div className="flex items-center gap-2">
        <select
          aria-label="Select volunteer"
          value={currentVol?.id || selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="min-w-0 flex-1 min-h-[44px] rounded-xl bg-slate-900 border border-slate-800 px-3 text-sm text-white truncate"
        >
          {volunteers.map((v) => (
            <option key={v.id} value={v.id}>
              {v.id} — {v.name} ({v.status})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || !currentVol}
          onClick={shareLocation}
          className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm font-semibold text-cyan-300 inline-flex items-center gap-1.5 shrink-0"
        >
          <Navigation className="w-4 h-4" />
          Share GPS
        </button>
      </div>

      {msg && (
        <div className="rounded-xl bg-slate-900 border border-cyan-500/50 p-3 text-sm text-cyan-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-slate-200">
          {err}
        </div>
      )}

      {!activeCase ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center space-y-2">
          <div className="text-base font-bold text-white">No active dispatch offers</div>
          <p className="text-sm text-slate-400">
            {currentVol ? `${currentVol.name} • Load ${currentVol.activeLoad}/${currentVol.maxLoad}` : 'Standby'} • Polling every 3s
          </p>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
          {/* Status Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <PriorityBadge band={activeCase.priorityBand} score={activeCase.priorityScore} />
            <span className="px-3 py-1 rounded-xl bg-cyan-950 border border-cyan-500/40 text-cyan-300 text-sm font-bold">
              {activeCase.status}
            </span>
          </div>

          {activeCase.status === 'OFFERED' && (
            <CountdownRing expiresAt={activeCase.currentAssignment?.expiresAt} nowMs={nowMs} />
          )}

          {activeCase.slaBreached && (
            <div className="flex items-center gap-2 text-sm text-cyan-200 bg-slate-950 border border-slate-700 rounded-xl p-3">
              <ShieldAlert className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Reassigned after prior offer SLA timeout</span>
            </div>
          )}

          {/* Core Summary */}
          <div className="space-y-2">
            <div className="text-sm font-mono text-slate-400">
              {activeCase.id} • {activeCase.trackingCode}
            </div>
            <p className="text-base font-semibold text-white leading-relaxed">
              {activeCase.translatedText}
            </p>
            <div className="text-sm text-slate-300 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{activeCase.locationLabel || `${activeCase.lat}, ${activeCase.lon}`}</span>
            </div>
          </div>

          {/* Details + Phone Accordion */}
          <div className="border border-slate-800 rounded-xl bg-slate-950">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="w-full min-h-[44px] px-3 flex items-center justify-between text-sm font-semibold text-slate-200"
            >
              <span>Details &amp; reporter phone</span>
              {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showDetails && (
              <div className="p-3 pt-2 border-t border-slate-800 space-y-2 text-sm">
                <div className="flex items-center gap-2 text-slate-200">
                  <Phone className="w-4 h-4 text-cyan-400 shrink-0" />
                  {activeCase.status === 'OFFERED' ? (
                    <span className="text-slate-400 italic">
                      Hidden until you accept (privacy minimisation)
                    </span>
                  ) : (
                    <span>{activeCase.phone || 'Not provided'}</span>
                  )}
                </div>
                {activeCase.originalText !== activeCase.translatedText && (
                  <div className="text-slate-400">Original: {activeCase.originalText}</div>
                )}
                <div className="text-slate-400 font-mono">
                  {activeCase.lat.toFixed(5)}, {activeCase.lon.toFixed(5)}
                </div>
              </div>
            )}
          </div>

          {/* ONE Giant Next-Step Button (desktop inline) */}
          {nextStep && (
            <div className="hidden sm:block space-y-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, nextStep.action)}
                className="w-full min-h-[56px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base"
              >
                {nextStep.label}
              </button>
            </div>
          )}

          {/* Secondary / Decline text links */}
          <div className="flex items-center justify-between pt-1">
            {activeCase.status === 'OFFERED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, 'DECLINE')}
                className="min-h-[44px] px-2 text-sm text-slate-400 hover:text-white underline"
              >
                Decline offer
              </button>
            ) : activeCase.status === 'RESCUED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act(activeCase.id, 'RESOLVED')}
                className="min-h-[44px] px-2 text-sm text-cyan-400 hover:text-cyan-300 underline"
              >
                Skip transport &amp; mark resolved
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>
      )}

      {/* Phone sticky bottom action bar */}
      {activeCase && nextStep && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-slate-950/95 backdrop-blur border-t border-slate-800 p-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => act(activeCase.id, nextStep.action)}
            className="w-full min-h-[52px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-base"
          >
            {nextStep.label}
          </button>
        </div>
      )}
    </div>
  );
}
