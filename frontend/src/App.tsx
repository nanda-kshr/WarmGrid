import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { warmgridApi } from "./api";
import { CoordinatorScreen } from "./screens/CoordinatorScreen";
import { LandingScreen } from "./screens/LandingScreen";
import { OpsProofScreen } from "./screens/OpsProofScreen";
import { ShelterScreen } from "./screens/ShelterScreen";
import { VolunteerScreen } from "./screens/VolunteerScreen";
import type { AppState, BenchmarkResponse, ScreenId } from "./types";

const SCREENS: Array<{ id: ScreenId; label: string }> = [
  { id: "landing", label: "Demo Entry" },
  { id: "ops", label: "Ops / Proof Panel" },
  { id: "coordinator", label: "Coordinator" },
  { id: "volunteer", label: "Volunteer (Mobile)" },
  { id: "shelter", label: "Shelter (Mobile)" },
];

function readHashScreen(): ScreenId {
  const hash = (typeof window !== "undefined" ? window.location.hash : "").replace("#", "") as ScreenId;
  return SCREENS.some((s) => s.id === hash) ? hash : "landing";
}

export function App() {
  const [screen, setScreen] = useState<ScreenId>(() => readHashScreen());
  const [state, setState] = useState<AppState | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigate = (next: ScreenId) => {
    setScreen(next);
    if (typeof window !== "undefined") {
      window.location.hash = next === "landing" ? "" : next;
    }
  };

  useEffect(() => {
    const onHash = () => setScreen(readHashScreen());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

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

  const withRefresh = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    setError(null);
    try {
      const result = await fn();
      await refreshAll();
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Operation failed";
      setError(msg);
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    await withRefresh(() => warmgridApi.resetSeed());
  };

  if (loading && !state) {
    return (
      <main className="app-shell">
        <p role="status" className="loading-box">Loading WarmGrid DynamoDB control room...</p>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="top-nav">
        <div className="nav-brand">
          <button type="button" className="brand-btn" onClick={() => navigate("landing")}>
            WarmGrid
          </button>
          <span className="badge badge-sim">DUSIB Metadata · Simulated Live Demand</span>
        </div>

        <nav className="nav-tabs" aria-label="Primary Views">
          {SCREENS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`nav-tab ${screen === s.id ? "nav-tab-active" : ""}`}
              onClick={() => navigate(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>

        <button type="button" className="btn btn-danger-outline" onClick={handleReset} disabled={busy}>
          <RotateCcw size={14} /> Reset Demo
        </button>
      </header>

      {error && (
        <div role="alert" className="error-banner">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {state && (
        <main>
          {screen === "landing" && (
            <LandingScreen onNavigate={navigate} onReset={handleReset} busy={busy} />
          )}

          {screen === "ops" && (
            <OpsProofScreen
              state={state}
              benchmark={benchmark}
              busy={busy}
              onRunRace={() =>
                withRefresh(() =>
                  warmgridApi.simulateRace({
                    hub_id: "HUB-SOUTH",
                    shelter_id: "SH-OKHLA",
                    qty: 25,
                  })
                )
              }
              onRunScenario={(name) => withRefresh(() => warmgridApi.runOpsScenario(name))}
              onApproveReroute={(aid, keepQty, target) =>
                withRefresh(async () => {
                  await warmgridApi.rerouteSplit(aid, keepQty, target);
                })
              }
              onRefreshBenchmark={() =>
                withRefresh(async () => {
                  setBenchmark(await warmgridApi.getBenchmark());
                })
              }
              onReset={handleReset}
            />
          )}

          {screen === "coordinator" && (
            <CoordinatorScreen
              state={state}
              busy={busy}
              onGeneratePlan={async () => {
                setBusy(true);
                setError(null);
                try {
                  const res = await warmgridApi.generatePlan();
                  return res.allocations;
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Failed to generate plan");
                  return [];
                } finally {
                  setBusy(false);
                }
              }}
              onApprovePlan={(allocations) =>
                withRefresh(async () => {
                  await warmgridApi.approvePlan(allocations);
                })
              }
              onApproveReroute={(aid, keepQty, target) =>
                withRefresh(async () => {
                  await warmgridApi.rerouteSplit(aid, keepQty, target);
                })
              }
              onOverride={(payload) =>
                withRefresh(async () => {
                  await warmgridApi.overrideAllocation(payload);
                })
              }
            />
          )}

          {screen === "volunteer" && (
            <VolunteerScreen
              state={state}
              busy={busy}
              onClaimPickup={async (pickup, volunteerId) => {
                setBusy(true);
                setError(null);
                try {
                  await warmgridApi.claim({
                    hub_id: pickup.hub_id,
                    shelter_id: pickup.shelter_id,
                    qty: pickup.qty,
                    volunteer_id: volunteerId,
                    pickup_id: pickup.pickup_id,
                  });
                  await refreshAll();
                  return { ok: true };
                } catch (err) {
                  await refreshAll();
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : "Claim conflict",
                  };
                } finally {
                  setBusy(false);
                }
              }}
              onConfirmPickup={(aid, vol) =>
                withRefresh(async () => {
                  await warmgridApi.pickup(aid, vol);
                })
              }
              onAcknowledgeReroute={(aid, vol) =>
                withRefresh(async () => {
                  await warmgridApi.acknowledgeReroute(aid, vol);
                })
              }
              onDeliverOrJumpShelter={() => navigate("shelter")}
            />
          )}

          {screen === "shelter" && (
            <ShelterScreen
              state={state}
              busy={busy}
              onUpdateDemand={(payload) =>
                withRefresh(async () => {
                  await warmgridApi.updateDemand(payload);
                })
              }
              onVerifyDelivery={async (aid, code, recQty) => {
                const res = (await withRefresh(() =>
                  warmgridApi.verifyDelivery(aid, code, recQty)
                )) as { assignment?: { disputed_qty?: number } };
                return { disputedQty: Number(res.assignment?.disputed_qty || 0) };
              }}
            />
          )}
        </main>
      )}
    </div>
  );
}

export default App;
