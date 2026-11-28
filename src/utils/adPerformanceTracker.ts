import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from './brandMedia';

export const AD_PERFORMANCE_STORAGE_KEY = 'tears_ad_performance_tracker_v1';
export const AD_TRACKER_UPDATED_EVENT = 'tears:ad-performance-updated';

export type AdEventType = 'impression' | 'click';
export type AdEventSource =
  | 'Live Player'
  | 'Startup Splash'
  | '24h Broadcast Cycle'
  | 'CMS Test';

export interface TrackedAdMetrics {
  adId: string;
  title: string;
  sponsor: string;
  targetUrl: string;
  mediaUrl?: string;
  category: string;
  impressions: number;
  clicks: number;
  hourlyImpressions: Record<number, number>;
  hourlyClicks: Record<number, number>;
  lastEventAt?: string;
  isCustom?: boolean;
}

export interface AdTelemetryEvent {
  id: string;
  timestamp: string;
  adId: string;
  title: string;
  targetUrl: string;
  eventType: AdEventType;
  hour: number;
  channel: string;
  source: AdEventSource;
}

export interface AdPerformanceStore {
  metricsById: Record<string, TrackedAdMetrics>;
  events: AdTelemetryEvent[];
}

function buildHourlySeed(weights: Record<number, number>): Record<number, number> {
  const out: Record<number, number> = {};
  for (let h = 0; h < 24; h++) {
    if (weights[h]) out[h] = weights[h];
  }
  return out;
}

function createInitialAdPerformanceStore(): AdPerformanceStore {
  const now = Date.now();
  const isoAgo = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

  const stearsafeHourlyImp = buildHourlySeed({
    6: 18,
    8: 26,
    10: 21,
    12: 32,
    14: 24,
    16: 35,
    18: 44,
    19: 52,
    20: 58,
    21: 49,
    22: 36,
    23: 17,
  });
  const stearsafeHourlyClk = buildHourlySeed({
    8: 1,
    12: 2,
    16: 2,
    18: 3,
    19: 4,
    20: 4,
    21: 3,
    22: 2,
  });

  const realityHourlyImp = buildHourlySeed({
    9: 16,
    11: 28,
    12: 34,
    13: 29,
    15: 25,
    17: 31,
    19: 38,
    20: 41,
    21: 26,
  });
  const realityHourlyClk = buildHourlySeed({
    11: 1,
    12: 2,
    15: 1,
    17: 2,
    19: 3,
    20: 2,
  });

  const splashHourlyImp = buildHourlySeed({
    7: 14,
    12: 22,
    17: 24,
    18: 29,
    19: 34,
    20: 38,
    21: 21,
    22: 13,
  });
  const splashHourlyClk = buildHourlySeed({
    12: 1,
    18: 2,
    19: 2,
    20: 2,
  });

  const sumMap = (m: Record<number, number>) => Object.values(m).reduce((a, b) => a + b, 0);

  return {
    metricsById: {
      'ad-spot-stearsafe-30': {
        adId: 'ad-spot-stearsafe-30',
        title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
        sponsor: 'S.T.E.A.R.Safe Technologies Inc.',
        targetUrl: 'https://stearsafe.com',
        mediaUrl: STEARSAFE_AD_VIDEO_URL,
        category: 'Commercial',
        impressions: sumMap(stearsafeHourlyImp),
        clicks: sumMap(stearsafeHourlyClk),
        hourlyImpressions: stearsafeHourlyImp,
        hourlyClicks: stearsafeHourlyClk,
        lastEventAt: isoAgo(4),
      },
      'ad-spot-reality-60': {
        adId: 'ad-spot-reality-60',
        title: 'All Your Needs Reality LLC — Broker Jeanell Land Spotlight',
        sponsor: 'All Your Needs Reality LLC',
        targetUrl: 'https://mls-client.com/AC8E6C053',
        category: 'Real Estate',
        impressions: sumMap(realityHourlyImp),
        clicks: sumMap(realityHourlyClk),
        hourlyImpressions: realityHourlyImp,
        hourlyClicks: realityHourlyClk,
        lastEventAt: isoAgo(11),
      },
      'ad-spot-station-id-15': {
        adId: 'ad-spot-station-id-15',
        title: 'T.E.A.R.S. Channel Official Startup Splash & Station ID',
        sponsor: 'T.E.A.R.S. Channel Network',
        targetUrl: 'https://tearschannel.online',
        mediaUrl: TEARS_SPLASH_VIDEO_URL,
        category: 'Commercial',
        impressions: sumMap(splashHourlyImp),
        clicks: sumMap(splashHourlyClk),
        hourlyImpressions: splashHourlyImp,
        hourlyClicks: splashHourlyClk,
        lastEventAt: isoAgo(19),
      },
    },
    events: [
      {
        id: 'evt-seed-1',
        timestamp: isoAgo(4),
        adId: 'ad-spot-stearsafe-30',
        title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
        targetUrl: 'https://stearsafe.com',
        eventType: 'click',
        hour: 20,
        channel: 'Ch 104 · Business Spotlight',
        source: 'Live Player',
      },
      {
        id: 'evt-seed-2',
        timestamp: isoAgo(6),
        adId: 'ad-spot-stearsafe-30',
        title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
        targetUrl: 'https://stearsafe.com',
        eventType: 'impression',
        hour: 20,
        channel: 'Ch 101 · T.E.A.R.S. Prime',
        source: '24h Broadcast Cycle',
      },
      {
        id: 'evt-seed-3',
        timestamp: isoAgo(11),
        adId: 'ad-spot-reality-60',
        title: 'All Your Needs Reality LLC — Broker Jeanell Land Spotlight',
        targetUrl: 'https://mls-client.com/AC8E6C053',
        eventType: 'click',
        hour: 19,
        channel: 'Ch 102 · Real Estate TV',
        source: '24h Broadcast Cycle',
      },
      {
        id: 'evt-seed-4',
        timestamp: isoAgo(19),
        adId: 'ad-spot-station-id-15',
        title: 'T.E.A.R.S. Channel Official Startup Splash & Station ID',
        targetUrl: 'https://tearschannel.online',
        eventType: 'impression',
        hour: 19,
        channel: 'Startup Video Splash',
        source: 'Startup Splash',
      },
    ],
  };
}

export function loadAdPerformanceState(): AdPerformanceStore {
  try {
    const raw = localStorage.getItem(AD_PERFORMANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AdPerformanceStore;
      if (parsed && parsed.metricsById && Array.isArray(parsed.events)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialAdPerformanceStore();
}

export function saveAdPerformanceState(state: AdPerformanceStore): void {
  try {
    localStorage.setItem(AD_PERFORMANCE_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(AD_TRACKER_UPDATED_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function recordAdEvent(input: {
  adId: string;
  title: string;
  sponsor?: string;
  targetUrl: string;
  mediaUrl?: string;
  category?: string;
  eventType: AdEventType;
  hour?: number;
  channel?: string;
  source?: AdEventSource;
}): AdPerformanceStore {
  const store = loadAdPerformanceState();
  const hr = typeof input.hour === 'number' ? ((input.hour % 24) + 24) % 24 : new Date().getHours();
  const timestamp = new Date().toISOString();

  const existing: TrackedAdMetrics = store.metricsById[input.adId] || {
    adId: input.adId,
    title: input.title,
    sponsor: input.sponsor || 'T.E.A.R.S. Advertiser',
    targetUrl: input.targetUrl,
    mediaUrl: input.mediaUrl,
    category: input.category || 'Commercial',
    impressions: 0,
    clicks: 0,
    hourlyImpressions: {},
    hourlyClicks: {},
  };

  const nextHourlyImp = { ...existing.hourlyImpressions };
  const nextHourlyClk = { ...existing.hourlyClicks };

  if (input.eventType === 'impression') {
    nextHourlyImp[hr] = (nextHourlyImp[hr] || 0) + 1;
  } else {
    nextHourlyClk[hr] = (nextHourlyClk[hr] || 0) + 1;
  }

  const updatedMetric: TrackedAdMetrics = {
    ...existing,
    title: input.title || existing.title,
    targetUrl: input.targetUrl || existing.targetUrl,
    mediaUrl: input.mediaUrl || existing.mediaUrl,
    impressions: existing.impressions + (input.eventType === 'impression' ? 1 : 0),
    clicks: existing.clicks + (input.eventType === 'click' ? 1 : 0),
    hourlyImpressions: nextHourlyImp,
    hourlyClicks: nextHourlyClk,
    lastEventAt: timestamp,
  };

  const newEvent: AdTelemetryEvent = {
    id: `ad-evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    adId: input.adId,
    title: updatedMetric.title,
    targetUrl: updatedMetric.targetUrl,
    eventType: input.eventType,
    hour: hr,
    channel: input.channel || 'Ch 101 · T.E.A.R.S. Prime',
    source: input.source || '24h Broadcast Cycle',
  };

  const nextStore: AdPerformanceStore = {
    metricsById: {
      ...store.metricsById,
      [input.adId]: updatedMetric,
    },
    events: [newEvent, ...store.events].slice(0, 120),
  };

  saveAdPerformanceState(nextStore);
  return nextStore;
}

export function recordAdImpression(input: {
  adId: string;
  title: string;
  sponsor?: string;
  targetUrl: string;
  mediaUrl?: string;
  category?: string;
  hour?: number;
  channel?: string;
  source?: AdEventSource;
}) {
  return recordAdEvent({ ...input, eventType: 'impression' });
}

export function recordAdClick(input: {
  adId: string;
  title: string;
  sponsor?: string;
  targetUrl: string;
  mediaUrl?: string;
  category?: string;
  hour?: number;
  channel?: string;
  source?: AdEventSource;
}) {
  return recordAdEvent({ ...input, eventType: 'click' });
}

export function upsertCustomTrackedAd(input: {
  title: string;
  sponsor: string;
  targetUrl: string;
  category: string;
}): { store: AdPerformanceStore; adId: string } {
  const store = loadAdPerformanceState();
  const adId = `custom-ad-${Date.now()}`;
  const nextMetric: TrackedAdMetrics = {
    adId,
    title: input.title.trim(),
    sponsor: input.sponsor.trim() || 'Sponsor Partner',
    targetUrl: input.targetUrl.trim(),
    category: input.category || 'Commercial',
    impressions: 0,
    clicks: 0,
    hourlyImpressions: {},
    hourlyClicks: {},
    lastEventAt: new Date().toISOString(),
    isCustom: true,
  };
  const nextStore: AdPerformanceStore = {
    ...store,
    metricsById: {
      ...store.metricsById,
      [adId]: nextMetric,
    },
  };
  saveAdPerformanceState(nextStore);
  return { store: nextStore, adId };
}

export function removeCustomTrackedAd(adId: string): AdPerformanceStore {
  const store = loadAdPerformanceState();
  const nextMetrics = { ...store.metricsById };
  delete nextMetrics[adId];
  const nextStore: AdPerformanceStore = {
    metricsById: nextMetrics,
    events: store.events.filter((e) => e.adId !== adId),
  };
  saveAdPerformanceState(nextStore);
  return nextStore;
}

export function resetAdTelemetryLogs(): AdPerformanceStore {
  const fresh = createInitialAdPerformanceStore();
  // Zero out counts for a clean slate while preserving tracked ad definitions
  const clearedMetrics: Record<string, TrackedAdMetrics> = {};
  for (const [id, item] of Object.entries(fresh.metricsById)) {
    clearedMetrics[id] = {
      ...item,
      impressions: 0,
      clicks: 0,
      hourlyImpressions: {},
      hourlyClicks: {},
      lastEventAt: undefined,
    };
  }
  const nextStore: AdPerformanceStore = {
    metricsById: clearedMetrics,
    events: [],
  };
  saveAdPerformanceState(nextStore);
  return nextStore;
}
