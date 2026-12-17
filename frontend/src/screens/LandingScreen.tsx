import { ArrowRight, RotateCcw, ShieldCheck, Smartphone, Sliders, Building2 } from "lucide-react";
import type { ScreenId } from "../types";

interface Props {
  onNavigate: (screen: ScreenId) => void;
  onReset: () => void;
  busy: boolean;
}

export function LandingScreen({ onNavigate, onReset, busy }: Props) {
  return (
    <section className="landing-wrap" aria-label="WarmGrid Demo Entry">
      <div className="landing-hero panel">
        <div className="badge-row">
          <span className="badge badge-aws">Shelter metadata: DUSIB (real coordinates)</span>
          <span className="badge badge-sim">Demand &amp; volunteers: simulated</span>
          <span className="badge badge-ok">No login required</span>
        </div>

        <h1 className="landing-title">WarmGrid</h1>
        <p className="landing-pitch">
          A winter blanket relief coordinator where <strong>every blanket is accounted for at every moment</strong>—even
          when volunteers race for the same bundle, no-show after claiming, or a shelter&apos;s needs change mid-route.
        </p>

        <div className="btn-row">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => onNavigate("ops")}>
            Try the live demo <ArrowRight size={17} />
          </button>
          <button type="button" className="btn btn-danger-outline" onClick={onReset} disabled={busy}>
            <RotateCcw size={15} /> Reset demo
          </button>
        </div>
      </div>

      <div className="screen-cards-grid">
        <button type="button" className="screen-card" onClick={() => onNavigate("ops")}>
          <div className="screen-card-head">
            <ShieldCheck size={20} className="text-green" />
            <span className="badge badge-ok">Judges &amp; Engineers</span>
          </div>
          <h3>Ops / Proof Panel</h3>
          <p>Trigger simultaneous claim races, lease no-shows, demand changes, partial custody disputes &amp; live benchmarks.</p>
        </button>

        <button type="button" className="screen-card" onClick={() => onNavigate("coordinator")}>
          <div className="screen-card-head">
            <Sliders size={20} className="text-blue" />
            <span className="badge badge-aws">Desktop Console</span>
          </div>
          <h3>Coordinator Console</h3>
          <p>Priority-scored shelters with &quot;Why&quot; breakdowns, Min-Cost-Flow plan generation, overrides &amp; reroute approval.</p>
        </button>

        <button type="button" className="screen-card" onClick={() => onNavigate("volunteer")}>
          <div className="screen-card-head">
            <Smartphone size={20} className="text-amber" />
            <span className="badge badge-sim">Phone View</span>
          </div>
          <h3>Volunteer View</h3>
          <p>Claim open pickups, watch the 15-minute lease countdown, confirm collection, handle reroutes &amp; deliver.</p>
        </button>

        <button type="button" className="screen-card" onClick={() => onNavigate("shelter")}>
          <div className="screen-card-head">
            <Building2 size={20} className="text-blue" />
            <span className="badge badge-sim">Phone View</span>
          </div>
          <h3>Shelter Confirm Page</h3>
          <p>Update tonight&apos;s blanket need &amp; cold exposure, and verify physical handoff with a 6-digit custody code.</p>
        </button>
      </div>
    </section>
  );
}
