import { useEffect, useState } from "react";
import { RoleGuideBanner } from "../components/RoleGuideBanner";
import type { AppState, Language, OpenPickup, ScreenId } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onClaimPickup: (pickup: OpenPickup, volunteerId: string) => Promise<{ ok: boolean; error?: string }>;
  onConfirmPickup: (assignmentId: string, volunteerId: string) => Promise<void>;
  onAcknowledgeReroute: (assignmentId: string, volunteerId: string) => Promise<void>;
  onVerifyDelivery: (assignmentId: string, code: string, receivedQty: number) => Promise<{ disputedQty: number }>;
}

const COPY = {
  en: {
    title: "Field Dispatch",
    volLabel: "Volunteer",
    openTitle: "Open pickups",
    claim: "Claim",
    collectWithin: "Collect within",
    collectedBtn: "I've collected it",
    deliverBtn: "Deliver",
    askCode: "Ask the shelter for the 6-digit code",
    confirmCodeBtn: "Confirm delivery",
    claimFailedTitle: "Claim rejected",
    leaseExpiredTitle: "Reservation expired",
    leaseExpiredBody: "Your reservation expired and the stock was released.",
    ackBtn: "Acknowledge",
    offlineBar: "No signal. 1 action pending — queued locally, not marked done.",
    noJobs: "No open pickups right now.",
    rerouteTitle: "Route changed mid-trip",
  },
  hi: {
    title: "फील्ड डिस्पैच",
    volLabel: "स्वयंसेवक",
    openTitle: "उपलब्ध पिकअप",
    claim: "क्लेम करें",
    collectWithin: "समय सीमा",
    collectedBtn: "सामान ले लिया है",
    deliverBtn: "डिलीवर करें",
    askCode: "शेल्टर से 6-अंकीय कोड मांगें",
    confirmCodeBtn: "डिलीवरी पक्की करें",
    claimFailedTitle: "क्लेम अस्वीकृत",
    leaseExpiredTitle: "रिज़र्वेशन समाप्त",
    leaseExpiredBody: "आपकी समय सीमा समाप्त हो गई और स्टॉक वापस डिपो को मिल गया।",
    ackBtn: "स्वीकार करें",
    offlineBar: "नेटवर्क नहीं है। 1 कार्रवाई कतार में है (पूर्ण नहीं हुई)।",
    noJobs: "अभी कोई पिकअप उपलब्ध नहीं है।",
    rerouteTitle: "रास्ते में बदलाव",
  },
};

function formatCountdown(iso: string, nowMs: number): string {
  const diff = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function VolunteerScreen({
  state,
  busy,
  onNavigate,
  onClaimPickup,
  onConfirmPickup,
  onAcknowledgeReroute,
  onVerifyDelivery,
}: Props) {
  const volunteers = state.volunteers || [
    { volunteer_id: "Meera", vehicle: "Van" },
    { volunteer_id: "Aarav", vehicle: "Bike" },
    { volunteer_id: "Priya", vehicle: "Hatchback" },
    { volunteer_id: "Kabir", vehicle: "Scooter" },
  ];
  const [selectedVol, setSelectedVol] = useState(volunteers[0].volunteer_id);
  const [lang, setLang] = useState<Language>("en");
  const [offlineSim, setOfflineSim] = useState(false);
  const [claimFailedMsg, setClaimFailedMsg] = useState<string | null>(null);
  const [codeStepOpen, setCodeStepOpen] = useState(false);
  const [deliverQty, setDeliverQty] = useState<number>(20);
  const [codeInput, setCodeInput] = useState("");
  const [kitChecked, setKitChecked] = useState<Record<string, boolean>>({ wool: true, mats: true });
  const [ackExpiredId, setAckExpiredId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const t = COPY[lang];

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const myAssignments = state.assignments.filter((a) => a.volunteer_id === selectedVol);
  const unackReroute = myAssignments.find((a) => a.status === "IN_TRANSIT" && a.reroute_ack === false);
  const activeReserved = myAssignments.find((a) => a.status === "RESERVED");
  const activeTransit = myAssignments.find((a) => a.status === "IN_TRANSIT");
  const latestExpired =
    !activeReserved && !activeTransit
      ? myAssignments.find((a) => a.status === "EXPIRED" && a.assignment_id !== ackExpiredId)
      : undefined;

  useEffect(() => {
    if (activeTransit) setDeliverQty(activeTransit.qty);
  }, [activeTransit?.assignment_id, activeTransit?.qty]);

  const openPickups = state.open_pickups || [];

  const handleClaim = async (p: OpenPickup) => {
    setClaimFailedMsg(null);
    const res = await onClaimPickup(p, selectedVol);
    if (!res.ok) {
      setClaimFailedMsg(
        `Someone else got these ${p.qty} units. ${Math.max(0, openPickups.length - 1)} other pickups are open.`
      );
    }
  };

  const handleConfirmCode = async () => {
    if (!activeTransit) return;
    await onVerifyDelivery(activeTransit.assignment_id, codeInput, deliverQty);
    setCodeStepOpen(false);
    setCodeInput("");
  };

  return (
    <div className="ledger-page">
      <RoleGuideBanner
        stepLabel="STEP 2 OF 4"
        role="Volunteer Mobile View"
        who="Field Driver / Volunteer (Hindi or English)"
        why="Lock an open pickup exclusively for 15 minutes so nobody else wastes a trip for the same blankets."
        nextAction="1) Click Claim on a pickup · 2) Collect from depot before timer ends · 3) Deliver & enter the Shelter's 6-digit code."
        nextScreen={{ id: "shelter", label: "Next: Step 3 · Shelter" }}
        onNavigate={onNavigate}
      />

      <section className="field-phone-wrap" aria-label="Volunteer Mobile View">
        <div className="field-phone">
          <div className="step-pills" aria-label="Volunteer workflow steps">
            <span className={`step-pill ${!activeReserved && !activeTransit ? "step-pill-active" : ""}`}>1. Claim pickup</span>
            <span className={`step-pill ${activeReserved ? "step-pill-active" : ""}`}>2. Collect (15m lock)</span>
            <span className={`step-pill ${activeTransit ? "step-pill-active" : ""}`}>3. Deliver &amp; verify</span>
          </div>
        <div className="field-top">
          <div>
            <h2>{t.title}</h2>
            <span className="mono muted">{selectedVol}</span>
          </div>
          <div className="row-gap">
            <select
              aria-label="Select Volunteer"
              value={selectedVol}
              onChange={(e) => {
                setSelectedVol(e.target.value);
                setClaimFailedMsg(null);
                setCodeStepOpen(false);
              }}
            >
              {volunteers.map((v) => (
                <option key={v.volunteer_id} value={v.volunteer_id}>
                  {v.volunteer_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Toggle Language"
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
            >
              {lang === "en" ? "हिं" : "EN"}
            </button>
          </div>
        </div>

        <div className="row-gap" style={{ justifyContent: "space-between" }}>
          <span className="mono muted">Field mode · dark</span>
          <button type="button" className="link-action" onClick={() => setOfflineSim((o) => !o)}>
            {offlineSim ? "Restore signal" : "Simulate offline"}
          </button>
        </div>

        {offlineSim && (
          <div className="offline-bar mono" role="status">
            {t.offlineBar}
          </div>
        )}

        {/* State G: Reroute Received */}
        {unackReroute && (
          <div className="field-block" style={{ borderColor: "var(--status-amber)" }} aria-label="Reroute Received">
            <span className="chip chip-amber">{t.rerouteTitle}</span>
            <p className="mono" style={{ margin: 0 }}>
              {unackReroute.reroute_note || `${unackReroute.qty} units → ${unackReroute.shelter_name}`}
            </p>
            <button
              type="button"
              className="btn btn-ember btn-thumb"
              disabled={busy || offlineSim}
              onClick={() => onAcknowledgeReroute(unackReroute.assignment_id, selectedVol)}
            >
              {t.ackBtn}
            </button>
          </div>
        )}

        {/* State F: Lease Expired */}
        {latestExpired && (
          <div className="field-block" style={{ borderColor: "var(--status-amber)" }}>
            <span className="chip chip-amber">{t.leaseExpiredTitle}</span>
            <p style={{ margin: 0 }}>{t.leaseExpiredBody} ({latestExpired.assignment_id})</p>
            <button
              type="button"
              className="btn btn-thumb"
              onClick={() => setAckExpiredId(latestExpired.assignment_id)}
            >
              {t.ackBtn}
            </button>
          </div>
        )}

        {/* State E: Claim Failed */}
        {claimFailedMsg && (
          <div className="field-block" style={{ borderColor: "var(--status-red)" }} role="alert">
            <span className="chip chip-red">{t.claimFailedTitle}</span>
            <p style={{ margin: 0 }}>{claimFailedMsg}</p>
          </div>
        )}

        {/* State B: Claimed */}
        {activeReserved ? (
          <div className="field-block" aria-label="Claimed Lease Card">
            <span className="mono muted">{activeReserved.assignment_id} · {t.collectWithin}</span>
            <div className="huge-countdown mono">{formatCountdown(activeReserved.lease_expires_at, nowMs)}</div>
            <div className="mono">
              <b>{activeReserved.qty} units</b> · {activeReserved.kit_summary}
            </div>
            <div>Pickup: {activeReserved.hub_address || activeReserved.hub_name}</div>
            <div className="muted">Destination: {activeReserved.shelter_name}</div>
            <button
              type="button"
              className="btn btn-ember btn-thumb"
              disabled={busy || offlineSim}
              onClick={() => onConfirmPickup(activeReserved.assignment_id, selectedVol)}
            >
              {t.collectedBtn}
            </button>
          </div>
        ) : activeTransit ? (
          /* State C & D: In Transit + 6-digit Code Step */
          <div className="field-block" aria-label="In Transit Card">
            <div className="field-top">
              <span className="chip chip-green">IN TRANSIT · {activeTransit.assignment_id}</span>
              <span className="mono">{activeTransit.qty} units</span>
            </div>
            <h3>{activeTransit.shelter_name || activeTransit.shelter_id}</h3>
            <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={kitChecked.wool}
                onChange={(e) => setKitChecked((k) => ({ ...k, wool: e.target.checked }))}
              />
              <span className="mono">Wool 2 kg thermal blankets checked</span>
            </label>
            <label style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={kitChecked.mats}
                onChange={(e) => setKitChecked((k) => ({ ...k, mats: e.target.checked }))}
              />
              <span className="mono">Ground mats / tarpaulins checked</span>
            </label>

            {!codeStepOpen ? (
              <>
                <label className="mono">
                  Qty to hand over
                  <input
                    aria-label="Deliver Quantity"
                    type="number"
                    min={0}
                    max={activeTransit.qty}
                    value={deliverQty}
                    onChange={(e) => setDeliverQty(Math.min(activeTransit.qty, Math.max(0, Number(e.target.value))))}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-ember btn-thumb"
                  disabled={busy || offlineSim}
                  onClick={() => setCodeStepOpen(true)}
                >
                  {t.deliverBtn} ({deliverQty})
                </button>
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div className="mono text-amber">{t.askCode}</div>
                <input
                  aria-label="6-Digit Handoff Code"
                  className="mono"
                  style={{ fontSize: "1.4rem", textAlign: "center", letterSpacing: "0.25em" }}
                  maxLength={6}
                  placeholder="000000"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-ember btn-thumb"
                  disabled={busy || offlineSim || codeInput.trim().length !== 6}
                  onClick={handleConfirmCode}
                >
                  {t.confirmCodeBtn}
                </button>
              </div>
            )}
          </div>
        ) : (
          /* State A: Open Pickups */
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }} aria-label="Open Pickups">
            <div className="condensed muted">{t.openTitle} ({openPickups.length})</div>
            {openPickups.length === 0 ? (
              <div className="field-block muted">{t.noJobs}</div>
            ) : (
              openPickups.map((p) => (
                <div key={p.pickup_id} className="field-block">
                  <div className="field-top">
                    <span className={`chip ${p.urgency === "CRITICAL" ? "chip-red" : "chip-amber"}`}>{p.urgency}</span>
                    <span className="mono">{p.qty} units · {p.distance_km || "—"} km</span>
                  </div>
                  <strong>{p.shelter_name}</strong>
                  <div className="mono muted">{p.hub_name} · {p.kit_summary || `${p.qty} wool 2 kg + mats`}</div>
                  <button
                    type="button"
                    className="btn btn-ember btn-thumb"
                    disabled={busy || offlineSim}
                    onClick={() => handleClaim(p)}
                  >
                    {t.claim} ({p.qty})
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
      </section>
    </div>
  );
}
