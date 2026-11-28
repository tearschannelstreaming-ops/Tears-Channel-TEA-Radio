import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Sparkles,
  RotateCcw,
  BookmarkPlus,
  Trash2,
  TrendingUp,
  TrendingDown,
  Sliders,
} from 'lucide-react';
import { SuperBowlAdSlot } from '../utils/adSplashConfig';

export interface WhatIfSlotInput {
  slot: SuperBowlAdSlot;
  shortName: string;
  impressions: number;
  clicks: number;
  ctr: number;
}

interface SuperBowlWhatIfSimulatorProps {
  slots: WhatIfSlotInput[];
  baselineCpm: number;
  onNotify: (msg: string) => void;
}

interface SavedWhatIfSnapshot {
  id: string;
  label: string;
  cpm: number;
  ctr: number;
  cpcBonus: number;
  totalRevenue: number;
  totalClicks: number;
  deltaUsd: number;
  deltaPct: number;
}

function parseSlotReach(text: string): number {
  const match = text.replace(/,/g, '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 75000;
}

export const SuperBowlWhatIfSimulator: React.FC<SuperBowlWhatIfSimulatorProps> = ({
  slots,
  baselineCpm,
  onNotify,
}) => {
  // Compute portfolio baseline average CTR & default effective Super Bowl CPM
  const baselineStats = useMemo(() => {
    const totalImp = slots.reduce((s, item) => s + item.impressions, 0);
    const totalClk = slots.reduce((s, item) => s + item.clicks, 0);
    const avgCtr = totalImp > 0 ? Number(((totalClk / totalImp) * 100).toFixed(2)) : 5.0;
    const defaultSbCpm = Number((baselineCpm * 2.2).toFixed(2));
    return { avgCtr, defaultSbCpm };
  }, [slots, baselineCpm]);

  const [targetSlotId, setTargetSlotId] = useState<string>('all');
  const [hypotheticalCpm, setHypotheticalCpm] = useState<number>(() => baselineStats.defaultSbCpm);
  const [hypotheticalCtr, setHypotheticalCtr] = useState<number>(() => baselineStats.avgCtr);
  const [cpcBonusUsd, setCpcBonusUsd] = useState<number>(2.5);
  const [fillRatePct, setFillRatePct] = useState<number>(85);
  const [snapshots, setSnapshots] = useState<SavedWhatIfSnapshot[]>([]);

  const baselineCpcBonus = 2.5;
  const baselineFillRate = 85;

  const activeSlots = useMemo(() => {
    if (targetSlotId === 'all') return slots;
    return slots.filter((s) => s.slot.id === targetSlotId);
  }, [slots, targetSlotId]);

  const simulation = useMemo(() => {
    const rows = activeSlots.map((item) => {
      const reach = parseSlotReach(item.slot.estimatedReach);
      const baseBillableImp = Math.round(reach * (baselineFillRate / 100));
      const simBillableImp = Math.round(reach * (fillRatePct / 100));

      // Baseline figures (using current live slot CTR and default SB 2028 effective CPM)
      const baseCpmRev = Math.round((baseBillableImp / 1000) * baselineStats.defaultSbCpm);
      const baseClicks = Math.round((baseBillableImp * item.ctr) / 100);
      const baseClickRev = Math.round(baseClicks * baselineCpcBonus);
      const baselineRevenue = baseCpmRev + baseClickRev;

      // Relative CTR preservation when simulating across all slots (each slot keeps its natural ratio vs portfolio avg)
      const slotCtrRatio =
        targetSlotId === 'all' && baselineStats.avgCtr > 0
          ? item.ctr / baselineStats.avgCtr
          : 1;
      const effectiveSimCtr = Number(
        Math.min(25, Math.max(0.2, hypotheticalCtr * slotCtrRatio)).toFixed(2)
      );

      // Hypothetical What-If figures
      const simCpmRev = Math.round((simBillableImp / 1000) * hypotheticalCpm);
      const simClicks = Math.round((simBillableImp * effectiveSimCtr) / 100);
      const simClickRev = Math.round(simClicks * cpcBonusUsd);
      const simulatedRevenue = simCpmRev + simClickRev;

      const deltaUsd = simulatedRevenue - baselineRevenue;
      const deltaPct =
        baselineRevenue > 0 ? Number(((deltaUsd / baselineRevenue) * 100).toFixed(1)) : 0;

      return {
        slotId: item.slot.id,
        shortName: item.shortName,
        fullTitle: item.slot.title,
        billableImp: simBillableImp,
        baselineCtr: item.ctr,
        effectiveSimCtr,
        baselineRevenue,
        simCpmRev,
        simClickRev,
        simulatedRevenue,
        simClicks,
        deltaUsd,
        deltaPct,
      };
    });

    const totalBaselineRevenue = rows.reduce((s, r) => s + r.baselineRevenue, 0);
    const totalSimulatedRevenue = rows.reduce((s, r) => s + r.simulatedRevenue, 0);
    const totalSimCpmRev = rows.reduce((s, r) => s + r.simCpmRev, 0);
    const totalSimClickRev = rows.reduce((s, r) => s + r.simClickRev, 0);
    const totalSimClicks = rows.reduce((s, r) => s + r.simClicks, 0);
    const totalBillableImp = rows.reduce((s, r) => s + r.billableImp, 0);
    const totalDeltaUsd = totalSimulatedRevenue - totalBaselineRevenue;
    const totalDeltaPct =
      totalBaselineRevenue > 0
        ? Number(((totalDeltaUsd / totalBaselineRevenue) * 100).toFixed(1))
        : 0;
    const blendedEcpm =
      totalBillableImp > 0 ? (totalSimulatedRevenue / totalBillableImp) * 1000 : 0;

    return {
      rows,
      totalBaselineRevenue,
      totalSimulatedRevenue,
      totalSimCpmRev,
      totalSimClickRev,
      totalSimClicks,
      totalBillableImp,
      totalDeltaUsd,
      totalDeltaPct,
      blendedEcpm,
    };
  }, [
    activeSlots,
    baselineStats.defaultSbCpm,
    baselineStats.avgCtr,
    targetSlotId,
    hypotheticalCpm,
    hypotheticalCtr,
    cpcBonusUsd,
    fillRatePct,
  ]);

  const handleResetBaseline = () => {
    setHypotheticalCpm(baselineStats.defaultSbCpm);
    setHypotheticalCtr(baselineStats.avgCtr);
    setCpcBonusUsd(baselineCpcBonus);
    setFillRatePct(baselineFillRate);
    onNotify('What-If Simulator reset to current Super Bowl 2028 baseline CPM & CTR.');
  };

  const applyPreset = (label: string, cpm: number, ctr: number, cpc: number, fill: number) => {
    setHypotheticalCpm(cpm);
    setHypotheticalCtr(ctr);
    setCpcBonusUsd(cpc);
    setFillRatePct(fill);
    onNotify(`Applied "${label}" What-If parameters ($${cpm.toFixed(2)} CPM · ${ctr.toFixed(1)}% CTR).`);
  };

  const handleSaveSnapshot = () => {
    const snap: SavedWhatIfSnapshot = {
      id: `snap-${Date.now()}`,
      label: `Scenario #${snapshots.length + 1} (${targetSlotId === 'all' ? 'All Slots' : activeSlots[0]?.shortName || 'Slot'})`,
      cpm: hypotheticalCpm,
      ctr: hypotheticalCtr,
      cpcBonus: cpcBonusUsd,
      totalRevenue: simulation.totalSimulatedRevenue,
      totalClicks: simulation.totalSimClicks,
      deltaUsd: simulation.totalDeltaUsd,
      deltaPct: simulation.totalDeltaPct,
    };
    setSnapshots((prev) => [snap, ...prev].slice(0, 4));
    onNotify(`Saved What-If snapshot: $${snap.totalRevenue.toLocaleString()} projected revenue.`);
  };

  const isPositiveDelta = simulation.totalDeltaUsd >= 0;

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1322] border border-emerald-500/35 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>INTERACTIVE WHAT-IF SIMULATOR · HYPOTHETICAL CPM &amp; CTR SENSITIVITY</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
            Super Bowl 2028 &quot;What-If&quot; Revenue Simulator
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Adjust hypothetical CPM rates, click-through rates (CTR %), and sponsor click bonuses to immediately
            preview projected earnings changes across every Super Bowl 2028 ad slot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetBaseline}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset Baseline</span>
          </button>
          <button
            type="button"
            onClick={handleSaveSnapshot}
            className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save Snapshot</span>
          </button>
        </div>
      </div>

      {/* Quick Presets + Slot Scope Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1 flex items-center gap-1">
            <Sliders className="w-3.5 h-3.5 text-emerald-400" />
            <span>Presets:</span>
          </span>
          <button
            type="button"
            onClick={() => applyPreset('Conservative Floor', 32, 3.0, 1.5, 78)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            Conservative ($32 · 3.0%)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('Viral Halftime QR', 72, 8.5, 3.5, 94)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            Viral Halftime QR ($72 · 8.5%)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('National Luxury Sponsor', 105, 5.5, 5.0, 96)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            Luxury Sponsor ($105 · 5.5%)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="whatif-slot-select" className="text-xs text-slate-400 whitespace-nowrap">
            Simulate Slot:
          </label>
          <select
            id="whatif-slot-select"
            value={targetSlotId}
            onChange={(e) => setTargetSlotId(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="all">All Super Bowl 2028 Slots ({slots.length})</option>
            {slots.map((s) => (
              <option key={s.slot.id} value={s.slot.id}>
                {s.shortName} (Live CTR: {s.ctr.toFixed(2)}%)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main 12-Col Grid: Sliders (Left 5) + Live Outputs & Chart (Right 7) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 5 cols: Hypothetical Controls */}
        <div className="xl:col-span-5 space-y-4 p-4 rounded-xl bg-slate-950/80 border border-slate-800">
          {/* Hypothetical CPM */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="whatif-cpm" className="text-slate-200 font-semibold">
                Hypothetical CPM ($)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={10}
                  max={200}
                  step={0.5}
                  value={hypotheticalCpm}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val)) setHypotheticalCpm(Math.max(10, Math.min(200, val)));
                  }}
                  className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-right font-mono tabular-nums text-xs font-bold text-amber-400 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
            <input
              id="whatif-cpm"
              type="range"
              min={10}
              max={150}
              step={0.5}
              value={Math.min(150, hypotheticalCpm)}
              onChange={(e) => setHypotheticalCpm(parseFloat(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500 tabular-nums">
              <span>$10.00</span>
              <span>Baseline: ${baselineStats.defaultSbCpm.toFixed(2)}</span>
              <span>$150.00</span>
            </div>
          </div>

          {/* Hypothetical CTR (%) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="whatif-ctr" className="text-slate-200 font-semibold">
                Hypothetical Click-Through Rate (CTR %)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0.5}
                  max={20}
                  step={0.1}
                  value={hypotheticalCtr}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (Number.isFinite(val)) setHypotheticalCtr(Math.max(0.5, Math.min(20, val)));
                  }}
                  className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-right font-mono tabular-nums text-xs font-bold text-emerald-400 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
            <input
              id="whatif-ctr"
              type="range"
              min={0.5}
              max={15}
              step={0.1}
              value={Math.min(15, hypotheticalCtr)}
              onChange={(e) => setHypotheticalCtr(parseFloat(e.target.value))}
              className="w-full accent-emerald-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500 tabular-nums">
              <span>0.5%</span>
              <span>Baseline: {baselineStats.avgCtr.toFixed(2)}%</span>
              <span>15.0%</span>
            </div>
          </div>

          {/* Interactive Click Conversion Bonus (CPC $) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="whatif-cpc" className="text-slate-300 font-medium">
                Sponsor Click Bonus (CPC / QR Scan)
              </label>
              <span className="font-mono tabular-nums font-bold text-cyan-300">
                ${cpcBonusUsd.toFixed(2)} / click
              </span>
            </div>
            <input
              id="whatif-cpc"
              type="range"
              min={0}
              max={10}
              step={0.25}
              value={cpcBonusUsd}
              onChange={(e) => setCpcBonusUsd(parseFloat(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Sell-Through Fill Rate */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="whatif-fill" className="text-slate-300 font-medium">
                Simulated Sell-Through Fill Rate
              </label>
              <span className="font-mono tabular-nums font-bold text-white">
                {fillRatePct}% ({(simulation.totalBillableImp / 1000).toFixed(1)}k imp)
              </span>
            </div>
            <input
              id="whatif-fill"
              type="range"
              min={50}
              max={100}
              step={1}
              value={fillRatePct}
              onChange={(e) => setFillRatePct(parseInt(e.target.value, 10))}
              className="w-full accent-slate-300 cursor-pointer"
            />
          </div>

          {/* Revenue Split Readout */}
          <div className="pt-3 border-t border-slate-800 space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between text-slate-400">
              <span>CPM Impression Revenue:</span>
              <span className="text-amber-300 font-semibold">
                ${simulation.totalSimCpmRev.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>CTR Click-Driven Revenue:</span>
              <span className="text-emerald-300 font-semibold">
                ${simulation.totalSimClickRev.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-300 pt-1 border-t border-slate-800/80">
              <span>Blended Effective eCPM:</span>
              <span className="text-white font-bold">${simulation.blendedEcpm.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Right 7 cols: Headline Comparison + Side-by-Side Recharts BarChart */}
        <div className="xl:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider">
                Current Baseline
              </div>
              <div className="text-xl font-black font-mono tabular-nums text-slate-200">
                ${simulation.totalBaselineRevenue.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                ${baselineStats.defaultSbCpm.toFixed(2)} CPM · {baselineStats.avgCtr.toFixed(2)}% CTR
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-500/15 via-slate-950 to-slate-950 border border-emerald-400/50 space-y-1">
              <div className="text-[11px] text-emerald-300 uppercase tracking-wider font-semibold">
                What-If Projected Total
              </div>
              <div className="text-2xl font-black font-mono tabular-nums text-white">
                ${simulation.totalSimulatedRevenue.toLocaleString()}
              </div>
              <div
                className={`text-[11px] font-mono tabular-nums font-bold flex items-center gap-1 ${
                  isPositiveDelta ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isPositiveDelta ? (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {isPositiveDelta ? '+' : ''}${simulation.totalDeltaUsd.toLocaleString()} (
                  {isPositiveDelta ? '+' : ''}
                  {simulation.totalDeltaPct.toFixed(1)}%)
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider">
                Simulated Verified Clicks
              </div>
              <div className="text-xl font-black font-mono tabular-nums text-cyan-300">
                {simulation.totalSimClicks.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                At {hypotheticalCtr.toFixed(1)}% target CTR
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                Baseline vs. What-If Projected Revenue by Super Bowl 2028 Ad Slot
              </span>
              <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                Live Delta Updating
              </span>
            </div>
            <div className="h-[245px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={simulation.rows}
                  margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#334155' }}
                  />
                  <YAxis
                    stroke="#64748b"
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v}`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1220',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                    formatter={(value: unknown, name?: string | number) => [
                      `$${(Number(value) || 0).toLocaleString()}`,
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar
                    dataKey="baselineRevenue"
                    name="Current Baseline ($)"
                    fill="#475569"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="simulatedRevenue"
                    name="What-If Simulated ($)"
                    fill={isPositiveDelta ? '#34d399' : '#fbbf24'}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Per-Slot Sensitivity Breakdown Table */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="font-bold text-white">Per-Slot What-If Revenue Impact</span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            CPM ${hypotheticalCpm.toFixed(2)} · CTR {hypotheticalCtr.toFixed(1)}% · CPC ${cpcBonusUsd.toFixed(2)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Super Bowl 2028 Ad Slot</th>
                <th className="py-2.5 px-4 font-semibold text-right">Sim CTR</th>
                <th className="py-2.5 px-4 font-semibold text-right">CPM Rev</th>
                <th className="py-2.5 px-4 font-semibold text-right">CTR Click Rev</th>
                <th className="py-2.5 px-4 font-semibold text-right">What-If Total</th>
                <th className="py-2.5 px-4 font-semibold text-right">vs. Baseline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {simulation.rows.map((row) => {
                const pos = row.deltaUsd >= 0;
                return (
                  <tr key={row.slotId} className="hover:bg-slate-900/60 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-white">{row.shortName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-300">
                      {row.effectiveSimCtr.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-300">
                      ${row.simCpmRev.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                      ${row.simClickRev.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-white">
                      ${row.simulatedRevenue.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                        pos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {pos ? '+' : ''}${row.deltaUsd.toLocaleString()} ({pos ? '+' : ''}
                      {row.deltaPct.toFixed(1)}%)
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved What-If Comparison Snapshots */}
      {snapshots.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white">Saved What-If Scenario Snapshots</span>
            <button
              type="button"
              onClick={() => setSnapshots([])}
              className="text-[11px] text-slate-400 hover:text-rose-300 transition-colors"
            >
              Clear All
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{snap.label}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSnapshots((prev) => prev.filter((item) => item.id !== snap.id))
                    }
                    className="text-slate-500 hover:text-rose-400 p-0.5"
                    aria-label="Remove snapshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-lg font-black font-mono tabular-nums text-emerald-400">
                  ${snap.totalRevenue.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  ${snap.cpm.toFixed(2)} CPM · {snap.ctr.toFixed(1)}% CTR · {snap.totalClicks.toLocaleString()} clicks
                </div>
                <div
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    snap.deltaUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {snap.deltaUsd >= 0 ? '+' : ''}${snap.deltaUsd.toLocaleString()} (
                  {snap.deltaUsd >= 0 ? '+' : ''}
                  {snap.deltaPct.toFixed(1)}%)
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
