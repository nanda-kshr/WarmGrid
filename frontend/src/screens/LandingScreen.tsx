import type { AppState, ScreenId } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onReset: () => Promise<void>;
}

export function LandingScreen({ state, busy, onNavigate, onReset }: Props) {
  const totalAvail = state.invariant.totals.available;
  const coolingZones = state.shelters.filter((s) => Number(s.cooldown_hours || 0) > 0).length;
  const weatherMode = state.weather?.mode || "REPLAY";

  return (
    <section className="entry-shell" aria-label="WarmGrid Demo Entry">
      <h1 className="entry-headline">Every blanket accounted for.</h1>

      <div className="entry-live-line mono" aria-label="Live System Summary">
        {totalAvail} units in depots · {coolingZones} zones cooling down · invariant{" "}
        {state.invariant.ok ? "OK" : "FAIL"}
      </div>

      <div className="entry-actions">
        <button
          type="button"
          className="btn btn-ember btn-thumb"
          style={{ width: "auto", minWidth: "220px" }}
          onClick={() => onNavigate("proof")}
        >
          Open the live demo
        </button>
        <button type="button" className="btn-ghost" onClick={onReset} disabled={busy}>
          Reset demo data
        </button>
      </div>

      <div className="door-strip" aria-label="Role Doors">
        <button type="button" className="door-btn" onClick={() => onNavigate("coordinator")}>
          <strong>Coordinator</strong>
          <span>Sites, plan, why &amp; overrides</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("volunteer")}>
          <strong>Volunteer (phone)</strong>
          <span>Claim, countdown, deliver</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("shelter")}>
          <strong>Shelter (phone)</strong>
          <span>Report need &amp; 6-digit code</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("zones")}>
          <strong>Zones &amp; Weather</strong>
          <span>Under-service &amp; rain triggers</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("proof")}>
          <strong>Proof Lab</strong>
          <span>Race, invariant &amp; benchmark</span>
        </button>
      </div>

      <footer className="provenance-strip">
        <span className="mono">
          Shelter metadata: DUSIB (real, snapshot 16 Dec) · Demand, volunteers, stock: simulated · Weather:{" "}
          {weatherMode}
        </span>
        <span className="mono">
          <a href="https://github.com/nanda-kshr/WarmGrid" target="_blank" rel="noreferrer">
            GitHub Repository
          </a>{" "}
          ·{" "}
          <a href="https://github.com/nanda-kshr/WarmGrid#architecture" target="_blank" rel="noreferrer">
            Architecture Diagram
          </a>
        </span>
      </footer>
    </section>
  );
}
