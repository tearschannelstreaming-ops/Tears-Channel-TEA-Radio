import { StearSafeAdSpot } from '../data/stearsafeCampaignSpots';

export const VIDEO_WIDTH = 1280;
export const VIDEO_HEIGHT = 720;

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawShieldEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  accentHex: string
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer shield polygon
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.54);
  ctx.lineTo(size * 0.44, -size * 0.34);
  ctx.lineTo(size * 0.4, size * 0.1);
  ctx.quadraticCurveTo(size * 0.34, size * 0.4, 0, size * 0.56);
  ctx.quadraticCurveTo(-size * 0.34, size * 0.4, -size * 0.4, size * 0.1);
  ctx.lineTo(-size * 0.44, -size * 0.34);
  ctx.closePath();

  ctx.fillStyle = 'rgba(9, 14, 26, 0.88)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.055);
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  // Inner checkmark
  ctx.beginPath();
  ctx.moveTo(-size * 0.17, 0);
  ctx.lineTo(-size * 0.04, size * 0.14);
  ctx.lineTo(size * 0.2, -size * 0.14);
  ctx.lineWidth = Math.max(2.5, size * 0.075);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}

export function drawStearSafeCommercialFrame(
  ctx: CanvasRenderingContext2D,
  spot: StearSafeAdSpot,
  bgImage: HTMLImageElement | null,
  elapsedSec: number
): void {
  const duration = Math.max(10, spot.durationSeconds);
  const t = Math.max(0, Math.min(duration, elapsedSec));
  const progress = t / duration;

  // 1. Base Canvas Fill
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // 2. Ken Burns Animated Cinematic Background
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    let scale = 1.04;
    let panX = 0;
    let panY = 0;

    if (spot.motionPreset === 'push-in') {
      scale = 1.02 + progress * 0.14;
      panX = -progress * 24;
      panY = -progress * 10;
    } else if (spot.motionPreset === 'pan-right') {
      scale = 1.12;
      panX = -44 + progress * 88;
      panY = -8 + progress * 16;
    } else if (spot.motionPreset === 'pan-left') {
      scale = 1.12;
      panX = 44 - progress * 88;
      panY = 6 - progress * 12;
    } else if (spot.motionPreset === 'zoom-out') {
      scale = 1.16 - progress * 0.13;
      panX = 18 - progress * 36;
      panY = 0;
    } else {
      scale = 1.06 + progress * 0.09;
      panX = 0;
      panY = 24 - progress * 48;
    }

    const imgAspect = bgImage.naturalWidth / bgImage.naturalHeight;
    const canvasAspect = VIDEO_WIDTH / VIDEO_HEIGHT;
    let drawW = VIDEO_WIDTH;
    let drawH = VIDEO_HEIGHT;

    if (imgAspect > canvasAspect) {
      drawH = VIDEO_HEIGHT * scale;
      drawW = drawH * imgAspect;
    } else {
      drawW = VIDEO_WIDTH * scale;
      drawH = drawW / imgAspect;
    }

    const dx = (VIDEO_WIDTH - drawW) / 2 + panX;
    const dy = (VIDEO_HEIGHT - drawH) / 2 + panY;

    ctx.save();
    ctx.drawImage(bgImage, dx, dy, drawW, drawH);
    ctx.restore();
  }

  // 3. Measured Contrast Scrims (ensuring >= 4.5:1 legibility across all luminance frames)
  const isEndSlate = t >= 10.2;
  const endSlateMix = clamp01((t - 10.0) / 0.7);

  const baseScrim = ctx.createLinearGradient(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  baseScrim.addColorStop(0, `rgba(6, 10, 20, ${0.84 + endSlateMix * 0.08})`);
  baseScrim.addColorStop(0.55, `rgba(6, 10, 20, ${0.52 + endSlateMix * 0.34})`);
  baseScrim.addColorStop(1, `rgba(6, 10, 20, ${0.78 + endSlateMix * 0.16})`);
  ctx.fillStyle = baseScrim;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  const bottomScrim = ctx.createLinearGradient(0, VIDEO_HEIGHT * 0.45, 0, VIDEO_HEIGHT);
  bottomScrim.addColorStop(0, 'rgba(6, 10, 20, 0)');
  bottomScrim.addColorStop(1, 'rgba(6, 10, 20, 0.92)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, VIDEO_HEIGHT * 0.45, VIDEO_WIDTH, VIDEO_HEIGHT * 0.55);

  // Subtle broadcast safe framing lines (very restrained 1px editorial hairlines)
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(48, 42, VIDEO_WIDTH - 96, VIDEO_HEIGHT - 84);
  ctx.restore();

  // 4. Persistent Top Broadcast Bug (Clean Unboxed Editorial Typography)
  ctx.save();
  drawShieldEmblem(ctx, 88, 86, 36, spot.accentHex);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('S.T.E.A.R.SAFE', 118, 79);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
  ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`SPOT ${spot.spotNumber}  ·  ${spot.pillar.toUpperCase()}`, 118, 101);

  // Right-top channel watermark
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('T.E.A.R.S. CHANNEL  ·  HD COMMERCIAL', VIDEO_WIDTH - 76, 86);
  ctx.textAlign = 'left';
  ctx.restore();

  // 5. Scene Choreography: Beat 1 (0–5.0s), Beat 2 (5.0–10.2s), Beat 3 End Slate (10.2–15.0s)
  if (t < 5.0) {
    const enter = easeOutCubic(clamp01(t / 0.7));
    const exit = 1 - clamp01((t - 4.45) / 0.5);
    const alpha = enter * exit;
    const offsetY = (1 - enter) * 28;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Accent hairline rule
    ctx.fillStyle = spot.accentHex;
    ctx.fillRect(76, 340 + offsetY, 56 * enter, 4);

    // Kicker
    ctx.fillStyle = spot.secondaryHex;
    ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(spot.scene1Kicker.toUpperCase(), 76, 376 + offsetY);

    // Main Hook Headline
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 56px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    const headlineLines = wrapTextLines(ctx, spot.scene1Headline, 900);
    headlineLines.forEach((line, idx) => {
      ctx.fillText(line, 76, 442 + idx * 66 + offsetY);
    });

    // Supporting Subline
    const subY = 442 + headlineLines.length * 66 + 18 + offsetY;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.font = '400 24px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    const subLines = wrapTextLines(ctx, spot.scene1Subline, 840);
    subLines.forEach((line, idx) => {
      ctx.fillText(line, 76, subY + idx * 34);
    });

    ctx.restore();
  } else if (t < 10.2) {
    const localT = t - 5.0;
    const enter = easeOutCubic(clamp01(localT / 0.6));
    const exit = 1 - clamp01((t - 9.7) / 0.48);
    const alpha = enter * exit;
    const slideX = (1 - enter) * -32;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Left editorial column
    ctx.fillStyle = spot.accentHex;
    ctx.fillRect(76 + slideX, 210, 56, 4);

    ctx.fillStyle = spot.secondaryHex;
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(spot.scene2Kicker.toUpperCase(), 76 + slideX, 242);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 46px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    const h2Lines = wrapTextLines(ctx, spot.scene2Headline, 580);
    h2Lines.forEach((line, idx) => {
      ctx.fillText(line, 76 + slideX, 304 + idx * 56);
    });

    // Three staggered protection proof points
    const listStartY = 304 + h2Lines.length * 56 + 26;
    spot.scene2Points.forEach((point, idx) => {
      const itemDelay = 0.25 + idx * 0.42;
      const itemEnter = easeOutCubic(clamp01((localT - itemDelay) / 0.45));
      if (itemEnter <= 0.01) return;

      const py = listStartY + idx * 56 + (1 - itemEnter) * 14;
      ctx.save();
      ctx.globalAlpha = alpha * itemEnter;

      // Crisp numbered index (tabular numerals)
      ctx.fillStyle = spot.accentHex;
      ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`0${idx + 1}.`, 76, py);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 22px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
      ctx.fillText(point, 122, py);
      ctx.restore();
    });

    // Right-side clean glass telemetry proof panel
    const panelX = 780;
    const panelY = 212;
    const panelW = 424;
    const panelH = 310;
    const panelEnter = easeOutCubic(clamp01((localT - 0.2) / 0.6));

    ctx.save();
    ctx.globalAlpha = alpha * panelEnter;
    drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 16);
    ctx.fillStyle = 'rgba(11, 17, 30, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawShieldEmblem(ctx, panelX + 54, panelY + 56, 44, spot.accentHex);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    ctx.fillText('Active Asset Shield', panelX + 94, panelY + 48);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('24/7 VERIFIED PROTECTION', panelX + 94, panelY + 72);

    // Hairline divider
    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.fillRect(panelX + 28, panelY + 104, panelW - 56, 1);

    // Animated verification meter bars
    const metrics = [
      { label: 'Identity & Title Lock', pct: 0.96 },
      { label: 'Real-Time Alert Dispatch', pct: 0.92 },
      { label: 'Asset Continuity Coverage', pct: 0.98 },
    ];

    metrics.forEach((m, idx) => {
      const my = panelY + 138 + idx * 54;
      const fillRatio = easeOutCubic(clamp01((localT - 0.45 - idx * 0.25) / 0.8)) * m.pct;

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '500 15px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
      ctx.fillText(m.label, panelX + 28, my);

      ctx.textAlign = 'right';
      ctx.fillStyle = spot.secondaryHex;
      ctx.font = '700 15px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(`${Math.round(fillRatio * 100)}%`, panelX + panelW - 28, my);
      ctx.textAlign = 'left';

      drawRoundedRect(ctx, panelX + 28, my + 12, panelW - 56, 7, 4);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.7)';
      ctx.fill();

      drawRoundedRect(ctx, panelX + 28, my + 12, Math.max(8, (panelW - 56) * fillRatio), 7, 4);
      ctx.fillStyle = spot.accentHex;
      ctx.fill();
    });

    ctx.restore();
    ctx.restore();
  } else {
    // Beat 3: Branded End-Slate CTA (10.2s–15.0s)
    const localT = t - 10.2;
    const enter = easeOutCubic(clamp01(localT / 0.65));
    const scaleIn = 0.94 + enter * 0.06;

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(VIDEO_WIDTH / 2, VIDEO_HEIGHT / 2);
    ctx.scale(scaleIn, scaleIn);
    ctx.translate(-VIDEO_WIDTH / 2, -VIDEO_HEIGHT / 2);

    drawShieldEmblem(ctx, VIDEO_WIDTH / 2, 224, 92, spot.accentHex);

    ctx.textAlign = 'center';
    ctx.fillStyle = spot.secondaryHex;
    ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('S.T.E.A.R.SAFE TECHNOLOGIES INC.', VIDEO_WIDTH / 2, 306);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    ctx.fillText(spot.scene3Headline, VIDEO_WIDTH / 2, 372);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.font = '500 22px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
    ctx.fillText(spot.scene3Cta, VIDEO_WIDTH / 2, 422);

    // Primary CTA button bar
    const ctaW = 460;
    const ctaH = 66;
    const ctaX = (VIDEO_WIDTH - ctaW) / 2;
    const ctaY = 464;
    drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 14);
    ctx.fillStyle = spot.accentHex;
    ctx.fill();

    ctx.fillStyle = '#090d16';
    ctx.font = '800 26px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(spot.scene3Url.toUpperCase(), VIDEO_WIDTH / 2, ctaY + 41);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.font = '500 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      'SEEN ON T.E.A.R.S. CHANNEL  ·  ROKU TV  ·  TEARSCHANNEL.ONLINE',
      VIDEO_WIDTH / 2,
      574
    );

    ctx.textAlign = 'left';
    ctx.restore();
  }

  // 6. Clean Broadcast Lower Timeline Bar
  ctx.save();
  const barX = 76;
  const barY = VIDEO_HEIGHT - 56;
  const barW = VIDEO_WIDTH - 152;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(barX, barY, barW, 4);

  ctx.fillStyle = spot.accentHex;
  ctx.fillRect(barX, barY, barW * progress, 4);

  // Subtle timecode
  const remaining = Math.max(0, Math.ceil(duration - t));
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    isEndSlate ? 'VISIT STEARSAFE.COM' : `S.T.E.A.R.SAFE  ·  ${spot.title.toUpperCase()}`,
    barX,
    barY - 12
  );
  ctx.textAlign = 'right';
  ctx.fillText(`00:${String(remaining).padStart(2, '0')} REMAINING`, barX + barW, barY - 12);
  ctx.textAlign = 'left';
  ctx.restore();
}

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

/**
 * Schedules a subtle, cinema-grade commercial chord bed + scene-cut stingers
 * onto an AudioContext destination (either speakers or MediaStreamDestination).
 */
export function scheduleCommercialSoundtrack(
  ctx: AudioContext,
  destination: AudioNode,
  spot: StearSafeAdSpot,
  startOffsetSec = 0
): void {
  const now = ctx.currentTime + 0.03;
  const duration = Math.max(10, spot.durationSeconds);
  const remaining = Math.max(0.5, duration - startOffsetSec);
  const [f1, f2, f3, f4] = spot.audioKeyFreqs;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.exponentialRampToValueAtTime(0.18, now + 0.35);
  masterGain.gain.setValueAtTime(0.18, now + Math.max(0.5, remaining - 0.8));
  masterGain.gain.exponentialRampToValueAtTime(0.0001, now + remaining);
  masterGain.connect(destination);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(980, now);
  filter.connect(masterGain);

  // Warm commercial pad voices
  [f1, f2, f3].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = idx === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(idx === 0 ? 0.36 : 0.22, now);
    osc.connect(g);
    g.connect(filter);
    osc.start(now);
    osc.stop(now + remaining + 0.05);
  });

  // Gentle rhythmic editorial pulse every 1.25s
  for (let beatSec = 0; beatSec < duration - 1.2; beatSec += 1.25) {
    if (beatSec < startOffsetSec) continue;
    const at = now + (beatSec - startOffsetSec);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(beatSec >= 10 ? f4 : f2, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.16, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    osc.connect(g);
    g.connect(filter);
    osc.start(at);
    osc.stop(at + 0.46);
  }

  // Scene-cut broadcast chime accents at 5.0s and 10.2s
  [5.0, 10.2].forEach((cueSec, cueIdx) => {
    if (cueSec < startOffsetSec) return;
    const at = now + (cueSec - startOffsetSec);
    const notes = cueIdx === 0 ? [f3, f4] : [f2, f3, f4 * 1.25];
    notes.forEach((freq, nIdx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const nAt = at + nIdx * 0.09;
      osc.frequency.setValueAtTime(freq, nAt);
      g.gain.setValueAtTime(0.0001, nAt);
      g.gain.exponentialRampToValueAtTime(0.24, nAt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, nAt + 0.65);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(nAt);
      osc.stop(nAt + 0.7);
    });
  });
}

export interface RenderedCommercialVideo {
  spotId: string;
  blob: Blob;
  blobUrl: string;
  mimeType: string;
  fileSizeLabel: string;
  renderedAt: string;
}

export async function renderCommercialToWebM(
  spot: StearSafeAdSpot,
  onProgress?: (percent: number) => void
): Promise<RenderedCommercialVideo> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support MediaRecorder video export.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas renderer.');
  }

  let bgImage: HTMLImageElement | null = null;
  try {
    bgImage = await loadImageElement(spot.imageUrl);
  } catch {
    bgImage = null;
  }

  const videoStream = canvas.captureStream(30);
  let audioCtx: AudioContext | null = null;
  let combinedStream: MediaStream = videoStream;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const dest = audioCtx.createMediaStreamDestination();
      scheduleCommercialSoundtrack(audioCtx, dest, spot, 0);
      combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);
    }
  } catch {
    combinedStream = videoStream;
  }

  const candidateTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const selectedMime =
    candidateTypes.find((type) => MediaRecorder.isTypeSupported(type)) || 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const durationMs = Math.max(10, spot.durationSeconds) * 1000;

  return new Promise<RenderedCommercialVideo>((resolve, reject) => {
    recorder.onerror = () => {
      audioCtx?.close().catch(() => {});
      reject(new Error('Video encoder encountered a recording error.'));
    };

    recorder.onstop = () => {
      audioCtx?.close().catch(() => {});
      const blob = new Blob(chunks, { type: selectedMime });
      const blobUrl = URL.createObjectURL(blob);
      const mb = blob.size / (1024 * 1024);
      const fileSizeLabel = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(blob.size / 1024))} KB`;

      onProgress?.(100);
      resolve({
        spotId: spot.id,
        blob,
        blobUrl,
        mimeType: selectedMime,
        fileSizeLabel,
        renderedAt: new Date().toISOString(),
      });
    };

    recorder.start(250);
    const startTs = performance.now();

    const step = (nowTs: number) => {
      const elapsedMs = nowTs - startTs;
      const elapsedSec = elapsedMs / 1000;
      drawStearSafeCommercialFrame(ctx, spot, bgImage, elapsedSec);

      const pct = Math.min(99, Math.round((elapsedMs / durationMs) * 100));
      onProgress?.(pct);

      if (elapsedMs < durationMs) {
        requestAnimationFrame(step);
      } else {
        drawStearSafeCommercialFrame(ctx, spot, bgImage, spot.durationSeconds);
        recorder.stop();
      }
    };

    requestAnimationFrame(step);
  });
}
