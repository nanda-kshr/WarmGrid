import { ArrowRight, Building2, CloudRain, LayoutGrid, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import warmgridMark from "../assets/warmgrid-mark.svg";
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
      <div className="row-gap">
        <img src={warmgridMark} alt="WarmGrid mark" width={36} height={36} className="brand-mark" />
        <span className="mono muted">WINTER DISPATCH LEDGER · BHARAT BUILDS TOUR</span>
      </div>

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
          <span>Open the live demo</span>
          <ArrowRight size={16} strokeWidth={2} />
        </button>
        <button type="button" className="btn-ghost row-gap" onClick={onReset} disabled={busy}>
          <RotateCcw size={13} strokeWidth={1.8} />
          <span>Reset demo data</span>
        </button>
      </div>

      <div className="door-strip" aria-label="Role Doors">
        <button type="button" className="door-btn" onClick={() => onNavigate("coordinator")}>
          <strong><LayoutGrid size={14} strokeWidth={1.8} /> Coordinator</strong>
          <span>Sites, plan, why &amp; overrides</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("volunteer")}>
          <strong><Truck size={14} strokeWidth={1.8} /> Volunteer (phone)</strong>
          <span>Claim, countdown, deliver</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("shelter")}>
          <strong><Building2 size={14} strokeWidth={1.8} /> Shelter (phone)</strong>
          <span>Report need &amp; 6-digit code</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("zones")}>
          <strong><CloudRain size={14} strokeWidth={1.8} /> Zones &amp; Weather</strong>
          <span>Under-service &amp; rain triggers</span>
        </button>
        <button type="button" className="door-btn" onClick={() => onNavigate("proof")}>
          <strong><ShieldCheck size={14} strokeWidth={1.8} /> Proof Lab</strong>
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
