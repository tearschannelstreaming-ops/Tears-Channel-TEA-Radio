import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  Cell,
  ScatterChart,
  Scatter,
  ZAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import { Flame, Target, Gauge, Gavel, ArrowRight, CheckCircle2 } from 'lucide-react';
import { SuperBowlAdSlot, SuperBowlBidEntry } from '../utils/adSplashConfig';

export interface BidDensitySlotInput {
  slot: SuperBowlAdSlot;
  shortName: string;
  impressions: number;
  clicks: number;
  ctr: number;
}

interface SuperBowlBidDensityComparisonProps {
  slots: BidDensitySlotInput[];
  recentBids: SuperBowlBidEntry[];
  onOpenSuperBowlAuction?: () => void;
}

interface ComputedSlotDensity {
  slotId: string;
  shortName: string;
  fullTitle: string;
  broadcastWindow: string;
  leadingBidder: string;
  reservePrice: number;
  currentBid: number;
  bidPremium: number;
  premiumPct: number;
  minIncrement: number;
  nextMinBid: number;
  bidCount: number;
  recentBidActivity: number;
  estimatedReachNum: number;
  ctr: number;
  densityScore: number;
  tier: 'High Heat' | 'Active' | 'Value Window';
  heatColor: string;
  reachPerThousandDollars: number;
  entryEcpm: number;
  optimizationScore: number;
}

const BROADCAST_WINDOW_LABEL: Record<string, string> = {
  'sb28-init-splash': 'Broadcast Launch',
  'sb28-pregame-30': 'Pre-Game Block',
  'sb28-halftime-60': 'Halftime Peak',
  'sb28-watchparty-qr': 'Full-Game Social QR',
  'sb28-postgame-radio': 'Post-Game & Radio',
};

function parseEstimatedReach(text: string): number {
  const match = text.replace(/,/g, '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 75000;
}

interface ScatterTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ComputedSlotDensity }>;
}

const BidOptimizationScatterTooltip: React.FC<ScatterTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || !payload.length || !payload[0]?.payload) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl bg-[#0b1220] border border-slate-700 p-3 text-xs shadow-2xl space-y-1.5 max-w-[260px]">
      <div className="font-bold text-white leading-snug">{item.fullTitle}</div>
      <div className="text-[11px] font-mono text-slate-400">
        {item.broadcastWindow} · {item.tier}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-slate-800 font-mono tabular-nums text-[11px]">
        <span className="text-slate-400">Bid Density:</span>
        <span className="text-cyan-300 text-right font-bold">{item.densityScore} / 100</span>
        <span className="text-slate-400">Active Bids:</span>
        <span className="text-white text-right">{item.bidCount} bids</span>
        <span className="text-slate-400">Current Bid:</span>
        <span className="text-amber-400 text-right font-bold">${item.currentBid.toLocaleString()}</span>
        <span className="text-slate-400">Next Min Bid:</span>
        <span className="text-emerald-400 text-right font-bold">${item.nextMinBid.toLocaleString()}</span>
        <span className="text-slate-400">Reach / $1k:</span>
        <span className="text-slate-200 text-right">{item.reachPerThousandDollars.toFixed(1)}k viewers</span>
        <span className="text-slate-400">Slot CTR:</span>
        <span className="text-emerald-300 text-right">{item.ctr.toFixed(2)}%</span>
      </div>
    </div>
  );
};

export const SuperBowlBidDensityComparison: React.FC<SuperBowlBidDensityComparisonProps> = ({
  slots,
  recentBids,
  onOpenSuperBowlAuction,
}) => {
  const [targetBudget, setTargetBudget] = useState<number>(5000);

  const densityRows = useMemo<ComputedSlotDensity[]>(() => {
    if (!slots.length) return [];

    const maxBidCount = Math.max(1, ...slots.map((s) => s.slot.bidCount));
    const maxPremiumPct = Math.max(
      10,
      ...slots.map((s) =>
        s.slot.reservePrice > 0
          ? ((s.slot.currentBid - s.slot.reservePrice) / s.slot.reservePrice) * 100
          : 0
      )
    );

    const recentBidCountBySlot = recentBids.reduce<Record<string, number>>((acc, b) => {
      acc[b.slotId] = (acc[b.slotId] || 0) + 1;
      return acc;
    }, {});

    return slots.map(({ slot, shortName, ctr }) => {
      const bidPremium = Math.max(0, slot.currentBid - slot.reservePrice);
      const premiumPct =
        slot.reservePrice > 0 ? Number(((bidPremium / slot.reservePrice) * 100).toFixed(1)) : 0;
      const nextMinBid = slot.currentBid + slot.minIncrement;
      const estimatedReachNum = parseEstimatedReach(slot.estimatedReach);
      const recentBidActivity = recentBidCountBySlot[slot.id] || 0;

      // Normalized 0-100 competitive density combining relative bid volume, reserve markup & recency
      const volumeFactor = (slot.bidCount / maxBidCount) * 52;
      const premiumFactor = (premiumPct / maxPremiumPct) * 33;
      const recencyFactor = Math.min(15, recentBidActivity * 5);
      const densityScore = Math.min(100, Math.max(12, Math.round(volumeFactor + premiumFactor + recencyFactor)));

      const tier: ComputedSlotDensity['tier'] =
        densityScore >= 70 ? 'High Heat' : densityScore >= 45 ? 'Active' : 'Value Window';
      const heatColor =
        tier === 'High Heat' ? '#f43f5e' : tier === 'Active' ? '#fbbf24' : '#34d399';

      // Reach in thousands per $1,000 of next minimum winning bid
      const reachPerThousandDollars =
        nextMinBid > 0 ? Number(((estimatedReachNum / nextMinBid)).toFixed(1)) : 0;
      const entryEcpm =
        estimatedReachNum > 0 ? Number(((nextMinBid / estimatedReachNum) * 1000).toFixed(2)) : 0;

      // Value optimization score rewards high reach-per-dollar, high CTR, and lower bid density
      const optimizationScore = Number(
        (reachPerThousandDollars * 0.55 + ctr * 4.5 + (100 - densityScore) * 0.25).toFixed(1)
      );

      return {
        slotId: slot.id,
        shortName,
        fullTitle: slot.title,
        broadcastWindow: BROADCAST_WINDOW_LABEL[slot.id] || slot.placement,
        leadingBidder: slot.leadingBidder,
        reservePrice: slot.reservePrice,
        currentBid: slot.currentBid,
        bidPremium,
        premiumPct,
        minIncrement: slot.minIncrement,
        nextMinBid,
        bidCount: slot.bidCount,
        recentBidActivity,
        estimatedReachNum,
        ctr,
        densityScore,
        tier,
        heatColor,
        reachPerThousandDollars,
        entryEcpm,
        optimizationScore,
      };
    });
  }, [slots, recentBids]);

  const summary = useMemo(() => {
    if (!densityRows.length) {
      return {
        mostContested: null as ComputedSlotDensity | null,
        bestValue: null as ComputedSlotDensity | null,
        bestUnderBudget: null as ComputedSlotDensity | null,
        avgDensity: 0,
        avgReachEff: 0,
        avgPremiumPct: 0,
      };
    }

    const mostContested = [...densityRows].sort((a, b) => b.densityScore - a.densityScore)[0];
    const bestValue = [...densityRows].sort((a, b) => b.optimizationScore - a.optimizationScore)[0];
    const eligibleUnderBudget = densityRows
      .filter((r) => r.nextMinBid <= targetBudget)
      .sort((a, b) => b.optimizationScore - a.optimizationScore);
    const bestUnderBudget = eligibleUnderBudget[0] || null;

    const avgDensity = Math.round(
      densityRows.reduce((sum, r) => sum + r.densityScore, 0) / densityRows.length
    );
    const avgReachEff = Number(
      (
        densityRows.reduce((sum, r) => sum + r.reachPerThousandDollars, 0) / densityRows.length
      ).toFixed(1)
    );
    const avgPremiumPct = Number(
      (densityRows.reduce((sum, r) => sum + r.premiumPct, 0) / densityRows.length).toFixed(1)
    );

    return {
      mostContested,
      bestValue,
      bestUnderBudget,
      avgDensity,
      avgReachEff,
      avgPremiumPct,
    };
  }, [densityRows, targetBudget]);

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1322] border border-cyan-500/35 space-y-6">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-cyan-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span>SUPER BOWL 2028 AUCTION INTELLIGENCE · COMPETITIVE BID DENSITY</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
            Competitive Bid Density &amp; Slot Optimization Comparison
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Compare auction competition heat, reserve price markups, and audience reach per dollar across every
            Super Bowl 2028 broadcast window to pinpoint high-value winning bids.
          </p>
        </div>

        {/* Budget Optimizer Control */}
        <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 min-w-[250px] space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-xs gap-3">
            <label htmlFor="sb-target-budget" className="text-slate-300 font-medium whitespace-nowrap">
              Target Bid Budget
            </label>
            <span className="font-mono tabular-nums font-bold text-amber-400">
              ${targetBudget.toLocaleString()}
            </span>
          </div>
          <input
            id="sb-target-budget"
            type="range"
            min={2000}
            max={15000}
            step={250}
            value={targetBudget}
            onChange={(e) => setTargetBudget(parseInt(e.target.value, 10))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
          <div className="text-[11px] font-mono text-slate-400 truncate">
            {summary.bestUnderBudget ? (
              <span>
                Optimal pick:{' '}
                <strong className="text-emerald-400">{summary.bestUnderBudget.shortName}</strong> ($
                {summary.bestUnderBudget.nextMinBid.toLocaleString()})
              </span>
            ) : (
              <span className="text-amber-300">Raise budget to meet lowest next bid</span>
            )}
          </div>
        </div>
      </div>

      {/* Top 3 Bid Optimization Intelligence Callouts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Most Contested Slot</span>
            <Flame className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-sm font-bold text-white truncate">
            {summary.mostContested?.shortName || '—'}
          </div>
          <div className="text-xs font-mono tabular-nums text-rose-400">
            Density {summary.mostContested?.densityScore ?? 0}/100 · {summary.mostContested?.bidCount ?? 0} bids · +
            {summary.mostContested?.premiumPct ?? 0}% over reserve
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950/80 border border-emerald-500/30 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Best Value Bid Opportunity</span>
            <Target className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-sm font-bold text-white truncate">
            {summary.bestValue?.shortName || '—'}
          </div>
          <div className="text-xs font-mono tabular-nums text-emerald-400">
            Next bid ${summary.bestValue?.nextMinBid.toLocaleString() ?? 0} ·{' '}
            {summary.bestValue?.reachPerThousandDollars.toFixed(1) ?? 0}k reach / $1k
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Broadcast Competition Index</span>
            <Gauge className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-sm font-bold text-white font-mono tabular-nums">
            {summary.avgDensity} / 100 Portfolio Heat
          </div>
          <div className="text-xs font-mono tabular-nums text-cyan-300">
            Avg +{summary.avgPremiumPct}% above reserve · {summary.avgReachEff}k reach / $1k
          </div>
        </div>
      </div>

      {/* Dual Comparative Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Reserve Price vs Competitive Bid Premium + Bid Density Index */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-white">
              Bid Spread Over Reserve &amp; Competitive Density Index
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Stacked floor vs. competitive markup (left $) paired with live bid density heat (right 0–100).
            </p>
          </div>
          <div className="h-[275px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={densityRows} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: '#334155' }}
                />
                <YAxis
                  yAxisId="usd"
                  stroke="#fbbf24"
                  tick={{ fill: '#cbd5e1', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v}`)}
                />
                <YAxis
                  yAxisId="density"
                  orientation="right"
                  domain={[0, 100]}
                  stroke="#22d3ee"
                  tick={{ fill: '#67e8f9', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1220',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value: unknown, name?: string | number) => {
                    const num = Number(value) || 0;
                    const label = String(name ?? '');
                    if (label === 'Bid Density Index') return [`${num} / 100`, label];
                    return [`$${num.toLocaleString()}`, label];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                <Bar
                  yAxisId="usd"
                  dataKey="reservePrice"
                  name="Reserve Floor ($)"
                  stackId="bid"
                  fill="#334155"
                />
                <Bar
                  yAxisId="usd"
                  dataKey="bidPremium"
                  name="Competitive Markup ($)"
                  stackId="bid"
                  radius={[6, 6, 0, 0]}
                >
                  {densityRows.map((entry) => (
                    <Cell key={entry.slotId} fill={entry.heatColor} />
                  ))}
                </Bar>
                <Line
                  yAxisId="density"
                  type="monotone"
                  dataKey="densityScore"
                  name="Bid Density Index"
                  stroke="#22d3ee"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#22d3ee', strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: '#22d3ee' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Bid Optimization Matrix (Competition Heat vs Reach Efficiency) */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-white">
              Bid Optimization Quadrant — Heat vs. Reach per $1,000 Bid
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Top-left spots offer the highest viewer reach per dollar with lower competitive pressure; bubble size reflects bid count.
            </p>
          </div>
          <div className="h-[275px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 18, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  type="number"
                  dataKey="densityScore"
                  name="Bid Density"
                  domain={[0, 105]}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#334155' }}
                  label={{
                    value: 'Competitive Bid Density (0–100)',
                    position: 'insideBottom',
                    offset: -4,
                    fill: '#64748b',
                    fontSize: 10,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="reachPerThousandDollars"
                  name="Reach / $1k"
                  stroke="#64748b"
                  tick={{ fill: '#cbd5e1', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => `${v}k`}
                />
                <ZAxis type="number" dataKey="bidCount" range={[110, 420]} name="Active Bids" />
                <Tooltip content={<BidOptimizationScatterTooltip />} />
                <ReferenceLine
                  x={summary.avgDensity}
                  stroke="#475569"
                  strokeDasharray="4 4"
                />
                <ReferenceLine
                  y={summary.avgReachEff}
                  stroke="#34d399"
                  strokeDasharray="4 4"
                  label={{
                    value: `Avg ${summary.avgReachEff}k/$1k`,
                    position: 'insideTopRight',
                    fill: '#34d399',
                    fontSize: 10,
                  }}
                />
                <Scatter name="Super Bowl 2028 Slots" data={densityRows}>
                  {densityRows.map((entry) => (
                    <Cell
                      key={entry.slotId}
                      fill={entry.heatColor}
                      fillOpacity={0.88}
                      stroke="#f8fafc"
                      strokeWidth={entry.nextMinBid <= targetBudget ? 1.5 : 0}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Slot-by-Slot Bid Density & Optimization Table */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-white">
            Broadcast Slot Bid Density &amp; Recommended Entry Strategy
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            Green checkmarks fit your ${targetBudget.toLocaleString()} target budget
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Broadcast Slot</th>
                <th className="py-2.5 px-4 font-semibold">Bid Density Meter</th>
                <th className="py-2.5 px-4 font-semibold text-right">Bids</th>
                <th className="py-2.5 px-4 font-semibold text-right">Markup vs Reserve</th>
                <th className="py-2.5 px-4 font-semibold text-right">Next Winning Bid</th>
                <th className="py-2.5 px-4 font-semibold text-right">Entry eCPM</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {densityRows.map((row) => {
                const fitsBudget = row.nextMinBid <= targetBudget;
                const isBestPick = summary.bestUnderBudget?.slotId === row.slotId;
                return (
                  <tr
                    key={row.slotId}
                    className={`transition-colors ${
                      isBestPick ? 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.1]' : 'hover:bg-slate-900/60'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        {fitsBudget && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                        <span>{row.shortName}</span>
                        {isBestPick && (
                          <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                            · Top Budget Pick
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.broadcastWindow} · Leader: {row.leadingBidder}
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[175px]">
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                        <span
                          className="font-semibold"
                          style={{ color: row.heatColor }}
                        >
                          {row.tier}
                        </span>
                        <span className="text-slate-300 tabular-nums">{row.densityScore}/100</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${row.densityScore}%`,
                            backgroundColor: row.heatColor,
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white font-semibold">
                      {row.bidCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <span className="text-amber-300 font-semibold">+{row.premiumPct}%</span>
                      <div className="text-[10px] text-slate-500">
                        +${row.bidPremium.toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <span
                        className={`font-bold ${
                          fitsBudget ? 'text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        ${row.nextMinBid.toLocaleString()}
                      </span>
                      <div className="text-[10px] text-slate-500">
                        +${row.minIncrement} step
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-300">
                      ${row.entryEcpm.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {onOpenSuperBowlAuction && (
                        <button
                          type="button"
                          onClick={onOpenSuperBowlAuction}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                            isBestPick
                              ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                          }`}
                        >
                          <Gavel className="w-3 h-3" />
                          <span>Bid ${row.nextMinBid.toLocaleString()}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
