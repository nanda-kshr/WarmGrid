import { useEffect, useState } from "react";
import { Clock, MapPin, CheckCircle2, AlertTriangle, Truck } from "lucide-react";
import type { AppState, OpenPickup } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onClaimPickup: (pickup: OpenPickup, volunteerId: string) => Promise<{ ok: boolean; error?: string }>;
  onConfirmPickup: (assignmentId: string, volunteerId: string) => Promise<void>;
  onAcknowledgeReroute: (assignmentId: string, volunteerId: string) => Promise<void>;
  onDeliverOrJumpShelter: () => void;
}

function formatCountdown(iso: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function VolunteerScreen({
  state,
  busy,
  onClaimPickup,
  onConfirmPickup,
  onAcknowledgeReroute,
  onDeliverOrJumpShelter,
}: Props) {
  const volunteers = state.volunteers || [
    { volunteer_id: "Aarav", vehicle: "Bike" },
    { volunteer_id: "Priya", vehicle: "Hatchback" },
    { volunteer_id: "Kabir", vehicle: "Scooter" },
    { volunteer_id: "Meera", vehicle: "Van" },
  ];
  const [selectedVol, setSelectedVol] = useState(volunteers[0].volunteer_id);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const myAssignments = state.assignments.filter((a) => a.volunteer_id === selectedVol);
  const unackReroute = myAssignments.find((a) => a.status === "IN_TRANSIT" && a.reroute_ack === false);
  const activeReserved = myAssignments.find((a) => a.status === "RESERVED");
  const activeTransit = myAssignments.find((a) => a.status === "IN_TRANSIT");
  const latestExpired = !activeReserved && !activeTransit
    ? myAssignments.find((a) => a.status === "EXPIRED")
    : undefined;

  const openPickups = state.open_pickups || [];

  const handleClaim = async (p: OpenPickup) => {
    setClaimError(null);
    const res = await onClaimPickup(p, selectedVol);
    if (!res.ok) {
      setClaimError(res.error || `Someone else got these ${p.qty} blankets.`);
    }
  };

  return (
    <section className="phone-frame-wrap" aria-label="Volunteer Mobile View">
      <div className="phone-frame">
        <div className="phone-header">
          <div>
            <span className="badge badge-sim">Volunteer Mobile</span>
            <h2>My Shift</h2>
          </div>
          <label className="inline-select">
            <span className="muted">Volunteer</span>
            <select
              aria-label="Select Volunteer"
              value={selectedVol}
              onChange={(e) => {
                setSelectedVol(e.target.value);
                setClaimError(null);
              }}
            >
              {volunteers.map((v) => (
                <option key={v.volunteer_id} value={v.volunteer_id}>
                  {v.volunteer_id}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* State F: Reroute Received */}
        {unackReroute && (
          <div className="mobile-card tone-amber" aria-label="Reroute Alert">
            <div className="mobile-card-title">
              <AlertTriangle size={20} />
              <strong>Route Updated Mid-Trip</strong>
            </div>
            <p>{unackReroute.reroute_note || `Diverted ${unackReroute.qty} blankets to ${unackReroute.shelter_name}.`}</p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy}
              onClick={() => onAcknowledgeReroute(unackReroute.assignment_id, selectedVol)}
            >
              Acknowledge New Route
            </button>
          </div>
        )}

        {/* State D: Claim Failed */}
        {claimError && (
          <div className="mobile-card tone-red" role="alert">
            <strong>Claim Unavailable</strong>
            <p>Someone else got those blankets first ({claimError}). Pick another open job below.</p>
          </div>
        )}

        {/* State B: Claimed (Countdown + Collect) */}
        {activeReserved ? (
          <div className="mobile-card tone-amber" aria-label="Active Lease Pickup">
            <div className="countdown-box">
              <Clock size={22} />
              <span>Collect within <strong className="mono">{formatCountdown(activeReserved.lease_expires_at, nowMs)}</strong></span>
            </div>
            <h3>{activeReserved.qty} Thermal Blankets</h3>
            <p className="address-line">
              <MapPin size={15} /> {activeReserved.hub_address || activeReserved.hub_name || activeReserved.hub_id}
            </p>
            <p className="muted">Deliver to: <b>{activeReserved.shelter_name || activeReserved.shelter_id}</b></p>
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              disabled={busy}
              onClick={() => onConfirmPickup(activeReserved.assignment_id, selectedVol)}
            >
              I&apos;ve collected it
            </button>
          </div>
        ) : activeTransit ? (
          /* State C: In Transit */
          <div className="mobile-card tone-green" aria-label="In Transit Delivery">
            <div className="mobile-card-title">
              <Truck size={20} />
              <strong>In Transit · {activeTransit.qty} Blankets</strong>
            </div>
            <h3>{activeTransit.shelter_name || activeTransit.shelter_id}</h3>
            <div className="handoff-prompt">
              <span>At the shelter? Ask the shelter manager for the <strong>6-digit confirmation code</strong> on the Shelter screen to close custody.</span>
              <div className="mono code-chip">Ref: {activeTransit.assignment_id}</div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onDeliverOrJumpShelter}
            >
              Open Shelter Confirm Page →
            </button>
          </div>
        ) : (
          <>
            {/* State E: Lease Expired */}
            {latestExpired && (
              <div className="mobile-card tone-amber">
                <strong>Lease Expired</strong>
                <p>Your reservation ({latestExpired.assignment_id}) expired and stock returned to {latestExpired.hub_id}.</p>
              </div>
            )}

            {/* State A: Open Pickups */}
            <div className="mobile-list" aria-label="Open Pickups">
              <h3>Open Pickups ({openPickups.length})</h3>
              {openPickups.length === 0 ? (
                <div className="mobile-card">
                  <CheckCircle2 size={18} />
                  <p className="muted">No open pickup jobs queued. Generate &amp; Approve a plan on the Coordinator screen, or Reset Demo.</p>
                </div>
              ) : (
                openPickups.map((p) => (
                  <div key={p.pickup_id} className="mobile-card">
                    <div className="assign-top">
                      <span className={`pill pill-${p.urgency.toLowerCase()}`}>{p.urgency}</span>
                      <b>{p.qty} blankets</b>
                    </div>
                    <h3>{p.shelter_name}</h3>
                    <p className="muted">From: {p.hub_name}</p>
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      disabled={busy}
                      onClick={() => handleClaim(p)}
                    >
                      Claim Pickup ({p.qty})
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
