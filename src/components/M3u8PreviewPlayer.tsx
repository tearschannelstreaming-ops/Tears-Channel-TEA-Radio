import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RefreshCw,
  Maximize2,
  CheckCircle2,
  AlertCircle,
  Radio,
  CalendarClock,
  Square,
} from 'lucide-react';
import { isValidStreamUrl } from '../utils/streamConfig';

interface QualityLevelOption {
  index: number;
  label: string;
}

interface M3u8PreviewPlayerProps {
  streamUrl: string;
  title: string;
  onPlaybackVerified?: (details: { resolution: string; bitrateKbps?: number }) => void;
  onScheduleClick?: () => void;
  onClose?: () => void;
  scheduleButtonLabel?: string;
}

export const M3u8PreviewPlayer: React.FC<M3u8PreviewPlayerProps> = ({
  streamUrl,
  title,
  onPlaybackVerified,
  onScheduleClick,
  onClose,
  scheduleButtonLabel = 'Verify & Schedule in 24h Lineup',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const verifiedNotifiedRef = useRef<string | null>(null);

  const [status, setStatus] = useState<'loading' | 'playing' | 'paused' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.75);
  const [retryToken, setRetryToken] = useState(0);
  const [decodedResolution, setDecodedResolution] = useState<string>('');
  const [activeBitrateKbps, setActiveBitrateKbps] = useState<number | undefined>(undefined);
  const [levels, setLevels] = useState<QualityLevelOption[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [isPlaybackVerified, setIsPlaybackVerified] = useState(false);

  const trimmedUrl = streamUrl.trim();
  const validUrl = isValidStreamUrl(trimmedUrl);

  useEffect(() => {
    setIsPlaybackVerified(false);
    setDecodedResolution('');
    setActiveBitrateKbps(undefined);
    setLevels([]);
    setSelectedLevel(-1);
    setErrorMessage(null);
    verifiedNotifiedRef.current = null;

    if (!validUrl) {
      setStatus('error');
      setErrorMessage('Invalid .m3u8 URL provided for preview.');
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    setStatus('loading');
    let hls: Hls | null = null;

    const triggerVerified = (res: string, bitrate?: number) => {
      setIsPlaybackVerified(true);
      if (verifiedNotifiedRef.current !== trimmedUrl) {
        verifiedNotifiedRef.current = trimmedUrl;
        onPlaybackVerified?.({ resolution: res, bitrateKbps: bitrate });
      }
    };

    const handleLoadedMetadata = () => {
      const res =
        video.videoWidth && video.videoHeight
          ? `${video.videoWidth}×${video.videoHeight}`
          : 'HLS Live';
      setDecodedResolution(res);
      video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => setStatus('paused'));
      });
    };

    const handlePlaying = () => {
      setStatus('playing');
      const res =
        video.videoWidth && video.videoHeight
          ? `${video.videoWidth}×${video.videoHeight}`
          : decodedResolution || 'HLS Stream';
      setDecodedResolution(res);
      triggerVerified(res, activeBitrateKbps);
    };

    const handlePause = () => {
      setStatus((prev) => (prev === 'error' ? 'error' : 'paused'));
    };

    const handleNativeError = () => {
      setStatus('error');
      setErrorMessage('Could not decode this M3U8 stream in the browser. Verify CORS headers and live encoder status.');
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('pause', handlePause);

    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 60,
      });
      hlsRef.current = hls;

      hls.loadSource(trimmedUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const mappedLevels: QualityLevelOption[] = data.levels.map((lvl, idx) => {
          const kbps = lvl.bitrate ? Math.round(lvl.bitrate / 1000) : 0;
          const heightLabel = lvl.height ? `${lvl.height}p` : `Variant ${idx + 1}`;
          return {
            index: idx,
            label: kbps > 0 ? `${heightLabel} (${kbps} kbps)` : heightLabel,
          };
        });
        setLevels(mappedLevels);
        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => setStatus('paused'));
        });
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls?.levels[data.level];
        if (lvl) {
          const kbps = lvl.bitrate ? Math.round(lvl.bitrate / 1000) : undefined;
          setActiveBitrateKbps(kbps);
          if (lvl.width && lvl.height) {
            setDecodedResolution(`${lvl.width}×${lvl.height}`);
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls?.recoverMediaError();
          } else {
            setStatus('error');
            setErrorMessage(
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? 'Network/CORS error loading .m3u8 manifest or segments. Verify the feed is live and allows web playback.'
                : 'Fatal HLS playback error while decoding this external stream.'
            );
            hls?.destroy();
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = trimmedUrl;
      video.addEventListener('error', handleNativeError);
    } else {
      setStatus('error');
      setErrorMessage('This browser does not support HLS (.m3u8) video playback.');
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('error', handleNativeError);
      if (hls) {
        hls.destroy();
      }
      hlsRef.current = null;
    };
  }, [trimmedUrl, validUrl, retryToken]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = isMuted;
    video.volume = volume;
  }, [isMuted, volume]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const handleQualityChange = (levelIdx: number) => {
    setSelectedLevel(levelIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIdx;
    }
  };

  const handleFullscreen = () => {
    const video = videoRef.current;
    if (video?.requestFullscreen) {
      video.requestFullscreen().catch(() => {});
    }
  };

  let hostLabel = '';
  try {
    hostLabel = new URL(trimmedUrl).host;
  } catch {
    hostLabel = 'External HLS';
  }

  return (
    <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex flex-col">
      {/* Top Monitor Header */}
      <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/70 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <h4 className="text-xs font-semibold text-white truncate">{title}</h4>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
            <span className="truncate max-w-[200px]">{hostLabel}</span>
            {decodedResolution && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-200">{decodedResolution}</span>
              </>
            )}
            {activeBitrateKbps && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-300">{activeBitrateKbps} kbps</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setRetryToken((t) => t + 1)}
            title="Reload M3U8 manifest"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'loading' ? 'animate-spin' : ''}`} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 hover:text-white flex items-center gap-1"
            >
              <Square className="w-3 h-3" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>

      {/* 16:9 Live Video Canvas */}
      <div className="relative aspect-video w-full bg-black flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          className="w-full h-full object-contain"
          playsInline
          autoPlay
          muted={isMuted}
        />

        {status === 'loading' && (
          <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2 p-4 text-center">
            <RefreshCw className="w-7 h-7 text-amber-400 animate-spin" />
            <div className="text-xs font-mono text-white">Decoding real-time M3U8 stream...</div>
            <div className="text-[11px] font-mono text-slate-400 truncate max-w-xs">{hostLabel}</div>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-amber-400" />
            <div className="text-xs font-semibold text-white">Preview Playback Unavailable</div>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              {errorMessage || 'Unable to decode this stream in browser preview.'}
            </p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Preview</span>
            </button>
          </div>
        )}
      </div>

      {/* Real-Time Playback Controls Bar */}
      <div className="px-3.5 py-2.5 bg-slate-900/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={status === 'playing' ? 'Pause preview' : 'Play preview'}
            className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-white transition-colors"
          >
            {status === 'playing' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Unmute preview' : 'Mute preview'}
            className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-amber-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={(e) => {
              const val = Number(e.target.value);
              setVolume(val);
              if (val > 0 && isMuted) setIsMuted(false);
            }}
            aria-label="Preview volume"
            className="w-20 accent-amber-400 cursor-pointer"
          />

          <span className="text-[11px] font-mono text-slate-400 ml-1">
            {status === 'playing'
              ? 'Live Playing'
              : status === 'paused'
              ? 'Paused'
              : status === 'loading'
              ? 'Buffering'
              : 'Offline'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {levels.length > 0 && (
            <select
              value={selectedLevel}
              onChange={(e) => handleQualityChange(Number(e.target.value))}
              aria-label="Select HLS stream quality"
              className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-amber-400"
            >
              <option value={-1}>Auto ABR</option>
              {levels.map((lvl) => (
                <option key={lvl.index} value={lvl.index}>
                  {lvl.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleFullscreen}
            title="Fullscreen preview"
            className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Pre-Schedule Verification Strip */}
      <div className="px-4 py-3 border-t border-slate-800 bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs">
          {isPlaybackVerified ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-emerald-300 font-medium">
                Live Playback Verified — Video Frames Confirmed
              </span>
            </>
          ) : status === 'error' ? (
            <>
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-amber-300">
                Stream did not decode in browser preview — check encoder or CORS
              </span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-slate-400 animate-spin shrink-0" />
              <span className="text-slate-400">Verifying real-time M3U8 video playback...</span>
            </>
          )}
        </div>

        {onScheduleClick && (
          <button
            type="button"
            onClick={onScheduleClick}
            className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>{scheduleButtonLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};
