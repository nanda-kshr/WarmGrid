import { AlertTriangle, ChevronRight } from 'lucide-react';
import type { DashboardData, RescueRecord } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

interface CommandCentreViewProps {
  data: DashboardData;
  onOpenReport: (id: string) => void;
  onOpenCase: (id: string) => void;
  onNavigateTab: (tab: 'reports' | 'cases' | 'map' | 'shelters') => void;
  onOpenAlertSheet: () => void;
  showAnalytics?: boolean;
}

export function CommandCentreView({
  data,
  onOpenReport,
  onOpenCase,
  onNavigateTab,
  onOpenAlertSheet,
  showAnalytics = false,
}: CommandCentreViewProps) {
  const { kpis, weather } = data;
  const topFive: RescueRecord[] = data.needsAttention.slice(0, 5);

  // Analytics derived from live reports + cases + shelters
  const allRecords = [...(data.reports || []), ...(data.cases || [])];
  const prioCounts = { P0: 0, P1: 0, P2: 0, P3: 0 };
  let humanCount = 0;
  let animalCount = 0;
  for (const r of allRecords) {
    if (r.priorityBand in prioCounts) {
      prioCounts[r.priorityBand as keyof typeof prioCounts] += 1;
    }
    if (r.category.startsWith('ANIMAL')) animalCount += 1;
    else humanCount += 1;
  }
  const maxPrio = Math.max(1, ...Object.values(prioCounts));
  const totalSubject = Math.max(1, humanCount + animalCount);
  const humanPct = Math.round((humanCount / totalSubject) * 100);
  const animalPct = 100 - humanPct;

  const prioBars: Array<{ band: keyof typeof prioCounts; color: string }> = [
    { band: 'P0', color: '#DC2626' },
    { band: 'P1', color: '#EA580C' },
    { band: 'P2', color: '#CA8A04' },
    { band: 'P3', color: '#2563EB' },
  ];

  return (
    <div className="space-y-4">
      {/* Big Horizontal Cold Wave Alert Button */}
      <button
        type="button"
        onClick={onOpenAlertSheet}
        className="w-full min-h-[60px] rounded-xl bg-[#FCE9D4] hover:bg-[#F8DFC0] border border-[#F0C896] px-4 py-3 flex items-center justify-between gap-3 text-left transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <AlertTriangle className="w-5 h-5 text-[#7C3A06] shrink-0" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[#7C3A06] truncate">
              {weather.alertMode === 'NONE'
                ? 'Cold Wave Alert: OFF'
                : `Cold Wave Alert: ${weather.alertMode}`}
            </div>
            <div className="text-[13px] text-[#7C3A06] truncate">
              {weather.alerts?.[0]?.title || 'Tap to view source, poll SACHET, or change alert mode'}
            </div>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#7C3A06] shrink-0" />
      </button>

      {/* 3 Big KPI Tiles */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('reports')}
          className="min-h-[88px] text-left wr-card hover:bg-[#F3EDE0] p-4 transition"
        >
          <div className="text-[13px] text-[#7A7164]">Pending Reports</div>
          <div className="text-[28px] font-semibold text-[#2B2620] mt-1 tabular-nums leading-tight">
            {kpis.pendingReports}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('cases')}
          className="min-h-[88px] text-left wr-card hover:bg-[#F3EDE0] p-4 transition"
        >
          <div className="text-[13px] text-[#7A7164]">Active Cases</div>
          <div className="text-[28px] font-semibold text-[#0F766E] mt-1 tabular-nums leading-tight">
            {kpis.activeCases}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('cases')}
          className="min-h-[88px] text-left wr-card hover:bg-[#F3EDE0] p-4 transition"
        >
          <div className="text-[13px] text-[#7A7164]">SLA Breaches</div>
          <div className="text-[28px] font-semibold text-[#2B2620] mt-1 tabular-nums leading-tight">
            {kpis.slaBreaches}
          </div>
        </button>
      </div>

      {/* One Row of Tappable Resource Chips */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onNavigateTab('map')}
          className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#2B2620] tabular-nums"
        >
          Volunteers free:{' '}
          <span className="text-[#0F766E]">
            {kpis.freeVolunteers}/{kpis.totalVolunteers}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('shelters')}
          className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#2B2620] tabular-nums"
        >
          Beds H/A:{' '}
          <span className="text-[#0F766E]">
            {kpis.freeHumanBeds}H / {kpis.freeAnimalBeds}A
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('shelters')}
          className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] font-semibold text-[#2B2620] tabular-nums"
        >
          Blankets: <span className="text-[#0F766E]">{kpis.blanketsInStock}</span>
        </button>
      </div>

      {/* Senior / Coordinator Analytics Graphs */}
      {showAnalytics && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Graph 1: Cases & Reports by Priority */}
          <div className="wr-card p-4 space-y-3">
            <div className="text-[18px] font-semibold text-[#2B2620]">Priority Distribution</div>
            <div className="space-y-2.5">
              {prioBars.map(({ band, color }) => {
                const count = prioCounts[band];
                const pct = Math.round((count / maxPrio) * 100);
                return (
                  <div key={band} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-semibold text-[#2B2620]">{band}</span>
                      <span className="text-[#7A7164] tabular-nums">{count}</span>
                    </div>
                    <div className="h-2.5 rounded-xl bg-[#F3EDE0] overflow-hidden border border-[#E7DFCF]">
                      <div
                        className="h-full rounded-xl"
                        style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Graph 2: Human vs Animal Split */}
          <div className="wr-card p-4 space-y-3">
            <div className="text-[18px] font-semibold text-[#2B2620]">Human vs Animal</div>
            <div className="h-5 rounded-xl bg-[#F3EDE0] overflow-hidden border border-[#E7DFCF] flex">
              <div
                className="h-full bg-[#0F766E]"
                style={{ width: `${humanPct}%` }}
                title={`Human: ${humanCount}`}
              />
              <div
                className="h-full bg-[#15803D]"
                style={{ width: `${animalPct}%` }}
                title={`Animal: ${animalCount}`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3">
                <div className="text-[13px] text-[#7A7164]">Human</div>
                <div className="text-[28px] font-semibold text-[#0F766E] tabular-nums leading-tight">
                  {humanCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3">
                <div className="text-[13px] text-[#7A7164]">Animal</div>
                <div className="text-[28px] font-semibold text-[#15803D] tabular-nums leading-tight">
                  {animalCount}
                </div>
              </div>
            </div>
          </div>

          {/* Graph 3: Shelter Occupancy */}
          <div className="wr-card p-4 space-y-3">
            <div className="text-[18px] font-semibold text-[#2B2620]">Shelter Occupancy</div>
            <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
              {data.shelters.map((s) => {
                const cap = s.shelterType === 'ANIMAL' ? s.animalCapacity : s.humanCapacity;
                const occ =
                  s.shelterType === 'ANIMAL'
                    ? s.animalOccupied + s.animalReserved
                    : s.humanOccupied + s.humanReserved;
                const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0;
                const barColor = pct > 90 ? '#DC2626' : pct > 70 ? '#CA8A04' : '#0F766E';
                return (
                  <div key={s.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-[#2B2620] truncate">{s.name.split(' ')[0]}</span>
                      <span className="text-[#7A7164] tabular-nums shrink-0">{pct}%</span>
                    </div>
                    <div className="h-2.5 rounded-xl bg-[#F3EDE0] overflow-hidden border border-[#E7DFCF]">
                      <div
                        className="h-full rounded-xl"
                        style={{ width: `${pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Needs Attention (capped at 5) + Desktop (>=1200px) Map Preview */}
      <div className="grid grid-cols-1 min-[1200px]:grid-cols-12 gap-4">
        <div className="min-[1200px]:col-span-7 wr-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-semibold text-[#2B2620]">Needs attention</h2>
            <button
              type="button"
              onClick={() => onNavigateTab(kpis.pendingReports > 0 ? 'reports' : 'cases')}
              className="min-h-[44px] px-3 rounded-xl text-[13px] font-semibold text-[#0F766E] hover:text-[#115E59] tabular-nums"
            >
              View all ({data.needsAttention.length})
            </button>
          </div>

          {topFive.length === 0 ? (
            <p className="text-[15px] text-[#7A7164] py-6 text-center">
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
                  className="w-full min-h-[56px] text-left rounded-xl bg-[#FAF6EE] hover:bg-[#F3EDE0] border border-[#E7DFCF] p-3 flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge band={item.priorityBand} score={item.priorityScore} />
                      <span className="text-[13px] text-[#2B2620] tabular-nums">
                        {item.trackingCode}
                      </span>
                      <span className="text-[13px] text-[#0F766E] font-semibold">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[15px] text-[#2B2620] truncate">{item.translatedText}</p>
                  </div>
                  <span className="text-[15px] font-semibold text-[#0F766E] shrink-0">&rarr;</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Map preview ONLY on >=1200px */}
        <div className="hidden min-[1200px]:block min-[1200px]:col-span-5 wr-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-semibold text-[#2B2620]">Delhi NCR Map</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('map')}
              className="min-h-[44px] px-3 text-[13px] font-semibold text-[#0F766E]"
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
