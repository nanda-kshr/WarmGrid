import { ArrowRight, Compass } from "lucide-react";
import type { ScreenId } from "../types";

interface RoleGuideBannerProps {
  role: string;
  stepLabel: string;
  who: string;
  why: string;
  nextAction: string;
  nextScreen?: { id: ScreenId; label: string };
  onNavigate: (screen: ScreenId) => void;
}

/** Displays plain-English context on every view: who uses it, why it exists, and what to click next. */
export function RoleGuideBanner({
  role,
  stepLabel,
  who,
  why,
  nextAction,
  nextScreen,
  onNavigate,
}: RoleGuideBannerProps) {
  return (
    <section className="role-guide-banner" aria-label={`${role} guide`}>
      <div className="role-guide-main">
        <div className="row-gap">
          <span className="chip chip-ember-solid">{stepLabel}</span>
          <strong className="condensed role-guide-title">{role}</strong>
          <span className="mono muted">Who: {who}</span>
        </div>
        <p className="role-guide-why">
          <b>Why use this:</b> {why}
        </p>
        <p className="role-guide-next mono">
          <b>Next step:</b> {nextAction}
        </p>
      </div>

      <div className="role-guide-actions">
        <button type="button" className="btn btn-sm" onClick={() => onNavigate("landing")}>
          <Compass size={12} strokeWidth={1.8} />
          <span>All roles</span>
        </button>
        {nextScreen && (
          <button type="button" className="btn btn-ember btn-sm" onClick={() => onNavigate(nextScreen.id)}>
            <span>{nextScreen.label}</span>
            <ArrowRight size={12} strokeWidth={2} />
          </button>
        )}
      </div>
    </section>
  );
}
