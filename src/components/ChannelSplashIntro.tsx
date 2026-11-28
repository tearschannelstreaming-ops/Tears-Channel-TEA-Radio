import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  SkipForward,
  RotateCcw,
  ExternalLink,
  Check,
  Clock,
  Layers,
} from 'lucide-react';
import {
  AD_SPLASH_CONFIG_UPDATED_EVENT,
  AdSplashSettings,
  SplashAnimationStyle,
  loadAdSplashConfig,
} from '../utils/adSplashConfig';
import { recordAdClick, recordAdImpression } from '../utils/adPerformanceTracker';

interface ChannelSplashIntroProps {
  onComplete: () => void;
  overrideConfig?: AdSplashSettings;
  inline?: boolean;
  channelLabel?: string;
}

interface SplashStage {
  assetId: string;
  title: string;
  url: string;
  label: string;
}

function getAnimationClasses(style: SplashAnimationStyle): {
  card: string;
  accentText: string;
  barFill: string;
} {
  switch (style) {
    case 'slide-reveal':
      return {
        card: 'splash-anim-slide-reveal border-cyan-500/45 shadow-2xl',
        accentText: 'text-cyan-300',
        barFill: 'bg-cyan-400',
      };
    case 'broadcast-curtain':
      return {
        card: 'splash-anim-broadcast-curtain border-[#2563eb]/70 ring-1 ring-amber-400/40 shadow-2xl',
        accentText: 'text-amber-300',
        barFill: 'bg-amber-400',
      };
    case 'cinema-gold':
      return {
        card: 'splash-anim-cinema-gold border-amber-400/80 ring-2 ring-amber-400/35 shadow-[0_0_55px_rgba(251,191,36,0.22)]',
        accentText: 'text-amber-300',
        barFill: 'bg-amber-400',
      };
    case 'fade-zoom':
    default:
      return {
        card: 'splash-anim-fade-zoom border-slate-800 shadow-2xl',
        accentText: 'text-amber-400',
        barFill: 'bg-amber-400',
      };
  }
}

export const ChannelSplashIntro: React.FC<ChannelSplashIntroProps> = ({
  onComplete,
  overrideConfig,
  inline = false,
  channelLabel,
}) => {
  const [storedConfig, setStoredConfig] = useState<AdSplashSettings>(() => loadAdSplashConfig());
  const activeConfig = overrideConfig || storedConfig;

  const stages = useMemo<SplashStage[]>(() => {
    const list: SplashStage[] = [
      {
        assetId: activeConfig.primaryAssetId || 'ad-spot-station-id-15',
        title: activeConfig.primaryTitle || 'T.E.A.R.S. Channel Startup Splash',
        url: activeConfig.primaryUrl,
        label: 'Stream Initialization Splash',
      },
    ];
    if (activeConfig.playFollowUpAd && activeConfig.followUpUrl) {
      list.push({
        assetId: activeConfig.followUpAssetId || 'ad-spot-stearsafe-30',
        title: activeConfig.followUpTitle || 'Sponsor Pre-Roll Commercial',
        url: activeConfig.followUpUrl,
        label: 'Chained Sponsor Pre-Roll',
      });
    }
    return list;
  }, [activeConfig]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loggedStageKeysRef = useRef<Set<string>>(new Set());
  const [stageIndex, setStageIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [ctaCopied, setCtaCopied] = useState(false);

  const currentStage = stages[stageIndex] || stages[0];
  const animStyle = getAnimationClasses(activeConfig.animationStyle);
  const skipRemaining = Math.max(0, activeConfig.skipDelaySeconds - elapsedSeconds);
  const canSkip = skipRemaining <= 0;

  // Keep synced with Studio CMS config updates when not using an override preview
  useEffect(() => {
    if (overrideConfig) return;
    const handleSync = () => setStoredConfig(loadAdSplashConfig());
    window.addEventListener(AD_SPLASH_CONFIG_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(AD_SPLASH_CONFIG_UPDATED_EVENT, handleSync);
  }, [overrideConfig]);

  // Countdown timer for skip lockout enforcement
  useEffect(() => {
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeConfig.skipDelaySeconds]);

  // Log real Ad Performance Tracker impression & start video playback per stage
  useEffect(() => {
    if (!currentStage) return;
    setHasError(false);
    setProgress(0);

    const logKey = `${stageIndex}:${currentStage.assetId}:${currentStage.url}`;
    if (!loggedStageKeysRef.current.has(logKey)) {
      loggedStageKeysRef.current.add(logKey);
      recordAdImpression({
        adId: currentStage.assetId,
        title: currentStage.title,
        sponsor: activeConfig.ctaLabel || 'T.E.A.R.S. Channel Network',
        targetUrl: activeConfig.ctaUrl || 'https://tearschannel.online',
        category: 'Commercial',
        channel: channelLabel || (inline ? 'Stream Initialization' : 'Startup Video Splash'),
        source: inline ? 'Live Player' : 'Startup Splash',
      });
    }

    const video = videoRef.current;
    if (!video) return;
    video.muted = isMuted;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
    }
  }, [stageIndex, currentStage, activeConfig.ctaLabel, activeConfig.ctaUrl, channelLabel, inline]);

  const handleAdvanceOrComplete = useCallback(() => {
    if (stageIndex + 1 < stages.length) {
      setStageIndex((prev) => prev + 1);
    } else {
      onComplete();
    }
  }, [stageIndex, stages.length, onComplete]);

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !isMuted;
    video.muted = nextMuted;
    if (!nextMuted) {
      video.volume = 0.85;
      video.play().catch(() => {});
    }
    setIsMuted(nextMuted);
  };

  const handleReplay = () => {
    setStageIndex(0);
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    video.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !video.duration) return;

    const effectiveDuration =
      activeConfig.maxClipSeconds > 0
        ? Math.min(video.duration, activeConfig.maxClipSeconds)
        : video.duration;

    setProgress(Math.min(100, (video.currentTime / effectiveDuration) * 100));

    if (activeConfig.maxClipSeconds > 0 && video.currentTime >= activeConfig.maxClipSeconds) {
      handleAdvanceOrComplete();
    }
  };

  const handleSponsorCtaClick = () => {
    const targetUrl = activeConfig.ctaUrl || 'https://stearsafe.com';
    recordAdClick({
      adId: currentStage.assetId,
      title: currentStage.title,
      sponsor: activeConfig.ctaLabel || 'Sponsor CTA',
      targetUrl,
      category: 'Commercial',
      channel: channelLabel || (inline ? 'Stream Initialization' : 'Startup Video Splash'),
      source: inline ? 'Live Player' : 'Startup Splash',
    });
    navigator.clipboard?.writeText(targetUrl).catch(() => {});
    setCtaCopied(true);
    window.setTimeout(() => setCtaCopied(false), 2600);
  };

  const contentFrame = (
    <div
      key={`${stageIndex}-${activeConfig.animationStyle}`}
      className={`relative w-full ${
        inline ? 'h-full flex flex-col bg-slate-950' : 'max-w-4xl rounded-2xl overflow-hidden border bg-slate-950'
      } ${animStyle.card}`}
    >
      {/* Top Broadcast Identity & Controls Bar */}
      <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between gap-2">
        <div className="px-2.5 py-1 rounded-md bg-slate-950/90 border border-slate-800/90 text-[11px] font-mono font-semibold tracking-wider uppercase flex items-center gap-2 min-w-0">
          <span className={`${animStyle.accentText} truncate`}>
            {channelLabel ? `${channelLabel} · ${currentStage.label}` : `T.E.A.R.S. Channel · ${currentStage.label}`}
          </span>
          {stages.length > 1 && (
            <span className="text-slate-400 shrink-0 tabular-nums flex items-center gap-1">
              <Layers className="w-3 h-3" />
              {stageIndex + 1}/{stages.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-slate-700 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Unmute</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Sound On</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!canSkip}
            onClick={onComplete}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              canSkip
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                : 'bg-slate-900/90 text-slate-400 border border-slate-700 cursor-not-allowed'
            }`}
          >
            {canSkip ? (
              <>
                <span>{inline ? 'Enter Stream' : 'Enter Channel'}</span>
                <SkipForward className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-mono tabular-nums">Skip in {skipRemaining}s</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Video Stage */}
      <div className={`${inline ? 'flex-1 min-h-0' : 'aspect-video'} w-full bg-black flex items-center justify-center relative`}>
        {hasError || !currentStage.url ? (
          <div className="text-center p-6 space-y-3 bg-slate-950 text-white w-full h-full flex flex-col items-center justify-center">
            <p className="text-sm font-semibold">{currentStage.title}</p>
            <p className="text-xs text-slate-400">
              {activeConfig.lowerThirdHeadline || 'T.E.A.R.S. Channel Broadcast Initialization'}
            </p>
            <button
              type="button"
              onClick={handleAdvanceOrComplete}
              className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap"
            >
              Continue to Live Broadcast
            </button>
          </div>
        ) : (
          <video
            key={currentStage.url}
            ref={videoRef}
            src={currentStage.url}
            autoPlay
            muted={isMuted}
            playsInline
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleAdvanceOrComplete}
            onError={() => setHasError(true)}
            className="w-full h-full object-contain bg-black"
          />
        )}

        {/* Sponsor CTA Overlay Action (bottom-right above lower-third) */}
        {activeConfig.ctaLabel && (
          <div className="absolute bottom-3 right-3 z-20">
            <button
              type="button"
              onClick={handleSponsorCtaClick}
              className="px-3 py-1.5 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-amber-400/50 text-xs font-semibold text-amber-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shadow-lg"
            >
              {ctaCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Link Copied</span>
                </>
              ) : (
                <>
                  <span>{activeConfig.ctaLabel}</span>
                  <ExternalLink className="w-3 h-3" />
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Broadcast Lower-Third & Progress Bar */}
      <div className="bg-slate-950 border-t border-slate-800 px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 gap-2">
            <span className="truncate font-semibold text-slate-100">
              {activeConfig.lowerThirdHeadline || currentStage.title}
            </span>
            <span className="font-mono tabular-nums text-amber-400 shrink-0">
              {Math.round(progress)}%
              {activeConfig.maxClipSeconds > 0 ? ` · ${activeConfig.maxClipSeconds}s max` : ''}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full ${animStyle.barFill} transition-all duration-150`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleReplay}
          title="Replay Branded Splash"
          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="absolute inset-0 z-40 bg-black flex items-center justify-center">
        {contentFrame}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-6">
      {contentFrame}
    </div>
  );
};
