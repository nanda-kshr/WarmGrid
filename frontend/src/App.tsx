import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Zap, AlertTriangle } from "lucide-react";
import { warmgridApi } from "./api";
import { BenchmarkPanel } from "./components/BenchmarkPanel";
import { DelhiMap } from "./components/DelhiMap";
import { InvariantBanner } from "./components/InvariantBanner";
import type { AppState, BenchmarkResponse, RaceResponse } from "./types";

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [raceResult, setRaceResult] = useState<RaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Claim / Race form state
  const [hubId, setHubId] = useState("HUB-SOUTH");
  const [shelterId, setShelterId] = useState("SH-OKHLA");
  const [claimQty, setClaimQty] = useState(25);
  const [volunteerId, setVolunteerId] = useState("Volunteer-A");

  // Delivery custom qty per assignment
  const [receivedInputs, setReceivedInputs] = useState<Record<string, number>>({});

  const refreshAll = useCallback(async () => {
    setError(null);
    try {
      const [s, b] = await Promise.all([warmgridApi.getState(), warmgridApi.getBenchmark()]);
      setState(s);
      setBenchmark(b);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load WarmGrid state");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const runAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusyAction(label);
    setError(null);
    try {
      await fn();
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action "${label}" failed`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRace = () =>
    runAction("race", async () => {
      const res = await warmgridApi.simulateRace({
        hub_id: hubId,
        shelter_id: shelterId,
        qty: claimQty,
      });
      setRaceResult(res);
    });

  const handleSingleClaim = () =>
    runAction("claim", () =>
      warmgridApi.claim({
        hub_id: hubId,
        shelter_id: shelterId,
        qty: claimQty,
        volunteer_id: volunteerId,
      })
    );

  const handleReset = () =>
    runAction("reset", async () => {
      setRaceResult(null);
      await warmgridApi.resetSeed();
    });

  if (loading && !state) {
    return (
      <main className="app-shell">
        <p role="status" className="loading-box">Loading WarmGrid DynamoDB control room...</p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="top-header">
        <div>
          <div className="title-row">
            <h1>WarmGrid</h1>
            <span className="badge badge-sim">SIMULATED TELEMETRY · DUSIB COORDINATES</span>
          </div>
          <p className="subtitle">
            Deterministic Winter Blanket Relief — DynamoDB <code>TransactWriteItems</code>, EventBridge Leases &amp; Min-Cost Flow
          </p>
        </div>

        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={refreshAll} disabled={Boolean(busyAction)}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" className="btn btn-danger-outline" onClick={handleReset} disabled={Boolean(busyAction)}>
            Reset Demo Seed
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="error-banner">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {state && <InvariantBanner invariant={state.invariant} />}

      {state && (
        <main className="main-grid">
          <div className="left-col">
            <DelhiMap hubs={state.hubs} shelters={state.shelters} assignments={state.assignments} />

            <section className="panel" aria-label="Hubs and Shelters">
              <div className="panel-header">
                <h2>Hubs &amp; Shelters Ledger</h2>
                <span className="muted">All quantities atomic via DynamoDB</span>
              </div>

              <div className="tables-split">
                <div>
                  <h3>Collection Hubs</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Hub</th>
                        <th>Avail</th>
                        <th>Res</th>
                        <th>Transit</th>
                        <th>Deliv</th>
                        <th>Disp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.hubs.map((h) => (
                        <tr key={h.hub_id}>
                          <td><b>{h.hub_id}</b></td>
                          <td>{h.available}</td>
                          <td>{h.reserved}</td>
                          <td>{h.in_transit}</td>
                          <td>{h.delivered}</td>
                          <td className={h.disputed > 0 ? "text-warn" : ""}>{h.disputed}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h3>Shelters (Simulated Demand)</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Shelter</th>
                        <th>Tier</th>
                        <th>Total</th>
                        <th>Res</th>
                        <th>Deliv</th>
                        <th>Unmet</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.shelters.map((s) => (
                        <tr key={s.shelter_id}>
                          <td><b>{s.shelter_id}</b></td>
                          <td><span className={`pill pill-${s.urgency.toLowerCase()}`}>{s.urgency}</span></td>
                          <td>{s.demand_total}</td>
                          <td>{s.demand_reserved}</td>
                          <td>{s.demand_delivered}</td>
                          <td className={s.demand_unmet < 0 ? "text-warn" : ""}><b>{s.demand_unmet}</b></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <BenchmarkPanel
              benchmark={benchmark}
              loading={busyAction === "benchmark"}
              onRefresh={() => runAction("benchmark", async () => setBenchmark(await warmgridApi.getBenchmark()))}
            />
          </div>

          <div className="right-col">
            <section className="panel" aria-label="Claim and Race Simulator">
              <div className="panel-header">
                <h2>1. Atomic Claim &amp; Concurrency Race</h2>
                <span className="badge badge-aws">TransactWriteItems</span>
              </div>

              <div className="form-grid">
                <label>
                  Hub
                  <select aria-label="Select Hub" value={hubId} onChange={(e) => setHubId(e.target.value)}>
                    {state.hubs.map((h) => (
                      <option key={h.hub_id} value={h.hub_id}>
                        {h.hub_id} (Avail: {h.available})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Target Shelter
                  <select aria-label="Select Shelter" value={shelterId} onChange={(e) => setShelterId(e.target.value)}>
                    {state.shelters.map((s) => (
                      <option key={s.shelter_id} value={s.shelter_id}>
                        {s.shelter_id} [{s.urgency}] (Unmet: {s.demand_unmet})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Blanket Qty
                  <input
                    aria-label="Blanket Quantity"
                    type="number"
                    min={1}
                    max={100}
                    value={claimQty}
                    onChange={(e) => setClaimQty(Math.max(1, Number(e.target.value)))}
                  />
                </label>

                <label>
                  Volunteer ID
                  <input
                    aria-label="Volunteer ID"
                    type="text"
                    value={volunteerId}
                    onChange={(e) => setVolunteerId(e.target.value)}
                  />
                </label>
              </div>

              <div className="btn-row">
                <button type="button" className="btn btn-primary" onClick={handleRace} disabled={Boolean(busyAction)}>
                  <Zap size={15} /> Race 2 Volunteers Simultaneously
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleSingleClaim} disabled={Boolean(busyAction)}>
                  Single Claim
                </button>
              </div>

              {raceResult && (
                <div className="race-results" aria-label="Race Outcome">
                  {raceResult.outcomes.map((o) => (
                    <div key={o.volunteer} className={`race-card ${o.outcome === "SUCCESS" ? "race-win" : "race-lose"}`}>
                      <div className="race-card-top">
                        <strong>{o.volunteer}</strong>
                        <span className="mono">{o.status_code} {o.outcome}</span>
                      </div>
                      <p className="muted">
                        {o.outcome === "SUCCESS"
                          ? `Reserved ${raceResult.contested_qty} blankets (${o.data?.assignment.assignment_id})`
                          : o.error || "ConditionalCheckFailed — TransactionCanceledException"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {state.reroute_suggestions.length > 0 && (
              <section className="panel panel-alert" aria-label="Mid-Route Reroute Proposals">
                <h2>Mid-Route Reroute Proposal</h2>
                {state.reroute_suggestions.map((sug) => (
                  <div key={sug.assignment_id} className="reroute-box">
                    <p>
                      <b>{sug.from_shelter_id}</b> demand dropped mid-route. Keep <b>{sug.keep_qty}</b> at{" "}
                      {sug.from_shelter_id} and divert <b>{sug.reroute_qty}</b> directly to{" "}
                      <b>{sug.to_shelter_name}</b> ({sug.to_shelter_urgency}).
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        runAction("reroute", () =>
                          warmgridApi.rerouteSplit(sug.assignment_id, sug.keep_qty, sug.to_shelter_id)
                        )
                      }
                    >
                      Approve Split Reroute (Keep In-Transit)
                    </button>
                  </div>
                ))}
              </section>
            )}

            <section className="panel" aria-label="Assignments and Custody">
              <div className="panel-header">
                <h2>2. Assignments, Leases &amp; Chain of Custody</h2>
                <span className="badge badge-aws">EventBridge Scheduler</span>
              </div>

              {state.assignments.length === 0 ? (
                <p className="muted">No active or historical assignments yet. Run a Claim or Race above.</p>
              ) : (
                <div className="assignment-list">
                  {state.assignments.map((a) => {
                    const recQty = receivedInputs[a.assignment_id] ?? Math.max(0, a.qty - 3);
                    return (
                      <article key={a.assignment_id} className="assign-card">
                        <div className="assign-top">
                          <span className="mono">{a.assignment_id}</span>
                          <span className={`pill status-${a.status.toLowerCase()}`}>{a.status}</span>
                        </div>
                        <p className="assign-meta">
                          <b>{a.volunteer_id}</b>: {a.hub_id} → <b>{a.shelter_id}</b> · Qty: <b>{a.qty}</b>
                          {a.delivered_qty > 0 && ` · Delivered: ${a.delivered_qty}`}
                          {a.disputed_qty > 0 && ` · Disputed: ${a.disputed_qty}`}
                        </p>

                        {a.status === "RESERVED" && (
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={Boolean(busyAction)}
                              onClick={() => runAction("pickup", () => warmgridApi.pickup(a.assignment_id))}
                            >
                              Confirm Pickup
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline"
                              disabled={Boolean(busyAction)}
                              onClick={() => runAction("expire", () => warmgridApi.expireLease(a.assignment_id))}
                            >
                              Simulate No-Show (Expire Lease)
                            </button>
                          </div>
                        )}

                        {a.status === "IN_TRANSIT" && (
                          <div className="transit-actions">
                            <div className="btn-row">
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={Boolean(busyAction)}
                                onClick={() => {
                                  const sh = state.shelters.find((s) => s.shelter_id === a.shelter_id);
                                  const nextTotal = Math.max(0, (sh?.demand_total ?? a.qty) - Math.ceil(a.qty / 2));
                                  return runAction("drop-demand", () => warmgridApi.dropShelterDemand(a.shelter_id, nextTotal));
                                }}
                              >
                                Simulate Shelter Demand Drop
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={Boolean(busyAction)}
                                onClick={() => runAction("deliver-full", () => warmgridApi.deliver(a.assignment_id, a.qty))}
                              >
                                Deliver Full ({a.qty})
                              </button>
                            </div>
                            <div className="partial-row">
                              <input
                                aria-label={`Received qty for ${a.assignment_id}`}
                                type="number"
                                min={0}
                                max={a.qty}
                                value={recQty}
                                onChange={(e) =>
                                  setReceivedInputs((prev) => ({
                                    ...prev,
                                    [a.assignment_id]: Math.min(a.qty, Math.max(0, Number(e.target.value))),
                                  }))
                                }
                              />
                              <button
                                type="button"
                                className="btn btn-warn"
                                disabled={Boolean(busyAction)}
                                onClick={() => runAction("deliver-partial", () => warmgridApi.deliver(a.assignment_id, recQty))}
                              >
                                Record Partial ({recQty}/{a.qty})
                              </button>
                            </div>
                          </div>
                        )}

                        {a.status === "PARTIAL_DISPUTED" && (
                          <div className="btn-row">
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                runAction("reconcile-hub", () =>
                                  warmgridApi.reconcile(a.assignment_id, "RETURN_TO_HUB", a.disputed_qty)
                                )
                              }
                            >
                              Reconcile {a.disputed_qty} → Return to Hub
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={Boolean(busyAction)}
                              onClick={() =>
                                runAction("reconcile-deliv", () =>
                                  warmgridApi.reconcile(a.assignment_id, "CONFIRM_DELIVERED", a.disputed_qty)
                                )
                              }
                            >
                              Confirm Delivered
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel" aria-label="DynamoDB Audit Log">
              <div className="panel-header">
                <h2>3. Immutable Audit Trail</h2>
                <span className="muted">Latest {state.audit.length} events</span>
              </div>
              <div className="audit-list">
                {state.audit.slice(0, 12).map((ev, idx) => (
                  <div key={ev.event_id || `${ev.created_at}-${idx}`} className="audit-row">
                    <span className="mono audit-type">{ev.event_type}</span>
                    <span>
                      {ev.actor} {ev.hub_id ? `· ${ev.hub_id}` : ""} {ev.shelter_id ? `→ ${ev.shelter_id}` : ""} ({ev.qty})
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
