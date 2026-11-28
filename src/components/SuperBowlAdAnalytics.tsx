import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  BarChart3,
  Eye,
  MousePointerClick,
  Percent,
  Trophy,
  Download,
  Gavel,
  Plus,
  TrendingUp,
  DollarSign,
  SlidersHorizontal,
  RotateCcw,
  FileSpreadsheet,
  Copy,
  Check,
  X,
} from 'lucide-react';
import {
  AD_PERFORMANCE_STORAGE_KEY,
  AD_TRACKER_UPDATED_EVENT,
  AdPerformanceStore,
  loadAdPerformanceState,
  recordAdClick,
  recordAdImpression,
} from '../utils/adPerformanceTracker';
import {
  SUPERBOWL_2028_BIDS_STORAGE_KEY,
  SUPERBOWL_2028_BIDS_UPDATED_EVENT,
  SuperBowlAdSlot,
  SuperBowlAuctionState,
  loadSuperBowlAuctionState,
} from '../utils/adSplashConfig';
import {
  SuperBowlCsvExportSections,
  buildSuperBowlAnalyticsCsv,
  downloadCsvFile,
} from '../utils/superBowlCsvExporter';
import { REVENUE_SETTINGS_UPDATED_EVENT } from './DailyRevenueTrendCharts';
import { SuperBowlBidDensityComparison } from './SuperBowlBidDensityComparison';
import { SuperBowlWhatIfSimulator } from './SuperBowlWhatIfSimulator';

const STUDIO_REV_SETTINGS_KEY = 'tears_revenue_calculator_settings_v1';

interface StudioCpmDefaults {
  commercialCpm: number;
  fillRatePct: number;
}

function loadStudioCpmDefaults(): StudioCpmDefaults {
  try {
    const raw = localStorage.getItem(STUDIO_REV_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        fillRatePct?: number;
        categoryCpm?: { Commercial?: number };
      };
      return {
        commercialCpm:
          typeof parsed?.categoryCpm?.Commercial === 'number' && parsed.categoryCpm.Commercial > 0
            ? parsed.categoryCpm.Commercial
            : 24.0,
        fillRatePct:
          typeof parsed?.fillRatePct === 'number' && parsed.fillRatePct > 0
            ? parsed.fillRatePct
            : 82,
      };
    }
  } catch {
    // ignore storage read errors
  }
  return { commercialCpm: 24.0, fillRatePct: 82 };
}

interface SuperBowlAdAnalyticsProps {
  onOpenSuperBowlAuction?: () => void;
  onNotify: (msg: string) => void;
}

type TimeRangeKey = '24h' | '14d' | 'gameday';

interface SlotPerformanceSummary {
  slot: SuperBowlAdSlot;
  shortName: string;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  liveDeltaImp: number;
  liveDeltaClk: number;
}

interface TimeSeriesPoint {
  label: string;
  impressions: number;
  clicks: number;
  ctr: number;
  estSponsorValue: number;
}

const SLOT_SHORT_NAMES: Record<string, string> = {
  'sb28-init-splash': 'Stream Init Splash',
  'sb28-pregame-30': 'Pre-Game 30s',
  'sb28-halftime-60': 'Halftime 60s',
  'sb28-watchparty-qr': 'Group-Watch QR',
  'sb28-postgame-radio': 'Post-Game Radio',
};

// Baseline multi-day campaign delivery weights per Super Bowl 2028 slot
const SLOT_BASE_METRICS: Record<string, { baseImpressions: number; baseCtr: number }> = {
  'sb28-init-splash': { baseImpressions: 18420, baseCtr: 5.85 },
  'sb28-pregame-30': { baseImpressions: 13260, baseCtr: 4.12 },
  'sb28-halftime-60': { baseImpressions: 24890, baseCtr: 5.42 },
  'sb28-watchparty-qr': { baseImpressions: 11540, baseCtr: 6.74 },
  'sb28-postgame-radio': { baseImpressions: 8640, baseCtr: 3.65 },
};

// Hourly distribution curve (24 points, peaking during primetime 18:00-22:00)
const HOURLY_WEIGHTS = [
  0.018, 0.014, 0.011, 0.01, 0.012, 0.016,
  0.024, 0.032, 0.039, 0.043, 0.046, 0.052,
  0.058, 0.054, 0.049, 0.051, 0.057, 0.066,
  0.078, 0.089, 0.094, 0.079, 0.054, 0.034,
];

// 14-day momentum multipliers leading into Super Bowl 2028 promotional ramp
const FOURTEEN_DAY_MULTIPLIERS = [
  0.64, 0.68, 0.72, 0.71, 0.77, 0.85, 0.89,
  0.84, 0.91, 0.96, 1.04, 1.12, 1.19, 1.28,
];

const GAMEDAY_SEGMENTS = [
  { label: 'Pre-Game', share: 0.12, ctrBoost: 0.94 },
  { label: 'Kickoff Splash', share: 0.16, ctrBoost: 1.24 },
  { label: 'Q1', share: 0.13, ctrBoost: 0.98 },
  { label: 'Q2', share: 0.14, ctrBoost: 1.03 },
  { label: 'Halftime LXII', share: 0.22, ctrBoost: 1.32 },
  { label: 'Q3', share: 0.1, ctrBoost: 0.96 },
  { label: 'Q4', share: 0.08, ctrBoost: 1.08 },
  { label: 'Post-Game', share: 0.05, ctrBoost: 0.91 },
];

function getSlotTelemetryAdId(slotId: string): string {
  return `sb28-slot-${slotId}`;
}

export const SuperBowlAdAnalytics: React.FC<SuperBowlAdAnalyticsProps> = ({
  onOpenSuperBowlAuction,
  onNotify,
}) => {
  const [timeRange, setTimeRange] = useState<TimeRangeKey>('14d');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('all');
  const [auction, setAuction] = useState<SuperBowlAuctionState>(() => loadSuperBowlAuctionState());
  const [adStore, setAdStore] = useState<AdPerformanceStore>(() => loadAdPerformanceState());

  // Revenue Projection Tool state (seeded from Studio Revenue Calculator CPM & fill rate)
  const [studioCpmDefaults, setStudioCpmDefaults] = useState<StudioCpmDefaults>(() =>
    loadStudioCpmDefaults()
  );
  const [baseCpm, setBaseCpm] = useState<number>(() => loadStudioCpmDefaults().commercialCpm);
  const [sbPremiumMultiplier, setSbPremiumMultiplier] = useState<number>(2.2);
  const [fillRatePct, setFillRatePct] = useState<number>(() => loadStudioCpmDefaults().fillRatePct);
  const [audienceScalePct, setAudienceScalePct] = useState<number>(100);
  const [impressionsBasis, setImpressionsBasis] = useState<'gameday' | 'current'>('gameday');
  const [includeAuctionBids, setIncludeAuctionBids] = useState<boolean>(true);
  const [activeScenario, setActiveScenario] = useState<'conservative' | 'base' | 'surge' | 'custom'>('base');

  // Offline CSV Report Modal state
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const [csvSections, setCsvSections] = useState<SuperBowlCsvExportSections>({
    includeExecutiveSummary: true,
    includeSlotPerformance: true,
    includeTimeSeries: true,
    includeSegmentRevenue: true,
    includeBidLedger: true,
  });

  useEffect(() => {
    const syncAuction = () => setAuction(loadSuperBowlAuctionState());
    const syncAdStore = () => setAdStore(loadAdPerformanceState());
    const syncRevDefaults = () => {
      const next = loadStudioCpmDefaults();
      setStudioCpmDefaults(next);
    };
    const syncStorage = (e: StorageEvent) => {
      if (e.key === SUPERBOWL_2028_BIDS_STORAGE_KEY) syncAuction();
      if (e.key === AD_PERFORMANCE_STORAGE_KEY) syncAdStore();
      if (e.key === STUDIO_REV_SETTINGS_KEY) syncRevDefaults();
    };

    window.addEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, syncAuction);
    window.addEventListener(AD_TRACKER_UPDATED_EVENT, syncAdStore);
    window.addEventListener(REVENUE_SETTINGS_UPDATED_EVENT, syncRevDefaults);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, syncAuction);
      window.removeEventListener(AD_TRACKER_UPDATED_EVENT, syncAdStore);
      window.removeEventListener(REVENUE_SETTINGS_UPDATED_EVENT, syncRevDefaults);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  // Compute live slot-level impressions, clicks, and CTR combining base campaign telemetry + live AdPerformanceTracker events
  const slotSummaries = useMemo<SlotPerformanceSummary[]>(() => {
    const splashLive = adStore.metricsById['ad-spot-station-id-15'];
    const stearsafeLive = adStore.metricsById['ad-spot-stearsafe-30'];
    const realityLive = adStore.metricsById['ad-spot-reality-60'];

    return auction.slots.map((slot) => {
      const base = SLOT_BASE_METRICS[slot.id] || { baseImpressions: 9500, baseCtr: 4.2 };
      const dedicated = adStore.metricsById[getSlotTelemetryAdId(slot.id)];

      // Pull real live tracker events linked to matching creatives as well as dedicated slot telemetry
      let linkedImp = dedicated?.impressions || 0;
      let linkedClk = dedicated?.clicks || 0;

      if (slot.id === 'sb28-init-splash' && splashLive) {
        linkedImp += splashLive.impressions;
        linkedClk += splashLive.clicks;
      } else if (slot.id === 'sb28-pregame-30' && realityLive) {
        linkedImp += realityLive.impressions;
        linkedClk += realityLive.clicks;
      } else if (slot.id === 'sb28-halftime-60' && stearsafeLive) {
        linkedImp += stearsafeLive.impressions;
        linkedClk += stearsafeLive.clicks;
      }

      // Scale promotional reach modestly as active bid competition grows
      const bidDemandBoost = 1 + Math.min(0.45, Math.max(0, (slot.bidCount - 1) * 0.04));
      const baseImp = Math.round(base.baseImpressions * bidDemandBoost);
      const baseClk = Math.round((baseImp * base.baseCtr) / 100);

      const impressions = baseImp + linkedImp;
      const clicks = baseClk + linkedClk;
      const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;
      const cpc = clicks > 0 ? Number((slot.currentBid / clicks).toFixed(2)) : 0;

      return {
        slot,
        shortName: SLOT_SHORT_NAMES[slot.id] || slot.title.slice(0, 18),
        impressions,
        clicks,
        ctr,
        cpc,
        liveDeltaImp: linkedImp,
        liveDeltaClk: linkedClk,
      };
    });
  }, [auction.slots, adStore.metricsById]);

  const filteredSummaries = useMemo(() => {
    if (selectedSlotId === 'all') return slotSummaries;
    return slotSummaries.filter((s) => s.slot.id === selectedSlotId);
  }, [slotSummaries, selectedSlotId]);

  // Aggregate KPI totals
  const totals = useMemo(() => {
    const impressions = filteredSummaries.reduce((sum, s) => sum + s.impressions, 0);
    const clicks = filteredSummaries.reduce((sum, s) => sum + s.clicks, 0);
    const committedBids = filteredSummaries.reduce((sum, s) => sum + s.slot.currentBid, 0);
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    const ecpm = impressions > 0 ? (committedBids / impressions) * 1000 : 0;
    const liveEventsCount = filteredSummaries.reduce(
      (sum, s) => sum + s.liveDeltaImp + s.liveDeltaClk,
      0
    );
    return { impressions, clicks, committedBids, ctr, ecpm, liveEventsCount };
  }, [filteredSummaries]);

  // Build time-series data for the selected timeframe (24h, 14d, or Game-Day LXII)
  const timeSeriesData = useMemo<TimeSeriesPoint[]>(() => {
    const totalImp = Math.max(1, totals.impressions);
    const baseCtr = totals.ctr || 4.5;
    const avgEcpm = totals.ecpm || 28;

    if (timeRange === '24h') {
      const currentHour = new Date().getHours();
      return HOURLY_WEIGHTS.map((weight, hr) => {
        // Blend live hourly events from adPerformanceTracker directly into the 24h view
        let liveHrImp = 0;
        let liveHrClk = 0;
        filteredSummaries.forEach((summary) => {
          const dedicated = adStore.metricsById[getSlotTelemetryAdId(summary.slot.id)];
          if (dedicated) {
            liveHrImp += dedicated.hourlyImpressions[hr] || 0;
            liveHrClk += dedicated.hourlyClicks[hr] || 0;
          }
          if (summary.slot.id === 'sb28-init-splash') {
            liveHrImp += adStore.metricsById['ad-spot-station-id-15']?.hourlyImpressions[hr] || 0;
            liveHrClk += adStore.metricsById['ad-spot-station-id-15']?.hourlyClicks[hr] || 0;
          }
        });

        const dailyShareImp = Math.round((totalImp / 14) * weight * 1.15) + liveHrImp;
        const primetimeFactor = hr >= 18 && hr <= 21 ? 1.18 : hr >= 11 && hr <= 15 ? 1.04 : 0.92;
        const expectedClk = Math.round((dailyShareImp * baseCtr * primetimeFactor) / 100) + liveHrClk;
        const ctr = dailyShareImp > 0 ? Number(((expectedClk / dailyShareImp) * 100).toFixed(2)) : 0;
        const hourLabel =
          hr === 0 ? '12a' : hr < 12 ? `${hr}a` : hr === 12 ? '12p' : `${hr - 12}p`;

        return {
          label: hr === currentHour ? `${hourLabel}*` : hourLabel,
          impressions: dailyShareImp,
          clicks: expectedClk,
          ctr,
          estSponsorValue: Math.round((dailyShareImp / 1000) * avgEcpm),
        };
      });
    }

    if (timeRange === 'gameday') {
      // Super Bowl 2028 (LXII) Game-Day broadcast projection scaled from slot reach & live CTR
      const projectedTotal = filteredSummaries.reduce((sum, s) => {
        const match = s.slot.estimatedReach.replace(/,/g, '').match(/\d+/);
        const reach = match ? parseInt(match[0], 10) : 75000;
        return sum + reach;
      }, 0);

      return GAMEDAY_SEGMENTS.map((seg) => {
        const impressions = Math.round(projectedTotal * seg.share);
        const ctr = Number(Math.min(14, baseCtr * seg.ctrBoost).toFixed(2));
        const clicks = Math.round((impressions * ctr) / 100);
        return {
          label: seg.label,
          impressions,
          clicks,
          ctr,
          estSponsorValue: Math.round((impressions / 1000) * Math.max(avgEcpm, 42)),
        };
      });
    }

    // Default: 14-Day Road to Super Bowl 2028 daily trend
    const now = new Date();
    const weightSum = FOURTEEN_DAY_MULTIPLIERS.reduce((a, b) => a + b, 0);
    return FOURTEEN_DAY_MULTIPLIERS.map((mult, idx) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (FOURTEEN_DAY_MULTIPLIERS.length - 1 - idx));
      const label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const impressions = Math.round((totalImp * mult) / weightSum);
      const dayCtrDrift = 0.92 + (idx / (FOURTEEN_DAY_MULTIPLIERS.length - 1)) * 0.16;
      const ctr = Number(Math.min(12, baseCtr * dayCtrDrift).toFixed(2));
      const clicks = Math.round((impressions * ctr) / 100);

      return {
        label,
        impressions,
        clicks,
        ctr,
        estSponsorValue: Math.round((impressions / 1000) * avgEcpm),
      };
    });
  }, [timeRange, totals, filteredSummaries, adStore.metricsById]);

  // Average CTR benchmark across all 5 slots
  const avgAllSlotsCtr = useMemo(() => {
    const imp = slotSummaries.reduce((sum, s) => sum + s.impressions, 0);
    const clk = slotSummaries.reduce((sum, s) => sum + s.clicks, 0);
    return imp > 0 ? Number(((clk / imp) * 100).toFixed(2)) : 0;
  }, [slotSummaries]);

  const slotComparisonData = useMemo(
    () =>
      slotSummaries.map((s) => ({
        name: s.shortName,
        fullTitle: s.slot.title,
        impressions: s.impressions,
        clicks: s.clicks,
        ctr: s.ctr,
        currentBid: s.slot.currentBid,
        leader: s.slot.leadingBidder,
      })),
    [slotSummaries]
  );

  // Super Bowl 2028 Broadcast Revenue Projection calculations (driven by live CPM, impressions & auction bids)
  const revenueProjection = useMemo(() => {
    const gamedayReachTotal = filteredSummaries.reduce((sum, s) => {
      const match = s.slot.estimatedReach.replace(/,/g, '').match(/\d+/);
      const reach = match ? parseInt(match[0], 10) : 75000;
      return sum + reach + s.liveDeltaImp * 12;
    }, 0);

    const rawImpressions =
      impressionsBasis === 'gameday' ? gamedayReachTotal : totals.impressions;
    const scaledImpressions = Math.round(rawImpressions * (audienceScalePct / 100));
    const billableImpressions = Math.round(scaledImpressions * (fillRatePct / 100));
    const effectiveCpm = Number((baseCpm * sbPremiumMultiplier).toFixed(2));
    const projectedCpmEarnings = Math.round((billableImpressions / 1000) * effectiveCpm);
    const auctionGuarantee = includeAuctionBids ? totals.committedBids : 0;
    const totalProjectedRevenue = projectedCpmEarnings + auctionGuarantee;
    const blendedEcpm =
      billableImpressions > 0 ? (totalProjectedRevenue / billableImpressions) * 1000 : 0;

    // Segment-by-segment Super Bowl 2028 broadcast earnings distribution
    const segmentRevenueData = GAMEDAY_SEGMENTS.map((seg) => {
      const segImpressions = Math.round(billableImpressions * seg.share);
      const segEffectiveCpm = Number((effectiveCpm * (0.9 + seg.ctrBoost * 0.1)).toFixed(2));
      const cpmRevenue = Math.round((segImpressions / 1000) * segEffectiveCpm);
      const directAuction = Math.round(auctionGuarantee * seg.share);
      return {
        segment: seg.label,
        impressions: segImpressions,
        cpmRevenue,
        directAuction,
        total: cpmRevenue + directAuction,
      };
    });

    return {
      rawImpressions,
      scaledImpressions,
      billableImpressions,
      effectiveCpm,
      projectedCpmEarnings,
      auctionGuarantee,
      totalProjectedRevenue,
      blendedEcpm,
      segmentRevenueData,
    };
  }, [
    filteredSummaries,
    impressionsBasis,
    totals.impressions,
    totals.committedBids,
    audienceScalePct,
    fillRatePct,
    baseCpm,
    sbPremiumMultiplier,
    includeAuctionBids,
  ]);

  const applyProjectionScenario = (preset: 'conservative' | 'base' | 'surge') => {
    setActiveScenario(preset);
    if (preset === 'conservative') {
      setBaseCpm(studioCpmDefaults.commercialCpm);
      setSbPremiumMultiplier(1.5);
      setFillRatePct(75);
      setAudienceScalePct(85);
    } else if (preset === 'base') {
      setBaseCpm(studioCpmDefaults.commercialCpm);
      setSbPremiumMultiplier(2.2);
      setFillRatePct(studioCpmDefaults.fillRatePct);
      setAudienceScalePct(100);
    } else {
      setBaseCpm(Math.max(studioCpmDefaults.commercialCpm, 28));
      setSbPremiumMultiplier(3.2);
      setFillRatePct(96);
      setAudienceScalePct(145);
    }
  };

  const handleSyncStudioCpm = () => {
    const latest = loadStudioCpmDefaults();
    setStudioCpmDefaults(latest);
    setBaseCpm(latest.commercialCpm);
    setFillRatePct(latest.fillRatePct);
    setActiveScenario('custom');
    onNotify(
      `Synced Studio Revenue Calculator CPM ($${latest.commercialCpm.toFixed(2)}) and Fill Rate (${latest.fillRatePct}%).`
    );
  };

  const handleExportRevenueForecastCsv = () => {
    const header = [
      'Broadcast Segment',
      'Billable Impressions',
      'Base CPM (USD)',
      'SB 2028 Multiplier',
      'Effective CPM (USD)',
      'CPM Ad Earnings (USD)',
      'Direct Auction Allocation (USD)',
      'Total Projected Earnings (USD)',
    ];
    const rows = revenueProjection.segmentRevenueData.map((seg) => [
      `"${seg.segment}"`,
      seg.impressions,
      baseCpm.toFixed(2),
      `${sbPremiumMultiplier.toFixed(1)}x`,
      revenueProjection.effectiveCpm.toFixed(2),
      seg.cpmRevenue,
      seg.directAuction,
      seg.total,
    ]);
    rows.push([
      '"TOTAL SUPER BOWL 2028 BROADCAST"',
      revenueProjection.billableImpressions,
      baseCpm.toFixed(2),
      `${sbPremiumMultiplier.toFixed(1)}x`,
      revenueProjection.effectiveCpm.toFixed(2),
      revenueProjection.projectedCpmEarnings,
      revenueProjection.auctionGuarantee,
      revenueProjection.totalProjectedRevenue,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-superbowl-2028-revenue-projection-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported Super Bowl 2028 Broadcast Revenue Projection CSV.');
  };

  const handleLogSlotEvent = (slot: SuperBowlAdSlot, type: 'impression' | 'click') => {
    const payload = {
      adId: getSlotTelemetryAdId(slot.id),
      title: `Super Bowl 2028 · ${slot.title}`,
      sponsor: slot.leadingBidder,
      targetUrl: slot.leadingClipUrl || 'https://tearschannel.online',
      category: 'Super Bowl 2028',
      channel: `SB 2028 · ${SLOT_SHORT_NAMES[slot.id] || slot.title}`,
      source: 'CMS Test' as const,
    };

    const nextStore = type === 'impression' ? recordAdImpression(payload) : recordAdClick(payload);
    setAdStore(nextStore);
    onNotify(
      `Recorded live Super Bowl 2028 ${type} for "${slot.title}" (${slot.leadingBidder}). Charts updated.`
    );
  };

  const timeframeLabel =
    timeRange === '24h'
      ? '24-Hour Broadcast Cycle'
      : timeRange === 'gameday'
      ? 'Super Bowl LXII Game-Day Curve'
      : '14-Day Road to Super Bowl 2028';

  const scopeLabel =
    selectedSlotId === 'all'
      ? `All Super Bowl 2028 Packages (${auction.slots.length})`
      : SLOT_SHORT_NAMES[selectedSlotId] || selectedSlotId;

  const builtCsvReport = useMemo(
    () =>
      buildSuperBowlAnalyticsCsv({
        timeframeLabel,
        scopeLabel,
        baseCpm,
        sbPremiumMultiplier,
        effectiveCpm: revenueProjection.effectiveCpm,
        fillRatePct,
        audienceScalePct,
        includeAuctionBids,
        totals: {
          impressions: totals.impressions,
          clicks: totals.clicks,
          ctr: totals.ctr,
          committedBids: totals.committedBids,
          ecpm: totals.ecpm,
        },
        revenueProjection: {
          billableImpressions: revenueProjection.billableImpressions,
          projectedCpmEarnings: revenueProjection.projectedCpmEarnings,
          auctionGuarantee: revenueProjection.auctionGuarantee,
          totalProjectedRevenue: revenueProjection.totalProjectedRevenue,
          blendedEcpm: revenueProjection.blendedEcpm,
          segmentRevenueData: revenueProjection.segmentRevenueData,
        },
        slots: filteredSummaries,
        timeSeries: timeSeriesData,
        bidLedger: auction.bids,
        sections: csvSections,
      }),
    [
      timeframeLabel,
      scopeLabel,
      baseCpm,
      sbPremiumMultiplier,
      revenueProjection,
      fillRatePct,
      audienceScalePct,
      includeAuctionBids,
      totals,
      filteredSummaries,
      timeSeriesData,
      auction.bids,
      csvSections,
    ]
  );

  const handleDownloadFullCsv = () => {
    const anySectionSelected = Object.values(csvSections).some(Boolean);
    if (!anySectionSelected) {
      onNotify('Select at least one report section to export CSV.');
      return;
    }
    downloadCsvFile(builtCsvReport.csvContent, builtCsvReport.filename);
    setShowCsvModal(false);
    onNotify(
      `Downloaded "${builtCsvReport.filename}" (${builtCsvReport.rowCount} rows) for offline reporting.`
    );
  };

  const handleCopyCsvToClipboard = () => {
    navigator.clipboard?.writeText(builtCsvReport.csvContent).catch(() => {});
    setCopiedCsv(true);
    window.setTimeout(() => setCopiedCsv(false), 2400);
    onNotify('Copied Super Bowl 2028 Ad Analytics CSV to clipboard.');
  };

  return (
    <div className="space-y-6">
      {/* Offline CSV Report Builder & Preview Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0c1322] border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white truncate">
                    Export Super Bowl 2028 Offline CSV Report
                  </h3>
                  <p className="text-xs text-slate-400 truncate">
                    Excel &amp; Google Sheets ready · Impressions, CTR, and Revenue Projections
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
                aria-label="Close export modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Section Checkboxes */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-300">
                  Select Data Sections to Include in CSV
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        key: 'includeExecutiveSummary',
                        title: 'Executive Summary KPIs',
                        desc: 'Total impressions, CTR %, CPM settings & projected earnings',
                      },
                      {
                        key: 'includeSlotPerformance',
                        title: 'Ad Package Performance & Projections',
                        desc: 'Per-slot impressions, clicks, CTR %, bids & projected revenue',
                      },
                      {
                        key: 'includeTimeSeries',
                        title: `Time-Series Trend (${timeframeLabel})`,
                        desc: 'Interval impressions, clicks, CTR % & sponsor value',
                      },
                      {
                        key: 'includeSegmentRevenue',
                        title: 'Broadcast Segment Revenue Forecast',
                        desc: 'Pre-Game through Post-Game CPM + auction earnings breakdown',
                      },
                      {
                        key: 'includeBidLedger',
                        title: `Live Auction Bid Ledger (${auction.bids.length} entries)`,
                        desc: 'Timestamped advertiser bids, emails & attached ad spots',
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-start gap-3 ${
                        csvSections[item.key]
                          ? 'bg-amber-400/[0.06] border-amber-400/40'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={csvSections[item.key]}
                        onChange={(e) =>
                          setCsvSections((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 w-4 h-4 accent-amber-400 rounded cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {item.desc}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* File Stats & Live Preview */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-300">CSV Preview</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {builtCsvReport.filename} · {builtCsvReport.rowCount} rows ·{' '}
                    {(builtCsvReport.byteSize / 1024).toFixed(1)} KB
                  </span>
                </div>
                <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-52 leading-relaxed">
                  {builtCsvReport.csvContent.split('\r\n').slice(0, 20).join('\n')}
                  {builtCsvReport.rowCount > 20 ? '\n… (additional rows included in full CSV download)' : ''}
                </pre>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleCopyCsvToClipboard}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedCsv ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied CSV</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Copy CSV to Clipboard</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCsvModal(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadFullCsv}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV File</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-amber-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span>SUPER BOWL 2028 (LXII) · AD PERFORMANCE &amp; CTR TELEMETRY</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Super Bowl 2028 Ad Analytics
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Real-time graphical breakdown of impressions, verified clicks, and click-through rates across
            T.E.A.R.S. Channel&apos;s Super Bowl 2028 ad space inventory over time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenSuperBowlAuction && (
            <button
              type="button"
              onClick={onOpenSuperBowlAuction}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-400/40 text-amber-300 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5" />
              <span>Open Live Bid Floor</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title="Configure and export Super Bowl 2028 impressions, CTR, and revenue projections to CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV Report</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar: Time Horizon + Slot Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#0c1322] border border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: '24h', label: '24-Hour Broadcast' },
              { key: '14d', label: '14-Day Trend' },
              { key: 'gameday', label: 'SB 2028 Game-Day Curve' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTimeRange(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timeRange === tab.key
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="sb-slot-filter" className="text-xs text-slate-400 whitespace-nowrap">
            Ad Package:
          </label>
          <select
            id="sb-slot-filter"
            value={selectedSlotId}
            onChange={(e) => setSelectedSlotId(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
          >
            <option value="all">All Super Bowl 2028 Slots ({auction.slots.length})</option>
            {auction.slots.map((slot) => (
              <option key={slot.id} value={slot.id}>
                {SLOT_SHORT_NAMES[slot.id] || slot.title} (${slot.currentBid.toLocaleString()})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Impressions</span>
            <Eye className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-white">
            {totals.impressions.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            {totals.liveEventsCount.toLocaleString()} live tracker events synced
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Verified Ad Clicks</span>
            <MousePointerClick className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-white">
            {totals.clicks.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            QR scans, Splash CTAs &amp; Live Player clicks
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Average Click-Through Rate</span>
            <Percent className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-emerald-400">
            {totals.ctr.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            CTV benchmark: 1.80% · +{(totals.ctr - 1.8).toFixed(2)}% lift
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Committed SB 2028 Bids</span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-amber-400">
            ${totals.committedBids.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            Effective eCPM: ${totals.ecpm.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Primary Hero Chart: Impressions & CTR (%) Over Time */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <span>
                {timeRange === '24h'
                  ? 'Hourly Impressions & CTR (%) — 24-Hour Broadcast Cycle'
                  : timeRange === 'gameday'
                  ? 'Projected Game-Day Impressions & CTR (%) — Super Bowl LXII (Feb 2028)'
                  : 'Daily Impressions & CTR (%) — 14-Day Road to Super Bowl 2028'}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Dual-axis view pairing delivery volume (left axis) with live click-through rate percentage (right axis).
            </p>
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {selectedSlotId === 'all'
              ? 'Scope: All 5 Packages'
              : `Scope: ${SLOT_SHORT_NAMES[selectedSlotId] || selectedSlotId}`}
          </div>
        </div>

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={timeSeriesData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id="sb28ImpGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="#fbbf24" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="label"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#334155' }}
              />
              <YAxis
                yAxisId="left"
                stroke="#fbbf24"
                tick={{ fill: '#cbd5e1', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="#34d399"
                tick={{ fill: '#6ee7b7', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                domain={[0, 'auto']}
                tickFormatter={(v: number) => `${v}%`}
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
                  if (label === 'CTR (%)') return [`${num.toFixed(2)}%`, label];
                  if (label === 'Impressions') return [num.toLocaleString(), label];
                  if (label === 'Clicks') return [num.toLocaleString(), label];
                  return [String(value), label];
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="impressions"
                name="Impressions"
                stroke="#fbbf24"
                strokeWidth={2}
                fill="url(#sb28ImpGrad)"
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="ctr"
                name="CTR (%)"
                stroke="#34d399"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#34d399', strokeWidth: 0 }}
                activeDot={{ r: 5.5, fill: '#34d399' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Secondary Charts Grid: Slot Impressions vs Clicks + CTR Efficiency by Slot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 2: Impressions & Clicks by Super Bowl 2028 Package */}
        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white">
              Impressions &amp; Clicks by Super Bowl 2028 Package
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Delivery comparison across all five auctionable Super Bowl 2028 broadcast placements.
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={slotComparisonData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="name"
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
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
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
                    (Number(value) || 0).toLocaleString(),
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                <Bar dataKey="impressions" name="Impressions" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="clicks" name="Clicks" fill="#fbbf24" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: CTR (%) Efficiency vs Network Average */}
        <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Click-Through Rate (CTR %) by Ad Space Package
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Measured against the Super Bowl 2028 portfolio average ({avgAllSlotsCtr.toFixed(2)}%).
              </p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={slotComparisonData}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v: number) => `${v}%`}
                  axisLine={{ stroke: '#334155' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={118}
                  stroke="#64748b"
                  tick={{ fill: '#cbd5e1', fontSize: 11 }}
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
                  formatter={(value: unknown) => [`${(Number(value) || 0).toFixed(2)}%`, 'CTR']}
                />
                <ReferenceLine
                  x={avgAllSlotsCtr}
                  stroke="#fbbf24"
                  strokeDasharray="4 4"
                  label={{
                    value: `Avg ${avgAllSlotsCtr}%`,
                    position: 'top',
                    fill: '#fbbf24',
                    fontSize: 10,
                  }}
                />
                <Bar dataKey="ctr" name="CTR (%)" fill="#34d399" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Super Bowl 2028 Broadcast Revenue Projection Tool */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c1322] border border-amber-500/35 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs font-mono text-amber-400 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 shrink-0" />
              <span>SUPER BOWL 2028 REVENUE PROJECTION ENGINE · CPM × IMPRESSIONS</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Super Bowl 2028 Broadcast Ad Earnings Estimator
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Model total Super Bowl 2028 ad earnings using your Studio CPM rate, Super Bowl event premium,
              inventory fill rate, live impressions telemetry, and committed direct auction bids.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncStudioCpm}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="Reload Base CPM and Fill Rate from Studio Revenue Calculator"
            >
              <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Sync Studio CPM (${studioCpmDefaults.commercialCpm.toFixed(0)})</span>
            </button>
            <button
              type="button"
              onClick={handleExportRevenueForecastCsv}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Forecast CSV</span>
            </button>
          </div>
        </div>

        {/* Scenario Presets + Impressions Basis Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1 flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              <span>Scenario:</span>
            </span>
            {(
              [
                { key: 'conservative', label: 'Conservative (1.5x)' },
                { key: 'base', label: 'Base Broadcast (2.2x)' },
                { key: 'surge', label: 'Peak Halftime Surge (3.2x)' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => applyProjectionScenario(preset.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeScenario === preset.key
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Impressions Basis:</span>
            <button
              type="button"
              onClick={() => setImpressionsBasis('gameday')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                impressionsBasis === 'gameday'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              Game-Day Reach
            </button>
            <button
              type="button"
              onClick={() => setImpressionsBasis('current')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                impressionsBasis === 'current'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              Logged Impressions ({totals.impressions.toLocaleString()})
            </button>
          </div>
        </div>

        {/* Interactive Controls + Projected Revenue Outputs */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: Sliders */}
          <div className="xl:col-span-5 space-y-4 p-4 rounded-xl bg-slate-950/80 border border-slate-800">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sb-base-cpm" className="text-slate-300 font-medium">
                  Current Base CPM
                </label>
                <span className="font-mono tabular-nums font-bold text-amber-400">
                  ${baseCpm.toFixed(2)}
                </span>
              </div>
              <input
                id="sb-base-cpm"
                type="range"
                min={10}
                max={120}
                step={0.5}
                value={baseCpm}
                onChange={(e) => {
                  setBaseCpm(parseFloat(e.target.value));
                  setActiveScenario('custom');
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>$10.00</span>
                <span>Studio Default: ${studioCpmDefaults.commercialCpm.toFixed(2)}</span>
                <span>$120.00</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sb-mult" className="text-slate-300 font-medium">
                  Super Bowl 2028 Premium Multiplier
                </label>
                <span className="font-mono tabular-nums font-bold text-emerald-400">
                  {sbPremiumMultiplier.toFixed(1)}x · Effective ${revenueProjection.effectiveCpm.toFixed(2)} CPM
                </span>
              </div>
              <input
                id="sb-mult"
                type="range"
                min={1.0}
                max={4.0}
                step={0.1}
                value={sbPremiumMultiplier}
                onChange={(e) => {
                  setSbPremiumMultiplier(parseFloat(e.target.value));
                  setActiveScenario('custom');
                }}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sb-fill" className="text-slate-300 font-medium">
                  Ad Inventory Fill Rate
                </label>
                <span className="font-mono tabular-nums font-bold text-cyan-300">
                  {fillRatePct}%
                </span>
              </div>
              <input
                id="sb-fill"
                type="range"
                min={50}
                max={100}
                step={1}
                value={fillRatePct}
                onChange={(e) => {
                  setFillRatePct(parseInt(e.target.value, 10));
                  setActiveScenario('custom');
                }}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sb-scale" className="text-slate-300 font-medium">
                  Broadcast Impressions Scale
                </label>
                <span className="font-mono tabular-nums font-bold text-white">
                  {audienceScalePct}% ({revenueProjection.billableImpressions.toLocaleString()} billable)
                </span>
              </div>
              <input
                id="sb-scale"
                type="range"
                min={50}
                max={250}
                step={5}
                value={audienceScalePct}
                onChange={(e) => {
                  setAudienceScalePct(parseInt(e.target.value, 10));
                  setActiveScenario('custom');
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs text-slate-300 cursor-pointer">
              <span>Include Committed Direct Auction Bids (${totals.committedBids.toLocaleString()})</span>
              <input
                type="checkbox"
                checked={includeAuctionBids}
                onChange={(e) => setIncludeAuctionBids(e.target.checked)}
                className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Right 7 cols: Financial Summary + Recharts Segment Revenue Projection */}
          <div className="xl:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                <div className="text-[11px] text-slate-400 uppercase tracking-wider">
                  Projected CPM Earnings
                </div>
                <div className="text-xl font-black font-mono tabular-nums text-amber-400">
                  ${revenueProjection.projectedCpmEarnings.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {(revenueProjection.billableImpressions / 1000).toFixed(1)}k imp × ${revenueProjection.effectiveCpm.toFixed(2)}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                <div className="text-[11px] text-slate-400 uppercase tracking-wider">
                  Direct Auction Bids
                </div>
                <div className="text-xl font-black font-mono tabular-nums text-emerald-400">
                  ${revenueProjection.auctionGuarantee.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {includeAuctionBids ? `${filteredSummaries.length} active slot leaders` : 'Excluded from total'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-gradient-to-br from-amber-500/15 via-slate-950 to-slate-950 border border-amber-400/50 space-y-1">
                <div className="text-[11px] text-amber-300 uppercase tracking-wider font-semibold">
                  Total Est. SB 2028 Earnings
                </div>
                <div className="text-2xl font-black font-mono tabular-nums text-white">
                  ${revenueProjection.totalProjectedRevenue.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                  Blended eCPM: ${revenueProjection.blendedEcpm.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">
                  Projected Earnings by Super Bowl 2028 Broadcast Segment
                </span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Peak: Halftime LXII
                </span>
              </div>
              <div className="h-[235px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={revenueProjection.segmentRevenueData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                    <XAxis
                      dataKey="segment"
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
                      dataKey="cpmRevenue"
                      name="CPM Ad Earnings ($)"
                      stackId="rev"
                      fill="#fbbf24"
                      radius={includeAuctionBids ? [0, 0, 0, 0] : [6, 6, 0, 0]}
                    />
                    {includeAuctionBids && (
                      <Bar
                        dataKey="directAuction"
                        name="Direct Auction Bids ($)"
                        stackId="rev"
                        fill="#34d399"
                        radius={[6, 6, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive What-If CPM & CTR Revenue Simulator */}
      <SuperBowlWhatIfSimulator
        slots={slotSummaries}
        baselineCpm={studioCpmDefaults.commercialCpm}
        onNotify={onNotify}
      />

      {/* Competitive Bid Density & Bid Optimization Comparison */}
      <SuperBowlBidDensityComparison
        slots={slotSummaries}
        recentBids={auction.bids}
        onOpenSuperBowlAuction={onOpenSuperBowlAuction}
      />

      {/* Super Bowl 2028 Package Breakdown & Live Proof-of-Play Telemetry Triggers */}
      <div className="rounded-2xl bg-[#0c1322] border border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Super Bowl 2028 Ad Space Performance Ledger
            </h3>
            <p className="text-xs text-slate-400">
              Live impressions, clicks, CTR, and leading bids per package. Trigger live telemetry events to test chart updates.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {slotSummaries.length} Active Packages
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4 font-semibold">Super Bowl 2028 Ad Package</th>
                <th className="py-3 px-4 font-semibold">Leading Bidder</th>
                <th className="py-3 px-4 font-semibold text-right">Current Bid</th>
                <th className="py-3 px-4 font-semibold text-right">Impressions</th>
                <th className="py-3 px-4 font-semibold text-right">Clicks</th>
                <th className="py-3 px-4 font-semibold text-right">CTR %</th>
                <th className="py-3 px-4 font-semibold text-right">Est. CPC</th>
                <th className="py-3 px-4 font-semibold text-right">Live Event</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {slotSummaries.map((row) => (
                <tr key={row.slot.id} className="hover:bg-slate-900/60 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-white">{row.slot.title}</div>
                    <div className="text-[11px] text-slate-400">{row.slot.format}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-200">{row.slot.leadingBidder}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-amber-400">
                    ${row.slot.currentBid.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                    {row.impressions.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-cyan-300">
                    {row.clicks.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">
                    {row.ctr.toFixed(2)}%
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                    ${row.cpc.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLogSlotEvent(row.slot, 'impression')}
                        className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        title="Record live impression for this Super Bowl 2028 slot"
                      >
                        <Plus className="w-3 h-3 text-amber-400" />
                        <span>Imp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLogSlotEvent(row.slot, 'click')}
                        className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        title="Record live click for this Super Bowl 2028 slot"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Click</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
