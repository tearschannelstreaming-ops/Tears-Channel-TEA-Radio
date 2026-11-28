import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from 'recharts';
import { BarChart3, Clock, Users, TrendingUp, CalendarClock } from 'lucide-react';
import {
  BroadcastDay,
  DayBroadcastSchedule,
  ScheduledSlotItem,
  formatHourLabel,
  formatHourShort,
  formatTotalRuntime,
} from './PlaylistScheduler';

const SCHEDULE_STORAGE_KEY = 'tears_24h_playlist_scheduler_v1';
export const SCHEDULE_UPDATED_EVENT = 'tears:playlist-schedule-updated';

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

// Realistic Detroit / OTT 24-hour base audience curve multipliers (morning commute, noon real estate, primetime evening peak)
const HOURLY_AUDIENCE_CURVE = [
  0.34, 0.24, 0.19, 0.17, 0.21, 0.36, // 12 AM - 5 AM
  0.58, 0.78, 0.86, 0.76, 0.72, 0.81, // 6 AM - 11 AM
  0.92, 0.88, 0.82, 0.85, 0.94, 1.08, // 12 PM - 5 PM
  1.24, 1.42, 1.56, 1.48, 1.18, 0.68, // 6 PM - 11 PM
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

const CATEGORY_ENGAGEMENT_BASE: Record<ScheduledSlotItem['category'], { viewerBoost: number; retentionRate: number }> = {
  Entertainment: { viewerBoost: 1.24, retentionRate: 0.74 },
  'Real Estate': { viewerBoost: 1.12, retentionRate: 0.68 },
  'Radio & Music': { viewerBoost: 1.18, retentionRate: 0.82 },
  'Safety Dispatch': { viewerBoost: 1.05, retentionRate: 0.71 },
  Commercial: { viewerBoost: 0.85, retentionRate: 0.52 },
};

interface HourlyChartPoint {
  hour: number;
  hourLabel: string;
  fullHourLabel: string;
  viewers: number;
  engagementMins: number;
  scheduledCount: number;
  programTitle: string;
  isScheduled: boolean;
}

interface DailyPlaylistSummary {
  day: BroadcastDay;
  shortDay: string;
  status: string;
  filledHours: number;
  scheduledSeconds: number;
  peakHour: number;
  peakHourLabel: string;
  peakViewers: number;
  avgEngagementMins: number;
  totalDailyViews: number;
  hourlySeries: HourlyChartPoint[];
}

function readStoredWeeklySchedule(): Partial<Record<BroadcastDay, DayBroadcastSchedule>> {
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

function buildDayMetrics(
  day: BroadcastDay,
  daySchedule?: DayBroadcastSchedule
): DailyPlaylistSummary {
  const slots = daySchedule?.slots || {};
  const status = daySchedule?.status || 'DRAFT';
  const dayFactor = DAY_AUDIENCE_FACTOR[day];

  let filledHours = 0;
  let scheduledSeconds = 0;
  let peakHour = 20;
  let peakViewers = 0;
  let totalEngagementMins = 0;
  let engagementHourCount = 0;
  let totalDailyViews = 0;

  const hourlySeries: HourlyChartPoint[] = HOURS.map((hr) => {
    const items = slots[hr] || [];
    const isScheduled = items.length > 0;
    if (isScheduled) filledHours++;

    const slotSeconds = items.reduce(
      (acc, item) => acc + item.durationSeconds + (item.includeStearSafeAdBreak ? 30 : 0),
      0
    );
    scheduledSeconds += slotSeconds;

    const primaryItem = items[0];
    const catMeta = primaryItem
      ? CATEGORY_ENGAGEMENT_BASE[primaryItem.category] || { viewerBoost: 1.0, retentionRate: 0.65 }
      : { viewerBoost: 0.42, retentionRate: 0.35 };

    // Deterministic, realistic audience & engagement computation anchored to scheduled blocks
    const baseAudience = 1850 * HOURLY_AUDIENCE_CURVE[hr] * dayFactor;
    const scheduleBoost = isScheduled ? catMeta.viewerBoost * (items.length > 1 ? 1.06 : 1) : 0.42;
    const viewers = Math.round(baseAudience * scheduleBoost);

    const slotMins = Math.min(90, Math.max(12, Math.round(slotSeconds / 60)));
    const engagementMins = isScheduled
      ? Number((Math.min(58, slotMins * catMeta.retentionRate + (hr >= 18 && hr <= 22 ? 6.5 : 2.5))).toFixed(1))
      : Number((9.5 + HOURLY_AUDIENCE_CURVE[hr] * 6).toFixed(1));

    if (viewers > peakViewers) {
      peakViewers = viewers;
      peakHour = hr;
    }

    if (isScheduled) {
      totalEngagementMins += engagementMins;
      engagementHourCount++;
    }
    totalDailyViews += viewers;

    return {
      hour: hr,
      hourLabel: formatHourShort(hr),
      fullHourLabel: formatHourLabel(hr),
      viewers,
      engagementMins,
      scheduledCount: items.length,
      programTitle: primaryItem ? primaryItem.title : 'Open Standby Loop',
      isScheduled,
    };
  });

  // If a day has no scheduled hours yet, compute average across the 24h standby curve
  const avgEngagementMins =
    engagementHourCount > 0
      ? Number((totalEngagementMins / engagementHourCount).toFixed(1))
      : Number(
          (
            hourlySeries.reduce((acc, p) => acc + p.engagementMins, 0) / hourlySeries.length
          ).toFixed(1)
        );

  return {
    day,
    shortDay: day.slice(0, 3),
    status,
    filledHours,
    scheduledSeconds,
    peakHour,
    peakHourLabel: formatHourLabel(peakHour),
    peakViewers,
    avgEngagementMins,
    totalDailyViews,
    hourlySeries,
  };
}

interface PlaylistEngagementChartsProps {
  onOpenScheduler?: () => void;
  compact?: boolean;
}

export const PlaylistEngagementCharts: React.FC<PlaylistEngagementChartsProps> = ({
  onOpenScheduler,
  compact = false,
}) => {
  const todayDay: BroadcastDay = DAYS[(new Date().getDay() + 6) % 7] || 'Saturday';
  const [selectedDay, setSelectedDay] = useState<BroadcastDay>(todayDay);
  const [comparisonMetric, setComparisonMetric] = useState<'avgEngagementMins' | 'peakViewers'>('avgEngagementMins');
  const [weeklyData, setWeeklyData] = useState<Partial<Record<BroadcastDay, DayBroadcastSchedule>>>(() =>
    readStoredWeeklySchedule()
  );

  useEffect(() => {
    const refresh = () => setWeeklyData(readStoredWeeklySchedule());
    window.addEventListener(SCHEDULE_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(SCHEDULE_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const dailySummaries = useMemo(
    () => DAYS.map((day) => buildDayMetrics(day, weeklyData[day])),
    [weeklyData]
  );

  const activeSummary = useMemo(
    () => dailySummaries.find((s) => s.day === selectedDay) || dailySummaries[0],
    [dailySummaries, selectedDay]
  );

  const weeklyPeakDay = useMemo(
    () =>
      dailySummaries.reduce(
        (best, curr) => (curr.peakViewers > best.peakViewers ? curr : best),
        dailySummaries[0]
      ),
    [dailySummaries]
  );

  const avgWeeklyEngagement = useMemo(
    () =>
      Number(
        (
          dailySummaries.reduce((acc, d) => acc + d.avgEngagementMins, 0) /
          dailySummaries.length
        ).toFixed(1)
      ),
    [dailySummaries]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-400">
            Playlist Audience Intelligence · Synced to 7-Day Broadcast Scheduler
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
            Daily Viewer Peak Times &amp; Playlist Engagement Duration
          </h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Track hourly concurrent viewer peaks and average watch duration across every scheduled playlist block.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenScheduler && (
            <button
              type="button"
              onClick={onOpenScheduler}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
              <span>Edit 24h Playlists</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{selectedDay} Peak Time</span>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-1.5">
            {activeSummary.peakHourLabel}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {activeSummary.peakViewers.toLocaleString()} concurrent viewers
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>{selectedDay} Avg Watch Time</span>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-cyan-300 mt-1.5">
            {activeSummary.avgEngagementMins} min
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            7-day avg: {avgWeeklyEngagement} min / session
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Strongest Weekly Playlist</span>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1.5">
            {weeklyPeakDay.day}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            Peak {weeklyPeakDay.peakViewers.toLocaleString()} at {weeklyPeakDay.peakHourLabel}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{selectedDay} Active Slots</span>
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-white mt-1.5">
            {activeSummary.filledHours} / 24 hrs
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            {formatTotalRuntime(activeSummary.scheduledSeconds)} scheduled · {activeSummary.status}
          </div>
        </div>
      </div>

      {/* Day Selector Segmented Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 overflow-x-auto">
          {dailySummaries.map((summary) => {
            const active = summary.day === selectedDay;
            return (
              <button
                key={summary.day}
                type="button"
                onClick={() => setSelectedDay(summary.day)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1b5fa8] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <span>{summary.shortDay}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  {summary.avgEngagementMins}m
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400">
          Amber: Concurrent Viewers · Cyan: Engagement Duration (min)
        </div>
      </div>

      {/* Charts Grid */}
      <div className={`grid grid-cols-1 ${compact ? 'xl:grid-cols-12' : 'lg:grid-cols-12'} gap-5 items-stretch`}>
        {/* Chart 1: 24-Hour Viewer Peak Times & Engagement Curve */}
        <div className={`${compact ? 'xl:col-span-7' : 'lg:col-span-7'} p-5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">
                {selectedDay} 24-Hour Viewer Peak Curve &amp; Watch Duration
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Peak audience at <span className="text-amber-300 font-mono">{activeSummary.peakHourLabel}</span> ({activeSummary.peakViewers.toLocaleString()} viewers)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              12 AM – 11 PM ET
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={activeSummary.hourlySeries}
                margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="tearsPeakViewersGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#fbbf24" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="hourLabel"
                  stroke="#94a3b8"
                  fontSize={11}
                  interval={1}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="viewers"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
                />
                <YAxis
                  yAxisId="mins"
                  orientation="right"
                  stroke="#22d3ee"
                  fontSize={11}
                  tickLine={false}
                  unit="m"
                  domain={[0, 65]}
                />
                <ReferenceLine
                  yAxisId="viewers"
                  x={formatHourShort(activeSummary.peakHour)}
                  stroke="#fbbf24"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Peak',
                    position: 'top',
                    fill: '#fbbf24',
                    fontSize: 11,
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload[0].payload as HourlyChartPoint;
                    return (
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs space-y-1.5 max-w-xs">
                        <div className="font-mono font-semibold text-white">
                          {selectedDay} · {pt.fullHourLabel}
                        </div>
                        <div className="text-slate-300 truncate">{pt.programTitle}</div>
                        <div className="pt-1 border-t border-slate-800 space-y-0.5 font-mono tabular-nums">
                          <div className="text-amber-300">
                            Viewers: {pt.viewers.toLocaleString()}
                          </div>
                          <div className="text-cyan-300">
                            Avg Engagement: {pt.engagementMins} min
                          </div>
                          <div className="text-slate-400">
                            Slot: {pt.isScheduled ? `${pt.scheduledCount} scheduled block(s)` : 'Standby loop'}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  yAxisId="viewers"
                  type="monotone"
                  dataKey="viewers"
                  name="Concurrent Viewers"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  fill="url(#tearsPeakViewersGrad)"
                />
                <Line
                  yAxisId="mins"
                  type="monotone"
                  dataKey="engagementMins"
                  name="Engagement Duration (min)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: '#22d3ee' }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Scheduled Playlist Comparison Bar Chart */}
        <div className={`${compact ? 'xl:col-span-5' : 'lg:col-span-5'} p-5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-4`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">
                Engagement by Scheduled Playlist
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any day bar to inspect its 24-hour curve
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setComparisonMetric('avgEngagementMins')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  comparisonMetric === 'avgEngagementMins'
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Watch Mins
              </button>
              <button
                type="button"
                onClick={() => setComparisonMetric('peakViewers')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  comparisonMetric === 'peakViewers'
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Peak Viewers
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={dailySummaries}
                margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="shortDay" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    comparisonMetric === 'avgEngagementMins'
                      ? `${v}m`
                      : v >= 1000
                      ? `${(v / 1000).toFixed(1)}k`
                      : String(v)
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as DailyPlaylistSummary;
                    return (
                      <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 shadow-xl text-xs space-y-1 font-mono tabular-nums">
                        <div className="font-sans font-semibold text-white">
                          {row.day} Playlist ({row.status})
                        </div>
                        <div className="text-cyan-300">Avg Watch: {row.avgEngagementMins} min</div>
                        <div className="text-amber-300">
                          Peak: {row.peakViewers.toLocaleString()} at {row.peakHourLabel}
                        </div>
                        <div className="text-slate-400">
                          Scheduled: {row.filledHours}/24 hrs ({formatTotalRuntime(row.scheduledSeconds)})
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey={comparisonMetric}
                  radius={[6, 6, 0, 0]}
                  onClick={(barData) => {
                    const clickedDay = (barData as unknown as DailyPlaylistSummary)?.day;
                    if (clickedDay) setSelectedDay(clickedDay);
                  }}
                  className="cursor-pointer"
                >
                  {dailySummaries.map((entry) => {
                    const isSelected = entry.day === selectedDay;
                    const fill =
                      comparisonMetric === 'avgEngagementMins'
                        ? isSelected
                          ? '#22d3ee'
                          : '#0e7490'
                        : isSelected
                        ? '#fbbf24'
                        : '#b45309';
                    return <Cell key={entry.day} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Compact 7-Day Scheduled Playlist Performance Table */}
      <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-white">
            7-Day Scheduled Playlist Performance Breakdown
          </h4>
          <span className="text-xs font-mono text-slate-400">Select a row to focus chart</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                <th className="py-2.5 px-4 font-medium">Playlist</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Scheduled</th>
                <th className="py-2.5 px-4 font-medium text-right">Peak Time</th>
                <th className="py-2.5 px-4 font-medium text-right">Peak Viewers</th>
                <th className="py-2.5 px-4 font-medium text-right">Avg Engagement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {dailySummaries.map((row) => {
                const isSelected = row.day === selectedDay;
                return (
                  <tr
                    key={row.day}
                    onClick={() => setSelectedDay(row.day)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-slate-900/90' : 'hover:bg-slate-900/45'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-medium text-white whitespace-nowrap">
                      {row.day} Lineup
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap">
                      <span
                        className={
                          row.status === 'NOW PLAYING'
                            ? 'text-emerald-400'
                            : row.status === 'SCHEDULED'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-300 whitespace-nowrap">
                      {row.filledHours}/24 hrs
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-amber-300 whitespace-nowrap">
                      {row.peakHourLabel}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-white whitespace-nowrap">
                      {row.peakViewers.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-cyan-300 whitespace-nowrap">
                      {row.avgEngagementMins} min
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
