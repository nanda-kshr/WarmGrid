import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { InvariantReport } from "../types";

interface Props {
  invariant: InvariantReport;
}

export function InvariantBanner({ invariant }: Props) {
  const { ok, totals, cross_check_ok } = invariant;

  return (
    <section
      aria-label="Conservation Invariant Auditor"
      className={`invariant-bar ${ok ? "invariant-ok" : "invariant-fail"}`}
    >
      <div className="invariant-status">
        {ok ? <CheckCircle2 size={20} /> : <ShieldAlert size={20} />}
        <div>
          <strong>
            {ok ? "INVARIANT VERIFIED" : "INVARIANT VIOLATION DETECTED"}
          </strong>
          <span className="mono equation-pill">{invariant.equation}</span>
        </div>
      </div>

      <div className="invariant-metrics">
        <span>Avail: <b>{totals.available}</b></span>
        <span>Reserved: <b>{totals.reserved}</b></span>
        <span>In Transit: <b>{totals.in_transit}</b></span>
        <span>Delivered: <b>{totals.delivered}</b></span>
        <span>Disputed: <b>{totals.disputed}</b></span>
        <span>Total: <b>{totals.total_received}</b></span>
        <span className={`badge ${cross_check_ok ? "badge-ok" : "badge-warn"}`}>
          Cross-Check: {cross_check_ok ? "PASS" : "MISMATCH"}
        </span>
      </div>
    </section>
  );
}
