import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  DollarSign,
  Megaphone,
  Layers,
  CalendarClock,
  SlidersHorizontal,
} from 'lucide-react';
import {
  BroadcastDay,
  DayBroadcastSchedule,
  ScheduledSlotItem,
  DAYS,
  HOURS,
  PLAYLIST_SCHEDULER_STORAGE_KEY,
} from './PlaylistScheduler';
import { SCHEDULE_UPDATED_EVENT } from './PlaylistEngagementCharts';

export const REVENUE_SETTINGS_UPDATED_EVENT = 'tears:revenue-settings-updated';
const CALC_SETTINGS_STORAGE_KEY = 'tears_revenue_calculator_settings_v1';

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

const CATEGORY_ENGAGEMENT_WEIGHT: Record<BroadcastCategory, { viewerBoost: number; retentionRate: number }> = {
  'Real Estate': { viewerBoost: 1.12, retentionRate: 0.72 },
  Commercial: { viewerBoost: 0.95, retentionRate: 0.62 },
  'Safety Dispatch': { viewerBoost: 1.05, retentionRate: 0.74 },
  Entertainment: { viewerBoost: 1.24, retentionRate: 0.78 },
  'Radio & Music': { viewerBoost: 1.18, retentionRate: 0.84 },
};

interface StoredRevenueSettings {
  fillRatePct: number;
  completionRatePct: number;
  spotsPerAdBreak: number;
  directSponsorDailyUsd: number;
  audienceScalePct: number;
  categoryCpm: Record<BroadcastCategory, number>;
}

const DEFAULT_REVENUE_SETTINGS: StoredRevenueSettings = {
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

interface DailyRevenuePoint {
  label: string;
  fullLabel: string;
  day: BroadcastDay;
  isProjectedFallback: boolean;
  totalRevenueUsd: number;
  programmaticUsd: number;
  sponsorUsd: number;
  adSlots: number;
  impressions: number;
  avgEngagementMins: number;
  cumulativeRevenueUsd: number;
  legacyNetAfterCutUsd: number;
  'Real Estate': number;
  Commercial: number;
  'Safety Dispatch': number;
  Entertainment: number;
  'Radio & Music': number;
}

interface CategoryPerformanceSummary {
  category: BroadcastCategory;
  revenueUsd: number;
  sharePct: number;
  adSlots: number;
  cpm: number;
  avgWatchMins: number;
  color: string;
}

interface DailyRevenueTrendChartsProps {
  compact?: boolean;
  onOpenRevenueCalculator?: () => void;
  onOpenScheduler?: () => void;
}

function readStoredSchedule(): Partial<Record<BroadcastDay, DayBroadcastSchedule>> {
  try {
    const raw = localStorage.getItem(PLAYLIST_SCHEDULER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<BroadcastDay, DayBroadcastSchedule>>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function readStoredSettings(): StoredRevenueSettings {
  try {
    const raw = localStorage.getItem(CALC_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredRevenueSettings>;
      if (parsed && parsed.categoryCpm) {
        return {
          ...DEFAULT_REVENUE_SETTINGS,
          ...parsed,
          categoryCpm: { ...DEFAULT_REVENUE_SETTINGS.categoryCpm, ...parsed.categoryCpm },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_REVENUE_SETTINGS;
}

function formatUsd(amount: number): string {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatShortUsd(amount: number): string {
  if (amount >= 1000) return `$${(amount / 1000).toFixed(1)}k`;
  return `$${Math.round(amount)}`;
}

// Default starter template slots if the user hasn't opened PlaylistScheduler yet
function buildFallbackSlots(): Record<number, ScheduledSlotItem[]> {
  const sample: Array<{ hr: number; title: string; cat: BroadcastCategory; durSec: number }> = [
    { hr: 7, title: 'Woodward Commercial Development Site Walk', cat: 'Real Estate', durSec: 1490 },
    { hr: 9, title: 'His Girl Friday (1940) — Public Domain Feature', cat: 'Entertainment', durSec: 5515 },
    { hr: 11, title: 'S.T.E.A.R.Safe Highway Sensor Alert Dispatch', cat: 'Safety Dispatch', durSec: 750 },
    { hr: 13, title: 'T.E.A.R.adio Live Drive-Time Soul Session', cat: 'Radio & Music', durSec: 4500 },
    { hr: 15, title: 'Riverfront Assemblage 4.12 Acres Showcase', cat: 'Real Estate', durSec: 1120 },
    { hr: 18, title: 'Metro Detroit Enterprise 30s Prime Commercial', cat: 'Commercial', durSec: 30 },
    { hr: 20, title: 'A Perfect Murder (2025) — Primetime Mystery', cat: 'Entertainment', durSec: 2895 },
  ];
  const slots: Record<number, ScheduledSlotItem[]> = {};
  for (const s of sample) {
    slots[s.hr] = [
      {
        instanceId: `fallback-${s.hr}`,
        assetId: `fallback-${s.hr}`,
        title: s.title,
        duration: '00:30:00',
        durationSeconds: s.durSec,
        category: s.cat,
        rightsStatus: 'original',
        includeStearSafeAdBreak: s.cat !== 'Commercial',
      },
    ];
  }
  return slots;
}

function evaluateSingleDayRevenue(
  day: BroadcastDay,
  slots: Record<number, ScheduledSlotItem[]>,
  settings: StoredRevenueSettings,
  growthMultiplier = 1
) {
  const dayFactor = DAY_AUDIENCE_FACTOR[day];
  const scale = (settings.audienceScalePct / 100) * growthMultiplier;
  const fill = settings.fillRatePct / 100;
  const completion = settings.completionRatePct / 100;

  const byCat: Record<BroadcastCategory, number> = {
    'Real Estate': 0,
    Commercial: 0,
    'Safety Dispatch': 0,
    Entertainment: 0,
    'Radio & Music': 0,
  };
  const catSlots: Record<BroadcastCategory, number> = {
    'Real Estate': 0,
    Commercial: 0,
    'Safety Dispatch': 0,
    Entertainment: 0,
    'Radio & Music': 0,
  };
  const catEngSum: Record<BroadcastCategory, number> = {
    'Real Estate': 0,
    Commercial: 0,
    'Safety Dispatch': 0,
    Entertainment: 0,
    'Radio & Music': 0,
  };
  const catEngCnt: Record<BroadcastCategory, number> = {
    'Real Estate': 0,
    Commercial: 0,
    'Safety Dispatch': 0,
    Entertainment: 0,
    'Radio & Music': 0,
  };

  let totalAdSlots = 0;
  let totalImpressions = 0;
  let totalProgrammaticUsd = 0;
  let engSum = 0;
  let engCount = 0;

  for (const hr of HOURS) {
    const items = slots[hr] || [];
    if (items.length === 0) continue;

    const leadMeta = CATEGORY_ENGAGEMENT_WEIGHT[items[0].category] || { viewerBoost: 1, retentionRate: 0.7 };
    const hourViewers = Math.round(1850 * HOURLY_AUDIENCE_CURVE[hr] * dayFactor * scale * leadMeta.viewerBoost);

    for (const item of items) {
      if (item.rightsStatus === 'public-youtube') continue;

      const cat = item.category;
      const catMeta = CATEGORY_ENGAGEMENT_WEIGHT[cat] || { viewerBoost: 1, retentionRate: 0.7 };
      const cpm = settings.categoryCpm[cat] ?? 16.5;

      const adSpots =
        cat === 'Commercial'
          ? 1
          : item.includeStearSafeAdBreak
          ? settings.spotsPerAdBreak
          : 0;

      const itemMins = Math.min(90, Math.max(10, Math.round(item.durationSeconds / 60)));
      const engagementMins = Math.min(
        58,
        itemMins * catMeta.retentionRate + (hr >= 18 && hr <= 22 ? 5.5 : 2)
      );
      const engagementFactor = Math.min(1.35, Math.max(0.55, engagementMins / 30));

      const impressions = Math.round(hourViewers * adSpots * fill * completion * engagementFactor);
      const revenue = (impressions / 1000) * cpm;

      totalAdSlots += adSpots;
      totalImpressions += impressions;
      totalProgrammaticUsd += revenue;
      byCat[cat] += revenue;
      catSlots[cat] += adSpots;
      catEngSum[cat] += engagementMins;
      catEngCnt[cat] += 1;
      engSum += engagementMins;
      engCount += 1;
    }
  }

  const sponsorUsd = settings.directSponsorDailyUsd;
  const totalRevenueUsd = totalProgrammaticUsd + sponsorUsd;
  const avgEngagementMins = engCount > 0 ? Number((engSum / engCount).toFixed(1)) : 0;

  return {
    totalRevenueUsd: Number(totalRevenueUsd.toFixed(2)),
    programmaticUsd: Number(totalProgrammaticUsd.toFixed(2)),
    sponsorUsd: Number(sponsorUsd.toFixed(2)),
    adSlots: totalAdSlots,
    impressions: totalImpressions,
    avgEngagementMins,
    byCat,
    catSlots,
    catEngSum,
    catEngCnt,
  };
}

export const DailyRevenueTrendCharts: React.FC<DailyRevenueTrendChartsProps> = ({
  compact = false,
  onOpenRevenueCalculator,
  onOpenScheduler,
}) => {
  const [horizon, setHorizon] = useState<'7d' | '14d'>('7d');
  const [overlayMetric, setOverlayMetric] = useState<'engagement' | 'adSlots'>('engagement');
  const [projectEmptyDays, setProjectEmptyDays] = useState(true);
  const [weeklySchedule, setWeeklySchedule] = useState<Partial<Record<BroadcastDay, DayBroadcastSchedule>>>(() =>
    readStoredSchedule()
  );
  const [settings, setSettings] = useState<StoredRevenueSettings>(() => readStoredSettings());

  useEffect(() => {
    const syncAll = () => {
      setWeeklySchedule(readStoredSchedule());
      setSettings(readStoredSettings());
    };
    window.addEventListener(SCHEDULE_UPDATED_EVENT, syncAll);
    window.addEventListener(REVENUE_SETTINGS_UPDATED_EVENT, syncAll);
    window.addEventListener('storage', syncAll);
    return () => {
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, syncAll);
      window.removeEventListener(REVENUE_SETTINGS_UPDATED_EVENT, syncAll);
      window.removeEventListener('storage', syncAll);
    };
  }, []);

  const trendModel = useMemo(() => {
    // Pick the richest scheduled day as the baseline template for unfilled days when projection is enabled
    let bestTemplateSlots: Record<number, ScheduledSlotItem[]> = buildFallbackSlots();
    let maxSlotItems = 0;
    for (const day of DAYS) {
      const slots = weeklySchedule[day]?.slots || {};
      const count = Object.values(slots).reduce((acc, arr) => acc + arr.length, 0);
      if (count > maxSlotItems) {
        maxSlotItems = count;
        bestTemplateSlots = slots;
      }
    }

    const totalDays = horizon === '7d' ? 7 : 14;
    const points: DailyRevenuePoint[] = [];
    const catTotalRev: Record<BroadcastCategory, number> = {
      'Real Estate': 0,
      Commercial: 0,
      'Safety Dispatch': 0,
      Entertainment: 0,
      'Radio & Music': 0,
    };
    const catTotalSlots: Record<BroadcastCategory, number> = {
      'Real Estate': 0,
      Commercial: 0,
      'Safety Dispatch': 0,
      Entertainment: 0,
      'Radio & Music': 0,
    };
    const catTotalEngSum: Record<BroadcastCategory, number> = {
      'Real Estate': 0,
      Commercial: 0,
      'Safety Dispatch': 0,
      Entertainment: 0,
      'Radio & Music': 0,
    };
    const catTotalEngCnt: Record<BroadcastCategory, number> = {
      'Real Estate': 0,
      Commercial: 0,
      'Safety Dispatch': 0,
      Entertainment: 0,
      'Radio & Music': 0,
    };

    let runningCumulative = 0;
    let totalAdSlots = 0;
    let totalImpressions = 0;
    let peakDayPoint: DailyRevenuePoint | null = null;
    let scheduledDayCount = 0;

    for (let i = 0; i < totalDays; i++) {
      const day = DAYS[i % 7];
      const weekNum = Math.floor(i / 7) + 1;
      const rawSlots = weeklySchedule[day]?.slots || {};
      const hasScheduledItems = Object.values(rawSlots).some((arr) => arr.length > 0);
      if (i < 7 && hasScheduledItems) scheduledDayCount++;

      const useFallback = !hasScheduledItems && projectEmptyDays;
      const activeSlots = hasScheduledItems ? rawSlots : useFallback ? bestTemplateSlots : {};
      // Slight 4% audience momentum on Week 2 in 14-day view
      const growth = weekNum === 2 ? 1.04 : 1.0;

      const evalDay = evaluateSingleDayRevenue(day, activeSlots, settings, growth);
      runningCumulative += evalDay.totalRevenueUsd;
      totalAdSlots += evalDay.adSlots;
      totalImpressions += evalDay.impressions;

      for (const cat of CATEGORIES) {
        catTotalRev[cat] += evalDay.byCat[cat];
        catTotalSlots[cat] += evalDay.catSlots[cat];
        catTotalEngSum[cat] += evalDay.catEngSum[cat];
        catTotalEngCnt[cat] += evalDay.catEngCnt[cat];
      }

      const pt: DailyRevenuePoint = {
        label: horizon === '7d' ? day.slice(0, 3) : `W${weekNum} ${day.slice(0, 3)}`,
        fullLabel: horizon === '7d' ? day : `Week ${weekNum} · ${day}`,
        day,
        isProjectedFallback: useFallback,
        totalRevenueUsd: evalDay.totalRevenueUsd,
        programmaticUsd: evalDay.programmaticUsd,
        sponsorUsd: evalDay.sponsorUsd,
        adSlots: evalDay.adSlots,
        impressions: evalDay.impressions,
        avgEngagementMins: evalDay.avgEngagementMins,
        cumulativeRevenueUsd: Number(runningCumulative.toFixed(2)),
        legacyNetAfterCutUsd: Number((runningCumulative * 0.7).toFixed(2)),
        'Real Estate': Number(evalDay.byCat['Real Estate'].toFixed(2)),
        Commercial: Number(evalDay.byCat.Commercial.toFixed(2)),
        'Safety Dispatch': Number(evalDay.byCat['Safety Dispatch'].toFixed(2)),
        Entertainment: Number(evalDay.byCat.Entertainment.toFixed(2)),
        'Radio & Music': Number(evalDay.byCat['Radio & Music'].toFixed(2)),
      };

      if (!peakDayPoint || pt.totalRevenueUsd > peakDayPoint.totalRevenueUsd) {
        peakDayPoint = pt;
      }
      points.push(pt);
    }

    const totalCategoryProgrammatic = Object.values(catTotalRev).reduce((a, b) => a + b, 0);
    const categorySummaries: CategoryPerformanceSummary[] = CATEGORIES.map((cat) => ({
      category: cat,
      revenueUsd: Number(catTotalRev[cat].toFixed(2)),
      sharePct:
        totalCategoryProgrammatic > 0
          ? Math.round((catTotalRev[cat] / totalCategoryProgrammatic) * 100)
          : 0,
      adSlots: catTotalSlots[cat],
      cpm: settings.categoryCpm[cat],
      avgWatchMins:
        catTotalEngCnt[cat] > 0
          ? Number((catTotalEngSum[cat] / catTotalEngCnt[cat]).toFixed(1))
          : 0,
      color: CATEGORY_COLORS[cat],
    })).sort((a, b) => b.revenueUsd - a.revenueUsd);

    const avgDailyRevenueUsd = totalDays > 0 ? runningCumulative / totalDays : 0;

    return {
      points,
      categorySummaries,
      totalPeriodRevenueUsd: runningCumulative,
      avgDailyRevenueUsd,
      totalAdSlots,
      totalImpressions,
      peakDayPoint,
      topCategory: categorySummaries[0],
      scheduledDayCount,
    };
  }, [weeklySchedule, settings, horizon, projectEmptyDays]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-emerald-400">
            Recharts Revenue Telemetry · Ad Slots, Engagement &amp; Category Performance
          </div>
          <h3 className={compact ? 'text-lg font-bold text-white tracking-tight' : 'text-xl sm:text-2xl font-bold text-white tracking-tight'}>
            Estimated Daily Revenue Trends
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Tracks projected daily VAST and sponsor earnings stacked by channel category alongside viewer engagement
            duration and scheduled ad pod density.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setHorizon('7d')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                horizon === '7d' ? 'bg-[#1b5fa8] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              7-Day Cycle
            </button>
            <button
              type="button"
              onClick={() => setHorizon('14d')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                horizon === '14d' ? 'bg-[#1b5fa8] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              14-Day Forecast
            </button>
          </div>

          {onOpenRevenueCalculator && (
            <button
              type="button"
              onClick={onOpenRevenueCalculator}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-emerald-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Tune CPM &amp; Fill</span>
            </button>
          )}

          {onOpenScheduler && (
            <button
              type="button"
              onClick={onOpenScheduler}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Edit Ad Slots</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Trend KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{horizon === '7d' ? '7-Day Projected Total' : '14-Day Projected Total'}</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
            {formatUsd(trendModel.totalPeriodRevenueUsd)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            Avg {formatUsd(trendModel.avgDailyRevenueUsd)} / day
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Peak Revenue Day</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {trendModel.peakDayPoint ? formatUsd(trendModel.peakDayPoint.totalRevenueUsd) : '$0.00'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {trendModel.peakDayPoint
              ? `${trendModel.peakDayPoint.fullLabel} · ${trendModel.peakDayPoint.adSlots} ad spots`
              : 'No slots scheduled'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Cleared Ad Inventory</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-cyan-300 mt-1">
            {trendModel.totalAdSlots.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {trendModel.totalImpressions.toLocaleString()} est. impressions
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Top Performing Category</span>
          </div>
          <div className="text-xl font-bold text-amber-300 mt-1 truncate">
            {trendModel.topCategory?.category || 'Real Estate'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {trendModel.topCategory
              ? `${trendModel.topCategory.sharePct}% share · $${trendModel.topCategory.cpm.toFixed(2)} CPM`
              : '—'}
          </div>
        </div>
      </div>

      {/* Main Focal Chart: Daily Stacked Category Revenue + Engagement / Ad Slot Overlay */}
      <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-white">
              Daily Revenue by Channel Category &amp;{' '}
              {overlayMetric === 'engagement' ? 'Viewer Engagement Trend' : 'Scheduled Ad Slot Trend'}
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">
              Stacked bars show daily category VAST earnings (USD); line tracks{' '}
              {overlayMetric === 'engagement'
                ? 'average viewer watch duration (min/block)'
                : 'cleared ad spots aired per day'}
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setOverlayMetric('engagement')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  overlayMetric === 'engagement' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Engagement Line
              </button>
              <button
                type="button"
                onClick={() => setOverlayMetric('adSlots')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  overlayMetric === 'adSlots' ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Ad Slots Line
              </button>
            </div>

            {trendModel.scheduledDayCount < 7 && (
              <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={projectEmptyDays}
                  onChange={(e) => setProjectEmptyDays(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-emerald-400 focus:ring-emerald-400"
                />
                <span>Project unfilled days</span>
              </label>
            )}
          </div>
        </div>

        {/* Category Color Legend (unboxed clean typography) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
          {CATEGORIES.map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: CATEGORY_COLORS[cat] }}
              />
              <span>{cat}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
            <span className="w-3 h-0.5 bg-amber-300 inline-block" />
            <span>{overlayMetric === 'engagement' ? 'Avg Engagement (min)' : 'Ad Spots / Day'}</span>
          </span>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={trendModel.points}
              margin={{ top: 12, right: 12, left: 4, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} />
              <YAxis
                yAxisId="rev"
                stroke="#94a3b8"
                fontSize={11}
                tickLine={false}
                tickFormatter={(v: number) => formatShortUsd(v)}
              />
              <YAxis
                yAxisId="metric"
                orientation="right"
                stroke="#fbbf24"
                fontSize={11}
                tickLine={false}
                tickFormatter={(v: number) => (overlayMetric === 'engagement' ? `${v}m` : `${v}`)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as DailyRevenuePoint;
                  return (
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs font-mono tabular-nums space-y-1.5 min-w-[220px]">
                      <div className="font-sans font-semibold text-white flex items-center justify-between gap-2">
                        <span>{pt.fullLabel}</span>
                        {pt.isProjectedFallback && (
                          <span className="text-[10px] font-mono text-slate-400">Baseline Est.</span>
                        )}
                      </div>
                      <div className="text-emerald-400 font-semibold">
                        Total Daily: {formatUsd(pt.totalRevenueUsd)}
                      </div>
                      <div className="text-slate-400">
                        VAST {formatUsd(pt.programmaticUsd)} · Sponsors {formatUsd(pt.sponsorUsd)}
                      </div>
                      <div className="border-t border-slate-800 pt-1.5 space-y-0.5 text-[11px]">
                        {CATEGORIES.filter((c) => pt[c] > 0).map((cat) => (
                          <div key={cat} className="flex items-center justify-between gap-3">
                            <span style={{ color: CATEGORY_COLORS[cat] }}>{cat}</span>
                            <span className="text-slate-200">{formatUsd(pt[cat])}</span>
                          </div>
                        ))}
                      </div>
                      <div className="border-t border-slate-800 pt-1 text-amber-300">
                        {pt.adSlots} ad spots · {pt.avgEngagementMins}m avg watch
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                yAxisId="rev"
                y={Number(trendModel.avgDailyRevenueUsd.toFixed(2))}
                stroke="#34d399"
                strokeDasharray="4 4"
                strokeOpacity={0.6}
              />
              {CATEGORIES.map((cat) => (
                <Bar
                  key={cat}
                  yAxisId="rev"
                  dataKey={cat}
                  stackId="catRev"
                  fill={CATEGORY_COLORS[cat]}
                  radius={[0, 0, 0, 0]}
                />
              ))}
              <Line
                yAxisId="metric"
                type="monotone"
                dataKey={overlayMetric === 'engagement' ? 'avgEngagementMins' : 'adSlots'}
                stroke="#fbbf24"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#fbbf24', stroke: '#0f172a', strokeWidth: 1.5 }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Secondary Two-Column Charts (shown in full mode; collapsible/condensed in compact mode) */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Cumulative Sovereign Revenue vs Legacy Vendor Cut */}
          <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-white">
                Cumulative Sovereign Net Revenue vs. Legacy 30% Vendor Split
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Compares 100% direct T.E.A.R.S. Channel earnings against a legacy 70/30 third-party OTT rev-share.
              </p>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={trendModel.points}
                  margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="sovereignCumGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="legacyCumGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#64748b" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#64748b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={(v: number) => formatShortUsd(v)}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0].payload as DailyRevenuePoint;
                      const saved = pt.cumulativeRevenueUsd - pt.legacyNetAfterCutUsd;
                      return (
                        <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs font-mono tabular-nums space-y-1">
                          <div className="font-sans font-semibold text-white">{pt.fullLabel}</div>
                          <div className="text-emerald-400 font-semibold">
                            100% Direct Net: {formatUsd(pt.cumulativeRevenueUsd)}
                          </div>
                          <div className="text-slate-400">
                            Legacy 70% Payout: {formatUsd(pt.legacyNetAfterCutUsd)}
                          </div>
                          <div className="text-amber-300">Retained Margin: +{formatUsd(saved)}</div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativeRevenueUsd"
                    stroke="#34d399"
                    strokeWidth={2}
                    fill="url(#sovereignCumGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="legacyNetAfterCutUsd"
                    stroke="#64748b"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    fill="url(#legacyCumGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Channel Category Performance Ranking */}
          <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-white">
                Channel Category Performance ({horizon === '7d' ? '7-Day' : '14-Day'} Programmatic Yield)
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Total VAST revenue generated by each broadcast vertical based on CPM, ad pods, and retention.
              </p>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={trendModel.categorySummaries}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={(v: number) => formatShortUsd(v)}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    stroke="#cbd5e1"
                    fontSize={11}
                    width={102}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as CategoryPerformanceSummary;
                      return (
                        <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs font-mono tabular-nums space-y-1">
                          <div className="font-sans font-semibold text-white">{row.category}</div>
                          <div className="text-emerald-400 font-semibold">
                            Revenue: {formatUsd(row.revenueUsd)} ({row.sharePct}%)
                          </div>
                          <div className="text-amber-300">CPM: ${row.cpm.toFixed(2)}</div>
                          <div className="text-cyan-300">
                            {row.adSlots} ad spots · {row.avgWatchMins}m avg watch
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="revenueUsd" radius={[0, 6, 6, 0]} barSize={20}>
                    {trendModel.categorySummaries.map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
