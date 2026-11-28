import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  DollarSign,
  TrendingUp,
  SlidersHorizontal,
  CalendarClock,
  Download,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  Megaphone,
  Layers,
} from 'lucide-react';
import {
  BroadcastDay,
  DayBroadcastSchedule,
  ScheduledSlotItem,
  formatHourLabel,
  formatHourShort,
} from './PlaylistScheduler';
import { SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';
import {
  DailyRevenueTrendCharts,
  REVENUE_SETTINGS_UPDATED_EVENT,
} from './DailyRevenueTrendCharts';

const SCHEDULE_STORAGE_KEY = 'tears_24h_playlist_scheduler_v1';
const CALC_SETTINGS_STORAGE_KEY = 'tears_revenue_calculator_settings_v1';

const DAYS: BroadcastDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const HOURS = Array.from({ length: 24 }, (_, i) => i);

const HOURLY_AUDIENCE_CURVE = [
  0.34, 0.24, 0.19, 0.17, 0.21, 0.36,
  0.58, 0.78, 0.86, 0.76, 0.72, 0.81,
  0.92, 0.88, 0.82, 0.85, 0.94, 1.08,
  1.24, 1.42, 1.56, 1.48, 1.18, 0.68,
];

const DAY_AUDIENCE_FACTOR: Record<BroadcastDay, number> = {
  Monday: 0.92,
  Tuesday: 0.96,
  Wednesday: 1.02,
  Thursday: 1.0,
  Friday: 1.18,
  Saturday: 1.34,
  Sunday: 1.26,
};

type BroadcastCategory = ScheduledSlotItem['category'];

const CATEGORIES: BroadcastCategory[] = [
  'Real Estate',
  'Commercial',
  'Safety Dispatch',
  'Entertainment',
  'Radio & Music',
];

const CATEGORY_COLORS: Record<BroadcastCategory, string> = {
  'Real Estate': '#22d3ee',
  Commercial: '#fbbf24',
  'Safety Dispatch': '#34d399',
  Entertainment: '#60a5fa',
  'Radio & Music': '#a78bfa',
};

const CATEGORY_ENGAGEMENT_WEIGHT: Record<BroadcastCategory, { viewerBoost: number; retentionRate: number }> = {
  'Real Estate': { viewerBoost: 1.12, retentionRate: 0.72 },
  Commercial: { viewerBoost: 0.95, retentionRate: 0.62 },
  'Safety Dispatch': { viewerBoost: 1.05, retentionRate: 0.74 },
  Entertainment: { viewerBoost: 1.24, retentionRate: 0.78 },
  'Radio & Music': { viewerBoost: 1.18, retentionRate: 0.84 },
};

interface RevenueCalculatorSettings {
  fillRatePct: number;
  completionRatePct: number;
  spotsPerAdBreak: number;
  directSponsorDailyUsd: number;
  audienceScalePct: number;
  categoryCpm: Record<BroadcastCategory, number>;
}

const DEFAULT_SETTINGS: RevenueCalculatorSettings = {
  fillRatePct: 82,
  completionRatePct: 88,
  spotsPerAdBreak: 2,
  directSponsorDailyUsd: 45,
  audienceScalePct: 100,
  categoryCpm: {
    'Real Estate': 28.0,
    Commercial: 24.0,
    'Safety Dispatch': 20.0,
    Entertainment: 16.5,
    'Radio & Music': 13.5,
  },
};

interface CategoryRevenueRow {
  category: BroadcastCategory;
  scheduledBlocks: number;
  adSlots: number;
  impressions: number;
  avgEngagementMins: number;
  cpm: number;
  revenueUsd: number;
  color: string;
}

interface HourlyRevenuePoint {
  hour: number;
  hourLabel: string;
  fullHourLabel: string;
  viewers: number;
  adSlots: number;
  impressions: number;
  revenueUsd: number;
  categoryLabel: string;
}

function readStoredSchedule(): Partial<Record<BroadcastDay, DayBroadcastSchedule>> {
  try {
    const raw = localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<BroadcastDay, DayBroadcastSchedule>>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function formatUsd(amount: number): string {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

interface StudioRevenueCalculatorProps {
  onOpenScheduler: () => void;
  onNotify: (msg: string) => void;
}

export const StudioRevenueCalculator: React.FC<StudioRevenueCalculatorProps> = ({
  onOpenScheduler,
  onNotify,
}) => {
  const todayDay: BroadcastDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';
  const [selectedDay, setSelectedDay] = useState<BroadcastDay>(todayDay);
  const [chartView, setChartView] = useState<'hourly' | 'category'>('hourly');

  const [weeklySchedule, setWeeklySchedule] = useState<Partial<Record<BroadcastDay, DayBroadcastSchedule>>>(() =>
    readStoredSchedule()
  );

  const [settings, setSettings] = useState<RevenueCalculatorSettings>(() => {
    try {
      const saved = localStorage.getItem(CALC_SETTINGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as RevenueCalculatorSettings;
        if (parsed && parsed.categoryCpm) return { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(CALC_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      window.dispatchEvent(new CustomEvent(REVENUE_SETTINGS_UPDATED_EVENT));
    } catch {
      // ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    const syncSchedule = () => setWeeklySchedule(readStoredSchedule());
    window.addEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
    window.addEventListener('storage', syncSchedule);
    return () => {
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, syncSchedule);
      window.removeEventListener('storage', syncSchedule);
    };
  }, []);

  const calculation = useMemo(() => {
    const dayObj = weeklySchedule[selectedDay];
    const slots = dayObj?.slots || {};
    const dayFactor = DAY_AUDIENCE_FACTOR[selectedDay];
    const scale = settings.audienceScalePct / 100;
    const fill = settings.fillRatePct / 100;
    const completion = settings.completionRatePct / 100;

    const categoryAccum: Record<
      BroadcastCategory,
      { blocks: number; adSlots: number; impressions: number; revenue: number; engSum: number; engCount: number }
    > = {
      'Real Estate': { blocks: 0, adSlots: 0, impressions: 0, revenue: 0, engSum: 0, engCount: 0 },
      Commercial: { blocks: 0, adSlots: 0, impressions: 0, revenue: 0, engSum: 0, engCount: 0 },
      'Safety Dispatch': { blocks: 0, adSlots: 0, impressions: 0, revenue: 0, engSum: 0, engCount: 0 },
      Entertainment: { blocks: 0, adSlots: 0, impressions: 0, revenue: 0, engSum: 0, engCount: 0 },
      'Radio & Music': { blocks: 0, adSlots: 0, impressions: 0, revenue: 0, engSum: 0, engCount: 0 },
    };

    let totalAdSlots = 0;
    let totalImpressions = 0;
    let totalProgrammaticUsd = 0;
    let excludedYoutubeCount = 0;
    let totalEngagementSum = 0;
    let engagementCount = 0;
    let peakRevenueHour = 20;
    let peakRevenueUsd = 0;

    const hourlyPoints: HourlyRevenuePoint[] = HOURS.map((hr) => {
      const items = slots[hr] || [];
      let hourAdSlots = 0;
      let hourImpressions = 0;
      let hourRevenue = 0;
      let hourViewers = Math.round(1850 * HOURLY_AUDIENCE_CURVE[hr] * dayFactor * scale * 0.42);
      let primaryCategoryLabel = 'Open Standby';

      if (items.length > 0) {
        const leadCat = items[0].category;
        primaryCategoryLabel = leadCat;
        const leadMeta = CATEGORY_ENGAGEMENT_WEIGHT[leadCat] || { viewerBoost: 1, retentionRate: 0.7 };
        hourViewers = Math.round(1850 * HOURLY_AUDIENCE_CURVE[hr] * dayFactor * scale * leadMeta.viewerBoost);

        for (const item of items) {
          if (item.rightsStatus === 'public-youtube') {
            excludedYoutubeCount++;
            continue;
          }

          const cat = item.category;
          const catMeta = CATEGORY_ENGAGEMENT_WEIGHT[cat] || { viewerBoost: 1, retentionRate: 0.7 };
          const cpm = settings.categoryCpm[cat] ?? 16.5;

          const itemAdSpots =
            cat === 'Commercial'
              ? 1
              : item.includeStearSafeAdBreak
              ? settings.spotsPerAdBreak
              : 0;

          const itemMins = Math.min(90, Math.max(10, Math.round(item.durationSeconds / 60)));
          const engagementMins = Number(
            Math.min(58, itemMins * catMeta.retentionRate + (hr >= 18 && hr <= 22 ? 5.5 : 2)).toFixed(1)
          );
          const engagementFactor = Math.min(1.35, Math.max(0.55, engagementMins / 30));

          const itemImpressions = Math.round(
            hourViewers * itemAdSpots * fill * completion * engagementFactor
          );
          const itemRevenue = (itemImpressions / 1000) * cpm;

          hourAdSlots += itemAdSpots;
          hourImpressions += itemImpressions;
          hourRevenue += itemRevenue;

          categoryAccum[cat].blocks += 1;
          categoryAccum[cat].adSlots += itemAdSpots;
          categoryAccum[cat].impressions += itemImpressions;
          categoryAccum[cat].revenue += itemRevenue;
          categoryAccum[cat].engSum += engagementMins;
          categoryAccum[cat].engCount += 1;

          totalEngagementSum += engagementMins;
          engagementCount += 1;
        }
      }

      totalAdSlots += hourAdSlots;
      totalImpressions += hourImpressions;
      totalProgrammaticUsd += hourRevenue;

      if (hourRevenue > peakRevenueUsd) {
        peakRevenueUsd = hourRevenue;
        peakRevenueHour = hr;
      }

      return {
        hour: hr,
        hourLabel: formatHourShort(hr),
        fullHourLabel: formatHourLabel(hr),
        viewers: hourViewers,
        adSlots: hourAdSlots,
        impressions: hourImpressions,
        revenueUsd: Number(hourRevenue.toFixed(2)),
        categoryLabel: primaryCategoryLabel,
      };
    });

    const categoryRows: CategoryRevenueRow[] = CATEGORIES.map((cat) => {
      const a = categoryAccum[cat];
      return {
        category: cat,
        scheduledBlocks: a.blocks,
        adSlots: a.adSlots,
        impressions: a.impressions,
        avgEngagementMins: a.engCount > 0 ? Number((a.engSum / a.engCount).toFixed(1)) : 0,
        cpm: settings.categoryCpm[cat],
        revenueUsd: Number(a.revenue.toFixed(2)),
        color: CATEGORY_COLORS[cat],
      };
    }).sort((a, b) => b.revenueUsd - a.revenueUsd);

    const totalDailyUsd = totalProgrammaticUsd + settings.directSponsorDailyUsd;
    const blendedEcpm = totalImpressions > 0 ? (totalProgrammaticUsd / totalImpressions) * 1000 : 0;
    const avgEngagement = engagementCount > 0 ? Number((totalEngagementSum / engagementCount).toFixed(1)) : 0;
    const monthlyProjectionUsd = totalDailyUsd * 30;
    const legacyVendorFeeSavedMonthly = monthlyProjectionUsd * 0.3;

    return {
      hourlyPoints,
      categoryRows,
      totalAdSlots,
      totalImpressions,
      totalProgrammaticUsd,
      totalDailyUsd,
      monthlyProjectionUsd,
      legacyVendorFeeSavedMonthly,
      blendedEcpm,
      avgEngagement,
      excludedYoutubeCount,
      peakRevenueHour,
      peakRevenueUsd,
    };
  }, [weeklySchedule, selectedDay, settings]);

  const handleUpdateCategoryCpm = (category: BroadcastCategory, value: number) => {
    const safeVal = Number.isNaN(value) ? 0 : Math.max(0, Math.min(150, value));
    setSettings((prev) => ({
      ...prev,
      categoryCpm: {
        ...prev.categoryCpm,
        [category]: safeVal,
      },
    }));
  };

  const handleResetDefaults = () => {
    setSettings(DEFAULT_SETTINGS);
    onNotify('Reset CPM benchmarks and ad fill assumptions to OTT industry defaults.');
  };

  const handleExportCsv = () => {
    const headers = [
      'Broadcast Day',
      'Channel Category',
      'Scheduled Blocks',
      'Cleared Ad Slots',
      'Estimated Impressions',
      'Avg Engagement (min)',
      'Category CPM (USD)',
      'Estimated Daily Revenue (USD)',
    ];
    const rows = calculation.categoryRows.map((row) => [
      selectedDay,
      row.category,
      String(row.scheduledBlocks),
      String(row.adSlots),
      String(row.impressions),
      String(row.avgEngagementMins),
      row.cpm.toFixed(2),
      row.revenueUsd.toFixed(2),
    ]);
    rows.push([
      selectedDay,
      'Direct Local Sponsors (Flat)',
      '-',
      '-',
      '-',
      '-',
      '-',
      settings.directSponsorDailyUsd.toFixed(2),
    ]);
    rows.push([
      selectedDay,
      'TOTAL DAILY ESTIMATE',
      '-',
      String(calculation.totalAdSlots),
      String(calculation.totalImpressions),
      String(calculation.avgEngagement),
      calculation.blendedEcpm.toFixed(2),
      calculation.totalDailyUsd.toFixed(2),
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-channel-${selectedDay.toLowerCase()}-revenue-forecast.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${selectedDay} revenue forecast CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400">
            Sovereign Ad Monetization · 100% Direct Owner Revenue (Zero Middleman Split)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
            Daily Broadcast Revenue Calculator
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Estimates daily VAST programmatic and direct sponsor earnings from your scheduled ad slots, hourly viewer
            engagement curves, and channel category CPM rates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenScheduler}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
            <span>Adjust Ad Slots</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Forecast CSV</span>
          </button>
        </div>
      </div>

      {/* Day Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
          {DAYS.map((day) => {
            const active = day === selectedDay;
            const slotsObj = weeklySchedule[day]?.slots || {};
            const adCount = Object.values(slotsObj).reduce(
              (acc, arr) =>
                acc +
                arr.filter(
                  (i) => i.rightsStatus !== 'public-youtube' && (i.category === 'Commercial' || i.includeStearSafeAdBreak)
                ).length,
              0
            );
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1b5fa8] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <span>{day.slice(0, 3)}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">{adCount} ads</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Retaining 100% net revenue (+{formatUsd(calculation.legacyVendorFeeSavedMonthly)}/mo vs 30% vendor split)</span>
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Est. {selectedDay} Earnings</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1.5">
            {formatUsd(calculation.totalDailyUsd)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {formatUsd(calculation.totalProgrammaticUsd)} VAST · {formatUsd(settings.directSponsorDailyUsd)} sponsors
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>30-Day Run Rate</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5">
            {formatUsd(calculation.monthlyProjectionUsd)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            Peak hour: {formatHourLabel(calculation.peakRevenueHour)} ({formatUsd(calculation.peakRevenueUsd)})
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Ad Impressions ({selectedDay})</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-cyan-300 mt-1.5">
            {calculation.totalImpressions.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {calculation.totalAdSlots} monetizable ad spots · {settings.fillRatePct}% fill
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Blended eCPM &amp; Watch</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1.5">
            ${calculation.blendedEcpm.toFixed(2)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            Avg engagement: {calculation.avgEngagement} min / block
          </div>
        </div>
      </div>

      {/* Compliance Guard Warning if non-cleared YouTube slots exist */}
      {calculation.excludedYoutubeCount > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/40 flex items-center gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {calculation.excludedYoutubeCount} scheduled Public YouTube block(s) were automatically excluded from VAST
            revenue projections to prevent policy violations. Schedule T.E.A.R.S. Originals or verified Public Domain
            titles to monetize those hours.
          </span>
        </div>
      )}

      {/* Main Two-Column Calculator & Visualization Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: Interactive Assumptions & Category CPM Controls */}
        <div className="xl:col-span-5 p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">Monetization Parameters</h3>
            </div>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Global Delivery Sliders */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calc-fill-rate" className="text-slate-300 font-medium">
                  VAST Ad Fill Rate
                </label>
                <span className="font-mono tabular-nums text-amber-300 font-semibold">{settings.fillRatePct}%</span>
              </div>
              <input
                id="calc-fill-rate"
                type="range"
                min={20}
                max={100}
                step={1}
                value={settings.fillRatePct}
                onChange={(e) => setSettings((s) => ({ ...s, fillRatePct: Number(e.target.value) }))}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calc-completion-rate" className="text-slate-300 font-medium">
                  Viewer Ad Completion Rate
                </label>
                <span className="font-mono tabular-nums text-cyan-300 font-semibold">
                  {settings.completionRatePct}%
                </span>
              </div>
              <input
                id="calc-completion-rate"
                type="range"
                min={40}
                max={100}
                step={1}
                value={settings.completionRatePct}
                onChange={(e) => setSettings((s) => ({ ...s, completionRatePct: Number(e.target.value) }))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calc-audience-scale" className="text-slate-300 font-medium">
                  Audience Volume Forecast Scale
                </label>
                <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                  {settings.audienceScalePct}%
                </span>
              </div>
              <input
                id="calc-audience-scale"
                type="range"
                min={25}
                max={300}
                step={5}
                value={settings.audienceScalePct}
                onChange={(e) => setSettings((s) => ({ ...s, audienceScalePct: Number(e.target.value) }))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label htmlFor="calc-spots-break" className="block text-xs text-slate-300 font-medium">
                  Ad Spots / Break Pod
                </label>
                <select
                  id="calc-spots-break"
                  value={settings.spotsPerAdBreak}
                  onChange={(e) => setSettings((s) => ({ ...s, spotsPerAdBreak: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                >
                  <option value={1}>1 Spot (30s)</option>
                  <option value={2}>2 Spots (60s Pod)</option>
                  <option value={3}>3 Spots (90s Pod)</option>
                  <option value={4}>4 Spots (2m Pod)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="calc-direct-sponsors" className="block text-xs text-slate-300 font-medium">
                  Direct Sponsors ($/day)
                </label>
                <input
                  id="calc-direct-sponsors"
                  type="number"
                  min={0}
                  max={50000}
                  step={5}
                  value={settings.directSponsorDailyUsd}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      directSponsorDailyUsd: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          </div>

          {/* Per-Category CPM Benchmarks */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">Channel Category CPM Benchmarks</span>
              <span className="font-mono text-slate-500">USD / 1,000 imps</span>
            </div>

            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden">
              {CATEGORIES.map((cat) => (
                <div
                  key={cat}
                  className="px-3 py-2.5 bg-slate-900/50 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200">{cat}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      Retention factor {Math.round(CATEGORY_ENGAGEMENT_WEIGHT[cat].retentionRate * 100)}%
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono text-slate-400">$</span>
                    <input
                      type="number"
                      min={0}
                      max={150}
                      step={0.5}
                      value={settings.categoryCpm[cat]}
                      onChange={(e) => handleUpdateCategoryCpm(cat, parseFloat(e.target.value))}
                      aria-label={`${cat} CPM in USD`}
                      className="w-20 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-right text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Charts + Category Performance Table */}
        <div className="xl:col-span-7 space-y-5">
          {/* Interactive Revenue Chart Card */}
          <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {chartView === 'hourly'
                    ? `${selectedDay} Hourly Ad Revenue Forecast (24h Cycle)`
                    : `${selectedDay} Earnings by Channel Category`}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {chartView === 'hourly'
                    ? 'Programmatic VAST earnings mapped to each scheduled hour and viewer peak'
                    : 'Revenue yield comparison across scheduled channel genres'}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setChartView('hourly')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    chartView === 'hourly' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  24h Curve
                </button>
                <button
                  type="button"
                  onClick={() => setChartView('category')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    chartView === 'category' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  By Category
                </button>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartView === 'hourly' ? (
                  <AreaChart
                    data={calculation.hourlyPoints}
                    margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="tearsRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="hourLabel" stroke="#94a3b8" fontSize={11} interval={1} tickLine={false} />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(v: number) => `$${v}`}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0].payload as HourlyRevenuePoint;
                        return (
                          <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs font-mono tabular-nums space-y-1">
                            <div className="font-sans font-semibold text-white">
                              {selectedDay} · {pt.fullHourLabel}
                            </div>
                            <div className="text-slate-400 font-sans">{pt.categoryLabel}</div>
                            <div className="text-emerald-400 font-semibold">
                              Est. Revenue: {formatUsd(pt.revenueUsd)}
                            </div>
                            <div className="text-cyan-300">Impressions: {pt.impressions.toLocaleString()}</div>
                            <div className="text-amber-300">
                              Ad Spots: {pt.adSlots} · Viewers: {pt.viewers.toLocaleString()}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenueUsd"
                      stroke="#34d399"
                      strokeWidth={2}
                      fill="url(#tearsRevGrad)"
                    />
                  </AreaChart>
                ) : (
                  <BarChart
                    data={calculation.categoryRows}
                    margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                    <XAxis dataKey="category" stroke="#94a3b8" fontSize={11} tickLine={false} />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(v: number) => `$${v}`}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as CategoryRevenueRow;
                        return (
                          <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs font-mono tabular-nums space-y-1">
                            <div className="font-sans font-semibold text-white">{row.category}</div>
                            <div className="text-emerald-400 font-semibold">
                              Est. Earnings: {formatUsd(row.revenueUsd)}
                            </div>
                            <div className="text-amber-300">CPM: ${row.cpm.toFixed(2)}</div>
                            <div className="text-cyan-300">
                              {row.adSlots} ad spots · {row.impressions.toLocaleString()} imps
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="revenueUsd" radius={[6, 6, 0, 0]}>
                      {calculation.categoryRows.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Category Performance Table */}
          <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-white">
                {selectedDay} Category Revenue &amp; Engagement Yield
              </h4>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                Total: {formatUsd(calculation.totalDailyUsd)} / day
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-3 font-medium text-right">Ad Slots</th>
                    <th className="py-2.5 px-3 font-medium text-right">Impressions</th>
                    <th className="py-2.5 px-3 font-medium text-right">Avg Watch</th>
                    <th className="py-2.5 px-3 font-medium text-right">CPM</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Daily</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {calculation.categoryRows.map((row) => (
                    <tr key={row.category} className="hover:bg-slate-900/45 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-white whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-300">
                        {row.adSlots}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-300">
                        {row.impressions.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-cyan-300">
                        {row.avgEngagementMins > 0 ? `${row.avgEngagementMins}m` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-amber-300">
                        ${row.cpm.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-400 font-semibold">
                        {formatUsd(row.revenueUsd)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-900/60 font-medium">
                    <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                      Direct Local Sponsors (Flat)
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-500">Direct</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-500">—</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-500">—</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-500">Flat</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-400 font-semibold">
                      {formatUsd(settings.directSponsorDailyUsd)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Day Recharts Daily Revenue Trends */}
      <div className="pt-6 border-t border-slate-800">
        <DailyRevenueTrendCharts onOpenScheduler={onOpenScheduler} />
      </div>
    </div>
  );
};
