import { useEffect, useState } from 'react';
import { Check, Clock, MapPin, Navigation, Phone, ShieldAlert, X } from 'lucide-react';
import { api } from '../api';
import type { RescueRecord, Volunteer } from '../types';
import { PriorityBadge } from './PriorityBadge';

export function VolunteerPage({ initialVolunteerId }: { initialVolunteerId?: string }) {
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [selectedId, setSelectedId] = useState(initialVolunteerId || 'VOL-02');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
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

  const act = async (caseId: string, action: string) => {
    if (!currentVol) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.volunteerAction(currentVol.id, { caseId, action });
      setMsg(`Action ${action} recorded`);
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
      setMsg(`Location updated (${label}): ${lat.toFixed(4)}, ${lon.toFixed(4)}`);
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

  const renderCountdown = (c: RescueRecord) => {
    const exp = c.currentAssignment?.expiresAt;
    if (!exp || c.status !== 'OFFERED') return null;
    const remSec = Math.max(0, Math.floor((new Date(exp).getTime() - nowMs) / 1000));
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950 border border-amber-500/60 text-amber-200 text-xs font-mono">
        <Clock className="w-3.5 h-3.5" />
        Offer expires in {remSec}s
      </span>
    );
  };

  if (loading && volunteers.length === 0) {
    return <div className="p-6 text-center text-slate-400">Loading volunteer console...</div>;
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-white">Volunteer Field App</h1>
            <p className="text-xs text-slate-400">Demo Role Switcher (no password required)</p>
          </div>
          <button
            type="button"
            disabled={busy || !currentVol}
            onClick={shareLocation}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/20 border border-cyan-500/50 text-cyan-200 text-xs font-semibold"
          >
            <Navigation className="w-3.5 h-3.5" />
            Share Location
          </button>
        </div>

        <select
          aria-label="Select volunteer"
          value={currentVol?.id || selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
        >
          {volunteers.map((v) => (
            <option key={v.id} value={v.id}>
              {v.id} — {v.name} [{v.skills.join(', ')}] ({v.status})
            </option>
          ))}
        </select>

        {currentVol && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="px-2 py-0.5 rounded bg-slate-800">{currentVol.status}</span>
            <span className="px-2 py-0.5 rounded bg-slate-800">
              Load: {currentVol.activeLoad}/{currentVol.maxLoad}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800">
              Fatigue: {(currentVol.fatigue * 100).toFixed(0)}%
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800">
              Reliability: {(currentVol.reliability * 100).toFixed(0)}%
            </span>
          </div>
        )}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/50 px-3.5 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-red-950/70 border border-red-500/50 px-3.5 py-2 text-xs text-red-200">
          {err}
        </div>
      )}

      {currentVol && (!currentVol.assignedCases || currentVol.assignedCases.length === 0) && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-200">No active dispatch offers right now</p>
          <p className="text-xs text-slate-400">
            Polling every 3s. Switch to a volunteer with an active offer or dispatch a case from the Coordinator Console.
          </p>
        </div>
      )}

      {currentVol?.assignedCases?.map((c) => (
        <div key={c.id} className="bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PriorityBadge band={c.priorityBand} score={c.priorityScore} />
            <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-200 text-xs font-bold">
              {c.status}
            </span>
          </div>

          {renderCountdown(c)}

          {c.slaBreached && (
            <div className="flex items-center gap-1.5 text-xs text-red-300 bg-red-950/70 border border-red-500/60 rounded-lg px-2.5 py-1.5">
              <ShieldAlert className="w-4 h-4" />
              Reassigned after prior offer SLA timeout
            </div>
          )}

          <div>
            <div className="text-xs font-mono text-slate-400">
              {c.id} • {c.trackingCode} • {c.category}
            </div>
            <p className="text-sm font-semibold text-white mt-1">{c.translatedText}</p>
            {c.originalText !== c.translatedText && (
              <p className="text-xs text-slate-400 mt-1">Original: {c.originalText}</p>
            )}
          </div>

          <div className="text-xs text-slate-300 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-cyan-400" />
            <span>
              {c.locationLabel || `${c.lat}, ${c.lon}`} ({c.lat.toFixed(4)}, {c.lon.toFixed(4)})
            </span>
          </div>

          <div className="text-xs text-slate-300 flex items-center gap-1.5">
            <Phone className="w-4 h-4 text-emerald-400" />
            {c.status === 'OFFERED' ? (
              <span className="text-slate-400 italic">
                Reporter phone hidden until you accept (privacy minimisation)
              </span>
            ) : (
              <span>Reporter phone: {c.phone || 'Not provided'}</span>
            )}
          </div>

          {c.status === 'OFFERED' && (
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => act(c.id, 'ACCEPT')}
                className="min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Accept
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => act(c.id, 'DECLINE')}
                className="min-h-[48px] rounded-xl bg-red-900/70 hover:bg-red-800 border border-red-500/60 text-red-100 font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <X className="w-4 h-4" />
                Decline
              </button>
            </div>
          )}

          {c.status === 'ASSIGNED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(c.id, 'EN_ROUTE')}
              className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
            >
              Mark En Route
            </button>
          )}
          {c.status === 'EN_ROUTE' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(c.id, 'ON_SCENE')}
              className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              Mark On Scene
            </button>
          )}
          {c.status === 'ON_SCENE' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(c.id, 'RESCUED')}
              className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
            >
              Mark Rescued
            </button>
          )}
          {c.status === 'RESCUED' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => act(c.id, 'TRANSPORTING')}
                className="min-h-[48px] rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs"
              >
                Transporting to Shelter
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => act(c.id, 'RESOLVED')}
                className="min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
              >
                Mark Resolved
              </button>
            </div>
          )}
          {c.status === 'TRANSPORTING' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(c.id, 'HANDED_OVER')}
              className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
            >
              Handed Over at Shelter
            </button>
          )}
          {c.status === 'HANDED_OVER' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act(c.id, 'RESOLVED')}
              className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
            >
              Mark Resolved
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
