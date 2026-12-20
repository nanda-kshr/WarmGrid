import type { DashboardData, RescueRecord } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

interface CommandCentreViewProps {
  data: DashboardData;
  onOpenReport: (id: string) => void;
  onOpenCase: (id: string) => void;
  onNavigateTab: (tab: 'reports' | 'cases' | 'map' | 'shelters') => void;
}

export function CommandCentreView({
  data,
  onOpenReport,
  onOpenCase,
  onNavigateTab,
}: CommandCentreViewProps) {
  const { kpis } = data;
  const topFive: RescueRecord[] = data.needsAttention.slice(0, 5);

  return (
    <div className="space-y-4">
      {/* 3 Big KPI Tiles */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('reports')}
          className="min-h-[88px] text-left bg-slate-900 hover:bg-slate-800/80 border border-slate-800 rounded-xl p-4 transition"
        >
          <div className="text-sm text-slate-400">Pending Reports</div>
          <div className="text-2xl font-bold text-white mt-1">{kpis.pendingReports}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('cases')}
          className="min-h-[88px] text-left bg-slate-900 hover:bg-slate-800/80 border border-slate-800 rounded-xl p-4 transition"
        >
          <div className="text-sm text-slate-400">Active Cases</div>
          <div className="text-2xl font-bold text-cyan-400 mt-1">{kpis.activeCases}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('cases')}
          className="min-h-[88px] text-left bg-slate-900 hover:bg-slate-800/80 border border-slate-800 rounded-xl p-4 transition"
        >
          <div className="text-sm text-slate-400">SLA Breaches</div>
          <div
            className={`text-2xl font-bold mt-1 ${
              kpis.slaBreaches > 0 ? 'text-cyan-300' : 'text-white'
            }`}
          >
            {kpis.slaBreaches}
          </div>
        </button>
      </div>

      {/* One Row of Tappable Resource Chips */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onNavigateTab('map')}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sm font-semibold text-slate-200"
        >
          Volunteers free:{' '}
          <span className="text-cyan-400">
            {kpis.freeVolunteers}/{kpis.totalVolunteers}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('shelters')}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sm font-semibold text-slate-200"
        >
          Beds H/A:{' '}
          <span className="text-cyan-400">
            {kpis.freeHumanBeds}H / {kpis.freeAnimalBeds}A
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('shelters')}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-sm font-semibold text-slate-200"
        >
          Blankets: <span className="text-cyan-400">{kpis.blanketsInStock}</span>
        </button>
      </div>

      {/* Needs Attention (capped at 5) + Desktop (>=1200px) Map Preview */}
      <div className="grid grid-cols-1 min-[1200px]:grid-cols-12 gap-4">
        <div className="min-[1200px]:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Needs attention</h2>
            <button
              type="button"
              onClick={() =>
                onNavigateTab(kpis.pendingReports > 0 ? 'reports' : 'cases')
              }
              className="min-h-[44px] px-3 rounded-xl text-sm font-semibold text-cyan-400 hover:text-cyan-300"
            >
              View all ({data.needsAttention.length})
            </button>
          </div>

          {topFive.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              All clear. Use the Demo menu (...) to seed or inject reports.
            </p>
          ) : (
            <div className="space-y-2">
              {topFive.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    item.entityType === 'REPORT'
                      ? onOpenReport(item.id)
                      : onOpenCase(item.id)
                  }
                  className="w-full min-h-[56px] text-left rounded-xl bg-slate-950 hover:bg-slate-800/70 border border-slate-800 p-3 flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge band={item.priorityBand} score={item.priorityScore} />
                      <span className="text-sm font-mono text-slate-400">{item.trackingCode}</span>
                      <span className="text-sm text-cyan-300 font-semibold">{item.status}</span>
                    </div>
                    <p className="text-sm text-slate-100 truncate">{item.translatedText}</p>
                  </div>
                  <span className="text-sm font-semibold text-cyan-400 shrink-0">&rarr;</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Map preview ONLY on >=1200px */}
        <div className="hidden min-[1200px]:block min-[1200px]:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Delhi NCR Map</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('map')}
              className="min-h-[44px] px-3 text-sm font-semibold text-cyan-400"
            >
              Expand &rarr;
            </button>
          </div>
          <LiveMap
            items={data.needsAttention}
            volunteers={data.volunteers}
            shelters={data.shelters}
            weather={data.weather}
            heightClass="h-[340px]"
          />
        </div>
      </div>
    </div>
  );
}
