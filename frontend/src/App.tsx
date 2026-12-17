import { useCallback, useEffect, useState } from "react";
import { warmgridApi } from "./api";
import { CoordinatorScreen } from "./screens/CoordinatorScreen";
import { LandingScreen } from "./screens/LandingScreen";
import { ProofLabScreen } from "./screens/ProofLabScreen";
import { ShelterScreen } from "./screens/ShelterScreen";
import { VolunteerScreen } from "./screens/VolunteerScreen";
import { ZonesWeatherScreen } from "./screens/ZonesWeatherScreen";
import type { AppState, BenchmarkResponse, ScreenId } from "./types";

const SCREENS: Array<{ id: ScreenId; label: string; dark: boolean }> = [
  { id: "landing", label: "Entry", dark: true },
  { id: "coordinator", label: "Coordinator", dark: false },
  { id: "zones", label: "Zones & Weather", dark: false },
  { id: "volunteer", label: "Volunteer", dark: true },
  { id: "shelter", label: "Shelter", dark: false },
  { id: "proof", label: "Proof Lab", dark: true },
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

  const isDark = SCREENS.find((s) => s.id === screen)?.dark ?? true;
  const themeClass = isDark ? "theme-night" : "theme-paper";

  if (loading && !state) {
    return (
      <div className={themeClass}>
        <main className="ledger-page">
          <p role="status" className="mono muted">Loading WarmGrid ledger...</p>
        </main>
      </div>
    );
  }

  return (
    <div className={themeClass}>
      <header className="ledger-nav">
        <div className="nav-left">
          <button type="button" className="brand-link" onClick={() => navigate("landing")}>
            WarmGrid
          </button>
          <nav className="nav-links" aria-label="Primary Views">
            {SCREENS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`nav-btn ${screen === s.id ? "nav-btn-active" : ""}`}
                onClick={() => navigate(s.id)}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="nav-right">
          {state && (
            <span className={`chip ${state.invariant.ok ? "chip-green" : "chip-red"}`}>
              INVARIANT {state.invariant.ok ? "OK" : "FAIL"}
            </span>
          )}
          <button type="button" className="btn btn-sm" onClick={handleReset} disabled={busy}>
            Reset
          </button>
        </div>
      </header>

      {error && (
        <div className="ledger-page" style={{ paddingBottom: 0 }}>
          <div role="alert" className="error-strip mono">
            {error}
          </div>
        </div>
      )}

      {state && (
        <main>
          {screen === "landing" && (
            <LandingScreen state={state} busy={busy} onNavigate={navigate} onReset={handleReset} />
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
              onBuildKit={(payload) => warmgridApi.buildKit(payload)}
            />
          )}

          {screen === "zones" && (
            <ZonesWeatherScreen
              state={state}
              busy={busy}
              onSimulateWeather={(trigger) =>
                withRefresh(async () => {
                  await warmgridApi.simulateWeather(trigger);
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
                  return { ok: false, error: err instanceof Error ? err.message : "Claim conflict" };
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
              onVerifyDelivery={async (aid, code, recQty) => {
                const res = (await withRefresh(() =>
                  warmgridApi.verifyDelivery(aid, code, recQty)
                )) as { assignment?: { disputed_qty?: number } };
                return { disputedQty: Number(res.assignment?.disputed_qty || 0) };
              }}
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

          {screen === "proof" && (
            <ProofLabScreen
              state={state}
              benchmark={benchmark}
              busy={busy}
              onRunRace={() =>
                withRefresh(() =>
                  warmgridApi.simulateRace({
                    hub_id: "DEPOT-AIIMS",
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
        </main>
      )}
    </div>
  );
}

export default App;
