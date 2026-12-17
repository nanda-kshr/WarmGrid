import { useState } from "react";
import { KitDrawer } from "../components/KitDrawer";
import type { AllocationStep, AppState, KitComparison } from "../types";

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
  onBuildKit: (payload: { target_warmth: number; min_temp_c: number; exposure: string }) => Promise<KitComparison>;
}

export function CoordinatorScreen({
  state,
  busy,
  onGeneratePlan,
  onApprovePlan,
  onApproveReroute,
  onOverride,
  onBuildKit,
}: Props) {
  const [selectedSiteId, setSelectedSiteId] = useState(state.shelters[0]?.shelter_id || "SH-SARAI");
  const [proposedPlan, setProposedPlan] = useState<AllocationStep[] | null>(null);
  const [dismissedReroutes, setDismissedReroutes] = useState<string[]>([]);
  const [kitTargetIndex, setKitTargetIndex] = useState<number | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideQty, setOverrideQty] = useState(20);
  const [overrideHub, setOverrideHub] = useState(state.hubs[0]?.hub_id || "DEPOT-KB");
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
    setNotice(`Approved ${proposedPlan.length} deliveries to volunteer queue.`);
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
      {/* Header strip */}
      <div className="coord-header-strip mono">
        <div>
          <b>WarmGrid Ledger</b> · {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · Weather:{" "}
          <b>{state.weather?.alert || "Cold Day Alert"}</b> ({state.weather?.mode || "REPLAY"})
        </div>
        <span className={`chip ${state.invariant.ok ? "chip-green" : "chip-red"}`}>
          Invariant ● {state.invariant.ok ? "OK" : "FAIL"}
        </span>
      </div>

      {/* Depot strip — thin row of text, not cards */}
      <div className="depot-line-strip mono" aria-label="Depot Strip">
        {state.hubs.map((h) => (
          <span key={h.hub_id}>
            <b>{h.name}</b> · avail {h.available} · res {h.reserved} · in transit {h.in_transit} · deliv {h.delivered}
          </span>
        ))}
      </div>

      {/* Reroute sticky banner */}
      {activeReroutes.map((sug) => (
        <div key={sug.assignment_id} className="reroute-sticky" role="region" aria-label="Reroute Banner">
          <span className="mono">
            <b>{sug.assignment_id}</b>: Need at {sug.from_shelter_id} dropped. Suggest {sug.keep_qty} there,{" "}
            {sug.reroute_qty} to <b>{sug.to_shelter_name}</b>.
          </span>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-ember btn-sm"
              disabled={busy}
              onClick={() => onApproveReroute(sug.assignment_id, sug.keep_qty, sug.to_shelter_id)}
            >
              Approve
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => setDismissedReroutes((p) => [...p, sug.assignment_id])}
            >
              Reject
            </button>
          </div>
        </div>
      ))}

      {notice && (
        <div className="ledger-panel mono text-green" style={{ marginBottom: "10px" }} role="status">
          {notice}
        </div>
      )}

      {/* 3-Column Asymmetric Grid */}
      <div className="coord-asymmetric">
        {/* Left: Ranked Sites Table */}
        <section className="ledger-panel" aria-label="Sites Ranked Table">
          <div className="panel-title-row">
            <h2>Sites (Ranked)</h2>
            <span className="mono muted">{state.shelters.length} sites</span>
          </div>
          <table className="ledger-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Site</th>
                <th>Type</th>
                <th>Need</th>
                <th>Cov</th>
                <th>Conf</th>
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
                      {cooling && <div className="mono text-amber" style={{ fontSize: "0.72rem" }}>cooling {s.cooldown_hours}h</div>}
                    </td>
                    <td><span className="chip chip-neutral">{s.node_type || "Shelter"}</span></td>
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

        {/* Center: Tonight's Plan Table */}
        <section className="ledger-panel" aria-label="Tonight's Plan">
          <div className="panel-title-row">
            <h2>Tonight&apos;s Plan</h2>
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
                <th>Depot → Site</th>
                <th>Qty</th>
                <th>Kit</th>
                <th>Vol</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(proposedPlan || []).map((step, i) => (
                <tr key={`prop-${step.hub_id}-${step.shelter_id}`}>
                  <td className="mono">PLAN-{i + 1}</td>
                  <td>{step.hub_name} → <b>{step.shelter_name}</b></td>
                  <td className="mono">{step.qty}</td>
                  <td className="mono">
                    {step.kit_summary || `${step.qty} wool 2 kg + ground mats`}{" "}
                    <button type="button" className="link-action" onClick={() => setKitTargetIndex(i)}>
                      Edit kit
                    </button>
                  </td>
                  <td>Open</td>
                  <td><span className="chip chip-amber">Proposed</span></td>
                </tr>
              ))}
              {state.assignments.slice(0, 8).map((a) => (
                <tr key={a.assignment_id}>
                  <td className="mono">{a.assignment_id}</td>
                  <td>{a.hub_name || a.hub_id} → <b>{a.shelter_name || a.shelter_id}</b></td>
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
                    Click <b>Generate plan</b> to compute tonight&apos;s Min-Cost-Flow dispatch rows.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {/* Right: Why Panel */}
        <section className="ledger-panel" aria-label="Why Panel">
          <div className="panel-title-row">
            <h2>Why ({selectedSite?.name})</h2>
            <button type="button" className="link-action" onClick={() => setOverrideOpen((v) => !v)}>
              Override
            </button>
          </div>

          {selectedSite && (
            <div>
              <div className="mono" style={{ marginBottom: "10px", fontSize: "0.82rem" }}>
                Priority score: <b>{selectedSite.priority_score ?? "-"}/100</b> · Zone factor:{" "}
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

              <h3 style={{ marginTop: "12px" }}>Alternatives considered</h3>
              <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", fontSize: "0.8rem" }}>
                {(selectedSite.nearest_hubs || []).map((nh) => (
                  <li key={nh.hub_id} className="mono" style={{ padding: "3px 0", borderBottom: "1px solid var(--border-color)" }}>
                    {nh.hub_name}: {nh.distance_km} km (avail {nh.available})
                  </li>
                ))}
              </ul>

              {overrideOpen && (
                <div style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px solid var(--border-color)", display: "flex", flexDirection: "column", gap: "8px" }}>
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

      {/* Bottom Event Tape */}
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
