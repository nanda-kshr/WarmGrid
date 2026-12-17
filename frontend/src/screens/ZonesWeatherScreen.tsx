import { useState } from "react";
import { CloudFog, CloudRain, RefreshCw, Thermometer } from "lucide-react";
import { RoleGuideBanner } from "../components/RoleGuideBanner";
import type { AppState, ScreenId } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onSimulateWeather: (trigger: "HEAVY_RAIN" | "COLD_WAVE" | "FOG_ALERT") => Promise<void>;
  onSyncLiveWeather: () => Promise<void>;
}

const MIN_LAT = 28.50;
const MAX_LAT = 28.88;
const MIN_LON = 77.01;
const MAX_LON = 77.35;

function project(lat: number, lon: number) {
  const x = ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * 560 + 40;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * 340 + 40;
  return { x, y };
}

function emberFill(weight: number): string {
  if (weight >= 0.95) return "#B3261E";
  if (weight >= 0.65) return "#D9531E";
  if (weight >= 0.35) return "#E39B73";
  return "#EBD8C8";
}

export function ZonesWeatherScreen({ state, busy, onNavigate, onSimulateWeather, onSyncLiveWeather }: Props) {
  const [selectedSiteId, setSelectedSiteId] = useState(state.shelters[0]?.shelter_id || "SH-SARAI");
  const selected = state.shelters.find((s) => s.shelter_id === selectedSiteId) || state.shelters[0];
  const weather = state.weather;

  return (
    <div className="ledger-page" aria-label="Zones and Weather">
      <RoleGuideBanner
        stepLabel="CONTEXT VIEW"
        role="Zones & Weather Map"
        who="Operations & Weather Planner"
        why="Avoid giving every blanket to famous central spots (hatched cooldown zones) while neglected outer & rail zones freeze, and react immediately to rain."
        nextAction="Click any Delhi zone box to inspect its cooldown & last drop, or click Sync LIVE Delhi / Heavy rain to test automated triggers."
        nextScreen={{ id: "coordinator", label: "Back to Step 1 · Coordinator" }}
        onNavigate={onNavigate}
      />
      {/* Top Weather Strip */}
      <div className="weather-strip">
        <div className="row-gap mono">
          {weather?.current_temp_c && <span>Now: <b>{weather.current_temp_c} °C</b></span>}
          <span>Min temp: <b>{weather?.min_temp_c ?? "6.4"} °C</b></span>
          <span>24h rainfall: <b>{weather?.rainfall_24h_mm ?? "0.0"} mm</b></span>
          <span>Alert: <b>{weather?.alert ?? "Cold Day Alert"}</b></span>
          <span className={`chip ${weather?.mode === "LIVE" ? "chip-green" : "chip-amber"}`}>
            {weather?.mode || "REPLAY"}
          </span>
        </div>

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={onSyncLiveWeather}
          >
            <RefreshCw size={12} strokeWidth={1.8} /> Sync LIVE Delhi
          </button>
          <span className="muted mono">Simulate:</span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onSimulateWeather("HEAVY_RAIN")}
          >
            <CloudRain size={12} strokeWidth={1.8} /> Heavy rain
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onSimulateWeather("COLD_WAVE")}
          >
            <Thermometer size={12} strokeWidth={1.8} /> Cold wave forecast
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onSimulateWeather("FOG_ALERT")}
          >
            <CloudFog size={12} strokeWidth={1.8} /> Fog alert
          </button>
        </div>
      </div>

      <div className="zones-split">
        {/* Left 65%: Desaturated Delhi Zone Grid Map */}
        <section className="ledger-panel">
          <div className="panel-title-row">
            <h2>Delhi Zone Under-Service &amp; Cooldown Map</h2>
            <span className="mono muted">Single-hue ramp · Hatch = Cooldown</span>
          </div>

          <svg viewBox="0 0 640 420" className="zones-svg" role="img" aria-label="Delhi Zone Map">
            <defs>
              <pattern id="cooldownHatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0" x2="0" y2="8" stroke="#5A554B" strokeWidth="2" />
              </pattern>
            </defs>

            {/* Desaturated background grid streets */}
            {[80, 160, 240, 320].map((y) => (
              <line key={y} x1="20" y1={y} x2="620" y2={y} stroke="#D8D1C4" strokeWidth="1" />
            ))}
            {[120, 240, 360, 480].map((x) => (
              <line key={x} x1={x} y1="20" x2={x} y2="400" stroke="#D8D1C4" strokeWidth="1" />
            ))}

            {/* Zone cells around each site */}
            {state.shelters.map((s) => {
              const p = project(Number(s.lat), Number(s.lon));
              const weight = Number(s.under_service_weight ?? 0.5);
              const cooling = Number(s.cooldown_hours || 0) > 0;
              const isSel = s.shelter_id === selected?.shelter_id;
              return (
                <g
                  key={s.shelter_id}
                  transform={`translate(${p.x - 42}, ${p.y - 26})`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedSiteId(s.shelter_id)}
                >
                  <rect
                    width="84"
                    height="52"
                    rx="2"
                    fill={emberFill(weight)}
                    stroke={isSel ? "#1B1B1B" : "#9E9587"}
                    strokeWidth={isSel ? "2.5" : "1"}
                  />
                  {cooling && (
                    <rect width="84" height="52" rx="2" fill="url(#cooldownHatch)" opacity="0.45" />
                  )}
                  <text x="6" y="16" fontSize="10" fontWeight="700" fill="#1B1B1B">
                    {s.name.slice(0, 14)}
                  </text>
                  <text x="6" y="30" fontSize="9" fontFamily="monospace" fill="#1B1B1B">
                    {cooling ? `cooling ${s.cooldown_hours}h` : `wt ${weight}`}
                  </text>
                  {(s.node_type === "Rail corridor" || s.zone.includes("Outer")) && (
                    <text x="6" y="44" fontSize="8" fontFamily="monospace" fill="#1B1B1B">
                      [{s.node_type === "Rail corridor" ? "RAIL" : "OUTER"}]
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </section>

        {/* Right 35%: Selected Zone Detail + Weather Triggers Timeline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <section className="ledger-panel" aria-label="Selected Zone Details">
            <div className="panel-title-row">
              <h2>Zone Inspector</h2>
              <span className="chip chip-neutral">{selected?.zone}</span>
            </div>
            {selected && (
              <div className="mono" style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "6px" }}>
                <div><b>{selected.name}</b> ({selected.node_type || "Shelter"})</div>
                <div>Last drop: {selected.last_drop_summary || "No drop recorded"}</div>
                <div>Under-service weight: <b>{selected.under_service_weight ?? 1.0}</b> (Zone factor {selected.zone_factor}×)</div>
                <div>
                  Cooldown remaining:{" "}
                  <b className={Number(selected.cooldown_hours) > 0 ? "text-amber" : "text-green"}>
                    {Number(selected.cooldown_hours || 0) > 0 ? `${selected.cooldown_hours}h` : "0h (Eligible)"}
                  </b>
                </div>
                <div>
                  Driving rule:{" "}
                  {Number(selected.cooldown_hours || 0) > 0
                    ? "RECENT_DROP_COOLDOWN"
                    : selected.urgency === "CRITICAL"
                    ? "CRITICAL_EXPOSURE_PRIORITY"
                    : "HIGH_UNMET_SHARE"}
                </div>
              </div>
            )}
          </section>

          <section className="ledger-panel" aria-label="Weather Triggers">
            <div className="panel-title-row">
              <h2>Triggers Timeline</h2>
              <span className="mono muted">{weather?.triggers.length || 0} active</span>
            </div>
            {(weather?.triggers || []).map((t, i) => (
              <div key={`${t.code}-${i}`} className="trigger-row">
                <div className="row-gap">
                  <span className="chip chip-amber">{t.code}</span>
                  <span className="mono muted">{t.timestamp}</span>
                </div>
                <p style={{ margin: "4px 0 0" }}>{t.impact}</p>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
