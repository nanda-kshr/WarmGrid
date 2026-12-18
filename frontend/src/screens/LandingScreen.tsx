import { ArrowRight, Building2, CloudRain, LayoutGrid, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import warmgridMark from "../assets/warmgrid-mark.svg";
import { InfoTip } from "../components/InfoTip";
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
  tip: string;
  icon: typeof LayoutGrid;
}> = [
  {
    id: "coordinator",
    step: "STEP 1",
    title: "Coordinator",
    tip: "Who: NGO Dispatch Lead. See urgent Delhi shelters ranked fairly, build warm-kit deliveries, and approve tonight's dispatch plan.",
    icon: LayoutGrid,
  },
  {
    id: "volunteer",
    step: "STEP 2",
    title: "Volunteer (Phone)",
    tip: "Who: Field Driver. Claim an open pickup with an exclusive 15-min lock so two drivers never race for the same blankets.",
    icon: Truck,
  },
  {
    id: "shelter",
    step: "STEP 3",
    title: "Shelter (Phone)",
    tip: "Who: Night Shelter Manager. Report tonight's demand or rain damage, and confirm exact blanket counts with a 6-digit code.",
    icon: Building2,
  },
  {
    id: "proof",
    step: "STEP 4",
    title: "Issue Simulator",
    tip: "Who: Judges & Reviewers. Trigger live double-claim races, no-show timeouts, mid-route reroutes, and compare planner performance.",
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
        <h1 className="entry-headline" style={{ fontSize: "clamp(2.2rem, 5vw, 3.8rem)" }}>
          Every blanket accounted for.
        </h1>
        <InfoTip
          label="About WarmGrid"
          text="WarmGrid coordinates emergency blanket drops across Delhi shelters—preventing double claims, dropped pickups, and neglected outer zones. Start at Step 1 (Coordinator) or test guarantees in Issue Simulator."
        />
      </div>

      <div className="entry-live-line mono" aria-label="Live System Summary">
        {totalAvail} units in depots · {coolingZones} zones cooling down · stock{" "}
        {state.invariant.ok ? "OK" : "FAIL"}
      </div>

      <div className="entry-actions">
        <button
          type="button"
          className="btn btn-ember btn-thumb"
          style={{ width: "auto", minWidth: "240px" }}
          onClick={() => onNavigate("coordinator")}
        >
          <span>Start Guided Walkthrough</span>
          <ArrowRight size={16} strokeWidth={2} />
        </button>
        <button type="button" className="btn btn-thumb" style={{ width: "auto" }} onClick={() => onNavigate("proof")}>
          <ShieldCheck size={16} strokeWidth={1.8} />
          <span>Open Issue Simulator</span>
        </button>
        <button type="button" className="btn-ghost row-gap" onClick={onReset} disabled={busy}>
          <RotateCcw size={13} strokeWidth={1.8} />
          <span>Reset demo data</span>
        </button>
      </div>

      <div className="tour-strip" aria-label="Role Doors">
        <div className="row-gap" style={{ justifyContent: "space-between" }}>
          <div className="row-gap">
            <strong className="condensed" style={{ fontSize: "1.05rem" }}>
              Pick a Role
            </strong>
            <InfoTip
              label="Role flow info"
              text="Follow Steps 1 to 4 in order: Coordinator plans drops -> Volunteer claims & delivers -> Shelter verifies 6-digit code -> Issue Simulator tests failures."
            />
          </div>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate("zones")}>
            <CloudRain size={13} strokeWidth={1.8} />
            <span>Weather &amp; Zone Map</span>
          </button>
        </div>

        <div className="tour-grid">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <span key={card.id} className="tip-host" style={{ width: "100%" }}>
                <button
                  type="button"
                  className="tour-card"
                  style={{ width: "100%" }}
                  title={card.tip}
                  onClick={() => onNavigate(card.id)}
                >
                  <span className="mono tour-card-step">{card.step}</span>
                  <strong className="tour-card-title">
                    <Icon size={15} strokeWidth={1.8} />
                    <span>{card.title}</span>
                  </strong>
                </button>
                <span className="info-tip-bubble" role="tooltip">
                  {card.tip}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <footer className="provenance-strip">
        <span className="mono">
          DUSIB shelter list (16 Dec) · Simulated demand &amp; stock · Weather: {weatherMode}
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
