import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from './brandMedia';

export const AD_SPLASH_CONFIG_STORAGE_KEY = 'tears_ad_splash_config_v1';
export const AD_SPLASH_CONFIG_UPDATED_EVENT = 'tears:ad-splash-config-updated';
export const SUPERBOWL_2028_BIDS_STORAGE_KEY = 'tears_superbowl_2028_bids_v1';
export const SUPERBOWL_2028_BIDS_UPDATED_EVENT = 'tears:superbowl-2028-bids-updated';
export const SUPERBOWL_2028_NEW_BID_EVENT = 'tears:superbowl-2028-new-bid';
export const SUPERBOWL_2028_BROADCAST_CHANNEL = 'tears_superbowl_2028_bid_alerts_v1';

export interface SuperBowlBidAlertPayload {
  bid: SuperBowlBidEntry;
  previousBid: number;
  previousLeader: string;
  slotFormat: string;
  origin: 'local' | 'cross-tab' | 'simulated';
}

export type SplashAnimationStyle =
  | 'fade-zoom'
  | 'slide-reveal'
  | 'broadcast-curtain'
  | 'cinema-gold';

export interface AdSplashSettings {
  enabled: boolean;
  primaryAssetId: string;
  primaryTitle: string;
  primaryUrl: string;
  playFollowUpAd: boolean;
  followUpAssetId: string;
  followUpTitle: string;
  followUpUrl: string;
  animationStyle: SplashAnimationStyle;
  triggerOnAppStart: boolean;
  triggerOnStreamInit: boolean;
  skipDelaySeconds: number;
  maxClipSeconds: number;
  lowerThirdHeadline: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface SuperBowlBidEntry {
  id: string;
  slotId: string;
  slotTitle: string;
  bidderCompany: string;
  contactEmail: string;
  amount: number;
  adClipTitle: string;
  adClipUrl?: string;
  note?: string;
  timestamp: string;
}

export interface SuperBowlAdSlot {
  id: string;
  title: string;
  placement: string;
  format: string;
  estimatedReach: string;
  reservePrice: number;
  minIncrement: number;
  currentBid: number;
  leadingBidder: string;
  leadingClipTitle: string;
  leadingClipUrl?: string;
  bidCount: number;
  isSplashEligible?: boolean;
}

export interface SuperBowlAuctionState {
  slots: SuperBowlAdSlot[];
  bids: SuperBowlBidEntry[];
}

export const DEFAULT_AD_SPLASH_SETTINGS: AdSplashSettings = {
  enabled: true,
  primaryAssetId: 'ad-spot-station-id-15',
  primaryTitle: 'T.E.A.R.S. Channel Official Startup Splash & Station ID (tearschannel.online)',
  primaryUrl: TEARS_SPLASH_VIDEO_URL,
  playFollowUpAd: false,
  followUpAssetId: 'ad-spot-stearsafe-30',
  followUpTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty (stearsafe.com)',
  followUpUrl: STEARSAFE_AD_VIDEO_URL,
  animationStyle: 'fade-zoom',
  triggerOnAppStart: true,
  triggerOnStreamInit: true,
  skipDelaySeconds: 0,
  maxClipSeconds: 0,
  lowerThirdHeadline: 'T.E.A.R.S. CHANNEL · OFFICIAL ROAD TO SUPER BOWL 2028 COVERAGE',
  ctaLabel: 'stearsafe.com',
  ctaUrl: 'https://stearsafe.com',
};

export function createInitialSuperBowlAuctionState(): SuperBowlAuctionState {
  const now = Date.now();
  const isoAgo = (hrs: number) => new Date(now - hrs * 3600_000).toISOString();

  const slots: SuperBowlAdSlot[] = [
    {
      id: 'sb28-init-splash',
      title: 'Stream Initialization Splash Takeover',
      placement: 'Pre-Kickoff & Every Stream Launch (Feb 2028)',
      format: '10s–15s Full-Screen Overlay + Lower-Third CTA',
      estimatedReach: '125,000+ Roku, Web & Mobile Opens',
      reservePrice: 2500,
      minIncrement: 250,
      currentBid: 3250,
      leadingBidder: 'S.T.E.A.R.Safe Technologies Inc.',
      leadingClipTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      leadingClipUrl: STEARSAFE_AD_VIDEO_URL,
      bidCount: 4,
      isSplashEligible: true,
    },
    {
      id: 'sb28-pregame-30',
      title: 'Super Bowl 2028 Pre-Game Show — Prime 30s Spot',
      placement: 'Live Pre-Game Countdown Broadcast Block',
      format: '30s Full HD Commercial + Companion Link',
      estimatedReach: '90,000+ Live Broadcast Impressions',
      reservePrice: 4000,
      minIncrement: 250,
      currentBid: 4750,
      leadingBidder: 'All Your Needs Reality LLC',
      leadingClipTitle: 'All Your Needs Reality LLC — Broker Jeanell Land Spotlight (60s)',
      leadingClipUrl: 'https://mls-client.com/AC8E6C053',
      bidCount: 3,
      isSplashEligible: false,
    },
    {
      id: 'sb28-halftime-60',
      title: 'Halftime Coverage Headline Sponsor (60s)',
      placement: 'Centerpiece Halftime Analysis & TEARSAFE Group Watch',
      format: '60s Hero Commercial + Branded Scoreboard Bug',
      estimatedReach: '180,000+ Peak Halftime Viewers',
      reservePrice: 7500,
      minIncrement: 500,
      currentBid: 8500,
      leadingBidder: 'Motor City Executive Fleet',
      leadingClipTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      leadingClipUrl: STEARSAFE_AD_VIDEO_URL,
      bidCount: 3,
      isSplashEligible: true,
    },
    {
      id: 'sb28-watchparty-qr',
      title: 'TEARSAFE Social Group-Watch QR Takeover',
      placement: 'Full Game-Day Companion Watch Party & Exported PDFs',
      format: 'Scannable QR Banner + 15s Bumper Rotation',
      estimatedReach: '65,000+ Social Group-Watch Participants',
      reservePrice: 3000,
      minIncrement: 250,
      currentBid: 3500,
      leadingBidder: 'Detroit Metro Business Alliance',
      leadingClipTitle: 'T.E.A.R.S. Channel Official Startup Splash & Station ID',
      leadingClipUrl: TEARS_SPLASH_VIDEO_URL,
      bidCount: 2,
      isSplashEligible: true,
    },
    {
      id: 'sb28-postgame-radio',
      title: 'Post-Game Recap & T.E.A.R.adio Simulcast',
      placement: 'Post-Game Highlight Show + Drive-Home Audio Stream',
      format: '30s Video Commercial + Live Radio Host Read',
      estimatedReach: '55,000+ TV & T.E.A.R.adio Listeners',
      reservePrice: 1800,
      minIncrement: 150,
      currentBid: 2100,
      leadingBidder: 'Midwest Logistics & Courier Network',
      leadingClipTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      leadingClipUrl: STEARSAFE_AD_VIDEO_URL,
      bidCount: 2,
      isSplashEligible: false,
    },
  ];

  const bids: SuperBowlBidEntry[] = [
    {
      id: 'sb-bid-seed-1',
      slotId: 'sb28-halftime-60',
      slotTitle: 'Halftime Coverage Headline Sponsor (60s)',
      bidderCompany: 'Motor City Executive Fleet',
      contactEmail: 'media@motorcityfleet.example',
      amount: 8500,
      adClipTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      adClipUrl: STEARSAFE_AD_VIDEO_URL,
      note: 'Full halftime fleet safety feature + companion QR',
      timestamp: isoAgo(2),
    },
    {
      id: 'sb-bid-seed-2',
      slotId: 'sb28-pregame-30',
      slotTitle: 'Super Bowl 2028 Pre-Game Show — Prime 30s Spot',
      bidderCompany: 'All Your Needs Reality LLC',
      contactEmail: 'broker@tearschannel.online',
      amount: 4750,
      adClipTitle: 'All Your Needs Reality LLC — Broker Jeanell Land Spotlight (60s)',
      adClipUrl: 'https://mls-client.com/AC8E6C053',
      note: 'MLS Code AC8E6C053 commercial land showcase',
      timestamp: isoAgo(5),
    },
    {
      id: 'sb-bid-seed-3',
      slotId: 'sb28-init-splash',
      slotTitle: 'Stream Initialization Splash Takeover',
      bidderCompany: 'S.T.E.A.R.Safe Technologies Inc.',
      contactEmail: 'ads@stearsafe.com',
      amount: 3250,
      adClipTitle: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      adClipUrl: STEARSAFE_AD_VIDEO_URL,
      note: 'Branded stream-start takeover for Super Bowl 2028 week',
      timestamp: isoAgo(8),
    },
  ];

  return { slots, bids };
}

export function loadAdSplashConfig(): AdSplashSettings {
  try {
    const raw = localStorage.getItem(AD_SPLASH_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdSplashSettings>;
      return { ...DEFAULT_AD_SPLASH_SETTINGS, ...parsed };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_AD_SPLASH_SETTINGS;
}

export function saveAdSplashConfig(settings: AdSplashSettings): void {
  try {
    localStorage.setItem(AD_SPLASH_CONFIG_STORAGE_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(AD_SPLASH_CONFIG_UPDATED_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function loadSuperBowlAuctionState(): SuperBowlAuctionState {
  try {
    const raw = localStorage.getItem(SUPERBOWL_2028_BIDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SuperBowlAuctionState;
      if (parsed && Array.isArray(parsed.slots) && Array.isArray(parsed.bids)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialSuperBowlAuctionState();
}

export function saveSuperBowlAuctionState(state: SuperBowlAuctionState): void {
  try {
    localStorage.setItem(SUPERBOWL_2028_BIDS_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SUPERBOWL_2028_BIDS_UPDATED_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function placeSuperBowl2028Bid(input: {
  slotId: string;
  bidderCompany: string;
  contactEmail: string;
  amount: number;
  adClipTitle: string;
  adClipUrl?: string;
  note?: string;
  origin?: 'local' | 'simulated';
}): { ok: boolean; error?: string; state: SuperBowlAuctionState; bid?: SuperBowlBidEntry } {
  const current = loadSuperBowlAuctionState();
  const targetSlot = current.slots.find((s) => s.id === input.slotId);
  if (!targetSlot) {
    return { ok: false, error: 'Selected Super Bowl 2028 ad slot was not found.', state: current };
  }

  const previousBid = targetSlot.currentBid;
  const previousLeader = targetSlot.leadingBidder;
  const minAllowed = targetSlot.currentBid + targetSlot.minIncrement;
  if (!Number.isFinite(input.amount) || input.amount < minAllowed) {
    return {
      ok: false,
      error: `Bid must be at least $${minAllowed.toLocaleString()} (current bid + $${targetSlot.minIncrement} increment).`,
      state: current,
    };
  }

  const newBid: SuperBowlBidEntry = {
    id: `sb28-bid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slotId: targetSlot.id,
    slotTitle: targetSlot.title,
    bidderCompany: input.bidderCompany.trim(),
    contactEmail: input.contactEmail.trim(),
    amount: Math.round(input.amount),
    adClipTitle: input.adClipTitle.trim() || 'Sponsor Commercial Creative',
    adClipUrl: input.adClipUrl?.trim() || undefined,
    note: input.note?.trim() || undefined,
    timestamp: new Date().toISOString(),
  };

  const nextSlots = current.slots.map((slot) =>
    slot.id === targetSlot.id
      ? {
          ...slot,
          currentBid: newBid.amount,
          leadingBidder: newBid.bidderCompany,
          leadingClipTitle: newBid.adClipTitle,
          leadingClipUrl: newBid.adClipUrl || slot.leadingClipUrl,
          bidCount: slot.bidCount + 1,
        }
      : slot
  );

  const nextState: SuperBowlAuctionState = {
    slots: nextSlots,
    bids: [newBid, ...current.bids].slice(0, 100),
  };

  saveSuperBowlAuctionState(nextState);

  const alertPayload: SuperBowlBidAlertPayload = {
    bid: newBid,
    previousBid,
    previousLeader,
    slotFormat: targetSlot.format,
    origin: input.origin || 'local',
  };

  try {
    window.dispatchEvent(
      new CustomEvent<SuperBowlBidAlertPayload>(SUPERBOWL_2028_NEW_BID_EVENT, {
        detail: alertPayload,
      })
    );
  } catch {
    // ignore dispatch errors
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SUPERBOWL_2028_BROADCAST_CHANNEL);
      channel.postMessage({ ...alertPayload, origin: 'cross-tab' } satisfies SuperBowlBidAlertPayload);
      channel.close();
    }
  } catch {
    // ignore BroadcastChannel errors in restricted contexts
  }

  return { ok: true, state: nextState, bid: newBid };
}

export function subscribeToSuperBowl2028Bids(
  onNewBid: (payload: SuperBowlBidAlertPayload) => void
): () => void {
  const seenBidIds = new Set<string>(loadSuperBowlAuctionState().bids.map((b) => b.id));

  const deliverOnce = (payload: SuperBowlBidAlertPayload) => {
    if (!payload?.bid?.id || seenBidIds.has(payload.bid.id)) return;
    seenBidIds.add(payload.bid.id);
    onNewBid(payload);
  };

  const handleCustomEvent = (event: Event) => {
    const detail = (event as CustomEvent<SuperBowlBidAlertPayload>).detail;
    if (detail) deliverOnce(detail);
  };

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== SUPERBOWL_2028_BIDS_STORAGE_KEY || !event.newValue) return;
    try {
      const nextState = JSON.parse(event.newValue) as SuperBowlAuctionState;
      const latestBid = nextState?.bids?.[0];
      if (!latestBid || seenBidIds.has(latestBid.id)) return;

      let previousBid = Math.max(0, latestBid.amount - 250);
      let previousLeader = 'Previous Bidder';
      if (event.oldValue) {
        const oldState = JSON.parse(event.oldValue) as SuperBowlAuctionState;
        const oldSlot = oldState?.slots?.find((s) => s.id === latestBid.slotId);
        if (oldSlot) {
          previousBid = oldSlot.currentBid;
          previousLeader = oldSlot.leadingBidder;
        }
      }
      const nextSlot = nextState.slots.find((s) => s.id === latestBid.slotId);
      deliverOnce({
        bid: latestBid,
        previousBid,
        previousLeader,
        slotFormat: nextSlot?.format || 'Super Bowl 2028 Ad Slot',
        origin: 'cross-tab',
      });
    } catch {
      // ignore malformed storage payloads
    }
  };

  window.addEventListener(SUPERBOWL_2028_NEW_BID_EVENT, handleCustomEvent);
  window.addEventListener('storage', handleStorageEvent);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SUPERBOWL_2028_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<SuperBowlBidAlertPayload>) => {
        if (event.data) deliverOnce(event.data);
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener(SUPERBOWL_2028_NEW_BID_EVENT, handleCustomEvent);
    window.removeEventListener('storage', handleStorageEvent);
    try {
      channel?.close();
    } catch {
      // ignore close errors
    }
  };
}

export function playBidAlertChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // A5 -> D6 crisp broadcast chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.3);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 650);
  } catch {
    // ignore audio autoplay restrictions
  }
}

