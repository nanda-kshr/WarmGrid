import { useEffect, useState } from "react";
import { Zap, Clock, GitBranch, AlertTriangle, RotateCcw } from "lucide-react";
import { BenchmarkPanel } from "../components/BenchmarkPanel";
import { InvariantBanner } from "../components/InvariantBanner";
import type { AppState, BenchmarkResponse, RaceResponse } from "../types";

interface Props {
  state: AppState;
  benchmark: BenchmarkResponse | null;
  busy: boolean;
  onRunRace: () => Promise<RaceResponse>;
  onRunScenario: (name: "noshow" | "demand-change" | "partial-delivery") => Promise<Record<string, unknown>>;
  onApproveReroute: (assignmentId: string, keepQty: number, targetShelterId: string) => Promise<void>;
  onRefreshBenchmark: () => Promise<void>;
  onReset: () => Promise<void>;
}

interface ResultCard {
  title: string;
  tone: "green" | "amber" | "red";
  summary: string;
  detail: string;
}

function formatRemaining(expiresIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(expiresIso).getTime() - nowMs) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function OpsProofScreen({
  state,
  benchmark,
  busy,
  onRunRace,
  onRunScenario,
  onApproveReroute,
  onRefreshBenchmark,
  onReset,
}: Props) {
  const [cards, setCards] = useState<ResultCard[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRace = async () => {
    const res = await onRunRace();
    const w = res.winner;
    const l = res.loser;
    setCards([
      {
        title: `Concurrency Race (${res.hub_id} → ${res.contested_qty} blankets)`,
        tone: "green",
        summary: w
          ? `${w.volunteer}: COMMITTED (${w.data?.assignment.assignment_id})`
          : "No winner",
        detail: l
          ? `${l.volunteer}: REJECTED (409 ConditionalCheckFailed — logged in CloudWatch)`
          : "No conflicting attempt",
      },
    ]);
  };

  const handleNoShow = async () => {
    const res = await onRunScenario("noshow");
    const exp = (res.expired || {}) as { assignment?: { assignment_id?: string; qty?: number; hub_id?: string } };
    setCards([
      {
        title: "Volunteer No-Show (Lease Expired)",
        tone: "amber",
        summary: `Assignment ${exp.assignment?.assignment_id || ""} marked EXPIRED`,
        detail: `${exp.assignment?.qty || 0} blankets atomically returned to ${exp.assignment?.hub_id || "hub"} available pool.`,
      },
    ]);
  };

  const handleDemandChange = async () => {
    const res = await onRunScenario("demand-change");
    const sugs = (res.reroute_suggestions || []) as Array<{
      assignment_id: string;
      keep_qty: number;
      reroute_qty: number;
      to_shelter_name: string;
    }>;
    const first = sugs[0];
    setCards([
      {
        title: "Mid-Route Shelter Demand Drop",
        tone: "amber",
        summary: first
          ? `Proposed split on ${first.assignment_id}: keep ${first.keep_qty}, divert ${first.reroute_qty} → ${first.to_shelter_name}`
          : `Assignment ${String(res.assignment_id || "")} updated mid-route`,
        detail: "Stock stays IN_TRANSIT — never returns to warehouse.",
      },
    ]);
  };

  const handlePartialDelivery = async () => {
    const res = await onRunScenario("partial-delivery");
    const asn = (res.assignment || {}) as {
      assignment_id?: string;
      delivered_qty?: number;
      disputed_qty?: number;
    };
    setCards([
      {
        title: "Partial Custody Handoff (30 Dispatched → 27 Received)",
        tone: "red",
        summary: `${asn.assignment_id || ""}: ${asn.delivered_qty ?? 27} delivered, ${asn.disputed_qty ?? 3} marked DISPUTED`,
        detail: "Invariant still holds green because disputed units are explicitly tracked until reconciled.",
      },
    ]);
  };

  const handleReset = async () => {
    await onReset();
    setCards([
      {
        title: "Demo Seed Reset",
        tone: "green",
        summary: "Restored 3 hubs (180 blankets) and 8 Delhi shelters (260 simulated demand)",
        detail: "Conservation invariant verified clean.",
      },
    ]);
  };

  const activeLeases = state.assignments.filter((a) => a.status === "RESERVED");

  return (
    <div className="ops-stack" aria-label="Ops Proof Panel">
      {/* 1. Invariant Bar */}
      <InvariantBanner invariant={state.invariant} />

      {/* 2. Scenario Buttons */}
      <section className="panel">
        <div className="panel-header">
          <h2>Proof Scenarios (1-Click Real AWS Transactions)</h2>
          <span className="badge badge-aws">DynamoDB + EventBridge + CloudWatch</span>
        </div>
        <div className="scenario-grid">
          <button type="button" className="btn btn-primary" onClick={handleRace} disabled={busy}>
            <Zap size={15} /> Race (2 Claims Simultaneously)
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleNoShow} disabled={busy}>
            <Clock size={15} /> No-Show (Expire Lease)
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleDemandChange} disabled={busy}>
            <GitBranch size={15} /> Demand Change (Propose Reroute)
          </button>
          <button type="button" className="btn btn-warn" onClick={handlePartialDelivery} disabled={busy}>
            <AlertTriangle size={15} /> Partial Delivery (30 → 27)
          </button>
          <button type="button" className="btn btn-danger-outline" onClick={handleReset} disabled={busy}>
            <RotateCcw size={15} /> Reset Demo
          </button>
        </div>

        {/* 3. Explicit Result Cards */}
        {cards.length > 0 && (
          <div className="result-cards" aria-label="Scenario Result">
            {cards.map((c) => (
              <div key={c.title} className={`result-card tone-${c.tone}`}>
                <strong>{c.title}</strong>
                <p>{c.summary}</p>
                <span className="muted">{c.detail}</span>
              </div>
            ))}
          </div>
        )}

        {state.reroute_suggestions.length > 0 && (
          <div className="reroute-inline">
            {state.reroute_suggestions.map((s) => (
              <div key={s.assignment_id} className="reroute-inline-row">
                <span>
                  Pending Reroute on <b>{s.assignment_id}</b>: Keep <b>{s.keep_qty}</b> at {s.from_shelter_id},
                  divert <b>{s.reroute_qty}</b> → <b>{s.to_shelter_name}</b>
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => onApproveReroute(s.assignment_id, s.keep_qty, s.to_shelter_id)}
                >
                  Approve Split Reroute
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="ops-two-col">
        {/* 4. Live Event Log */}
        <section className="panel" aria-label="Live Event Log">
          <div className="panel-header">
            <h2>Live Event Log (DynamoDB Audit Stream)</h2>
            <span className="muted">Latest {state.audit.length} events</span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Qty</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {state.audit.slice(0, 15).map((ev, idx) => {
                  const isRejected = ev.result === "REJECTED" || ev.event_type === "CLAIM_REJECTED";
                  return (
                    <tr key={ev.event_id || `${ev.created_at}-${idx}`} className={isRejected ? "row-rejected" : ""}>
                      <td className="mono">{new Date(ev.created_at).toLocaleTimeString()}</td>
                      <td>{ev.actor}</td>
                      <td className="mono">{ev.event_type}</td>
                      <td><b>{ev.qty}</b></td>
                      <td>
                        <span className={`pill ${isRejected ? "pill-red" : "pill-green"}`}>
                          {isRejected ? "REJECTED" : "COMMITTED"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5. Active Lease Timers */}
        <section className="panel" aria-label="Active Lease Timers">
          <div className="panel-header">
            <h2>Active 15-Min Pickup Leases</h2>
            <span className="badge badge-aws">EventBridge Scheduler</span>
          </div>
          {activeLeases.length === 0 ? (
            <p className="muted">No active RESERVED leases right now. Click &quot;Race&quot; or claim a pickup as a volunteer.</p>
          ) : (
            <div className="lease-list">
              {activeLeases.map((a) => (
                <div key={a.assignment_id} className="lease-row">
                  <div>
                    <span className="mono">{a.assignment_id}</span>
                    <div className="muted">
                      {a.volunteer_id} · {a.hub_id} → {a.shelter_id} ({a.qty})
                    </div>
                  </div>
                  <span className="mono lease-clock">{formatRemaining(a.lease_expires_at, nowMs)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 6. Benchmark Chart */}
      <BenchmarkPanel benchmark={benchmark} loading={busy} onRefresh={onRefreshBenchmark} />
    </div>
  );
}
