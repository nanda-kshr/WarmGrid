import { useEffect, useState } from "react";
import type { KitComparison, Shelter } from "../types";

interface Props {
  site: Shelter;
  minTempC: number;
  initialQty: number;
  onBuildKit: (payload: { target_warmth: number; min_temp_c: number; exposure: string }) => Promise<KitComparison>;
  onAccept: (kitLabel: string, qty: number) => void;
  onClose: () => void;
}

export function KitDrawer({ site, minTempC, initialQty, onBuildKit, onAccept, onClose }: Props) {
  const [targetQty, setTargetQty] = useState(initialQty);
  const [exposure, setExposure] = useState(site.exposure || "Open air");
  const [editing, setEditing] = useState(false);
  const [comparison, setComparison] = useState<KitComparison | null>(null);

  useEffect(() => {
    let active = true;
    onBuildKit({ target_warmth: targetQty, min_temp_c: minTempC, exposure })
      .then((res) => {
        if (active) setComparison(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [targetQty, minTempC, exposure, onBuildKit]);

  const required = comparison?.required_warmth ?? targetQty;
  const rebuilt = comparison?.rebuilt_kit.warmth_units ?? targetQty;
  const pct = Math.min(100, Math.round((rebuilt / Math.max(1, required)) * 100));

  return (
    <div className="drawer-backdrop" role="dialog" aria-label="Kit Builder Drawer">
      <div className="kit-drawer">
        <div className="panel-title-row">
          <h2>Kit Builder Requisition</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="ledger-panel mono" style={{ fontSize: "0.8rem" }}>
          Site: <b>{site.name}</b> · Exposure: <b>{exposure}</b> · Min temp: <b>{minTempC} °C</b>
        </div>

        {editing && (
          <div className="ledger-panel row-gap">
            <label>
              Target Warmth Units
              <input
                aria-label="Target Warmth Units"
                type="number"
                min={5}
                max={100}
                value={targetQty}
                onChange={(e) => setTargetQty(Math.max(5, Number(e.target.value)))}
              />
            </label>
            <label>
              Exposure
              <select aria-label="Exposure Type" value={exposure} onChange={(e) => setExposure(e.target.value)}>
                <option value="Open air">Open air</option>
                <option value="Tent">Tent</option>
                <option value="Subway">Subway</option>
              </select>
            </label>
          </div>
        )}

        <div className="kit-compare">
          <div className="kit-col">
            <div className="condensed muted">Ordered (Naive)</div>
            <p className="mono">{comparison?.ordered_naive.label || `${targetQty} × charity blanket (<1 kg)`}</p>
            <strong className="mono text-red">
              = {comparison?.ordered_naive.warmth_units ?? roundUnits(targetQty * 0.4)} warmth units
            </strong>
          </div>
          <div className="kit-col">
            <div className="condensed muted">Rebuilt Thermal Kit</div>
            <p className="mono">
              {comparison?.rebuilt_kit.label || `${Math.round(targetQty * 0.5)} × wool 2 kg + ${Math.round(targetQty * 0.5)} × ground mat`}
            </p>
            <strong className="mono text-green">
              = {rebuilt} warmth units
            </strong>
          </div>
        </div>

        <div>
          <div className="why-meter-head mono">
            <span>Warmth Meter ({rebuilt} / {required} required)</span>
            <span>{pct}%</span>
          </div>
          <div className="meter-track">
            <div className="meter-fill meter-fill-green" style={{ width: `${pct}%` }} />
            <div className="meter-marker" style={{ left: "98%" }} title="Required" />
          </div>
        </div>

        {comparison?.thin_blanket_blocked && (
          <div className="error-strip mono" role="status">
            {comparison.warning}
          </div>
        )}

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-ember"
            onClick={() =>
              onAccept(
                comparison?.rebuilt_kit.label || `${targetQty} wool 2 kg + ground mats`,
                targetQty
              )
            }
          >
            Accept kit
          </button>
          <button type="button" className="btn" onClick={() => setEditing((v) => !v)}>
            {editing ? "Done editing" : "Edit"}
          </button>
        </div>
      </div>
    </div>
  );
}

function roundUnits(n: number): number {
  return Math.round(n * 10) / 10;
}
