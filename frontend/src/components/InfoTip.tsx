import { Info } from "lucide-react";
import { useState } from "react";

interface InfoTipProps {
  text: string;
  label?: string;
}

/** Compact info trigger that keeps taglines and technical explanations inside an accessible tooltip. */
export function InfoTip({ text, label = "More info" }: InfoTipProps) {
  const [pinned, setPinned] = useState(false);

  return (
    <span
      className={`info-tip-wrap ${pinned ? "info-tip-pinned" : ""}`}
      onMouseLeave={() => setPinned(false)}
    >
      <button
        type="button"
        className="info-tip-btn"
        aria-label={label}
        title={text}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((p) => !p);
        }}
      >
        <Info size={13} strokeWidth={1.9} />
      </button>
      <span className="info-tip-bubble" role="tooltip">
        {text}
      </span>
    </span>
  );
}
