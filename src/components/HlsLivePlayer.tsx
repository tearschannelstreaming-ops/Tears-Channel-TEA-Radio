import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { AlertCircle, RefreshCw, Radio, Link2, Check, Tv } from 'lucide-react';
import { isValidStreamUrl } from '../utils/streamConfig';

interface HlsLivePlayerProps {
  streamUrl?: string;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  onPlayStateChange?: (playing: boolean) => void;
  onUpdateStreamUrl?: (nextUrl: string) => void;
  onShowStationBillboard?: () => void;
  channelName?: string;
}

export const HlsLivePlayer: React.FC<HlsLivePlayerProps> = ({
  streamUrl = '',
  isPlaying,
  isMuted,
  volume,
  onPlayStateChange,
  onUpdateStreamUrl,
  onShowStationBillboard,
  channelName = 'T.E.A.R.S. Channel 24/7 Primetime',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [streamStatus, setStreamStatus] = useState<'idle' | 'loading' | 'playing' | 'error' | 'paused'>(
    isValidStreamUrl(streamUrl) ? 'loading' : 'idle'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [draftUrl, setDraftUrl] = useState(streamUrl);
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    setDraftUrl(streamUrl);
  }, [streamUrl]);

  const trimmedUrl = streamUrl.trim();
  const hasValidUrl = isValidStreamUrl(trimmedUrl);

  // Sovereign HLS.js & Native Apple HLS Playback (Zero third-party vendor scripts)
  useEffect(() => {
    if (!hasValidUrl) {
      setStreamStatus('idle');
      setErrorMessage(null);
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    setStreamStatus('loading');
    setErrorMessage(null);

    const handleLoadedMetadata = () => {
      setStreamStatus('playing');
      if (isPlaying) {
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => setStreamStatus('paused'));
        });
      }
    };

    const handleNativeError = () => {
      setStreamStatus('error');
      setErrorMessage('Unable to play this HLS stream. Verify the .m3u8 URL is live and CORS-enabled.');
    };

    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
      });

      hls.loadSource(trimmedUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setStreamStatus('playing');
        if (isPlaying) {
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => setStreamStatus('paused'));
          });
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              setStreamStatus('error');
              setErrorMessage('Could not reach the live HLS manifest. Check that your independent encoder is live.');
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              setErrorMessage('Media decoding hiccup detected. Recovering playback...');
              hls?.recoverMediaError();
              break;
            default:
              setStreamStatus('error');
              setErrorMessage('Unable to connect to the configured HLS stream URL.');
              hls?.destroy();
              break;
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = trimmedUrl;
      video.addEventListener('loadedmetadata', handleLoadedMetadata);
      video.addEventListener('error', handleNativeError);
    } else {
      setStreamStatus('error');
      setErrorMessage('HLS live streaming is not supported on this browser.');
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('error', handleNativeError);
      if (hls) {
        hls.destroy();
      }
    };
  }, [trimmedUrl, hasValidUrl, retryToken]);

  // Sync play/pause with parent controls
  useEffect(() => {
    if (!hasValidUrl) return;
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isPlaying, hasValidUrl]);

  // Sync volume and mute with parent controls
  useEffect(() => {
    if (!hasValidUrl) return;
    const video = videoRef.current;
    if (!video) return;

    video.muted = isMuted;
    video.volume = volume;
  }, [isMuted, volume, hasValidUrl]);

  const handleSaveInlineUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftUrl.trim();
    if (!isValidStreamUrl(cleaned)) {
      setUrlError('Enter a valid https:// HLS stream URL ending in .m3u8');
      return;
    }
    setUrlError(null);
    onUpdateStreamUrl?.(cleaned);
    setRetryToken((t) => t + 1);
  };

  let displayHost = '';
  if (hasValidUrl) {
    try {
      displayHost = new URL(trimmedUrl).host;
    } catch {
      displayHost = 'Independent HLS Node';
    }
  }

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
      {/* Sovereign Native / HLS.js Video Element */}
      {hasValidUrl && (
        <video
          ref={videoRef}
          className="w-full h-full object-contain"
          playsInline
          autoPlay
          muted={isMuted}
          onPlay={() => {
            setStreamStatus('playing');
            onPlayStateChange?.(true);
          }}
          onPause={() => {
            setStreamStatus('paused');
            onPlayStateChange?.(false);
          }}
          onError={() => {
            setStreamStatus('error');
          }}
        />
      )}

      {/* Standby State: No Independent .m3u8 Stream Connected Yet */}
      {!hasValidUrl && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-[#0a1324] to-slate-950 flex items-center justify-center p-5 sm:p-8 z-20">
          <div className="max-w-lg w-full space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-400/30 text-amber-400 flex items-center justify-center mx-auto">
              <Radio className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider">
                100% Sovereign T.E.A.R.S. Player · Zero Vendor Lock-In
              </div>
              <h4 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                Connect Your Independent Live Stream (.m3u8)
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                Paste your independent HLS master stream URL from Cloudflare Stream, Mux, Livepeer, Vimeo Live, or your own studio encoder to go live on <strong className="text-white">{channelName}</strong>.
              </p>
            </div>

            {onUpdateStreamUrl && (
              <form onSubmit={handleSaveInlineUrl} className="space-y-2 text-left">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Link2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="url"
                      value={draftUrl}
                      onChange={(e) => {
                        setDraftUrl(e.target.value);
                        if (urlError) setUrlError(null);
                      }}
                      placeholder="https://customer-xxx.cloudflarestream.com/.../manifest/video.m3u8"
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Connect Feed</span>
                  </button>
                </div>
                {urlError && (
                  <p className="text-[11px] text-red-400 font-mono">{urlError}</p>
                )}
              </form>
            )}

            {onShowStationBillboard && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onShowStationBillboard}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Tv className="w-3.5 h-3.5 text-amber-400" />
                  <span>Show T.E.A.R.S. Station Billboard</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sovereign Engine Status Indicator */}
      {hasValidUrl && (
        <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-md border border-white/10 text-[10px] font-mono">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-emerald-400 font-bold">SOVEREIGN HLS</span>
        </div>
      )}

      {/* Loading State */}
      {hasValidUrl && streamStatus === 'loading' && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center z-20 pointer-events-none">
          <div className="flex flex-col items-center gap-2 text-center p-4">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
            <span className="text-xs font-mono font-bold text-white tracking-wider">
              CONNECTING TO T.E.A.R.S. LIVE FEED...
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              {displayHost}
            </span>
          </div>
        </div>
      )}

      {/* Error / Recovery Display */}
      {hasValidUrl && streamStatus === 'error' && (
        <div className="absolute inset-0 bg-slate-950/95 flex items-center justify-center p-6 z-20 text-center">
          <div className="max-w-md space-y-3">
            <AlertCircle className="w-9 h-9 text-amber-400 mx-auto" />
            <h4 className="text-white font-bold text-sm">
              Independent Stream Standby
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              {errorMessage || 'Your configured HLS stream is currently offline or starting up.'}
            </p>
            <div className="text-[10px] font-mono text-slate-500 truncate px-3">
              {trimmedUrl}
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setStreamStatus('loading');
                  setRetryToken((t) => t + 1);
                }}
                className="px-3.5 py-1.5 bg-amber-400 text-black font-bold text-xs rounded-lg hover:bg-amber-300 cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Feed</span>
              </button>
              {onUpdateStreamUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateStreamUrl('')}
                  className="px-3.5 py-1.5 bg-slate-800 text-slate-200 font-bold text-xs rounded-lg hover:text-white border border-slate-700 cursor-pointer"
                >
                  <span>Change Stream URL</span>
                </button>
              )}
              {onShowStationBillboard && (
                <button
                  type="button"
                  onClick={onShowStationBillboard}
                  className="px-3.5 py-1.5 bg-slate-900 text-slate-300 font-semibold text-xs rounded-lg hover:text-white border border-slate-700 cursor-pointer"
                >
                  <span>Station Billboard</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
