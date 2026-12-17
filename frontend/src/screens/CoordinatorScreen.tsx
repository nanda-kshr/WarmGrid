import { useState } from "react";
import { ChevronDown, ChevronUp, MessageSquare, Sliders, Terminal } from "lucide-react";
import { KitDrawer } from "../components/KitDrawer";
import { RoleGuideBanner } from "../components/RoleGuideBanner";
import type { AllocationStep, AppState, FieldTriageProposal, KitComparison, ScreenId, UrgencyTier } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onGeneratePlan: () => Promise<AllocationStep[]>;
  onApprovePlan: (allocations: AllocationStep[]) => Promise<void>;
  onApproveReroute: (assignmentId: string, keepQty: number, targetShelterId: string) => Promise<void>;
  onOverride: (payload: {
    hub_id: string;
    shelter_id: string;
    qty: number;
    reason: string;
    volunteer_id: string;
  }) => Promise<void>;
  onBuildKit: (payload: { target_warmth: number; min_temp_c: number; exposure: string }) => Promise<KitComparison>;
  onParseFieldNote: (message: string) => Promise<FieldTriageProposal>;
  onApplyDemandUpdate: (payload: {
    shelter_id: string;
    new_demand_total: number;
    urgency: UrgencyTier;
    cold_exposure: boolean;
  }) => Promise<void>;
}

export function CoordinatorScreen({
  state,
  busy,
  onNavigate,
  onGeneratePlan,
  onApprovePlan,
  onApproveReroute,
  onOverride,
  onBuildKit,
  onParseFieldNote,
  onApplyDemandUpdate,
}: Props) {
  const [selectedSiteId, setSelectedSiteId] = useState(state.shelters[0]?.shelter_id || "SH-SARAI");
  const [proposedPlan, setProposedPlan] = useState<AllocationStep[] | null>(null);
  const [dismissedReroutes, setDismissedReroutes] = useState<string[]>([]);
  const [kitTargetIndex, setKitTargetIndex] = useState<number | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [triageOpen, setTriageOpen] = useState(false);
  const [tapeOpen, setTapeOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideQty, setOverrideQty] = useState(20);
  const [overrideHub, setOverrideHub] = useState(state.hubs[0]?.hub_id || "DEPOT-KB");
  const [fieldMsg, setFieldMsg] = useState("Sarai Pipal Thala mein barish se 15 bheeg gaye, 20 aur aaye");
  const [triageProposal, setTriageProposal] = useState<FieldTriageProposal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedSite = state.shelters.find((s) => s.shelter_id === selectedSiteId) || state.shelters[0];
  const activeReroutes = state.reroute_suggestions.filter((r) => !dismissedReroutes.includes(r.assignment_id));
  const minTempC = Number(state.weather?.min_temp_c ?? 6.4);

  const handleGenerate = async () => {
    setNotice(null);
    const plan = await onGeneratePlan();
    setProposedPlan(plan);
  };

  const handleApprovePlan = async () => {
    if (!proposedPlan || proposedPlan.length === 0) return;
    await onApprovePlan(proposedPlan);
    setNotice(`Approved ${proposedPlan.length} deliveries — volunteers can now claim them on Step 2.`);
    setProposedPlan(null);
  };

  const handleCommitOverride = async () => {
    if (!selectedSite) return;
    await onOverride({
      hub_id: overrideHub,
      shelter_id: selectedSite.shelter_id,
      qty: overrideQty,
      reason: overrideReason,
      volunteer_id: state.volunteers?.[0]?.volunteer_id || "Meera",
    });
    setNotice(`Override committed: ${overrideQty} units from ${overrideHub} → ${selectedSite.name}`);
    setOverrideOpen(false);
    setOverrideReason("");
  };

  const kitStep = kitTargetIndex !== null && proposedPlan ? proposedPlan[kitTargetIndex] : null;
  const kitSite = kitStep ? state.shelters.find((s) => s.shelter_id === kitStep.shelter_id) || selectedSite : null;

  return (
    <div className="ledger-page" aria-label="Coordinator Console">
      <RoleGuideBanner
        stepLabel="STEP 1 OF 4"
        role="Coordinator Console"
        who="NGO Control Room Dispatcher"
        why="Decide where limited blankets go tonight based on shelter urgency, wait time, and cold weather—not just closest distance."
        nextAction="1) Pick a shelter on the left to inspect why it ranks high · 2) Click Generate plan · 3) Click Approve plan, then switch to Step 2 (Volunteer)."
        nextScreen={{ id: "volunteer", label: "Next: Step 2 · Volunteer" }}
        onNavigate={onNavigate}
      />

      {/* Header strip */}
      <div className="coord-header-strip mono">
        <div>
          <b>Delhi Night Shift</b> · {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · Weather:{" "}
          <b>{state.weather?.alert || "Cold Day Alert"}</b> ({state.weather?.min_temp_c ?? "6.4"} °C · {state.weather?.mode || "REPLAY"})
        </div>
        <button type="button" className="link-action" onClick={() => onNavigate("zones")}>
          Inspect Weather &amp; Map →
        </button>
      </div>

      {/* Plain-English Depot strip */}
      <div className="depot-line-strip mono" aria-label="Depot Strip">
        {state.hubs.map((h) => (
          <span key={h.hub_id}>
            <b>{h.name}:</b> {h.available} free · {h.reserved} reserved · {h.in_transit} in transit · {h.delivered} delivered
          </span>
        ))}
      </div>

      {/* Reroute sticky banner */}
      {activeReroutes.map((sug) => (
        <div key={sug.assignment_id} className="reroute-sticky" role="region" aria-label="Reroute Banner">
          <span className="mono">
            <b>Mid-route demand drop ({sug.assignment_id}):</b> {sug.from_shelter_id} needs less now. Split delivery:{" "}
            <b>{sug.keep_qty}</b> there + <b>{sug.reroute_qty}</b> diverted to <b>{sug.to_shelter_name}</b>.
          </span>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-ember btn-sm"
              disabled={busy}
              onClick={() => onApproveReroute(sug.assignment_id, sug.keep_qty, sug.to_shelter_id)}
            >
              Approve Split
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => setDismissedReroutes((p) => [...p, sug.assignment_id])}
            >
              Dismiss
            </button>
          </div>
        </div>
      ))}

      {notice && (
        <div className="ledger-panel mono text-green" style={{ marginBottom: "10px" }} role="status">
          {notice}
        </div>
      )}

      {/* 3-Column Clear Guided Layout */}
      <div className="coord-asymmetric">
        {/* Left: Step 1 Ranked Shelters */}
        <section className="ledger-panel" aria-label="Sites Ranked Table">
          <div className="panel-title-row">
            <div>
              <h2>1. Shelters Ranked</h2>
              <div className="muted">Click any row to inspect why it is prioritized</div>
            </div>
            <span className="mono muted">{state.shelters.length} sites</span>
          </div>
          <table className="ledger-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Shelter</th>
                <th>Type</th>
                <th>Need</th>
                <th>Covered</th>
                <th>Confirmed</th>
              </tr>
            </thead>
            <tbody>
              {state.shelters.map((s, idx) => {
                const cov = Number(s.demand_reserved) + Number(s.demand_delivered);
                const cooling = Number(s.cooldown_hours || 0) > 0;
                const isSel = s.shelter_id === selectedSite?.shelter_id;
                return (
                  <tr
                    key={s.shelter_id}
                    className={isSel ? "row-selected" : ""}
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedSiteId(s.shelter_id)}
                  >
                    <td className="mono">{idx + 1}</td>
                    <td>
                      <b>{s.name}</b>
                      {cooling && (
                        <div className="mono text-amber" style={{ fontSize: "0.72rem" }}>
                          cooling {s.cooldown_hours}h
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="chip chip-neutral">{s.node_type || "Shelter"}</span>
                    </td>
                    <td className="mono">{s.demand_total}</td>
                    <td className="mono">{cov}</td>
                    <td className="mono">
                      {s.last_confirmed_minutes_ago ?? 0}m{" "}
                      {s.is_stale && <span className="chip chip-amber">Confirm?</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Center: Step 2 Tonight's Dispatch Plan */}
        <section className="ledger-panel" aria-label="Tonight's Plan">
          <div className="panel-title-row">
            <div>
              <h2>2. Tonight&apos;s Dispatch Plan</h2>
              <div className="muted">Builds fair routes for critical shelters, then sends them to Volunteers</div>
            </div>
            <div className="row-gap">
              {!proposedPlan ? (
                <button type="button" className="btn btn-ember" disabled={busy} onClick={handleGenerate}>
                  Generate plan
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-ember" disabled={busy} onClick={handleApprovePlan}>
                    Approve plan
                  </button>
                  <button type="button" className="btn" onClick={() => setProposedPlan(null)}>
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          <table className="ledger-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Route (Depot → Shelter)</th>
                <th>Units</th>
                <th>Warmth Kit</th>
                <th>Volunteer</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(proposedPlan || []).map((step, i) => (
                <tr key={`prop-${step.hub_id}-${step.shelter_id}`}>
                  <td className="mono">PLAN-{i + 1}</td>
                  <td>
                    {step.hub_name} → <b>{step.shelter_name}</b>
                  </td>
                  <td className="mono">{step.qty}</td>
                  <td className="mono">
                    {step.kit_summary || `${step.qty} wool 2 kg + ground mats`}{" "}
                    <button type="button" className="link-action" onClick={() => setKitTargetIndex(i)}>
                      Edit kit
                    </button>
                  </td>
                  <td>Queue</td>
                  <td>
                    <span className="chip chip-amber">Proposed</span>
                  </td>
                </tr>
              ))}
              {state.assignments.slice(0, 8).map((a) => (
                <tr key={a.assignment_id}>
                  <td className="mono">{a.assignment_id}</td>
                  <td>
                    {a.hub_name || a.hub_id} → <b>{a.shelter_name || a.shelter_id}</b>
                  </td>
                  <td className="mono">{a.qty}</td>
                  <td className="mono">{a.kit_summary || `${a.qty} wool 2 kg + mats`}</td>
                  <td>{a.volunteer_id}</td>
                  <td>
                    <span
                      className={`chip ${
                        a.status === "DELIVERED" || a.status === "RECONCILED"
                          ? "chip-green"
                          : a.status === "PARTIAL_DISPUTED" || a.status === "EXPIRED"
                          ? "chip-red"
                          : "chip-amber"
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                </tr>
              ))}
              {!proposedPlan && state.assignments.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    Click <b>Generate plan</b> above to calculate tonight&apos;s highest-priority deliveries.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Progressive Disclosure Pills for Secondary Tools */}
          <div className="disclosure-bar" aria-label="Coordinator Extra Tools">
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={triageOpen}
              onClick={() => setTriageOpen((v) => !v)}
            >
              <MessageSquare size={12} strokeWidth={1.8} />
              <span>Hinglish / Hindi Field Radio</span>
              {triageOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={tapeOpen}
              onClick={() => setTapeOpen((v) => !v)}
            >
              <Terminal size={12} strokeWidth={1.8} />
              <span>Live System Log ({state.audit.length})</span>
              {tapeOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>

          {triageOpen && (
            <div
              style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--border-color)" }}
              aria-label="Field Note Triage"
            >
              <div className="panel-title-row" style={{ marginBottom: "6px" }}>
                <h3>Hinglish / Hindi Field Triage</h3>
                <span className="mono muted">Turns messy radio texts into shelter updates</span>
              </div>
              <div className="row-gap">
                <input
                  aria-label="Field Radio Message"
                  style={{ flex: 1 }}
                  type="text"
                  value={fieldMsg}
                  onChange={(e) => setFieldMsg(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    const prop = await onParseFieldNote(fieldMsg);
                    setTriageProposal(prop);
                  }}
                >
                  Parse note
                </button>
              </div>
              {triageProposal && (
                <div className="row-gap mono" style={{ marginTop: "8px", justifyContent: "space-between", fontSize: "0.78rem" }}>
                  <span>
                    {triageProposal.intent}: <b>{triageProposal.shelter_name}</b> {triageProposal.current_demand_total} →{" "}
                    <b>{triageProposal.proposed_demand_total}</b> ({triageProposal.proposed_urgency}
                    {triageProposal.wet_bedding_detected ? ", wet bedding" : ""})
                  </span>
                  <button
                    type="button"
                    className="btn btn-ember btn-sm"
                    disabled={busy}
                    onClick={async () => {
                      await onApplyDemandUpdate({
                        shelter_id: triageProposal.shelter_id,
                        new_demand_total: triageProposal.proposed_demand_total,
                        urgency: triageProposal.proposed_urgency,
                        cold_exposure: triageProposal.proposed_cold_exposure,
                      });
                      setNotice(`Applied triage update to ${triageProposal.shelter_name}: ${triageProposal.proposed_demand_total} units.`);
                      setTriageProposal(null);
                    }}
                  >
                    Apply update
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Step 3 Why Panel */}
        <section className="ledger-panel" aria-label="Why Panel">
          <div className="panel-title-row">
            <div>
              <h2>3. Why {selectedSite?.name}</h2>
              <div className="muted">Score breakdown &amp; surge forecast</div>
            </div>
            <button type="button" className="btn btn-sm" aria-expanded={overrideOpen} onClick={() => setOverrideOpen((v) => !v)}>
              <Sliders size={12} /> Manual override
            </button>
          </div>

          {selectedSite && (
            <div>
              <div className="mono" style={{ marginBottom: "10px", fontSize: "0.82rem" }}>
                Priority score: <b>{selectedSite.priority_score ?? "-"}/100</b> · Zone multiplier:{" "}
                <b>{selectedSite.zone_factor ?? "1.0"}×</b>
              </div>

              {[
                { label: "Urgency", val: selectedSite.score_breakdown?.urgency_points ?? 0, max: 45 },
                { label: "Unmet share", val: selectedSite.score_breakdown?.unmet_share_points ?? 0, max: 25 },
                { label: "Waiting time", val: selectedSite.score_breakdown?.wait_time_points ?? 0, max: 15 },
                { label: "Cold exposure", val: selectedSite.score_breakdown?.cold_exposure_points ?? 0, max: 15 },
              ].map((m) => (
                <div key={m.label} className="why-meter">
                  <div className="why-meter-head mono">
                    <span>{m.label}</span>
                    <span>{m.val}/{m.max}</span>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill" style={{ width: `${Math.round((m.val / m.max) * 100)}%` }} />
                  </div>
                </div>
              ))}

              <h3 style={{ marginTop: "12px" }}>ML Surge Forecast (Weather &amp; Staleness)</h3>
              {selectedSite.ml_forecast && (
                <div className="mono" style={{ fontSize: "0.78rem", border: "1px solid var(--border-color)", padding: "8px", borderRadius: "3px" }}>
                  <div>
                    Predicted surge: <b>+{selectedSite.ml_forecast.predicted_surge_units} units</b> (±
                    {selectedSite.ml_forecast.uncertainty_plus_minus}) →{" "}
                    <b>{selectedSite.ml_forecast.predicted_total_need} total</b>
                  </div>
                  <div className="muted">
                    Cold: +{selectedSite.ml_forecast.feature_contributions.cold_temp} · Staleness: +
                    {selectedSite.ml_forecast.feature_contributions.staleness_drift} · Rail/Air: +
                    {(
                      selectedSite.ml_forecast.feature_contributions.rail_corridor +
                      selectedSite.ml_forecast.feature_contributions.open_air_exposure
                    ).toFixed(1)}
                  </div>
                  {selectedSite.ml_forecast.predicted_surge_units > 0 && (
                    <button
                      type="button"
                      className="link-action"
                      style={{ marginTop: "4px" }}
                      disabled={busy}
                      onClick={() =>
                        onApplyDemandUpdate({
                          shelter_id: selectedSite.shelter_id,
                          new_demand_total: selectedSite.ml_forecast!.predicted_total_need,
                          urgency: selectedSite.urgency,
                          cold_exposure: Boolean(selectedSite.cold_exposure),
                        })
                      }
                    >
                      Apply ML surge buffer ({selectedSite.ml_forecast.predicted_total_need} units)
                    </button>
                  )}
                </div>
              )}

              <h3 style={{ marginTop: "12px" }}>Nearest Depots Considered</h3>
              <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", fontSize: "0.8rem" }}>
                {(selectedSite.nearest_hubs || []).map((nh) => (
                  <li key={nh.hub_id} className="mono" style={{ padding: "3px 0", borderBottom: "1px solid var(--border-color)" }}>
                    {nh.hub_name}: {nh.distance_km} km ({nh.available} free)
                  </li>
                ))}
              </ul>

              {overrideOpen && (
                <div style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div className="muted">Dispatch directly (requires a written audit reason):</div>
                  <select aria-label="Override Depot" value={overrideHub} onChange={(e) => setOverrideHub(e.target.value)}>
                    {state.hubs.map((h) => (
                      <option key={h.hub_id} value={h.hub_id}>{h.name} ({h.available})</option>
                    ))}
                  </select>
                  <input
                    aria-label="Override Quantity"
                    type="number"
                    min={1}
                    max={80}
                    value={overrideQty}
                    onChange={(e) => setOverrideQty(Math.max(1, Number(e.target.value)))}
                  />
                  <input
                    aria-label="Override Reason"
                    type="text"
                    placeholder="Reason required (e.g. cold wave request)..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-ember btn-sm"
                    disabled={busy || overrideReason.trim().length < 3}
                    onClick={handleCommitOverride}
                  >
                    Commit override
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Expandable Live Event Tape */}
      {tapeOpen && (
        <div className="event-tape mono" aria-label="Event Tape">
          {state.audit.slice(0, 14).map((ev, idx) => {
            const rejected = ev.result === "REJECTED" || ev.event_type === "CLAIM_REJECTED";
            return (
              <div key={ev.event_id || idx} className={`tape-line ${rejected ? "tape-line-rejected" : ""}`}>
                <span>{new Date(ev.created_at).toLocaleTimeString()}</span>
                <span>{ev.event_type.toLowerCase()}</span>
                <span>{rejected ? "rejected" : "ok"}</span>
                <span>{ev.assignment_id || ev.txn_id || "-"}</span>
                <span>{ev.actor}</span>
                <span>{ev.qty} units</span>
              </div>
            );
          })}
        </div>
      )}

      {kitStep && kitSite && (
        <KitDrawer
          site={kitSite}
          minTempC={minTempC}
          initialQty={kitStep.qty}
          onBuildKit={onBuildKit}
          onAccept={(kitLabel) => {
            setProposedPlan((prev) =>
              prev
                ? prev.map((row, idx) => (idx === kitTargetIndex ? { ...row, kit_summary: kitLabel } : row))
                : prev
            );
            setKitTargetIndex(null);
          }}
          onClose={() => setKitTargetIndex(null)}
        />
      )}
    </div>
  );
}
