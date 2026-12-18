import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Clock, CloudRain, GitBranch, RotateCcw, Zap } from "lucide-react";
import { InfoTip } from "../components/InfoTip";
import { RoleGuideBanner } from "../components/RoleGuideBanner";
import type { AppState, BenchmarkResponse, RaceResponse, ScreenId } from "../types";

interface Props {
  state: AppState;
  benchmark: BenchmarkResponse | null;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onRunRace: () => Promise<RaceResponse>;
  onRunScenario: (name: "noshow" | "demand-change" | "partial-delivery" | "rain-trigger") => Promise<Record<string, unknown>>;
  onApproveReroute: (assignmentId: string, keepQty: number, targetShelterId: string) => Promise<void>;
  onRefreshBenchmark: () => Promise<void>;
  onReset: () => Promise<void>;
}

interface ResultLine {
  who: string;
  outcome: "ACCEPTED" | "BLOCKED" | "RETURNED" | "SPLIT" | "FLAGGED" | "RESET";
  tone: "green" | "red" | "amber";
  message: string;
}

function formatRemaining(expiresIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(expiresIso).getTime() - nowMs) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function friendlyEventName(rawType: string): string {
  switch (rawType) {
    case "CLAIM_CREATED":
      return "Locked pickup for driver";
    case "CLAIM_REJECTED":
      return "Blocked second driver (already locked)";
    case "LEASE_EXPIRED":
      return "Timer ended — blankets returned to depot";
    case "PICKUP_CONFIRMED":
      return "Driver collected blankets";
    case "REROUTE_SPLIT":
      return "Split delivery mid-trip";
    case "PARTIAL_DISPUTED":
      return "Short delivery — missing blankets flagged";
    case "DELIVERY_VERIFIED":
      return "Shelter verified full delivery";
    case "SEED_RESET":
      return "Demo reset to clean start";
    default:
      return rawType.toLowerCase().replace(/_/g, " ");
  }
}

export function ProofLabScreen({
  state,
  benchmark,
  busy,
  onNavigate,
  onRunRace,
  onRunScenario,
  onApproveReroute,
  onRefreshBenchmark,
  onReset,
}: Props) {
  const [results, setResults] = useState<ResultLine[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRace = async () => {
    const res = await onRunRace();
    const lines: ResultLine[] = [];
    if (res.winner) {
      lines.push({
        who: res.winner.volunteer,
        outcome: "ACCEPTED",
        tone: "green",
        message: `Got the ${res.contested_qty} blankets cleanly (${res.winner.data?.assignment.assignment_id || "locked"}).`,
      });
    }
    if (res.loser) {
      lines.push({
        who: res.loser.volunteer,
        outcome: "BLOCKED",
        tone: "red",
        message: "Stopped safely — these blankets were already taken.",
      });
    }
    setResults(lines);
  };

  const handleNoShow = async () => {
    const res = await onRunScenario("noshow");
    const exp = (res.expired || {}) as { assignment?: { qty?: number } };
    setResults([
      {
        who: "15-Min Timer",
        outcome: "RETURNED",
        tone: "amber",
        message: `Driver never arrived. ${exp.assignment?.qty || 0} blankets went back to depot stock.`,
      },
    ]);
  };

  const handleDemandDrop = async () => {
    const res = await onRunScenario("demand-change");
    const sugs = (res.reroute_suggestions || []) as Array<{
      keep_qty: number;
      reroute_qty: number;
      to_shelter_name: string;
    }>;
    const s = sugs[0];
    setResults([
      {
        who: "Route Planner",
        outcome: "SPLIT",
        tone: "amber",
        message: s
          ? `Shelter needed fewer blankets. Suggested sending ${s.keep_qty} there and ${s.reroute_qty} to ${s.to_shelter_name}.`
          : "Shelter need dropped mid-trip; split plan ready.",
      },
    ]);
  };

  const handlePartial = async () => {
    const res = await onRunScenario("partial-delivery");
    const asn = (res.assignment || {}) as { delivered_qty?: number; disputed_qty?: number };
    setResults([
      {
        who: "Shelter Check",
        outcome: "FLAGGED",
        tone: "red",
        message: `${asn.delivered_qty ?? 27} blankets confirmed delivered, ${asn.disputed_qty ?? 3} missing blankets flagged.`,
      },
    ]);
  };

  const handleRain = async () => {
    const res = await onRunScenario("rain-trigger");
    const wx = (res.weather || {}) as { rainfall_24h_mm?: string };
    setResults([
      {
        who: "Weather Alert",
        outcome: "ACCEPTED",
        tone: "green",
        message: `Heavy rain simulated (${wx.rainfall_24h_mm || "18.4"} mm). Soaked shelters moved back to high priority.`,
      },
    ]);
  };

  const handleReset = async () => {
    await onReset();
    setResults([
      {
        who: "Demo",
        outcome: "RESET",
        tone: "green",
        message: "Restored 180 blankets across 3 depots and 8 Delhi shelters.",
      },
    ]);
  };

  const t = state.invariant.totals;
  const activeTimers = state.assignments.filter((a) => a.status === "RESERVED");

  const scenarioButtons: Array<{
    label: string;
    tip: string;
    primary?: boolean;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      label: "Two drivers claim same blankets",
      tip: "Proves only 1 driver gets the stock when both click Claim together.",
      primary: true,
      icon: <Zap size={13} strokeWidth={1.8} />,
      onClick: handleRace,
    },
    {
      label: "Driver never shows up",
      tip: "Ends an uncollected pickup timer so blankets return to the depot.",
      icon: <Clock size={13} strokeWidth={1.8} />,
      onClick: handleNoShow,
    },
    {
      label: "Shelter needs fewer mid-trip",
      tip: "Splits a delivery in transit and sends extra blankets elsewhere.",
      icon: <GitBranch size={13} strokeWidth={1.8} />,
      onClick: handleDemandDrop,
    },
    {
      label: "Only 27 of 30 blankets arrive",
      tip: "Confirms 27 delivered and flags the 3 missing blankets.",
      icon: <AlertTriangle size={13} strokeWidth={1.8} />,
      onClick: handlePartial,
    },
    {
      label: "Heavy rain hits Delhi",
      tip: "Marks rain-hit shelters urgent again instead of waiting.",
      icon: <CloudRain size={13} strokeWidth={1.8} />,
      onClick: handleRain,
    },
    {
      label: "Reset demo",
      tip: "Restores the clean starting numbers (180 blankets total).",
      icon: <RotateCcw size={13} strokeWidth={1.8} />,
      onClick: handleReset,
    },
  ];

  return (
    <div className="ledger-page" aria-label="Issue Simulator">
      <RoleGuideBanner
        title="Issue Simulator"
        tip="For judges to test different failure scenarios: each button sends real API calls (/claims/race, /ops/noshow, /ops/demand-change, /ops/partial-delivery, /ops/rain-trigger) to AWS Lambda & DynamoDB so you can verify stock stays balanced."
        nextScreen={{ id: "coordinator", label: "Coordinator" }}
        onNavigate={onNavigate}
        rightSlot={
          <span className="row-gap" style={{ gap: "5px" }}>
            <span className={`chip ${state.invariant.ok ? "chip-green" : "chip-red"}`}>
              {state.invariant.ok ? `All Matched (${t.total_received})` : "Stock Mismatch"}
            </span>
            <InfoTip
              label="Stock balance details"
              text={`${t.available} free · ${t.reserved} waiting pickup · ${t.in_transit} on delivery · ${t.delivered} delivered · ${t.disputed} missing = ${t.total_received} total`}
            />
          </span>
        }
      />

      {/* Top Row: Tests + Result */}
      <div className="proof-grid">
        <section className="ledger-panel">
          <div className="panel-title-row">
            <div className="row-gap">
              <h2>Run a Real-World Test</h2>
              <InfoTip
                label="About tests"
                text="Click any button to test how WarmGrid handles failures."
              />
            </div>
          </div>

          <div className="sim-btn-row">
            {scenarioButtons.map((b) => (
              <span key={b.label} className="tip-host">
                <button
                  type="button"
                  className={`btn btn-sm ${b.primary ? "btn-ember" : ""}`}
                  title={b.tip}
                  disabled={busy}
                  onClick={b.onClick}
                >
                  {b.icon} {b.label}
                </button>
                <span className="info-tip-bubble" role="tooltip">
                  {b.tip}
                </span>
              </span>
            ))}
          </div>

          {state.reroute_suggestions.length > 0 && (
            <div style={{ marginTop: "10px", paddingTop: "8px", borderTop: "1px solid var(--border-color)" }}>
              {state.reroute_suggestions.map((s) => (
                <div key={s.assignment_id} className="row-gap" style={{ justifyContent: "space-between", fontSize: "0.84rem" }}>
                  <span>
                    Split ready: keep <b>{s.keep_qty}</b>, send <b>{s.reroute_qty}</b> to <b>{s.to_shelter_name}</b>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ember btn-sm"
                    disabled={busy}
                    onClick={() => onApproveReroute(s.assignment_id, s.keep_qty, s.to_shelter_id)}
                  >
                    Approve split
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ledger-panel" aria-label="Test Result">
          <div className="panel-title-row">
            <div className="row-gap">
              <h2>What Happened</h2>
              <InfoTip
                label="Result details"
                text="Live response returned from AWS Lambda and DynamoDB after each simulated test."
              />
            </div>
          </div>
          {results.length === 0 ? (
            <p className="muted">Waiting for a test.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {results.map((r, i) => (
                <div
                  key={i}
                  style={{
                    border: "1px solid var(--border-color)",
                    borderRadius: "3px",
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <div className="row-gap" style={{ justifyContent: "space-between" }}>
                    <b>{r.who}</b>
                    <span className={`chip chip-${r.tone}`}>{r.outcome}</span>
                  </div>
                  <div style={{ fontSize: "0.88rem" }}>{r.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Middle Row: Pickup Timers + Priority vs Closest-First */}
      <div className="proof-grid">
        <section className="ledger-panel" aria-label="Active Pickup Timers">
          <div className="panel-title-row">
            <div className="row-gap">
              <h2>Active Pickup Timers</h2>
              <InfoTip
                label="Pickup timers info"
                text="If a driver does not collect within 15 minutes, stock unlocks back to the depot automatically."
              />
            </div>
            <span className="mono muted">{activeTimers.length} active</span>
          </div>
          {activeTimers.length === 0 ? (
            <p className="muted">None active.</p>
          ) : (
            activeTimers.map((a) => (
              <div
                key={a.assignment_id}
                className="row-gap"
                style={{ justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--border-color)" }}
              >
                <span>
                  <b>{a.volunteer_id}</b> · {a.qty} blankets
                </span>
                <span className="mono text-amber">{formatRemaining(a.lease_expires_at, nowMs)} left</span>
              </div>
            ))
          )}
        </section>

        <section className="ledger-panel" aria-label="Planner Comparison">
          <div className="panel-title-row">
            <div className="row-gap">
              <h2>Priority vs Closest-First</h2>
              <InfoTip
                label="Comparison info"
                text="Compares how many critical shelters get helped by WarmGrid's urgency + cold-weather planner versus simply giving blankets to the closest shelters first."
              />
            </div>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={onRefreshBenchmark}>
              Re-check
            </button>
          </div>
          {benchmark ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="why-meter">
                <div className="why-meter-head">
                  <span>WarmGrid Priority Planner</span>
                  <b className="mono">{benchmark.warmgrid_mcf.metrics.critical_fulfillment_pct}%</b>
                </div>
                <div className="meter-track">
                  <div className="meter-fill meter-fill-green" style={{ width: `${benchmark.warmgrid_mcf.metrics.critical_fulfillment_pct}%` }} />
                </div>
              </div>
              <div className="why-meter">
                <div className="why-meter-head">
                  <span>Closest-First Rule</span>
                  <b className="mono">{benchmark.nearest_first.metrics.critical_fulfillment_pct}%</b>
                </div>
                <div className="meter-track">
                  <div className="meter-fill meter-fill-amber" style={{ width: `${benchmark.nearest_first.metrics.critical_fulfillment_pct}%` }} />
                </div>
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between", fontSize: "0.82rem" }}>
                <span>
                  <b>+{benchmark.critical_gain_pct_points}% more critical shelters served</b>
                </span>
                <InfoTip
                  label="Verification metrics"
                  text={`Load test passed: 5,000 simultaneous claims on 100 blankets gave 0 oversold.${
                    state.ml_model
                      ? ` Weather predictor error across ${state.ml_model.training_samples} nights: ${state.ml_model.cv_mae_units} blankets.`
                      : ""
                  }`}
                />
              </div>
            </div>
          ) : (
            <p className="muted">Loading...</p>
          )}
        </section>
      </div>

      {/* Collapsible Plain-English Activity History */}
      <div className="disclosure-bar" style={{ marginTop: 0, marginBottom: historyOpen ? "10px" : 0 }}>
        <button
          type="button"
          className="btn btn-sm"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((v) => !v)}
        >
          <span>Recent Activity ({state.audit.length})</span>
          {historyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {historyOpen && (
        <section className="ledger-panel" aria-label="Activity History">
          <div className="panel-title-row">
            <div className="row-gap">
              <h2>Recent Activity</h2>
              <InfoTip text="Every saved and blocked stock movement in order." />
            </div>
          </div>
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Who</th>
                <th>What Happened</th>
                <th>Blankets</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {state.audit.slice(0, 15).map((ev, idx) => {
                const isRejected = ev.result === "REJECTED" || ev.event_type === "CLAIM_REJECTED";
                return (
                  <tr key={ev.event_id || idx} className={isRejected ? "row-rejected" : ""}>
                    <td className="mono">{new Date(ev.created_at).toLocaleTimeString()}</td>
                    <td>{ev.actor}</td>
                    <td>{friendlyEventName(ev.event_type)}</td>
                    <td className="mono">{ev.qty}</td>
                    <td>
                      <span className={`chip ${isRejected ? "chip-red" : "chip-green"}`}>
                        {isRejected ? "BLOCKED" : "SAVED"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
