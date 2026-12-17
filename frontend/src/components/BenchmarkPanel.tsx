import type { BenchmarkResponse } from "../types";

interface Props {
  benchmark: BenchmarkResponse | null;
  loading: boolean;
  onRefresh: () => void;
}

export function BenchmarkPanel({ benchmark, loading, onRefresh }: Props) {
  return (
    <section className="panel" aria-label="Optimization Benchmark">
      <div className="panel-header">
        <h2>Min-Cost-Flow vs. Nearest-First Benchmark</h2>
        <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={loading}>
          {loading ? "Running..." : "Re-run Solver"}
        </button>
      </div>

      {!benchmark ? (
        <p className="muted">Loading benchmark data...</p>
      ) : (
        <>
          <div className="benchmark-bars">
            <div className="bench-row">
              <div className="bench-label">
                <span>WarmGrid Min-Cost Flow (Critical Shelters)</span>
                <b>{benchmark.warmgrid_mcf.metrics.critical_fulfillment_pct}%</b>
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill bar-mcf"
                  style={{ width: `${benchmark.warmgrid_mcf.metrics.critical_fulfillment_pct}%` }}
                />
              </div>
            </div>

            <div className="bench-row">
              <div className="bench-label">
                <span>Greedy Nearest-First (Critical Shelters)</span>
                <b>{benchmark.nearest_first.metrics.critical_fulfillment_pct}%</b>
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill bar-nf"
                  style={{ width: `${benchmark.nearest_first.metrics.critical_fulfillment_pct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="bench-summary-grid">
            <div>
              <span className="muted">Critical Gain</span>
              <strong className="gain-text">+{benchmark.critical_gain_pct_points} pts</strong>
            </div>
            <div>
              <span className="muted">MCF Dispatched</span>
              <strong>
                {benchmark.warmgrid_mcf.metrics.total_fulfilled} / {benchmark.warmgrid_mcf.metrics.total_demand}
              </strong>
            </div>
            <div>
              <span className="muted">Avg Dist (MCF vs NF)</span>
              <strong>
                {benchmark.warmgrid_mcf.metrics.avg_distance_km} vs {benchmark.nearest_first.metrics.avg_distance_km} km
              </strong>
            </div>
          </div>

          <div className="alloc-list">
            <h4>Recommended Dispatch Plan (Live Graph)</h4>
            {benchmark.warmgrid_mcf.allocations.length === 0 ? (
              <p className="muted">No remaining hub stock or unmet demand to route.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Hub</th>
                    <th>Shelter</th>
                    <th>Urgency</th>
                    <th>Qty</th>
                    <th>Dist</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.warmgrid_mcf.allocations.map((row) => (
                    <tr key={`${row.hub_id}-${row.shelter_id}`}>
                      <td>{row.hub_id}</td>
                      <td>{row.shelter_name}</td>
                      <td>
                        <span className={`pill pill-${row.urgency.toLowerCase()}`}>{row.urgency}</span>
                      </td>
                      <td><b>{row.qty}</b></td>
                      <td>{row.distance_km} km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
}
