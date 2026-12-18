import { ArrowRight, Compass } from "lucide-react";
import type { ScreenId } from "../types";
import { InfoTip } from "./InfoTip";

interface RoleGuideBannerProps {
  title: string;
  tip: string;
  rightSlot?: React.ReactNode;
  nextScreen?: { id: ScreenId; label: string };
  onNavigate: (screen: ScreenId) => void;
}

/** Single-line page title row with an info tooltip and optional next-step action. */
export function RoleGuideBanner({
  title,
  tip,
  rightSlot,
  nextScreen,
  onNavigate,
}: RoleGuideBannerProps) {
  return (
    <header className="compact-page-head" aria-label={title}>
      <div className="row-gap">
        <h1 className="compact-page-title">{title}</h1>
        <InfoTip text={tip} label={`${title} info`} />
      </div>

      <div className="row-gap">
        {rightSlot}
        <button type="button" className="btn btn-sm" onClick={() => onNavigate("landing")}>
          <Compass size={12} strokeWidth={1.8} />
          <span>Start</span>
        </button>
        {nextScreen && (
          <button type="button" className="btn btn-ember btn-sm" onClick={() => onNavigate(nextScreen.id)}>
            <span>{nextScreen.label}</span>
            <ArrowRight size={12} strokeWidth={2} />
          </button>
        )}
      </div>
    </header>
  );
}
