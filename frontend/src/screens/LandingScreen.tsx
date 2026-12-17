import { ArrowRight, Building2, CloudRain, LayoutGrid, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import warmgridMark from "../assets/warmgrid-mark.svg";
import type { AppState, ScreenId } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onReset: () => Promise<void>;
}

const ROLE_CARDS: Array<{
  id: ScreenId;
  step: string;
  title: string;
  who: string;
  why: string;
  icon: typeof LayoutGrid;
}> = [
  {
    id: "coordinator",
    step: "STEP 1 · PLAN",
    title: "Coordinator",
    who: "NGO Dispatch Lead",
    why: "See urgent Delhi shelters ranked fairly, build warm-kit deliveries, and approve tonight's dispatch plan.",
    icon: LayoutGrid,
  },
  {
    id: "volunteer",
    step: "STEP 2 · DELIVER",
    title: "Volunteer (Phone)",
    who: "Field Driver / Volunteer",
    why: "Claim an open pickup with an exclusive 15-min lock so two drivers never race for the same blankets.",
    icon: Truck,
  },
  {
    id: "shelter",
    step: "STEP 3 · CONFIRM",
    title: "Shelter (Phone)",
    who: "Night Shelter Manager",
    why: "Report tonight's demand or rain damage, and confirm exact blanket counts with a 6-digit handoff code.",
    icon: Building2,
  },
  {
    id: "proof",
    step: "STEP 4 · VERIFY",
    title: "Judge Proof Lab",
    who: "Judges & Engineers",
    why: "Trigger live double-claim races, no-show timeouts, mid-route reroutes, and inspect real benchmark proof.",
    icon: ShieldCheck,
  },
];

export function LandingScreen({ state, busy, onNavigate, onReset }: Props) {
  const totalAvail = state.invariant.totals.available;
  const coolingZones = state.shelters.filter((s) => Number(s.cooldown_hours || 0) > 0).length;
  const weatherMode = state.weather?.mode || "REPLAY";

  return (
    <section className="entry-shell" aria-label="WarmGrid Demo Entry">
      <div className="row-gap">
        <img src={warmgridMark} alt="WarmGrid mark" width={36} height={36} className="brand-mark" />
        <span className="mono muted">WINTER RELIEF DISPATCH · DELHI NIGHT SHELTERS</span>
      </div>

      <h1 className="entry-headline">Every blanket accounted for.</h1>

      <p className="entry-subpitch">
        WarmGrid coordinates emergency blanket drops across Delhi. Every view serves a specific person—start with Step 1
        as the Coordinator, follow a pickup as a Volunteer, verify receipt at the Shelter, or test guarantees in the Proof Lab.
      </p>

      <div className="entry-live-line mono" aria-label="Live System Summary">
        {totalAvail} units in depots · {coolingZones} zones cooling down · stock invariant{" "}
        {state.invariant.ok ? "OK" : "FAIL"}
      </div>

      <div className="entry-actions">
        <button
          type="button"
          className="btn btn-ember btn-thumb"
          style={{ width: "auto", minWidth: "240px" }}
          onClick={() => onNavigate("coordinator")}
        >
          <span>Start Guided Walkthrough (Step 1)</span>
          <ArrowRight size={16} strokeWidth={2} />
        </button>
        <button type="button" className="btn btn-thumb" style={{ width: "auto" }} onClick={() => onNavigate("proof")}>
          <ShieldCheck size={16} strokeWidth={1.8} />
          <span>Open Judge Proof Lab</span>
        </button>
        <button type="button" className="btn-ghost row-gap" onClick={onReset} disabled={busy}>
          <RotateCcw size={13} strokeWidth={1.8} />
          <span>Reset demo data</span>
        </button>
      </div>

      <div className="tour-strip" aria-label="Role Doors">
        <div className="row-gap" style={{ justifyContent: "space-between" }}>
          <strong className="condensed" style={{ fontSize: "1.05rem" }}>
            Choose a role to explore (Recommended order: Step 1 → Step 4)
          </strong>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate("zones")}>
            <CloudRain size={13} strokeWidth={1.8} />
            <span>Open Weather &amp; Zone Map</span>
          </button>
        </div>

        <div className="tour-grid">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button key={card.id} type="button" className="tour-card" onClick={() => onNavigate(card.id)}>
                <span className="mono tour-card-step">{card.step}</span>
                <strong className="tour-card-title">
                  <Icon size={15} strokeWidth={1.8} />
                  <span>{card.title}</span>
                </strong>
                <span className="mono tour-card-who">Who: {card.who}</span>
                <span className="tour-card-why">{card.why}</span>
              </button>
            );
          })}
        </div>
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
