import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  Film,
  Sparkles,
  CheckCircle2,
  Layers,
  Mic,
  MicOff,
  Tv,
  AlertCircle,
  Loader2,
  Shield,
  SlidersHorizontal,
  ArrowUpRight,
} from 'lucide-react';
import {
  DEFAULT_STEARSAFE_AD_SPOTS,
  StearSafeAdSpot,
  loadStearSafeAdSpots,
  saveStearSafeAdSpots,
} from '../data/stearsafeCampaignSpots';
import {
  RenderedCommercialVideo,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  drawStearSafeCommercialFrame,
  loadImageElement,
  renderCommercialToWebM,
  scheduleCommercialSoundtrack,
} from '../utils/stearsafeVideoRenderer';
import { StudioMediaAsset } from './TearsStudioCMS';
import { loadAdSplashConfig, saveAdSplashConfig } from '../utils/adSplashConfig';

interface StearSafeAiAdStudioProps {
  existingLibraryIds: Set<string>;
  onPublishToLibrary: (asset: StudioMediaAsset) => void;
  onOpenAdSplash: () => void;
  onNotify: (message: string) => void;
}

const AUDIENCE_PRESETS = [
  'Super Bowl 2028 National Broadcast Viewers',
  'Metro Detroit Homeowners & Commuters',
  'Commercial Land Investors & Brokers',
  'Logistics & Small Business Fleet Operators',
  'Families & Estate Planners',
];

const TONE_PRESETS = [
  'Authoritative Broadcast',
  'Warm & Reassuring Family',
  'Urgent Protective Action',
  'Executive Luxury & Certainty',
];

export const StearSafeAiAdStudio: React.FC<StearSafeAiAdStudioProps> = ({
  existingLibraryIds,
  onPublishToLibrary,
  onOpenAdSplash,
  onNotify,
}) => {
  const [spots, setSpots] = useState<StearSafeAdSpot[]>(() => loadStearSafeAdSpots());
  const [selectedSpotId, setSelectedSpotId] = useState<string>(DEFAULT_STEARSAFE_AD_SPOTS[0].id);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isReelMode, setIsReelMode] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(true);
  const [monitorView, setMonitorView] = useState<'canvas' | 'rendered'>('canvas');

  // Rendered .webm video map
  const [renderedMap, setRenderedMap] = useState<Record<string, RenderedCommercialVideo>>({});
  const [renderingSpotId, setRenderingSpotId] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [isBatchRendering, setIsBatchRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Script editor & AI copy refiner state
  const [showEditor, setShowEditor] = useState(true);
  const [aiAudience, setAiAudience] = useState(AUDIENCE_PRESETS[0]);
  const [aiTone, setAiTone] = useState(TONE_PRESETS[0]);
  const [aiCustomFocus, setAiCustomFocus] = useState('');
  const [isRefiningAi, setIsRefiningAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Image cache & live canvas refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Record<string, HTMLImageElement>>({});
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartPerfRef = useRef<number>(0);
  const playOffsetSecRef = useRef<number>(0);
  const isPlayingRef = useRef(false);
  const isReelModeRef = useRef(false);

  const activeSpot = spots.find((s) => s.id === selectedSpotId) || spots[0];
  const activeRendered = renderedMap[activeSpot.id];

  useEffect(() => {
    saveStearSafeAdSpots(spots);
  }, [spots]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isReelModeRef.current = isReelMode;
  }, [isReelMode]);

  // Preload all 5 generated 16:9 commercial cinema frames
  useEffect(() => {
    let cancelled = false;
    spots.forEach((spot) => {
      if (loadedImagesRef.current[spot.id]) return;
      loadImageElement(spot.imageUrl)
        .then((img) => {
          if (cancelled) return;
          loadedImagesRef.current[spot.id] = img;
          if (spot.id === selectedSpotId && canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
              drawStearSafeCommercialFrame(ctx, spot, img, playOffsetSecRef.current);
            }
          }
        })
        .catch(() => {
          // Canvas renders clean gradient + typography fallback even if image fails
        });
    });
    return () => {
      cancelled = true;
    };
  }, [spots, selectedSpotId]);

  const stopAudioAndSpeech = useCallback(() => {
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore speech synthesis cancellation errors
    }
  }, []);

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopAudioAndSpeech();
    setIsPlaying(false);
  }, [stopAudioAndSpeech]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopAudioAndSpeech();
    };
  }, [stopAudioAndSpeech]);

  // Paint single static frame whenever spot, script edits, or scrub position changes while paused
  useEffect(() => {
    if (isPlaying || monitorView !== 'canvas') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawStearSafeCommercialFrame(
      ctx,
      activeSpot,
      loadedImagesRef.current[activeSpot.id] || null,
      currentTimeSec
    );
  }, [activeSpot, currentTimeSec, isPlaying, monitorView]);

  const startCanvasPlayback = useCallback(
    (spotToPlay: StearSafeAdSpot, offsetSec = 0, reelContinue = false) => {
      stopPlayback();
      setMonitorView('canvas');
      setSelectedSpotId(spotToPlay.id);
      setIsReelMode(reelContinue);
      isReelModeRef.current = reelContinue;

      const clampedOffset = Math.max(0, Math.min(spotToPlay.durationSeconds - 0.1, offsetSec));
      playOffsetSecRef.current = clampedOffset;
      setCurrentTimeSec(clampedOffset);
      playStartPerfRef.current = performance.now();
      setIsPlaying(true);
      isPlayingRef.current = true;

      // Start synthesized broadcast soundtrack if unmuted
      if (!isMuted) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            scheduleCommercialSoundtrack(ctx, ctx.destination, spotToPlay, clampedOffset);
          }
        } catch {
          // ignore autoplay restriction
        }

        // Trigger spoken commercial voiceover when starting near the beginning
        if (voiceoverEnabled && clampedOffset < 1.5 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(spotToPlay.voiceoverScript);
            utter.rate = 1.04;
            utter.pitch = 0.96;
            utter.volume = 0.95;
            window.speechSynthesis.speak(utter);
          } catch {
            // ignore TTS browser errors
          }
        }
      }

      const tick = (nowTs: number) => {
        if (!isPlayingRef.current) return;
        const elapsed = clampedOffset + (nowTs - playStartPerfRef.current) / 1000;
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            drawStearSafeCommercialFrame(
              ctx,
              spotToPlay,
              loadedImagesRef.current[spotToPlay.id] || null,
              Math.min(spotToPlay.durationSeconds, elapsed)
            );
          }
        }

        if (elapsed >= spotToPlay.durationSeconds) {
          playOffsetSecRef.current = spotToPlay.durationSeconds;
          setCurrentTimeSec(spotToPlay.durationSeconds);
          stopPlayback();

          if (isReelModeRef.current) {
            const currentIdx = spots.findIndex((s) => s.id === spotToPlay.id);
            const nextSpot = spots[currentIdx + 1];
            if (nextSpot) {
              window.setTimeout(() => {
                startCanvasPlayback(nextSpot, 0, true);
              }, 350);
            } else {
              setIsReelMode(false);
              onNotify('Finished playing all 5 S.T.E.A.R.Safe commercial spots.');
            }
          }
          return;
        }

        playOffsetSecRef.current = elapsed;
        setCurrentTimeSec(elapsed);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [isMuted, voiceoverEnabled, spots, stopPlayback, onNotify]
  );

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const startFrom = currentTimeSec >= activeSpot.durationSeconds - 0.2 ? 0 : currentTimeSec;
    startCanvasPlayback(activeSpot, startFrom, false);
  };

  const handleSelectSpot = (spot: StearSafeAdSpot, autoPlay = false) => {
    stopPlayback();
    setIsReelMode(false);
    setSelectedSpotId(spot.id);
    setCurrentTimeSec(0);
    playOffsetSecRef.current = 0;
    setMonitorView(renderedMap[spot.id] && !autoPlay ? 'rendered' : 'canvas');
    setAiError(null);
    if (autoPlay) {
      window.setTimeout(() => startCanvasPlayback(spot, 0, false), 40);
    }
  };

  const handleScrub = (sec: number) => {
    const clamped = Math.max(0, Math.min(activeSpot.durationSeconds, sec));
    playOffsetSecRef.current = clamped;
    setCurrentTimeSec(clamped);
    if (isPlaying) {
      startCanvasPlayback(activeSpot, clamped, isReelMode);
    } else {
      setMonitorView('canvas');
    }
  };

  const buildLibraryAssetFromSpot = (
    spot: StearSafeAdSpot,
    rendered: RenderedCommercialVideo
  ): StudioMediaAsset => ({
    id: spot.id,
    title: `S.T.E.A.R.Safe Spot ${spot.spotNumber} — ${spot.title} (15s HD)`,
    source: 'Direct Upload',
    sourceUrl: rendered.blobUrl,
    category: 'Commercial',
    channelId: 'business-spotlight',
    duration: `00:${String(spot.durationSeconds).padStart(2, '0')}`,
    resolution: '720p HD (16:9)',
    fileSize: rendered.fileSizeLabel,
    uploadDate: new Date().toISOString().split('T')[0],
    views: 0,
    status: 'Published',
    rightsStatus: 'original',
    licenseLabel: 'S.T.E.A.R.Safe Official AI Commercial',
  });

  const encodeSpot = async (spot: StearSafeAdSpot): Promise<RenderedCommercialVideo | null> => {
    stopPlayback();
    setRenderError(null);
    setRenderingSpotId(spot.id);
    setRenderProgress(1);

    try {
      const rendered = await renderCommercialToWebM(spot, (pct) => {
        setRenderProgress(pct);
      });
      setRenderedMap((prev) => {
        const previous = prev[spot.id];
        if (previous?.blobUrl && previous.blobUrl !== rendered.blobUrl) {
          URL.revokeObjectURL(previous.blobUrl);
        }
        return { ...prev, [spot.id]: rendered };
      });
      setRenderingSpotId(null);
      setRenderProgress(100);
      return rendered;
    } catch (err: any) {
      setRenderingSpotId(null);
      setRenderError(err?.message || 'Failed to render video.');
      return null;
    }
  };

  const handleRenderSingle = async (spot: StearSafeAdSpot) => {
    setSelectedSpotId(spot.id);
    const rendered = await encodeSpot(spot);
    if (rendered) {
      setMonitorView('rendered');
      onNotify(`Rendered Spot ${spot.spotNumber} (${spot.title}) as HD WebM (${rendered.fileSizeLabel}).`);
    }
  };

  const handleRenderAllFive = async () => {
    if (isBatchRendering || renderingSpotId) return;
    setIsBatchRendering(true);
    setRenderError(null);
    let completedCount = 0;

    for (const spot of spots) {
      setSelectedSpotId(spot.id);
      const rendered = await encodeSpot(spot);
      if (rendered) {
        completedCount += 1;
        onPublishToLibrary(buildLibraryAssetFromSpot(spot, rendered));
      } else {
        break;
      }
    }

    setIsBatchRendering(false);
    if (completedCount === spots.length) {
      setMonitorView('rendered');
      onNotify('All 5 S.T.E.A.R.Safe HD commercial videos rendered and published to your Studio Library.');
    }
  };

  const handleDownloadVideo = async (spot: StearSafeAdSpot) => {
    let rendered = renderedMap[spot.id];
    if (!rendered) {
      const created = await encodeSpot(spot);
      if (!created) return;
      rendered = created;
    }

    const link = document.createElement('a');
    link.href = rendered.blobUrl;
    link.download = `STEARSAFE_Spot_${spot.spotNumber}_${spot.slug}.webm`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(`Downloaded STEARSAFE_Spot_${spot.spotNumber}_${spot.slug}.webm`);
  };

  const handlePublishSingleToLibrary = async (spot: StearSafeAdSpot) => {
    let rendered = renderedMap[spot.id];
    if (!rendered) {
      const created = await encodeSpot(spot);
      if (!created) return;
      rendered = created;
    }
    const asset = buildLibraryAssetFromSpot(spot, rendered);
    onPublishToLibrary(asset);
    setMonitorView('rendered');
    onNotify(`Published "${asset.title}" to T.E.A.R.S. Studio Library & Ad Splash selector.`);
  };

  const handleSetAsChannelSplash = async (spot: StearSafeAdSpot) => {
    let rendered = renderedMap[spot.id];
    if (!rendered) {
      const created = await encodeSpot(spot);
      if (!created) return;
      rendered = created;
    }
    const asset = buildLibraryAssetFromSpot(spot, rendered);
    onPublishToLibrary(asset);

    const currentSplash = loadAdSplashConfig();
    saveAdSplashConfig({
      ...currentSplash,
      enabled: true,
      primaryAssetId: asset.id,
      primaryTitle: asset.title,
      primaryUrl: rendered.blobUrl,
      lowerThirdHeadline: `S.T.E.A.R.SAFE · ${spot.title.toUpperCase()}`,
      ctaLabel: 'stearsafe.com',
      ctaUrl: 'https://stearsafe.com',
    });

    onNotify(`Set Spot ${spot.spotNumber} (${spot.title}) as the active T.E.A.R.S. Channel Splash Ad.`);
  };

  const updateActiveSpotField = <K extends keyof StearSafeAdSpot>(
    field: K,
    value: StearSafeAdSpot[K]
  ) => {
    setSpots((prev) =>
      prev.map((s) => (s.id === activeSpot.id ? { ...s, [field]: value } : s))
    );
    // Switching back to live canvas reflects edits immediately
    if (monitorView === 'rendered') {
      setMonitorView('canvas');
    }
  };

  const updateActiveProofPoint = (index: 0 | 1 | 2, value: string) => {
    const nextPoints: [string, string, string] = [...activeSpot.scene2Points] as [
      string,
      string,
      string,
    ];
    nextPoints[index] = value;
    updateActiveSpotField('scene2Points', nextPoints);
  };

  const handleResetActiveSpot = () => {
    const original = DEFAULT_STEARSAFE_AD_SPOTS.find((s) => s.id === activeSpot.id);
    if (!original) return;
    setSpots((prev) => prev.map((s) => (s.id === activeSpot.id ? original : s)));
    setMonitorView('canvas');
    onNotify(`Reset Spot ${original.spotNumber} script to default campaign copy.`);
  };

  const handleRefineScriptWithGemini = async () => {
    setIsRefiningAi(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ads/stearsafe-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeSpot.title,
          pillar: activeSpot.pillar,
          targetAudience: aiAudience,
          tone: aiTone,
          customFocus: aiCustomFocus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate AI commercial script.');
      }

      const script = data.script;
      setSpots((prev) =>
        prev.map((s) =>
          s.id === activeSpot.id
            ? {
                ...s,
                targetAudience: aiAudience,
                scene1Kicker: script.scene1Kicker,
                scene1Headline: script.scene1Headline,
                scene1Subline: script.scene1Subline,
                scene2Kicker: script.scene2Kicker,
                scene2Headline: script.scene2Headline,
                scene2Points: script.scene2Points,
                scene3Headline: script.scene3Headline,
                scene3Cta: script.scene3Cta,
                voiceoverScript: script.voiceoverScript,
              }
            : s
        )
      );
      setMonitorView('canvas');
      onNotify(`Updated Spot ${activeSpot.spotNumber} storyboard with Gemini AI copy.`);
    } catch (err: any) {
      setAiError(err?.message || 'Failed to refine commercial script.');
    } finally {
      setIsRefiningAi(false);
    }
  };

  const renderedCount = Object.keys(renderedMap).length;
  const publishedCount = spots.filter((s) => existingLibraryIds.has(s.id)).length;
  const currentBeatLabel =
    currentTimeSec < 5.0
      ? 'Beat 1 · Hook (00–05s)'
      : currentTimeSec < 10.2
      ? 'Beat 2 · Protection Proof (05–10s)'
      : 'Beat 3 · Branded CTA (10–15s)';

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="p-6 rounded-2xl bg-[#0c1322] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
            <Shield className="w-4 h-4 shrink-0" />
            <span>S.T.E.A.R.Safe Technologies Inc. · 5-Spot Broadcast Ad Campaign</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
            Five Ways to Secure Your Life and Assets
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Preview, customize, and export five 15-second 16:9 HD S.T.E.A.R.Safe commercial videos ready for T.E.A.R.S. Channel broadcast rotation, Roku TV, and Channel Ad Splash overlays.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
            <span>5 Commercial Spots</span>
            <span aria-hidden="true">·</span>
            <span>{renderedCount}/5 HD WebM Rendered</span>
            <span aria-hidden="true">·</span>
            <span>{publishedCount}/5 Published in Library</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => startCanvasPlayback(spots[0], 0, true)}
            disabled={Boolean(renderingSpotId)}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 text-amber-400" />
            <span>Play 5-Spot Reel</span>
          </button>

          <button
            type="button"
            onClick={handleRenderAllFive}
            disabled={isBatchRendering || Boolean(renderingSpotId)}
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isBatchRendering ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Film className="w-3.5 h-3.5" />
            )}
            <span>
              {isBatchRendering ? `Rendering (${renderProgress}%)` : 'Render & Publish All 5'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAdSplash}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Ad Splash Config</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" />
          </button>
        </div>
      </div>

      {renderError && (
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{renderError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRenderError(null)}
            className="text-red-300 hover:text-white font-semibold whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 2-Column Broadcast Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: 16:9 HD Broadcast Monitor & Transport Controls */}
        <div className="lg:col-span-8 rounded-2xl bg-[#0c1322] border border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4">
          {/* Monitor Top Metadata Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-slate-400 font-mono tabular-nums flex items-center gap-2">
                <span className="text-amber-400 font-semibold">Spot {activeSpot.spotNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{activeSpot.pillar}</span>
                <span aria-hidden="true">·</span>
                <span>15s HD 16:9</span>
              </div>
              <h3 className="text-lg font-bold text-white truncate mt-0.5">{activeSpot.title}</h3>
            </div>

            {activeRendered && (
              <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setMonitorView('canvas')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    monitorView === 'canvas'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Canvas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    setMonitorView('rendered');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    monitorView === 'rendered'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Encoded WebM ({activeRendered.fileSizeLabel})
                </button>
              </div>
            )}
          </div>

          {/* 16:9 Screen Viewport */}
          <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-slate-800">
            {monitorView === 'rendered' && activeRendered ? (
              <video
                key={activeRendered.blobUrl}
                src={activeRendered.blobUrl}
                controls
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <canvas
                ref={canvasRef}
                width={VIDEO_WIDTH}
                height={VIDEO_HEIGHT}
                onClick={handleTogglePlay}
                className="w-full h-full object-contain cursor-pointer block"
              />
            )}

            {/* Encoding Progress Overlay */}
            {renderingSpotId === activeSpot.id && (
              <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center gap-3">
                <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                <div className="text-sm font-bold text-white">
                  Encoding HD Broadcast Master (1280×720 · 30 fps)
                </div>
                <div className="w-64 h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-150"
                    style={{ width: `${renderProgress}%` }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-amber-300">
                  {renderProgress}% complete · Recording video and commercial audio track
                </div>
              </div>
            )}
          </div>

          {/* Interactive Timeline & Scene Beat Jumps (Live Canvas Mode) */}
          {monitorView === 'canvas' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                <span>{currentBeatLabel}</span>
                <span>
                  00:{String(Math.floor(currentTimeSec)).padStart(2, '0')} / 00:
                  {String(activeSpot.durationSeconds).padStart(2, '0')}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={activeSpot.durationSeconds}
                step={0.1}
                value={currentTimeSec}
                onChange={(e) => handleScrub(parseFloat(e.target.value))}
                aria-label="Commercial timeline scrubber"
                className="w-full accent-amber-400 cursor-pointer"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    disabled={Boolean(renderingSpotId)}
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play Commercial'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => startCanvasPlayback(activeSpot, 0, false)}
                    disabled={Boolean(renderingSpotId)}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restart</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMuted((prev) => {
                        const next = !prev;
                        if (next) stopAudioAndSpeech();
                        return next;
                      });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>{isMuted ? 'Muted' : 'Sound On'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setVoiceoverEnabled((prev) => !prev)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      voiceoverEnabled
                        ? 'bg-slate-800 text-emerald-300 hover:bg-slate-700'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {voiceoverEnabled ? (
                      <Mic className="w-3.5 h-3.5" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5" />
                    )}
                    <span>{voiceoverEnabled ? 'Voiceover On' : 'Voiceover Off'}</span>
                  </button>
                </div>

                {/* Quick Beat Selectors */}
                <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                  {[
                    { label: 'Hook', sec: 1.5 },
                    { label: 'Proof', sec: 7.2 },
                    { label: 'End CTA', sec: 12.0 },
                  ].map((beat) => (
                    <button
                      key={beat.label}
                      type="button"
                      onClick={() => handleScrub(beat.sec)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {beat.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Export & Broadcast Distribution Action Bar */}
          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleRenderSingle(activeSpot)}
                disabled={Boolean(renderingSpotId)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Film className="w-3.5 h-3.5 text-amber-400" />
                <span>{activeRendered ? 'Re-Render WebM' : 'Render HD Video'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadVideo(activeSpot)}
                disabled={Boolean(renderingSpotId)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Download .webm</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePublishSingleToLibrary(activeSpot)}
                disabled={Boolean(renderingSpotId)}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {existingLibraryIds.has(activeSpot.id)
                    ? 'Update in Ad Library'
                    : 'Publish to Ad Library'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSetAsChannelSplash(activeSpot)}
                disabled={Boolean(renderingSpotId)}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-400/50 text-amber-300 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Tv className="w-3.5 h-3.5" />
                <span>Set as Channel Splash</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: 5-Spot S.T.E.A.R.Safe Campaign Selector Roster */}
        <div className="lg:col-span-4 rounded-2xl bg-[#0c1322] border border-slate-800 p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">5 S.T.E.A.R.Safe Ad Spots</h3>
              <p className="text-xs text-slate-400 mt-0.5">Select any video to preview or export</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">15s each</span>
          </div>

          <div className="flex-1 space-y-2.5">
            {spots.map((spot) => {
              const isSelected = spot.id === activeSpot.id;
              const isRendered = Boolean(renderedMap[spot.id]);
              const isPublished = existingLibraryIds.has(spot.id);
              const isCurrentlyRendering = renderingSpotId === spot.id;

              return (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => handleSelectSpot(spot, false)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center gap-3 ${
                    isSelected
                      ? 'bg-slate-800/90 border-amber-400/70'
                      : 'bg-slate-900/60 border-slate-800 hover:bg-slate-800/60 hover:border-slate-700'
                  }`}
                >
                  {/* 16:9 Thumbnail with CSS Fallback */}
                  <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-slate-950 shrink-0 border border-slate-800">
                    <img
                      src={spot.imageUrl}
                      alt={spot.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <span className="absolute bottom-1 left-1.5 text-[10px] font-mono font-bold tabular-nums text-white">
                      {spot.spotNumber}
                    </span>
                    <span className="absolute bottom-1 right-1.5 text-[10px] font-mono tabular-nums text-slate-200">
                      0:15
                    </span>
                  </div>

                  {/* Clean Editorial Metadata */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-bold text-white truncate">
                      {spot.spotNumber}. {spot.title}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{spot.pillar}</div>
                    <div className="text-[11px] font-mono tabular-nums flex items-center gap-1.5 pt-0.5">
                      {isCurrentlyRendering ? (
                        <span className="text-amber-300">Encoding {renderProgress}%</span>
                      ) : isPublished ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>In Ad Library</span>
                        </span>
                      ) : isRendered ? (
                        <span className="text-emerald-300">
                          WebM Ready · {renderedMap[spot.id].fileSizeLabel}
                        </span>
                      ) : (
                        <span className="text-slate-400">Ready to Preview</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Storyboard Editor + Free-Tier Gemini AI Copy Refiner */}
      <div className="rounded-2xl bg-[#0c1322] border border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Spot {activeSpot.spotNumber} Storyboard &amp; Voiceover Script
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Edit on-screen headlines and voiceover lines live, or generate fresh broadcast copy for a specific audience.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetActiveSpot}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Reset Default Copy
            </button>
            <button
              type="button"
              onClick={() => setShowEditor((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {showEditor ? 'Hide Editor' : 'Show Editor'}
            </button>
          </div>
        </div>

        {showEditor && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 8 cols: Direct Storyboard Controls */}
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Beat 1 Hook Headline (0–5s)
                  </label>
                  <input
                    type="text"
                    value={activeSpot.scene1Headline}
                    onChange={(e) => updateActiveSpotField('scene1Headline', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Beat 1 Supporting Line
                  </label>
                  <input
                    type="text"
                    value={activeSpot.scene1Subline}
                    onChange={(e) => updateActiveSpotField('scene1Subline', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Beat 2 Protection Headline (5–10s)
                  </label>
                  <input
                    type="text"
                    value={activeSpot.scene2Headline}
                    onChange={(e) => updateActiveSpotField('scene2Headline', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Beat 3 Closing CTA Headline (10–15s)
                  </label>
                  <input
                    type="text"
                    value={activeSpot.scene3Headline}
                    onChange={(e) => updateActiveSpotField('scene3Headline', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* 3 On-Screen Proof Points */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Beat 2 Key Protection Proof Points
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {([0, 1, 2] as const).map((idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={activeSpot.scene2Points[idx]}
                      onChange={(e) => updateActiveProofPoint(idx, e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  ))}
                </div>
              </div>

              {/* Voiceover Narration */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  15-Second Voiceover Script (Spoken During Preview)
                </label>
                <textarea
                  rows={2}
                  value={activeSpot.voiceoverScript}
                  onChange={(e) => updateActiveSpotField('voiceoverScript', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {/* Right 4 cols: Free-Tier Gemini AI Copy Refiner */}
            <div className="lg:col-span-4 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-slate-800 space-y-3.5">
              <div className="space-y-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>AI Commercial Script Writer</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Tailor Spot {activeSpot.spotNumber} for a specific broadcast audience or Super Bowl 2028 placement.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Target Audience</label>
                <select
                  value={aiAudience}
                  onChange={(e) => setAiAudience(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  {AUDIENCE_PRESETS.map((aud) => (
                    <option key={aud} value={aud}>
                      {aud}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Commercial Tone</label>
                <select
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                >
                  {TONE_PRESETS.map((tone) => (
                    <option key={tone} value={tone}>
                      {tone}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Optional Offer or Campaign Angle
                </label>
                <input
                  type="text"
                  placeholder="e.g., Mention Super Bowl 2028 safety giveaway"
                  value={aiCustomFocus}
                  onChange={(e) => setAiCustomFocus(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              {aiError && (
                <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRefineScriptWithGemini}
                disabled={isRefiningAi}
                className="w-full px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {isRefiningAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isRefiningAi ? 'Generating Script...' : 'Rewrite Spot With AI'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
