import { useState } from "react";
import { AlertTriangle, CheckCircle2, Play, ShieldAlert } from "lucide-react";
import { DelhiMap } from "../components/DelhiMap";
import type { AllocationStep, AppState } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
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
}

export function CoordinatorScreen({
  state,
  busy,
  onGeneratePlan,
  onApprovePlan,
  onApproveReroute,
  onOverride,
}: Props) {
  const [selectedShelterId, setSelectedShelterId] = useState(
    () => state.shelters[0]?.shelter_id || "SH-BAWANA"
  );
  const [proposedPlan, setProposedPlan] = useState<AllocationStep[] | null>(null);
  const [dismissedReroutes, setDismissedReroutes] = useState<string[]>([]);

  // Manual override modal/inline state
  const [overrideTarget, setOverrideTarget] = useState<{ hub_id: string; shelter_id: string; qty: number } | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideStatus, setOverrideStatus] = useState<string | null>(null);

  const selectedShelter =
    state.shelters.find((s) => s.shelter_id === selectedShelterId) || state.shelters[0];

  const activeReroutes = state.reroute_suggestions.filter(
    (r) => !dismissedReroutes.includes(r.assignment_id)
  );

  const handleGenerate = async () => {
    setOverrideStatus(null);
    const plan = await onGeneratePlan();
    setProposedPlan(plan);
  };

  const handleApprovePlan = async () => {
    if (!proposedPlan || proposedPlan.length === 0) return;
    await onApprovePlan(proposedPlan);
    setOverrideStatus(`Approved ${proposedPlan.length} dispatch tasks for Volunteers.`);
    setProposedPlan(null);
  };

  const handleSubmitOverride = async () => {
    if (!overrideTarget) return;
    await onOverride({
      ...overrideTarget,
      volunteer_id: state.volunteers?.[0]?.volunteer_id || "Aarav",
      reason: overrideReason,
    });
    setOverrideStatus(`Override committed for ${overrideTarget.shelter_id}: "${overrideReason}"`);
    setOverrideTarget(null);
    setOverrideReason("");
  };

  return (
    <div className="coord-wrap" aria-label="Coordinator Console">
      {/* Top Depot Cards */}
      <section className="depot-cards" aria-label="Collection Depots">
        {state.hubs.map((h) => (
          <div key={h.hub_id} className="panel depot-card">
            <div className="assign-top">
              <strong>{h.name}</strong>
              <span className="mono muted">{h.hub_id}</span>
            </div>
            <div className="depot-metrics">
              <span>Avail: <b className="text-green">{h.available}</b></span>
              <span>Res: <b className="text-amber">{h.reserved}</b></span>
              <span>Transit: <b>{h.in_transit}</b></span>
              <span>Deliv: <b>{h.delivered}</b></span>
            </div>
          </div>
        ))}
      </section>

      {/* Reroute Banner */}
      {activeReroutes.map((sug) => (
        <div key={sug.assignment_id} className="panel panel-alert reroute-banner" role="region" aria-label="Reroute Banner">
          <div>
            <strong>Mid-Route Reroute Suggested ({sug.assignment_id})</strong>
            <p>
              Shelter <b>{sug.from_shelter_id}</b> demand dropped. Suggest: keep <b>{sug.keep_qty}</b> at{" "}
              {sug.from_shelter_id}, divert <b>{sug.reroute_qty}</b> to <b>{sug.to_shelter_name}</b> ({sug.to_shelter_urgency}).
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => onApproveReroute(sug.assignment_id, sug.keep_qty, sug.to_shelter_id)}
            >
              Approve
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setDismissedReroutes((prev) => [...prev, sug.assignment_id])}
            >
              Reject
            </button>
          </div>
        </div>
      ))}

      {overrideStatus && (
        <div className="result-card tone-green" role="status">
          <CheckCircle2 size={16} /> <span>{overrideStatus}</span>
        </div>
      )}

      {/* 3-Column Console */}
      <div className="coord-grid">
        {/* Left: Priority-sorted Shelter List */}
        <section className="panel" aria-label="Priority Shelter List">
          <div className="panel-header">
            <h2>Shelters by Priority</h2>
            <span className="muted">Click for &quot;Why&quot;</span>
          </div>
          <div className="shelter-list">
            {state.shelters.map((s) => {
              const active = s.shelter_id === selectedShelter?.shelter_id;
              return (
                <button
                  key={s.shelter_id}
                  type="button"
                  className={`shelter-row ${active ? "shelter-row-active" : ""}`}
                  onClick={() => setSelectedShelterId(s.shelter_id)}
                >
                  <div className="assign-top">
                    <strong>{s.name}</strong>
                    <span className={`pill pill-${s.urgency.toLowerCase()}`}>{s.urgency}</span>
                  </div>
                  <div className="shelter-row-meta">
                    <span>Score: <b>{s.priority_score ?? "-"}</b></span>
                    <span>Need: <b>{s.demand_total}</b></span>
                    <span>Res: {s.demand_reserved}</span>
                    <span>Deliv: {s.demand_delivered}</span>
                  </div>
                  <div className="shelter-row-foot">
                    <span className="muted">
                      Last confirmed {s.last_confirmed_minutes_ago ?? 0} min ago
                    </span>
                    {s.is_stale && (
                      <span className="pill pill-amber">
                        <AlertTriangle size={11} /> Confirm needed
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Center: Map + Generate/Approve Plan */}
        <section className="coord-center">
          <DelhiMap hubs={state.hubs} shelters={state.shelters} assignments={state.assignments} />

          <div className="panel">
            <div className="panel-header">
              <h2>Min-Cost-Flow Allocation Planner</h2>
              <div className="btn-row">
                <button type="button" className="btn btn-primary" onClick={handleGenerate} disabled={busy}>
                  <Play size={14} /> Generate plan
                </button>
                {proposedPlan && proposedPlan.length > 0 && (
                  <button type="button" className="btn btn-secondary" onClick={handleApprovePlan} disabled={busy}>
                    Approve plan ({proposedPlan.length})
                  </button>
                )}
              </div>
            </div>

            {!proposedPlan ? (
              <p className="muted">
                Click <b>Generate plan</b> to compute the urgency-weighted Min-Cost-Flow split across depots.
              </p>
            ) : proposedPlan.length === 0 ? (
              <p className="muted">No remaining hub stock or unmet demand to allocate.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Depot</th>
                    <th>Shelter</th>
                    <th>Qty</th>
                    <th>Dist</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {proposedPlan.map((step) => (
                    <tr key={`${step.hub_id}-${step.shelter_id}`}>
                      <td>{step.hub_id}</td>
                      <td>{step.shelter_name}</td>
                      <td><b>{step.qty}</b></td>
                      <td>{step.distance_km} km</td>
                      <td>
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() =>
                            setOverrideTarget({ hub_id: step.hub_id, shelter_id: step.shelter_id, qty: step.qty })
                          }
                        >
                          Override
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {overrideTarget && (
              <div className="override-box">
                <div className="mobile-card-title">
                  <ShieldAlert size={16} />
                  <strong>Manual Override ({overrideTarget.hub_id} → {overrideTarget.shelter_id})</strong>
                </div>
                <input
                  aria-label="Override Reason"
                  type="text"
                  placeholder="Required reason (e.g. Emergency cold-wave call from volunteer)..."
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                />
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-warn"
                    disabled={busy || overrideReason.trim().length < 3}
                    onClick={handleSubmitOverride}
                  >
                    Commit Override
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setOverrideTarget(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Why Panel */}
        <section className="panel" aria-label="Priority Why Breakdown">
          <div className="panel-header">
            <h2>Why This Priority?</h2>
            <span className="mono badge badge-aws">{selectedShelter?.shelter_id}</span>
          </div>
          {selectedShelter ? (
            <div className="why-panel">
              <h3>{selectedShelter.name}</h3>
              <p className="muted">{selectedShelter.zone} · Total Priority Score: <b>{selectedShelter.priority_score ?? "-"}/100</b></p>

              <div className="why-bars">
                <div><span>Urgency tier ({selectedShelter.urgency})</span><b>{selectedShelter.score_breakdown?.urgency_points ?? 0} pts</b></div>
                <div><span>Unmet share ({selectedShelter.demand_unmet}/{selectedShelter.demand_total})</span><b>{selectedShelter.score_breakdown?.unmet_share_points ?? 0} pts</b></div>
                <div><span>Wait since confirmation</span><b>{selectedShelter.score_breakdown?.wait_time_points ?? 0} pts</b></div>
                <div><span>Open-air cold exposure</span><b>{selectedShelter.score_breakdown?.cold_exposure_points ?? 0} pts</b></div>
              </div>

              <h4>Depots Considered</h4>
              <ul className="alt-list">
                {(selectedShelter.nearest_hubs || []).map((nh) => (
                  <li key={nh.hub_id}>
                    <span>{nh.hub_name}</span>
                    <span className="mono">{nh.distance_km} km · Avail: {nh.available}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted">Select a shelter row to inspect its priority score breakdown.</p>
          )}
        </section>
      </div>
    </div>
  );
}
