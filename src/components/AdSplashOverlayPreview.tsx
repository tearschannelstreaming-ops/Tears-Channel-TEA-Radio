import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  SkipForward,
  Clock,
  ExternalLink,
  Check,
  Tv,
  Smartphone,
  Maximize2,
  Grid3X3,
  Layers,
  Eye,
  Radio,
} from 'lucide-react';
import { AdSplashSettings, SplashAnimationStyle } from '../utils/adSplashConfig';

interface CatalogProgramOption {
  title: string;
  duration: string;
}

const CATALOG_CSV_PATH = '/assets/aistudio/video-details_ca9da003.csv';

const FALLBACK_PROGRAMS: CatalogProgramOption[] = [
  { title: 'Dr. Alduan Tartt: Modern Dating & Relationships (Vault Empowers)', duration: '01:19:12' },
  { title: 'BEST 90S - 2000S SLOW JAMS MIX — R&B Quiet Storm', duration: '01:24:16' },
  { title: 'Watch These Animals Being Freed for the First Time', duration: '00:30:10' },
  { title: 'Eat THIS to Lose Fat & Prevent Disease — Dr. William Li', duration: '01:32:43' },
  { title: 'Emma Grede on Why You Are the Best Investment You’ll Ever Make', duration: '00:54:37' },
  { title: 'Secret Agent: How to Read Anyone — Evy Poumpouras', duration: '01:21:01' },
];

/** RFC-4180 aware CSV parser that handles multi-line quoted descriptions cleanly */
function parseVideoDetailsCsv(text: string): CatalogProgramOption[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const titleIdx = header.findIndex((h) => h === 'title');
  const durationIdx = header.findIndex((h) => h === 'duration');
  if (titleIdx === -1) return [];

  const parsed: CatalogProgramOption[] = [];
  for (let r = 1; r < rows.length; r++) {
    const title = (rows[r][titleIdx] || '').trim();
    const duration = durationIdx >= 0 ? (rows[r][durationIdx] || '').trim() : '';
    if (title) {
      parsed.push({ title, duration: duration || '00:45:00' });
    }
  }
  return parsed;
}

function getPreviewAnimationClasses(style: SplashAnimationStyle): {
  frame: string;
  accentText: string;
  barFill: string;
  label: string;
} {
  switch (style) {
    case 'slide-reveal':
      return {
        frame: 'splash-anim-slide-reveal border-cyan-400/60',
        accentText: 'text-cyan-300',
        barFill: 'bg-cyan-400',
        label: 'Broadcast Slide Reveal',
      };
    case 'broadcast-curtain':
      return {
        frame: 'splash-anim-broadcast-curtain border-[#2563eb] ring-1 ring-amber-400/50',
        accentText: 'text-amber-300',
        barFill: 'bg-amber-400',
        label: 'Studio Curtain Wipe',
      };
    case 'cinema-gold':
      return {
        frame: 'splash-anim-cinema-gold border-amber-400 ring-2 ring-amber-400/35 shadow-[0_0_32px_rgba(251,191,36,0.28)]',
        accentText: 'text-amber-300',
        barFill: 'bg-amber-400',
        label: 'Gold Championship Frame',
      };
    case 'fade-zoom':
    default:
      return {
        frame: 'splash-anim-fade-zoom border-slate-700',
        accentText: 'text-amber-400',
        barFill: 'bg-amber-400',
        label: 'Fade & Zoom Medallion',
      };
  }
}

interface AdSplashOverlayPreviewProps {
  config: AdSplashSettings;
  onOpenFullScreen: () => void;
}

export const AdSplashOverlayPreview: React.FC<AdSplashOverlayPreviewProps> = ({
  config,
  onOpenFullScreen,
}) => {
  const [deviceMode, setDeviceMode] = useState<'tv' | 'mobile'>('tv');
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [stageIndex, setStageIndex] = useState(0);
  const [animNonce, setAnimNonce] = useState(0);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [elapsedLockSec, setElapsedLockSec] = useState(0);
  const [hasVideoError, setHasVideoError] = useState(false);
  const [ctaClickedFeedback, setCtaClickedFeedback] = useState(false);

  const [catalogPrograms, setCatalogPrograms] = useState<CatalogProgramOption[]>(FALLBACK_PROGRAMS);
  const [selectedProgramIdx, setSelectedProgramIdx] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Load real T.E.A.R.S. Channel broadcast catalog titles from attached CSV
  useEffect(() => {
    let active = true;
    fetch(CATALOG_CSV_PATH)
      .then((res) => (res.ok ? res.text() : ''))
      .then((csvText) => {
        if (!active || !csvText) return;
        const parsed = parseVideoDetailsCsv(csvText);
        if (parsed.length > 0) {
          setCatalogPrograms(parsed);
        }
      })
      .catch(() => {
        // fallback already loaded
      });
    return () => {
      active = false;
    };
  }, []);

  const stages = useMemo(() => {
    const list = [
      {
        id: config.primaryAssetId || 'primary',
        title: config.primaryTitle || 'T.E.A.R.S. Channel Startup Splash',
        url: config.primaryUrl,
        badge: 'Stream Init Splash',
      },
    ];
    if (config.playFollowUpAd && config.followUpUrl) {
      list.push({
        id: config.followUpAssetId || 'followup',
        title: config.followUpTitle || 'Chained Sponsor Pre-Roll',
        url: config.followUpUrl,
        badge: 'Chained Sponsor Ad',
      });
    }
    return list;
  }, [
    config.primaryAssetId,
    config.primaryTitle,
    config.primaryUrl,
    config.playFollowUpAd,
    config.followUpAssetId,
    config.followUpTitle,
    config.followUpUrl,
  ]);

  const currentStage = stages[stageIndex] || stages[0];
  const animMeta = getPreviewAnimationClasses(config.animationStyle);
  const activeProgram = catalogPrograms[selectedProgramIdx] || catalogPrograms[0];

  const skipRemaining = Math.max(0, config.skipDelaySeconds - elapsedLockSec);
  const canSkip = skipRemaining <= 0;

  const triggerReplayFromStart = useCallback((targetStage = 0) => {
    setStageIndex(targetStage);
    setOverlayVisible(true);
    setIsPlaying(true);
    setHasVideoError(false);
    setProgress(0);
    setCurrentSec(0);
    setElapsedLockSec(0);
    setAnimNonce((n) => n + 1);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = 0;
      vid.play().catch(() => {});
    }
  }, []);

  // Automatically replay entrance animation whenever the admin switches animation style or primary clip
  useEffect(() => {
    setStageIndex(0);
    setOverlayVisible(true);
    setHasVideoError(false);
    setProgress(0);
    setCurrentSec(0);
    setElapsedLockSec(0);
    setAnimNonce((n) => n + 1);
  }, [config.animationStyle, config.primaryUrl, config.playFollowUpAd, config.followUpUrl]);

  // Skip lockout simulation timer
  useEffect(() => {
    if (!overlayVisible || !isPlaying) return;
    const timer = window.setInterval(() => {
      setElapsedLockSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [overlayVisible, isPlaying, animNonce]);

  // Sync play/pause & mute state on the preview video element
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !overlayVisible) return;
    vid.muted = isMuted;
    if (isPlaying) {
      vid.play().catch(() => {
        vid.muted = true;
        setIsMuted(true);
        vid.play().catch(() => {});
      });
    } else {
      vid.pause();
    }
  }, [isPlaying, isMuted, overlayVisible, stageIndex, animNonce, currentStage?.url]);

  const handleStageFinished = useCallback(() => {
    if (stageIndex + 1 < stages.length) {
      setStageIndex((prev) => prev + 1);
      setProgress(0);
      setCurrentSec(0);
      setAnimNonce((n) => n + 1);
    } else {
      setOverlayVisible(false);
    }
  }, [stageIndex, stages.length]);

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid || !vid.duration) return;
    setCurrentSec(vid.currentTime);
    const effectiveDuration =
      config.maxClipSeconds > 0 ? Math.min(vid.duration, config.maxClipSeconds) : vid.duration;
    setProgress(Math.min(100, (vid.currentTime / effectiveDuration) * 100));

    if (config.maxClipSeconds > 0 && vid.currentTime >= config.maxClipSeconds) {
      handleStageFinished();
    }
  };

  const handleTogglePlay = () => {
    if (!overlayVisible) {
      triggerReplayFromStart(0);
      return;
    }
    setIsPlaying((prev) => !prev);
  };

  const handlePreviewCtaClick = () => {
    setCtaClickedFeedback(true);
    window.setTimeout(() => setCtaClickedFeedback(false), 1800);
  };

  return (
    <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
      {/* Preview Monitor Top Bar */}
      <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/70 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Live T.E.A.R.S. Channel Overlay Preview</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            {animMeta.label} · {config.enabled ? 'Active on Stream Init' : 'Paused in Config'}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Device Viewport Switcher */}
          <div className="flex items-center p-0.5 rounded-lg bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setDeviceMode('tv')}
              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                deviceMode === 'tv'
                  ? 'bg-[#1b5fa8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Preview Roku TV / Desktop 16:9 Broadcast Frame"
            >
              <Tv className="w-3 h-3" />
              <span>16:9 TV</span>
            </button>
            <button
              type="button"
              onClick={() => setDeviceMode('mobile')}
              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                deviceMode === 'mobile'
                  ? 'bg-[#1b5fa8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Preview Mobile PWA Portrait Viewport"
            >
              <Smartphone className="w-3 h-3" />
              <span>Mobile</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSafeZones((prev) => !prev)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              showSafeZones
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
            }`}
            title="Toggle Roku TV 90% Title Safe & 93% Action Safe Broadcast Guides"
          >
            <Grid3X3 className="w-3 h-3" />
            <span className="hidden sm:inline">Safe</span>
          </button>
        </div>
      </div>

      {/* Broadcast Stage Canvas */}
      <div className="p-3 sm:p-4 bg-[#060911] flex items-center justify-center">
        <div
          className={`relative overflow-hidden rounded-xl border border-slate-800 bg-black shadow-2xl transition-all duration-300 ${
            deviceMode === 'tv' ? 'w-full aspect-video' : 'w-[240px] sm:w-[270px] aspect-[9/16]'
          }`}
        >
          {/* UNDERLYING SIMULATED T.E.A.R.S. CHANNEL LIVE BROADCAST */}
          <div className="absolute inset-0 bg-gradient-to-tr from-[#060b16] via-[#0e1a2f] to-[#1e1509] flex flex-col justify-between p-3 select-none">
            {/* Simulated Channel Top Bug */}
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-black uppercase tracking-wider">
                  LIVE
                </span>
                <span className="px-1.5 py-0.5 rounded bg-black/70 text-amber-400 border border-white/10 font-bold">
                  CH 101
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-black/60 text-slate-300 border border-white/10 tabular-nums">
                14,820 watching
              </span>
            </div>

            {/* Simulated Center Live Broadcast Feed */}
            <div className="text-center px-3 space-y-2 my-auto">
              <div className="w-12 h-12 mx-auto rounded-full border border-slate-400 overflow-hidden bg-slate-900 shadow-lg">
                <img
                  src="/app-media/app_logo.jpg"
                  alt="T.E.A.R.S. Channel"
                  className="w-full h-full object-cover scale-[1.46]"
                />
              </div>
              <div className="space-y-0.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
                  T.E.A.R.S. Channel · Now Airing
                </div>
                <div className="text-xs sm:text-sm font-bold text-white line-clamp-2 leading-snug">
                  {activeProgram.title}
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  Duration {activeProgram.duration} · Roku TV &amp; Web Simulcast
                </div>
              </div>

              {!overlayVisible && (
                <button
                  type="button"
                  onClick={() => triggerReplayFromStart(0)}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Replay Stream-Init Overlay</span>
                </button>
              )}
            </div>

            {/* Simulated Broadcast Bottom Ticker */}
            <div className="px-2 py-1 rounded bg-slate-950/80 border border-slate-800/80 text-[9px] font-mono text-slate-300 truncate">
              <span className="text-amber-400 font-bold mr-1.5">T.E.A.R.S. LIVE</span>
              {activeProgram.title} · tearschannel.online
            </div>
          </div>

          {/* LIVE ANIMATED AD SPLASH OVERLAY (exact replica of ChannelSplashIntro) */}
          {overlayVisible && (
            <div
              key={`${animNonce}-${stageIndex}-${config.animationStyle}`}
              className={`absolute inset-0 z-20 flex flex-col bg-slate-950/95 border-2 overflow-hidden ${animMeta.frame}`}
            >
              {/* Overlay Top Identity & Skip Bar */}
              <div className="absolute top-2 left-2 right-2 z-30 flex items-center justify-between gap-1.5">
                <div className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[9px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                  <span className={`${animMeta.accentText} truncate`}>
                    CH 101 · {currentStage.badge}
                  </span>
                  {stages.length > 1 && (
                    <span className="text-slate-400 shrink-0 tabular-nums flex items-center gap-0.5">
                      <Layers className="w-2.5 h-2.5" />
                      {stageIndex + 1}/{stages.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsMuted((prev) => !prev)}
                    className="p-1 rounded bg-slate-950/90 hover:bg-slate-900 border border-slate-700 text-white cursor-pointer"
                    title={isMuted ? 'Unmute Preview' : 'Mute Preview'}
                  >
                    {isMuted ? (
                      <VolumeX className="w-3 h-3 text-amber-400" />
                    ) : (
                      <Volume2 className="w-3 h-3 text-emerald-400" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!canSkip}
                    onClick={() => setOverlayVisible(false)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                      canSkip
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                        : 'bg-slate-900/95 text-slate-400 border border-slate-700 cursor-not-allowed'
                    }`}
                  >
                    {canSkip ? (
                      <>
                        <span>Enter Stream</span>
                        <SkipForward className="w-2.5 h-2.5" />
                      </>
                    ) : (
                      <>
                        <Clock className="w-2.5 h-2.5 text-amber-400" />
                        <span className="font-mono tabular-nums">{skipRemaining}s</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Ad Clip Video Surface */}
              <div className="flex-1 min-h-0 w-full bg-black relative flex items-center justify-center">
                {hasVideoError || !currentStage.url ? (
                  <div className="p-4 text-center space-y-1.5">
                    <div className="text-xs font-bold text-white">{currentStage.title}</div>
                    <div className="text-[10px] text-slate-400">
                      Preview clip ready for broadcast overlay
                    </div>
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
                    onEnded={handleStageFinished}
                    onError={() => setHasVideoError(true)}
                    className="w-full h-full object-contain bg-black"
                  />
                )}

                {/* Sponsor CTA Overlay Pill */}
                {config.ctaLabel && (
                  <div className="absolute bottom-2 right-2 z-20">
                    <button
                      type="button"
                      onClick={handlePreviewCtaClick}
                      className="px-2 py-1 rounded bg-slate-950/90 hover:bg-slate-900 border border-amber-400/55 text-[10px] font-semibold text-amber-300 flex items-center gap-1 whitespace-nowrap shadow-lg cursor-pointer"
                    >
                      {ctaClickedFeedback ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                          <span className="text-emerald-300">CTA Verified</span>
                        </>
                      ) : (
                        <>
                          <span>{config.ctaLabel}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Branded Lower-Third + Progress Bar */}
              <div className="bg-slate-950 border-t border-slate-800 px-2.5 py-2 space-y-1 shrink-0">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate font-semibold text-slate-100">
                    {config.lowerThirdHeadline || currentStage.title}
                  </span>
                  <span className="font-mono tabular-nums text-amber-400 shrink-0">
                    {Math.round(progress)}%
                  </span>
                </div>
                <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${animMeta.barFill} transition-all duration-150`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Broadcast Safe-Zone Guides (93% Action Safe / 90% Title Safe) */}
          {showSafeZones && (
            <div className="absolute inset-0 z-30 pointer-events-none">
              <div className="absolute inset-[3.5%] border border-dashed border-cyan-400/55 rounded" />
              <div className="absolute inset-[5%] border border-dashed border-amber-400/55 rounded">
                <span className="absolute bottom-1 left-1.5 text-[9px] font-mono text-amber-300 bg-black/70 px-1 rounded">
                  90% Roku Title Safe
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Transport & Program Context Controls */}
      <div className="p-4 space-y-3 border-t border-slate-800 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {overlayVisible && isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{overlayVisible ? 'Resume' : 'Play Overlay'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => triggerReplayFromStart(0)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="Restart entrance animation from 0.0s"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>Replay Animation</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenFullScreen}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title="Launch full-screen broadcast splash simulation"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Full-Screen</span>
          </button>
        </div>

        {/* Stage Switcher (shown when follow-up sponsor clip is chained) */}
        {stages.length > 1 && (
          <div className="flex items-center gap-2 pt-1">
            <span className="text-[11px] text-slate-400 shrink-0">Sequence Stage:</span>
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              {stages.map((st, idx) => (
                <button
                  key={`${st.id}-${idx}`}
                  type="button"
                  onClick={() => triggerReplayFromStart(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    overlayVisible && stageIndex === idx
                      ? 'bg-[#1b5fa8] text-white'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {idx + 1}. {idx === 0 ? 'Primary Splash' : 'Chained Sponsor Ad'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Underlying T.E.A.R.S. Channel Broadcast Show Selector (from attached catalog CSV) */}
        <div className="pt-2 border-t border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label
              htmlFor="preview-backdrop-program"
              className="text-slate-400 flex items-center gap-1.5"
            >
              <Radio className="w-3 h-3 text-cyan-400 shrink-0" />
              <span>Test Over Live Broadcast Program ({catalogPrograms.length} CSV titles)</span>
            </label>
          </div>
          <select
            id="preview-backdrop-program"
            value={selectedProgramIdx}
            onChange={(e) => setSelectedProgramIdx(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200 focus:outline-none focus:border-amber-400"
          >
            {catalogPrograms.map((prog, idx) => (
              <option key={`${prog.title}-${idx}`} value={idx}>
                [{prog.duration}] {prog.title}
              </option>
            ))}
          </select>
        </div>

        {/* Live Telemetry & Active Config Readout */}
        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
          <span>
            Clip Time: <strong className="text-white">{currentSec.toFixed(1)}s</strong>
            {config.maxClipSeconds > 0 ? ` / ${config.maxClipSeconds}s` : ''}
          </span>
          <span>
            Skip Lock:{' '}
            <strong className={canSkip ? 'text-emerald-400' : 'text-amber-400'}>
              {canSkip ? 'Unlocked' : `${skipRemaining}s left`}
            </strong>
          </span>
          <span className="text-cyan-300 truncate max-w-[140px]">
            {config.ctaLabel || 'tearschannel.online'}
          </span>
        </div>
      </div>
    </div>
  );
};
