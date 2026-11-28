import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Play,
  Trophy,
  Gavel,
  Film,
  CheckCircle2,
  Clock,
  Sliders,
  Download,
  ExternalLink,
  AlertTriangle,
  Layers,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { StudioMediaAsset } from './TearsStudioCMS';
import {
  AdSplashSettings,
  DEFAULT_AD_SPLASH_SETTINGS,
  SUPERBOWL_2028_BIDS_STORAGE_KEY,
  SUPERBOWL_2028_BIDS_UPDATED_EVENT,
  SplashAnimationStyle,
  SuperBowlAuctionState,
  loadAdSplashConfig,
  loadSuperBowlAuctionState,
  placeSuperBowl2028Bid,
  saveAdSplashConfig,
} from '../utils/adSplashConfig';
import { STEARSAFE_AD_VIDEO_URL, TEARS_SPLASH_VIDEO_URL } from '../utils/brandMedia';
import { ChannelSplashIntro } from './ChannelSplashIntro';

interface AdSplashConfigPanelProps {
  mediaList: StudioMediaAsset[];
  onNotify: (msg: string) => void;
  initialTab?: 'splash' | 'superbowl-2028';
}

const ANIMATION_PRESETS: Array<{
  id: SplashAnimationStyle;
  name: string;
  description: string;
}> = [
  {
    id: 'fade-zoom',
    name: 'Fade & Zoom Medallion',
    description: 'Smooth cinema fade-in with subtle 96% → 100% scale reveal.',
  },
  {
    id: 'slide-reveal',
    name: 'Broadcast Slide Reveal',
    description: 'Upward network-grade motion entrance with lower-third bar.',
  },
  {
    id: 'broadcast-curtain',
    name: 'Studio Curtain Wipe',
    description: 'High-contrast cobalt & amber broadcast frame lock-in.',
  },
  {
    id: 'cinema-gold',
    name: 'Gold Championship Frame',
    description: 'Super Bowl 2028 gold-trimmed border presentation for flagship sponsors.',
  },
];

function isPlayableVideoAsset(asset: StudioMediaAsset): boolean {
  const url = (asset.sourceUrl || '').trim();
  return Boolean(url && /\.(mp4|webm|m3u8)(\?|$|#)/i.test(url));
}

export const AdSplashConfigPanel: React.FC<AdSplashConfigPanelProps> = ({
  mediaList,
  onNotify,
  initialTab,
}) => {
  const [activeTab, setActiveTab] = useState<'splash' | 'superbowl-2028'>(
    initialTab || 'splash'
  );
  const [config, setConfig] = useState<AdSplashSettings>(() => loadAdSplashConfig());
  const [auction, setAuction] = useState<SuperBowlAuctionState>(() => loadSuperBowlAuctionState());
  const [previewOverlayOpen, setPreviewOverlayOpen] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Super Bowl 2028 Bidding form state
  const [selectedSlotId, setSelectedSlotId] = useState<string>(
    () => loadSuperBowlAuctionState().slots[0]?.id || 'sb28-init-splash'
  );
  const [bidderCompany, setBidderCompany] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [bidAmount, setBidAmount] = useState<number>(3500);
  const [bidClipChoice, setBidClipChoice] = useState<string>('ad-spot-stearsafe-30');
  const [customClipUrl, setCustomClipUrl] = useState('');
  const [bidNote, setBidNote] = useState('');
  const [bidError, setBidError] = useState<string | null>(null);

  useEffect(() => {
    const syncAuction = () => setAuction(loadSuperBowlAuctionState());
    const syncFromStorage = (e: StorageEvent) => {
      if (e.key === SUPERBOWL_2028_BIDS_STORAGE_KEY) {
        syncAuction();
      }
    };
    window.addEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, syncAuction);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(SUPERBOWL_2028_BIDS_UPDATED_EVENT, syncAuction);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  // Build selectable video clip options from mediaList + guaranteed official masters
  const libraryClips = useMemo(() => {
    const map = new Map<string, { id: string; title: string; url: string; duration: string; category: string }>();
    map.set('ad-spot-station-id-15', {
      id: 'ad-spot-station-id-15',
      title: 'T.E.A.R.S. Channel Official Startup Splash & Station ID',
      url: TEARS_SPLASH_VIDEO_URL,
      duration: '00:10',
      category: 'Station ID',
    });
    map.set('ad-spot-stearsafe-30', {
      id: 'ad-spot-stearsafe-30',
      title: 'S.T.E.A.R.Safe Official Commercial — Transaction Certainty',
      url: STEARSAFE_AD_VIDEO_URL,
      duration: '01:47',
      category: 'Commercial',
    });

    for (const asset of mediaList) {
      if (isPlayableVideoAsset(asset) && !map.has(asset.id)) {
        map.set(asset.id, {
          id: asset.id,
          title: asset.title,
          url: asset.sourceUrl!,
          duration: asset.duration,
          category: asset.category,
        });
      }
    }
    return Array.from(map.values());
  }, [mediaList]);

  const selectedSlot = useMemo(
    () => auction.slots.find((s) => s.id === selectedSlotId) || auction.slots[0],
    [auction.slots, selectedSlotId]
  );

  useEffect(() => {
    if (selectedSlot) {
      setBidAmount(selectedSlot.currentBid + selectedSlot.minIncrement);
      setBidError(null);
    }
  }, [selectedSlotId, selectedSlot?.currentBid, selectedSlot?.minIncrement]);

  // Days until Super Bowl LXII (Feb 13, 2028)
  const daysUntilSuperBowl2028 = useMemo(() => {
    const target = new Date('2028-02-13T23:30:00Z').getTime();
    const diff = target - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  }, []);

  const totalCommittedBidValue = useMemo(
    () => auction.slots.reduce((sum, s) => sum + s.currentBid, 0),
    [auction.slots]
  );

  const totalBidsCount = useMemo(
    () => auction.slots.reduce((sum, s) => sum + s.bidCount, 0),
    [auction.slots]
  );

  const updateAndSaveConfig = (patch: Partial<AdSplashSettings>, notifyMsg?: string) => {
    const next: AdSplashSettings = { ...config, ...patch };
    setConfig(next);
    saveAdSplashConfig(next);
    if (notifyMsg) onNotify(notifyMsg);
  };

  const handleSelectPrimaryClip = (clipId: string) => {
    const clip = libraryClips.find((c) => c.id === clipId);
    if (!clip) return;
    updateAndSaveConfig(
      {
        primaryAssetId: clip.id,
        primaryTitle: clip.title,
        primaryUrl: clip.url,
      },
      `Primary Stream-Init Splash set to "${clip.title}".`
    );
  };

  const handleSelectFollowUpClip = (clipId: string) => {
    const clip = libraryClips.find((c) => c.id === clipId);
    if (!clip) return;
    updateAndSaveConfig(
      {
        followUpAssetId: clip.id,
        followUpTitle: clip.title,
        followUpUrl: clip.url,
      },
      `Follow-up Ad Bumper set to "${clip.title}".`
    );
  };

  const handleResetSplashDefaults = () => {
    setConfig(DEFAULT_AD_SPLASH_SETTINGS);
    saveAdSplashConfig(DEFAULT_AD_SPLASH_SETTINGS);
    onNotify('Restored default T.E.A.R.S. Channel splash configuration.');
  };

  const handleSubmitSuperBowlBid = (e: React.FormEvent) => {
    e.preventDefault();
    setBidError(null);
    if (!selectedSlot) return;

    const chosenClip = libraryClips.find((c) => c.id === bidClipChoice);
    const clipTitle =
      bidClipChoice === 'custom'
        ? `${bidderCompany.trim() || 'Sponsor'} Custom Super Bowl 2028 Spot`
        : chosenClip?.title || 'Sponsor Commercial Creative';
    const clipUrl = bidClipChoice === 'custom' ? customClipUrl.trim() : chosenClip?.url;

    const result = placeSuperBowl2028Bid({
      slotId: selectedSlot.id,
      bidderCompany,
      contactEmail,
      amount: bidAmount,
      adClipTitle: clipTitle,
      adClipUrl: clipUrl,
      note: bidNote,
    });

    if (!result.ok) {
      setBidError(result.error || 'Unable to place bid.');
      return;
    }

    setAuction(result.state);
    setBidderCompany('');
    setContactEmail('');
    setCustomClipUrl('');
    setBidNote('');
  };

  const handlePromoteSlotWinnerToSplash = (slotId: string) => {
    const slot = auction.slots.find((s) => s.id === slotId);
    if (!slot) return;
    const targetUrl =
      slot.leadingClipUrl && /\.(mp4|webm)(\?|$|#)/i.test(slot.leadingClipUrl)
        ? slot.leadingClipUrl
        : STEARSAFE_AD_VIDEO_URL;

    updateAndSaveConfig(
      {
        enabled: true,
        playFollowUpAd: true,
        followUpAssetId: `sb28-winner-${slot.id}`,
        followUpTitle: `${slot.leadingBidder} — Super Bowl 2028 Sponsor`,
        followUpUrl: targetUrl,
        animationStyle: 'cinema-gold',
        lowerThirdHeadline: `SUPER BOWL 2028 PRESENTED BY ${slot.leadingBidder.toUpperCase()} · T.E.A.R.S. CHANNEL`,
      },
      `Promoted "${slot.leadingBidder}" ($${slot.currentBid.toLocaleString()}) into the live Gold Championship Ad Splash overlay.`
    );
    setActiveTab('splash');
  };

  const handleExportAuctionJson = () => {
    const payload = {
      event: 'T.E.A.R.S. Channel — Super Bowl 2028 (LXII) Official Coverage Ad Auction',
      broadcaster: 'T.E.A.R.S. Channel (tearschannel.online)',
      exportedAt: new Date().toISOString(),
      totalCommittedBidValue,
      totalBidsCount,
      slots: auction.slots,
      bidLedger: auction.bids,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tears-channel-superbowl-2028-ad-bids-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Exported Super Bowl 2028 Ad Space Auction Ledger JSON.');
  };

  return (
    <div className="space-y-6">
      {/* Live Test Overlay Modal */}
      {previewOverlayOpen && (
        <ChannelSplashIntro
          overrideConfig={config}
          onComplete={() => setPreviewOverlayOpen(false)}
        />
      )}

      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-mono text-amber-400">
            Branded Stream Initialization · Super Bowl 2028 Ad Inventory
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Ad Splash Configuration &amp; Super Bowl 2028 Ad Bidding
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Select library ad clips and overlay animations that trigger automatically whenever the T.E.A.R.S.
            Channel stream initializes, and accept live advertiser bids for our Super Bowl 2028 coverage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('splash')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'splash'
                  ? 'bg-[#1b5fa8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Ad Splash Config</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('superbowl-2028')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'superbowl-2028'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-amber-300 hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Super Bowl 2028 Bidding</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPreviewOverlayOpen(true)}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Test Live Splash Overlay</span>
          </button>
        </div>
      </div>

      {activeTab === 'splash' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Configuration Controls (7 cols) */}
          <div className="xl:col-span-7 space-y-5">
            {/* Master Activation & Trigger Rules */}
            <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white">Stream Initialization Triggers</h3>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.enabled}
                    onChange={(e) =>
                      updateAndSaveConfig(
                        { enabled: e.target.checked },
                        e.target.checked
                          ? 'Branded Ad Splash overlay enabled.'
                          : 'Branded Ad Splash overlay paused.'
                      )
                    }
                    className="rounded border-slate-700 bg-slate-900 text-amber-400 focus:ring-amber-400"
                  />
                  <span className={config.enabled ? 'text-emerald-400' : 'text-slate-400'}>
                    {config.enabled ? 'Overlay Active' : 'Disabled'}
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.triggerOnAppStart}
                    onChange={(e) => updateAndSaveConfig({ triggerOnAppStart: e.target.checked })}
                    className="mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-400"
                  />
                  <div>
                    <div className="font-semibold text-white">Play on T.E.A.R.S. Channel Launch</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Displays the animated overlay when viewers first open the web app or PWA.
                    </div>
                  </div>
                </label>

                <label className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.triggerOnStreamInit}
                    onChange={(e) => updateAndSaveConfig({ triggerOnStreamInit: e.target.checked })}
                    className="mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-400"
                  />
                  <div>
                    <div className="font-semibold text-white">Trigger on Live Stream Init</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Runs branded pre-roll splash when Live TV initializes or replays intro.
                    </div>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Skip Button Lockout Delay</span>
                  <select
                    value={config.skipDelaySeconds}
                    onChange={(e) =>
                      updateAndSaveConfig({ skipDelaySeconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value={0}>Instant Skip Available (0s)</option>
                    <option value={3}>Guaranteed 3-Second Brand View</option>
                    <option value={5}>Guaranteed 5-Second Brand View</option>
                    <option value={10}>Full 10-Second Splash Lock</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Max Ad Clip Cutoff</span>
                  <select
                    value={config.maxClipSeconds}
                    onChange={(e) =>
                      updateAndSaveConfig({ maxClipSeconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value={0}>Play Full Clip Duration</option>
                    <option value={10}>Auto-Advance at 10 Seconds</option>
                    <option value={15}>Auto-Advance at 15 Seconds</option>
                    <option value={30}>Auto-Advance at 30 Seconds</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Library Ad Clip Selection */}
            <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white">Select Library Ad Clips</h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {libraryClips.length} playable clips ready
                </span>
              </div>

              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    1. Primary Stream-Initialization Clip
                  </span>
                  <select
                    value={config.primaryAssetId}
                    onChange={(e) => handleSelectPrimaryClip(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {libraryClips.map((clip) => (
                      <option key={clip.id} value={clip.id}>
                        [{clip.duration}] {clip.title} ({clip.category})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.playFollowUpAd}
                      onChange={(e) =>
                        updateAndSaveConfig(
                          { playFollowUpAd: e.target.checked },
                          e.target.checked
                            ? 'Enabled chained Follow-Up Sponsor Ad clip after initial splash.'
                            : 'Disabled follow-up ad clip.'
                        )
                      }
                      className="rounded border-slate-700 bg-slate-900 text-amber-400"
                    />
                    <span>Chain Follow-Up Sponsor Ad Clip Immediately After Primary Splash</span>
                  </label>

                  {config.playFollowUpAd && (
                    <select
                      value={config.followUpAssetId}
                      onChange={(e) => handleSelectFollowUpClip(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    >
                      {libraryClips.map((clip) => (
                        <option key={clip.id} value={clip.id}>
                          [{clip.duration}] {clip.title} ({clip.category})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Overlay Animation Style & Branded Lower-Third */}
            <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white">Overlay Animation &amp; Lower-Third</h3>
                </div>
                <button
                  type="button"
                  onClick={handleResetSplashDefaults}
                  className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ANIMATION_PRESETS.map((preset) => {
                  const active = config.animationStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateAndSaveConfig(
                          { animationStyle: preset.id },
                          `Overlay animation updated to "${preset.name}".`
                        )
                      }
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-amber-400/10 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{preset.name}</span>
                        {active && <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="sm:col-span-2 space-y-1">
                  <span className="block text-[11px] text-slate-400">Lower-Third Brand Banner Text</span>
                  <input
                    type="text"
                    value={config.lowerThirdHeadline}
                    onChange={(e) => updateAndSaveConfig({ lowerThirdHeadline: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Sponsor CTA Label</span>
                  <input
                    type="text"
                    value={config.ctaLabel}
                    onChange={(e) => updateAndSaveConfig({ ctaLabel: e.target.value })}
                    placeholder="stearsafe.com"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Sponsor CTA Destination URL</span>
                  <input
                    type="text"
                    value={config.ctaUrl}
                    onChange={(e) => updateAndSaveConfig({ ctaUrl: e.target.value })}
                    placeholder="https://stearsafe.com"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-cyan-300 focus:outline-none focus:border-amber-400"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* RIGHT: Live Preview Card & Super Bowl 2028 Callout (5 cols) */}
          <div className="xl:col-span-5 space-y-5">
            <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">Active Splash Sequence Preview</span>
                <span className="text-[11px] font-mono text-amber-400 uppercase">
                  {config.animationStyle}
                </span>
              </div>

              <div className="aspect-video w-full bg-black relative">
                <video
                  key={config.primaryUrl}
                  src={config.primaryUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain bg-black"
                />
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Primary Stream-Init Clip
                  </div>
                  <div className="font-semibold text-white">{config.primaryTitle}</div>
                </div>

                {config.playFollowUpAd && (
                  <div className="pt-2 border-t border-slate-800 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                      Chained Follow-Up Ad Clip
                    </div>
                    <div className="font-semibold text-slate-200">{config.followUpTitle}</div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>Lockout: {config.skipDelaySeconds}s</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Cutoff: {config.maxClipSeconds > 0 ? `${config.maxClipSeconds}s` : 'Full Clip'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-300">{config.ctaLabel || 'tearschannel.online'}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setPreviewOverlayOpen(true)}
                  className="w-full py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Preview Full-Screen Animated Overlay</span>
                </button>
              </div>
            </div>

            {/* Super Bowl 2028 Cross-Link Banner */}
            <div className="p-5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span>T.E.A.R.S. Channel · Super Bowl 2028 Coverage</span>
                </div>
                <span className="text-xs font-mono tabular-nums text-emerald-400">
                  {daysUntilSuperBowl2028}d away
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sponsors can bid right now for our Super Bowl LXII (2028) Stream Initialization Splash Takeover,
                Halftime Coverage Headline Slot, and TEARSAFE Social Group-Watch QR Takeover.
              </p>
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400 pt-1">
                <span>
                  Committed Bids: <strong className="text-amber-300">${totalCommittedBidValue.toLocaleString()}</strong>
                </span>
                <span>{totalBidsCount} active bids</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('superbowl-2028')}
                className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-400/60 text-amber-300 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
              >
                <Gavel className="w-3.5 h-3.5" />
                <span>Open Super Bowl 2028 Ad Space Bidding</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ============================================================== */
        /* TAB 2: SUPER BOWL 2028 AD SPACE AUCTION & LIVE BIDDING         */
        /* ============================================================== */
        <div className="space-y-6">
          {/* Championship Banner + KPIs */}
          <div className="p-5 sm:p-6 rounded-xl bg-slate-950 border border-amber-500/40 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase tracking-wider">
                <Trophy className="w-4 h-4 shrink-0" />
                <span>Super Bowl LXII (February 2028) · Live Sovereign Ad Auction</span>
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Bid for Official Ad Space on T.E.A.R.S. Channel&apos;s Super Bowl 2028 Coverage
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Lock in Stream Initialization Splash Takeovers, Pre-Game &amp; Halftime 30s/60s commercial
                inventory, and TEARSAFE Group-Watch QR sponsorships across Roku TV, web PWA, and T.E.A.R.adio.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Countdown</div>
                <div className="text-lg font-mono font-bold tabular-nums text-amber-400">
                  {daysUntilSuperBowl2028}d
                </div>
                <div className="text-[10px] text-slate-500">Feb 2028</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Bids</div>
                <div className="text-lg font-mono font-bold tabular-nums text-emerald-400">
                  ${totalCommittedBidValue.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500">5 Packages</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-center">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Bids</div>
                <div className="text-lg font-mono font-bold tabular-nums text-white">
                  {totalBidsCount}
                </div>
                <div className="text-[10px] text-slate-500">Verified</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT: Super Bowl 2028 Ad Packages (7 cols) */}
            <div className="xl:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-white">
                  Available Super Bowl 2028 Ad Inventory (Select a Slot to Bid)
                </h4>
                <button
                  type="button"
                  onClick={handleExportAuctionJson}
                  className="text-xs text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1.5 font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Bid Ledger JSON</span>
                </button>
              </div>

              {auction.slots.map((slot) => {
                const isSelected = slot.id === selectedSlot?.id;
                const nextMin = slot.currentBid + slot.minIncrement;
                return (
                  <div
                    key={slot.id}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`p-4 rounded-xl border cursor-pointer transition-colors space-y-2.5 ${
                      isSelected
                        ? 'bg-slate-900 border-amber-400'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <h5 className="text-sm font-bold text-white">{slot.title}</h5>
                          {slot.isSplashEligible && (
                            <span className="text-[10px] font-mono text-amber-300 uppercase">
                              · Splash Eligible
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400">
                          {slot.placement} · {slot.format}
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          Current Leading Bid
                        </div>
                        <div className="text-lg font-mono font-bold tabular-nums text-amber-400">
                          ${slot.currentBid.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-400">
                        <span>
                          Leader: <strong className="text-slate-200">{slot.leadingBidder}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{slot.bidCount} bids</span>
                        <span aria-hidden="true">·</span>
                        <span>Next min: <strong className="text-emerald-400 font-mono tabular-nums">${nextMin.toLocaleString()}</strong></span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {slot.isSplashEligible && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePromoteSlotWinnerToSplash(slot.id);
                            }}
                            className="px-2.5 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-cyan-300 transition-colors whitespace-nowrap"
                          >
                            Load Winner to Splash
                          </button>
                        )}
                        <span
                          className={`text-[11px] font-semibold ${
                            isSelected ? 'text-amber-300' : 'text-slate-400'
                          }`}
                        >
                          {isSelected ? 'Selected for Bid' : 'Select Slot →'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* RIGHT: Place Live Bid Form + Recent Bid Ledger (5 cols) */}
            <div className="xl:col-span-5 space-y-5">
              <form
                onSubmit={handleSubmitSuperBowlBid}
                className="p-5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <Gavel className="w-4 h-4 text-amber-400" />
                    <h4 className="text-sm font-bold text-white">Place Super Bowl 2028 Ad Bid</h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                    Min +${selectedSlot?.minIncrement}
                  </span>
                </div>

                {selectedSlot && (
                  <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1 text-xs">
                    <div className="font-semibold text-amber-300">{selectedSlot.title}</div>
                    <div className="text-[11px] text-slate-400">
                      Current High Bid:{' '}
                      <strong className="font-mono tabular-nums text-white">
                        ${selectedSlot.currentBid.toLocaleString()}
                      </strong>{' '}
                      by {selectedSlot.leadingBidder}
                    </div>
                    <div className="text-[11px] text-slate-500">{selectedSlot.estimatedReach}</div>
                  </div>
                )}

                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Brand / Advertiser Name *</span>
                    <input
                      required
                      type="text"
                      value={bidderCompany}
                      onChange={(e) => setBidderCompany(e.target.value)}
                      placeholder="e.g. Motor City Auto Group"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Advertiser Contact Email *</span>
                    <input
                      required
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="marketing@yourbrand.com"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-300">Bid Amount (USD) *</span>
                      <input
                        required
                        type="number"
                        min={selectedSlot ? selectedSlot.currentBid + selectedSlot.minIncrement : 500}
                        step={50}
                        value={bidAmount}
                        onChange={(e) => setBidAmount(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold tabular-nums text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                    </label>
                    {selectedSlot && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {[selectedSlot.minIncrement, 500, 1000].map((inc) => (
                          <button
                            key={inc}
                            type="button"
                            onClick={() => setBidAmount(selectedSlot.currentBid + inc)}
                            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono tabular-nums text-slate-300 hover:text-amber-300 transition-colors"
                          >
                            +${inc.toLocaleString()}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Attach Ad Creative from Studio Library</span>
                    <select
                      value={bidClipChoice}
                      onChange={(e) => setBidClipChoice(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    >
                      {libraryClips.map((clip) => (
                        <option key={clip.id} value={clip.id}>
                          [{clip.duration}] {clip.title}
                        </option>
                      ))}
                      <option value="custom">Submit Custom Ad Video / Sponsor URL</option>
                    </select>
                  </label>

                  {bidClipChoice === 'custom' && (
                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-300">Custom Ad MP4 / Sponsor Link</span>
                      <input
                        type="text"
                        value={customClipUrl}
                        onChange={(e) => setCustomClipUrl(e.target.value)}
                        placeholder="https://yourbrand.com/superbowl-2028-spot.mp4"
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-cyan-300 focus:outline-none focus:border-amber-400"
                      />
                    </label>
                  )}

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Campaign Placement Notes (Optional)</span>
                    <input
                      type="text"
                      value={bidNote}
                      onChange={(e) => setBidNote(e.target.value)}
                      placeholder="e.g. Include TEARSAFE QR code overlay"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </label>
                </div>

                {bidError && (
                  <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-500/50 text-xs text-red-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{bidError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Gavel className="w-4 h-4" />
                  <span>Submit Official Bid (${bidAmount.toLocaleString()})</span>
                </button>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    All Super Bowl 2028 bids are logged with timestamp verification for T.E.A.R.S. Channel ad desk
                    review.
                  </span>
                </div>
              </form>

              {/* Recent Bid Ledger */}
              <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Live Super Bowl 2028 Bid Ledger</span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {auction.bids.length} recorded
                  </span>
                </div>
                <div className="divide-y divide-slate-800/80 max-h-[260px] overflow-y-auto">
                  {auction.bids.slice(0, 15).map((bid) => {
                    const slot = auction.slots.find((s) => s.id === bid.slotId);
                    const isLeading =
                      slot && slot.currentBid === bid.amount && slot.leadingBidder === bid.bidderCompany;
                    return (
                      <div key={bid.id} className="px-4 py-2.5 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white truncate">{bid.bidderCompany}</span>
                          <span className="font-mono font-bold tabular-nums text-amber-400 shrink-0">
                            ${bid.amount.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span className="truncate">{bid.slotTitle}</span>
                          <span
                            className={`font-semibold shrink-0 ${
                              isLeading ? 'text-emerald-400' : 'text-slate-500'
                            }`}
                          >
                            {isLeading ? 'Leading' : 'Outbid'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{new Date(bid.timestamp).toLocaleString()}</span>
                          {bid.adClipUrl && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-cyan-400">
                                <ExternalLink className="w-2.5 h-2.5" />
                                Creative Attached
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
