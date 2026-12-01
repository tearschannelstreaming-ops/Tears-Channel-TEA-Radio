import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  RingAlertSeverity,
  RingCameraAlert,
  RingCameraDevice,
  RingEventType,
  RingNotificationRules,
} from './src/types/ring';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

export interface ChatUser {
  id: string;
  name: string;
  role: 'founder' | 'broker' | 'moderator' | 'member' | 'guest';
  badge?: string;
  verified: boolean;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  sender: ChatUser;
  text: string;
  timestamp: string;
  pinned?: boolean;
}

// In-memory message store per broadcast channel
const channelMessages: Record<string, ChatMessage[]> = {
  'tears-prime': [
    {
      id: 'msg-seed-1',
      channelId: 'tears-prime',
      sender: {
        id: 'jeanell-ceo',
        name: 'Jeanell Land',
        role: 'founder',
        badge: 'CEO & Founder',
        verified: true
      },
      text: 'Welcome everyone to T.E.A.R.S. Channel Primetime! Tonight we are spotlighting Detroit commercial acreage along the Woodward corridor. Enjoy the broadcast!',
      timestamp: '08:00 AM',
      pinned: true
    },
    {
      id: 'msg-seed-2',
      channelId: 'tears-prime',
      sender: {
        id: 'moderator-1',
        name: 'T.E.A.R.S. Moderator',
        role: 'moderator',
        badge: 'Mod',
        verified: true
      },
      text: 'Notice: Guest viewers are in Read-Only mode to prevent broadcast spam. Set a verified viewer name below to join the live conversation.',
      timestamp: '08:02 AM'
    },
    {
      id: 'msg-seed-3',
      channelId: 'tears-prime',
      sender: {
        id: 'user-detroit-dev',
        name: 'Marcus D. (Detroit Partner)',
        role: 'member',
        badge: 'Investor',
        verified: true
      },
      text: 'Tuning in live on Roku TV. Video quality is crystal clear in 4K HDR.',
      timestamp: '08:05 AM'
    }
  ],
  'real-estate-tv': [
    {
      id: 'msg-seed-re-1',
      channelId: 'real-estate-tv',
      sender: {
        id: 'jeanell-broker',
        name: 'Jeanell Land',
        role: 'broker',
        badge: 'Licensed Land Broker',
        verified: true
      },
      text: 'Woodward Commercial Parcel (2.85 Acres) site walk dossier is live. Download my MLS mobile app at mls-client.com/AC8E6C053 (Access Code: AC8E6C053) for full zoning specs.',
      timestamp: '08:00 AM',
      pinned: true
    },
    {
      id: 'msg-seed-re-2',
      channelId: 'real-estate-tv',
      sender: {
        id: 'user-investor-re',
        name: 'Elena Rostova',
        role: 'member',
        badge: 'Buyer',
        verified: true
      },
      text: 'The drone flyover of the riverfront parcel looks phenomenal. Are environmental Phase 1 reports available?',
      timestamp: '08:08 AM'
    }
  ],
  'tear-radio': [
    {
      id: 'msg-seed-tr-1',
      channelId: 'tear-radio',
      sender: {
        id: 'stearsafe-dispatch',
        name: 'S.T.E.A.R.Safe Dispatch',
        role: 'moderator',
        badge: 'Highway Safety',
        verified: true
      },
      text: 'I-75 & Lodge Freeway traffic flowing smoothly. Wet pavement alert near Southfield corridor. Drive safe!',
      timestamp: '08:00 AM',
      pinned: true
    },
    {
      id: 'msg-seed-tr-2',
      channelId: 'tear-radio',
      sender: {
        id: 'user-soulfan',
        name: 'MotownDave',
        role: 'member',
        badge: 'VIP Listener',
        verified: true
      },
      text: 'Johnnie Taylor playing now! Streaming to my car stereo via CarPlay flawlessly.',
      timestamp: '08:12 AM'
    }
  ],
  'business-spotlight': [
    {
      id: 'msg-seed-bs-1',
      channelId: 'business-spotlight',
      sender: {
        id: 'tears-ad-desk',
        name: 'T.E.A.R.S. Commercial Desk',
        role: 'moderator',
        badge: 'Ad Director',
        verified: true
      },
      text: 'Prime 30-second commercial airtime slots available for Q4. Book on the Advertise tab or email support@tearschannel.online.',
      timestamp: '08:00 AM',
      pinned: true
    }
  ]
};

// Track client rate limits and channels
interface ClientSession {
  ws: WebSocket;
  channelId: string;
  lastMessageTime: number;
}

const clients = new Map<WebSocket, ClientSession>();

// =========================================================================
// S.T.E.A.R.Safe × Ring Appstore Server-Authoritative State & Security
// =========================================================================
const VALID_RING_EVENT_TYPES = new Set<RingEventType>([
  'ding',
  'person',
  'motion',
  'vehicle',
  'package',
  'tamper',
]);

const ringCameras: RingCameraDevice[] = [
  {
    id: 'ring-cam-front-door',
    name: 'Front Porch Doorbell Pro',
    model: 'Ring Battery Doorbell Pro',
    location: 'Main Residence Entry · Detroit',
    zone: 'Residential',
    status: 'online',
    batteryPct: null,
    powerSource: 'Wired',
    alertsEnabled: true,
    lastEventAt: new Date(Date.now() - 18 * 60_000).toISOString(),
  },
  {
    id: 'ring-cam-driveway',
    name: 'Driveway Floodlight Cam',
    model: 'Ring Floodlight Cam Pro',
    location: 'North Driveway & Garage · Detroit',
    zone: 'Residential',
    status: 'online',
    batteryPct: null,
    powerSource: 'Wired',
    alertsEnabled: true,
    lastEventAt: new Date(Date.now() - 42 * 60_000).toISOString(),
  },
  {
    id: 'ring-cam-woodward-parcel',
    name: 'Woodward Commercial Gate Cam',
    model: 'Ring Spotlight Cam Pro Solar',
    location: 'Woodward Commercial Parcel (2.85 Acres)',
    zone: 'Commercial Land',
    status: 'online',
    batteryPct: 92,
    powerSource: 'Solar',
    alertsEnabled: true,
    lastEventAt: new Date(Date.now() - 95 * 60_000).toISOString(),
  },
  {
    id: 'ring-cam-fleet-bay',
    name: 'Fleet Depot Bay 1 Camera',
    model: 'Ring Stick Up Cam Elite',
    location: 'S.T.E.A.R.Safe Logistics Bay · Detroit',
    zone: 'Fleet Yard',
    status: 'online',
    batteryPct: null,
    powerSource: 'Wired',
    alertsEnabled: true,
    lastEventAt: new Date(Date.now() - 140 * 60_000).toISOString(),
  },
];

let ringRules: RingNotificationRules = {
  enabled: true,
  pushToastOverlay: true,
  playAudioChime: true,
  tvTickerBroadcast: false,
  autoEscalateTamper: true,
  enabledEventTypes: {
    ding: true,
    person: true,
    motion: true,
    vehicle: true,
    package: true,
    tamper: true,
  },
};

const ringAlerts: RingCameraAlert[] = [
  {
    id: 'ring-alert-seed-1',
    eventId: 'evt-seed-ring-001',
    cameraId: 'ring-cam-front-door',
    cameraName: 'Front Porch Doorbell Pro',
    location: 'Main Residence Entry · Detroit',
    zone: 'Residential',
    eventType: 'ding',
    severity: 'elevated',
    headline: 'Front Doorbell Pressed',
    summary: 'Visitor rang Front Porch Doorbell Pro — live two-way verification ready.',
    timestamp: new Date(Date.now() - 18 * 60_000).toISOString(),
    acknowledged: true,
    acknowledgedAt: new Date(Date.now() - 16 * 60_000).toISOString(),
    escalatedToStearSafe: false,
    source: 'ring-webhook',
  },
  {
    id: 'ring-alert-seed-2',
    eventId: 'evt-seed-ring-002',
    cameraId: 'ring-cam-woodward-parcel',
    cameraName: 'Woodward Commercial Gate Cam',
    location: 'Woodward Commercial Parcel (2.85 Acres)',
    zone: 'Commercial Land',
    eventType: 'vehicle',
    severity: 'info',
    headline: 'Vehicle Detected at Commercial Gate',
    summary: 'Service vehicle entered monitored perimeter on Woodward commercial lot.',
    timestamp: new Date(Date.now() - 95 * 60_000).toISOString(),
    acknowledged: true,
    acknowledgedAt: new Date(Date.now() - 90 * 60_000).toISOString(),
    escalatedToStearSafe: false,
    source: 'ring-webhook',
  },
];

const ringOAuthStateMap = new Map<string, number>();
let ringLinkedAccount: { label: string; linkedAt: string } | null = null;
const RING_OAUTH_SCOPES = ['cameras:read', 'events:notifications', 'devices:status'];

function getAppBaseUrl(): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  return `http://localhost:${PORT}`;
}

function sanitizeSafeHttpsUrl(candidate: unknown): string | undefined {
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function mapEventMeta(eventType: RingEventType, cameraName: string): {
  severity: RingAlertSeverity;
  headline: string;
  summary: string;
} {
  switch (eventType) {
    case 'tamper':
      return {
        severity: 'critical',
        headline: 'Camera Tamper Alert',
        summary: `Tamper or forced mount movement detected on ${cameraName}. Immediate review advised.`,
      };
    case 'person':
      return {
        severity: 'elevated',
        headline: 'Person Detected in Zone',
        summary: `Verified person silhouette detected on ${cameraName} monitored perimeter.`,
      };
    case 'ding':
      return {
        severity: 'elevated',
        headline: 'Doorbell Ring Notification',
        summary: `Doorbell pressed at ${cameraName}. Tap to inspect or confirm safe visitor.`,
      };
    case 'vehicle':
      return {
        severity: 'info',
        headline: 'Vehicle Activity Detected',
        summary: `Approaching vehicle logged by ${cameraName} perimeter sensor.`,
      };
    case 'package':
      return {
        severity: 'info',
        headline: 'Package Delivery Logged',
        summary: `Parcel placement detected in drop-zone on ${cameraName}.`,
      };
    default:
      return {
        severity: 'info',
        headline: 'Motion Activity Detected',
        summary: `Perimeter motion zone triggered on ${cameraName}.`,
      };
  }
}

function verifyRingWebhookSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
  const secret = (process.env.RING_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    return true;
  }
  if (!rawBody || !signatureHeader) {
    return false;
  }
  const cleanHeader = signatureHeader.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    const a = Buffer.from(cleanHeader, 'hex');
    const b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function broadcastRingPayload(wss: WebSocketServer, payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  });
}

async function startServer() {
  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Health and chat history API endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Server-side Gemini + Google Search Grounding for LPFM / FM Radio Frequency Scout
  app.post('/api/radio/frequency-scout', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
      });
    }

    const {
      address = '14177 Saint Marys St, Detroit, MI 48227',
      latitude,
      longitude,
      serviceClass = 'all'
    } = req.body || {};

    const cleanAddress = String(address).trim();
    if (!cleanAddress) {
      return res.status(400).json({ error: 'Transmitter street address is required.' });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const coordHint =
        latitude && longitude
          ? `Provided site coordinates: ${String(latitude).trim()}, ${String(longitude).trim()}. Verify and convert to both Decimal and DMS (NAD83).`
          : `Use Google Search to determine the exact decimal and DMS (NAD83) latitude and longitude for "${cleanAddress}".`;

      const serviceInstruction =
        serviceClass === 'lpfm'
          ? 'Focus specifically on 100-watt Low Power FM (LPFM) availability under 47 CFR § 73.807 (co-channel, 1st-adjacent ±0.2 MHz, 2nd-adjacent ±0.4 MHz, and US-Canada border constraints).'
          : serviceClass === 'part15'
          ? 'Focus specifically on FCC Part 15 unlicensed FM micro-broadcasting (§ 15.239, 250 µV/m at 3 meters) and identify the quietest gap frequencies with minimal local bleed-over.'
          : serviceClass === 'nce'
          ? 'Focus specifically on the NCE Reserved Band (88.1–91.9 MHz, FCC Channels 201–220).'
          : 'Evaluate both the NCE/LPFM Reserved Band (88.1–91.9 MHz) and the Commercial/Translator Band (92.1–107.9 MHz) for LPFM (47 CFR § 73.807) and Part 15 (§ 15.239).';

      const prompt = `Perform a real, live Google Search frequency compliance audit for a prospective low-power FM broadcast site at: "${cleanAddress}".
${coordHint}
${serviceInstruction}

Look up all active full-power FM stations, LPFM stations, FM translators, and cross-border Canadian (e.g., Windsor, Ontario) stations that serve or overlap this exact area, as well as current FCC LPFM filing window status.

Return ONLY a valid JSON object wrapped in \`\`\`json ... \`\`\` fences matching this exact TypeScript shape (include 14 to 20 representative FM frequencies from 88.1 MHz to 107.9 MHz covering both the best candidate/waiver slots and key occupied/conflicted Detroit-area channels):
{
  "resolvedAddress": "Full standardized address",
  "decimalCoords": { "lat": "42.390433", "lng": "-83.206127" },
  "dmsCoords": { "lat": "42° 23' 25.6\\" N", "lng": "83° 12' 22.1\\" W" },
  "executiveSummary": "2-3 concise sentences summarizing spectrum congestion, border constraints, and the most realistic licensing or Part 15 paths at this site.",
  "fccWindowNotice": "1 concise sentence explaining current FCC LPFM vs translator filing window status and nonprofit 47 CFR § 73.853 eligibility.",
  "frequencies": [
    {
      "frequencyMhz": "96.7 MHz",
      "channelNumber": 244,
      "bandType": "Commercial / Translator Band (92.1–107.9)",
      "complianceStatus": "Candidate Clear | Waiver Needed (2nd-Adj) | 1st-Adj Conflict | Co-Channel Occupied",
      "eligibleServices": ["LPFM (100W)", "Part 15 Unlicensed"],
      "nearbyConflicts": "Exact callsigns and cities of stations on or adjacent to this frequency",
      "spacingAnalysis": "Exact kHz separation and § 73.807 / Canadian border notes",
      "fccRuleRef": "47 CFR § 73.807",
      "recommendedAction": "Specific next step for FCC compliance or on-site RF verification",
      "proximityMetrics": {
        "nearestConflictDistance": "Approximate distance in miles from site to nearest conflicting transmitter (e.g. '4.2 mi SE · Detroit')",
        "channelSeparation": "Frequency offset in kHz (e.g. '±400 kHz (2nd-Adj)' or '0 kHz (Co-Channel)')",
        "serviceContourRadius": "Estimated 60 dBu coverage radius (e.g. '~3.5 mi (100W LPFM)' or '~200 ft (Part 15)')"
      }
    }
  ]
}

Use ONLY one of these exact strings for complianceStatus: "Candidate Clear", "Waiver Needed (2nd-Adj)", "1st-Adj Conflict", or "Co-Channel Occupied".
Use ONLY one of these exact strings for bandType: "NCE / LPFM Reserved (88.1–91.9)" or "Commercial / Translator Band (92.1–107.9)".`;

      const callGeminiWithRetry = async () => {
        const maxAttempts = 3;
        let lastError: unknown;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            return await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: prompt,
              config: {
                systemInstruction:
                  'You are an FCC broadcast spectrum compliance engineer assisting with Low Power FM (LPFM) and Part 15 site analysis. Always ground your findings in Google Search results and output clean JSON inside ```json fences.',
                tools: [{ googleSearch: {} }]
              }
            });
          } catch (err: any) {
            lastError = err;
            const code = typeof err?.status === 'number' ? err.status : 0;
            const isRetryable = code === 429 || code === 503 || code === 500;
            if (!isRetryable || attempt === maxAttempts) {
              throw err;
            }
            const delayMs = 800 * Math.pow(2, attempt - 1);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
          }
        }
        throw lastError;
      };

      const response = await callGeminiWithRetry();

      const rawText = (response.text || '').trim();
      const fencedMatch = rawText.match(/```json\s*([\s\S]*?)```/i) || rawText.match(/```\s*([\s\S]*?)```/);
      const jsonCandidate = fencedMatch ? fencedMatch[1].trim() : rawText;

      let parsed: Record<string, any>;
      try {
        parsed = JSON.parse(jsonCandidate);
      } catch {
        const firstBrace = jsonCandidate.indexOf('{');
        const lastBrace = jsonCandidate.lastIndexOf('}');
        if (firstBrace === -1 || lastBrace === -1) {
          throw new Error('Model response did not return valid structured frequency data.');
        }
        parsed = JSON.parse(jsonCandidate.slice(firstBrace, lastBrace + 1));
      }

      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const rawChunks = groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];

      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title: chunk?.web?.title || uri,
            uri
          });
        }
      }

      return res.json({
        resolvedAddress: parsed.resolvedAddress || cleanAddress,
        decimalCoords: parsed.decimalCoords || {
          lat: latitude || '42.390433',
          lng: longitude || '-83.206127'
        },
        dmsCoords: parsed.dmsCoords || {
          lat: `42° 23' 25.6" N`,
          lng: `83° 12' 22.1" W`
        },
        executiveSummary:
          parsed.executiveSummary || 'Frequency compliance scan completed.',
        fccWindowNotice:
          parsed.fccWindowNotice ||
          'Verify FCC Media Bureau LPFM filing window dates and nonprofit eligibility before submitting Form 2100 Schedule 318.',
        frequencies: Array.isArray(parsed.frequencies) ? parsed.frequencies : [],
        sources,
        searchQueries: groundingMetadata?.webSearchQueries || [],
        scoutedAt: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Radio Frequency Scout error:', error);
      let status = typeof error?.status === 'number' ? error.status : 500;
      let parsedMessage =
        typeof error?.message === 'string'
          ? error.message
          : 'Failed to run Google Search frequency compliance scan.';
      let errorCode: string | undefined;

      // Unwrap nested JSON error blobs returned by the Gemini SDK
      if (parsedMessage.trim().startsWith('{')) {
        try {
          const parsedErr = JSON.parse(parsedMessage);
          const nested = parsedErr?.error || parsedErr;
          if (typeof nested?.code === 'number') status = nested.code;
          if (typeof nested?.status === 'string') errorCode = nested.status;
          if (typeof nested?.message === 'string') parsedMessage = nested.message;
        } catch {
          // Keep original string if not valid JSON
        }
      }

      let userMessage = parsedMessage;
      if (status === 429 || errorCode === 'RESOURCE_EXHAUSTED') {
        userMessage =
          'Gemini API quota limit reached (429 RESOURCE_EXHAUSTED). Please retry shortly or select a billing-enabled API key in Settings > Secrets.';
      } else if (
        status === 403 ||
        errorCode === 'PERMISSION_DENIED' ||
        errorCode === 'API_KEY_INVALID'
      ) {
        userMessage =
          'Gemini API key permission or validation error. Please verify your GEMINI_API_KEY in Settings > Secrets.';
      }

      return res.status(status).json({
        error: userMessage,
        code: errorCode
      });
    }
  });

  // Server-side Gemini (free-tier gemini-4-hydrogen) Commercial Copy & Storyboard Refiner for S.T.E.A.R.Safe 5-Spot Campaign
  app.post('/api/ads/stearsafe-script', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
      });
    }

    const {
      title = 'S.T.E.A.R.Safe Protection Commercial',
      pillar = 'Life & Asset Security',
      targetAudience = 'Detroit Homeowners, Drivers & Business Owners',
      tone = 'Authoritative Broadcast',
      customFocus = ''
    } = req.body || {};

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const prompt = `Write a sharp, broadcast-ready 15-second television commercial script and on-screen kinetic text storyboard for S.T.E.A.R.Safe Technologies Inc. (stearsafe.com), airing on T.E.A.R.S. Channel and Roku TV.
Commercial Title: ${String(title).trim()}
Security Pillar: ${String(pillar).trim()}
Target Audience: ${String(targetAudience).trim()}
Creative Tone: ${String(tone).trim()}
${customFocus ? `Additional Campaign Angle: ${String(customFocus).trim()}` : ''}

Keep all headlines punchy and readable on TV screens in 5 seconds (max 7 words per headline). Provide exactly 3 concrete proof points (max 8 words each) and a 30–40 word voiceover narration ending with stearsafe.com.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior broadcast commercial director writing concise 15-second TV ad copy for S.T.E.A.R.Safe Technologies Inc. Output clean JSON matching the requested schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scene1Kicker: { type: Type.STRING },
              scene1Headline: { type: Type.STRING },
              scene1Subline: { type: Type.STRING },
              scene2Kicker: { type: Type.STRING },
              scene2Headline: { type: Type.STRING },
              scene2Points: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              scene3Headline: { type: Type.STRING },
              scene3Cta: { type: Type.STRING },
              voiceoverScript: { type: Type.STRING }
            },
            required: [
              'scene1Kicker',
              'scene1Headline',
              'scene1Subline',
              'scene2Kicker',
              'scene2Headline',
              'scene2Points',
              'scene3Headline',
              'scene3Cta',
              'voiceoverScript'
            ]
          }
        }
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      return res.json({
        script: {
          scene1Kicker: String(parsed.scene1Kicker || pillar).slice(0, 48),
          scene1Headline: String(parsed.scene1Headline || title).slice(0, 72),
          scene1Subline: String(parsed.scene1Subline || '').slice(0, 110),
          scene2Kicker: String(parsed.scene2Kicker || 'How S.T.E.A.R.Safe Protects You').slice(0, 52),
          scene2Headline: String(parsed.scene2Headline || title).slice(0, 68),
          scene2Points: Array.isArray(parsed.scene2Points) && parsed.scene2Points.length >= 3
            ? parsed.scene2Points.slice(0, 3).map((p: unknown) => String(p).slice(0, 64))
            : [
                'Real-time verification and protection',
                'Instant security alerts and dispatch',
                'Trusted coverage at stearsafe.com'
              ],
          scene3Headline: String(parsed.scene3Headline || 'Protect Your Life & Assets.').slice(0, 60),
          scene3Cta: String(parsed.scene3Cta || 'Visit stearsafe.com Today').slice(0, 52),
          voiceoverScript: String(parsed.voiceoverScript || '').slice(0, 420)
        }
      });
    } catch (error: any) {
      console.error('S.T.E.A.R.Safe script generation error:', error);
      const status = typeof error?.status === 'number' ? error.status : 500;
      return res.status(status).json({
        error: error?.message || 'Failed to generate S.T.E.A.R.Safe commercial script.'
      });
    }
  });

  app.get('/api/chat/messages', (req, res) => {
    const channel = (req.query.channel as string) || 'tears-prime';
    res.json({
      channel,
      messages: channelMessages[channel] || [],
      onlineCount: Math.max(1, clients.size)
    });
  });

  // Roku Direct Publisher & Smart TV Universal Media Feed
  app.get('/api/feed.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.json({
      providerName: 'T.E.A.R.S. Channel Network',
      lastUpdated: new Date().toISOString(),
      language: 'en',
      tvSpec: 'v1.3',
      branding: {
        logo240x180: '/app-media/app_logo.jpg',
        splash1920x1080: '/app-media/app_logo.jpg'
      },
      liveFeeds: [
        {
          id: 'tears-prime',
          title: 'T.E.A.R.S. Channel Primetime 24/7',
          shortDescription: '24/7 Primetime television featuring True Crime, Detroit Commercial Real Estate & Motown Soul.',
          thumbnail: '/app-media/app_logo.jpg',
          genres: ['entertainment', 'special'],
          tags: ['live', 'detroit', 'real-estate', 'tv'],
          content: {
            dateAdded: '2025-01-01T00:00:00Z',
            videos: [
              {
                url: 'https://ais-pre-hwog2qx7hqwpm2cxzpdrgt-401364820245.us-west2.run.app/live/tears-prime/master.m3u8',
                quality: 'HD',
                videoType: 'HLS'
              }
            ],
            duration: 0
          }
        },
        {
          id: 'real-estate-tv',
          title: 'T.E.A.R.S. Real Estate & Land TV',
          shortDescription: 'Detroit commercial land auctions, MLS acreage walk-throughs & urban investment tours.',
          thumbnail: '/app-media/app_logo.jpg',
          genres: ['educational', 'special'],
          tags: ['commercial-land', 'mls', 'investing'],
          content: {
            dateAdded: '2025-01-01T00:00:00Z',
            videos: [
              {
                url: 'https://ais-pre-hwog2qx7hqwpm2cxzpdrgt-401364820245.us-west2.run.app/live/real-estate-tv/master.m3u8',
                quality: 'HD',
                videoType: 'HLS'
              }
            ],
            duration: 0
          }
        },
        {
          id: 'tear-radio',
          title: 'T.E.A.R.adio Worldwide',
          shortDescription: 'Detroit Soul, Motown legends, R&B classics & S.T.E.A.R.Safe highway safety alerts.',
          thumbnail: '/app-media/app_logo.jpg',
          genres: ['music'],
          tags: ['radio', 'motown', 'soul', 'traffic-safety'],
          content: {
            dateAdded: '2025-01-01T00:00:00Z',
            videos: [
              {
                url: 'https://ais-pre-hwog2qx7hqwpm2cxzpdrgt-401364820245.us-west2.run.app/live/tear-radio/stream.mp3',
                quality: 'FHD',
                videoType: 'HLS'
              }
            ],
            duration: 0
          }
        }
      ]
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  // HTTP POST Fallback for messages
  app.post('/api/chat/messages', (req, res) => {
    const { channelId = 'tears-prime', sender, text } = req.body || {};

    // Read-only guest spam enforcement
    if (!sender || sender.role === 'guest' || !sender.verified || !sender.name?.trim()) {
      return res.status(403).json({
        error: 'Read-only mode is active for guests to prevent live broadcast spam. Please set a verified screen name to participate.'
      });
    }

    const cleanText = String(text || '').trim().slice(0, 280);
    if (!cleanText) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      channelId,
      sender: {
        id: sender.id || `user-${Date.now()}`,
        name: sender.name.slice(0, 32),
        role: sender.role || 'member',
        badge: sender.badge || 'Verified',
        verified: true
      },
      text: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    if (!channelMessages[channelId]) {
      channelMessages[channelId] = [];
    }
    channelMessages[channelId].push(newMessage);
    if (channelMessages[channelId].length > 80) {
      channelMessages[channelId].shift();
    }

    // Broadcast to connected WebSocket clients
    const broadcastPayload = JSON.stringify({
      type: 'chat:message',
      channelId,
      message: newMessage
    });

    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        const clientSession = clients.get(client);
        if (clientSession && clientSession.channelId === channelId) {
          client.send(broadcastPayload);
        }
      }
    });

    return res.json({ success: true, message: newMessage });
  });

  // HTTP POST Fallback for reactions
  app.post('/api/chat/reaction', (req, res) => {
    const { channelId = 'tears-prime', emoji = '❤️', senderName = 'Viewer' } = req.body || {};
    const reactionPayload = JSON.stringify({
      type: 'chat:reaction',
      channelId,
      emoji,
      senderName
    });

    wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        const clientSession = clients.get(client);
        if (clientSession && clientSession.channelId === channelId) {
          client.send(reactionPayload);
        }
      }
    });

    return res.json({ success: true, emoji });
  });

  wss.on('connection', (ws: WebSocket) => {
    const session: ClientSession = {
      ws,
      channelId: 'tears-prime',
      lastMessageTime: 0
    };
    clients.set(ws, session);

    // Send initial state for default channel
    const initialHistory = channelMessages[session.channelId] || [];
    ws.send(JSON.stringify({
      type: 'init',
      channelId: session.channelId,
      messages: initialHistory,
      onlineCount: Math.max(1, clients.size)
    }));

    // Send server-authoritative Ring Appstore state on connect
    ws.send(JSON.stringify({
      type: 'ring:init',
      alerts: ringAlerts,
      cameras: ringCameras,
      rules: ringRules
    }));

    // Broadcast updated presence
    broadcastPresence(wss);

    ws.on('message', (data: string) => {
      try {
        const payload = JSON.parse(data.toString());

        // 1. Channel Switching
        if (payload.type === 'join:channel') {
          const targetChannel = payload.channelId || 'tears-prime';
          session.channelId = targetChannel;
          ws.send(JSON.stringify({
            type: 'channel:switched',
            channelId: targetChannel,
            messages: channelMessages[targetChannel] || [],
            onlineCount: Math.max(1, clients.size)
          }));
          return;
        }

        // 2. Incoming Chat Message
        if (payload.type === 'chat:message') {
          const { sender, text } = payload;

          // READ-ONLY GUEST SPAM ENFORCEMENT
          if (!sender || sender.role === 'guest' || !sender.verified || !sender.name?.trim()) {
            ws.send(JSON.stringify({
              type: 'error',
              code: 'READ_ONLY_GUEST',
              message: 'Read-only mode is active for guests to prevent live broadcast spam. Please set a verified screen name to participate.'
            }));
            return;
          }

          // Rate Limiting (max 1 message every 1.5 seconds)
          const now = Date.now();
          if (now - session.lastMessageTime < 1500) {
            ws.send(JSON.stringify({
              type: 'error',
              code: 'RATE_LIMITED',
              message: 'Slow down! Please wait 1.5 seconds between messages.'
            }));
            return;
          }
          session.lastMessageTime = now;

          // Content Validation
          const cleanText = String(text || '').trim().slice(0, 280);
          if (!cleanText) return;

          const newMessage: ChatMessage = {
            id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            channelId: session.channelId,
            sender: {
              id: sender.id || `user-${Date.now()}`,
              name: sender.name.slice(0, 32),
              role: sender.role || 'member',
              badge: sender.badge || 'Verified',
              verified: true
            },
            text: cleanText,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          };

          // Store in message history (keep last 80 messages per channel)
          if (!channelMessages[session.channelId]) {
            channelMessages[session.channelId] = [];
          }
          channelMessages[session.channelId].push(newMessage);
          if (channelMessages[session.channelId].length > 80) {
            channelMessages[session.channelId].shift();
          }

          // Broadcast to all clients subscribed to this channel
          const broadcastPayload = JSON.stringify({
            type: 'chat:message',
            channelId: session.channelId,
            message: newMessage
          });

          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
              const clientSession = clients.get(client);
              if (clientSession && clientSession.channelId === session.channelId) {
                client.send(broadcastPayload);
              }
            }
          });
          return;
        }

        // 3. Floating Reaction Broadcast (Hearts, Claps, Fire, etc.)
        if (payload.type === 'chat:reaction') {
          const reactionEmoji = payload.emoji || '❤️';
          const reactionPayload = JSON.stringify({
            type: 'chat:reaction',
            channelId: session.channelId,
            emoji: reactionEmoji,
            senderName: payload.senderName || 'Viewer'
          });

          wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN) {
              const clientSession = clients.get(client);
              if (clientSession && clientSession.channelId === session.channelId) {
                client.send(reactionPayload);
              }
            }
          });
        }

      } catch (err) {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastPresence(wss);
    });
  });

  // =========================================================================
  // Ring Appstore OAuth 2.0, Camera Rules & Real-Time Webhook Endpoints
  // =========================================================================
  const ingestRingCameraEvent = (input: {
    eventId?: string;
    cameraId?: string;
    cameraName?: string;
    location?: string;
    eventType?: string;
    headline?: string;
    summary?: string;
    snapshotUrl?: unknown;
    source: 'ring-webhook' | 'ring-appstore-test';
  }): { alert: RingCameraAlert; deduplicated: boolean } => {
    const normalizedEventType: RingEventType = VALID_RING_EVENT_TYPES.has(
      input.eventType as RingEventType
    )
      ? (input.eventType as RingEventType)
      : 'motion';

    const eventId =
      typeof input.eventId === 'string' && input.eventId.trim()
        ? input.eventId.trim().slice(0, 80)
        : `ring-evt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const existing = ringAlerts.find((a) => a.eventId === eventId);
    if (existing) {
      return { alert: existing, deduplicated: true };
    }

    const matchedCamera =
      ringCameras.find((c) => c.id === input.cameraId) || ringCameras[0];

    const cameraName =
      typeof input.cameraName === 'string' && input.cameraName.trim()
        ? input.cameraName.trim().slice(0, 80)
        : matchedCamera.name;

    const location =
      typeof input.location === 'string' && input.location.trim()
        ? input.location.trim().slice(0, 120)
        : matchedCamera.location;

    const meta = mapEventMeta(normalizedEventType, cameraName);
    const nowIso = new Date().toISOString();

    matchedCamera.lastEventAt = nowIso;

    const newAlert: RingCameraAlert = {
      id: `ring-alert-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      eventId,
      cameraId: matchedCamera.id,
      cameraName,
      location,
      zone: matchedCamera.zone,
      eventType: normalizedEventType,
      severity: meta.severity,
      headline:
        typeof input.headline === 'string' && input.headline.trim()
          ? input.headline.trim().slice(0, 100)
          : meta.headline,
      summary:
        typeof input.summary === 'string' && input.summary.trim()
          ? input.summary.trim().slice(0, 260)
          : meta.summary,
      timestamp: nowIso,
      acknowledged: false,
      escalatedToStearSafe:
        normalizedEventType === 'tamper' && ringRules.autoEscalateTamper,
      source: input.source,
      snapshotUrl: sanitizeSafeHttpsUrl(input.snapshotUrl),
    };

    ringAlerts.unshift(newAlert);
    if (ringAlerts.length > 60) {
      ringAlerts.pop();
    }

    if (
      ringRules.enabled &&
      matchedCamera.alertsEnabled &&
      ringRules.enabledEventTypes[normalizedEventType]
    ) {
      broadcastRingPayload(wss, {
        type: 'ring:alert',
        alert: newAlert,
        cameras: ringCameras,
      });
    } else {
      broadcastRingPayload(wss, {
        type: 'ring:alerts:sync',
        alerts: ringAlerts,
        cameras: ringCameras,
      });
    }

    return { alert: newAlert, deduplicated: false };
  };

  app.get('/api/ring/config', (_req, res) => {
    const baseUrl = getAppBaseUrl();
    res.json({
      oauthConfigured: Boolean(
        process.env.RING_CLIENT_ID && process.env.RING_CLIENT_SECRET
      ),
      webhookSecretConfigured: Boolean(process.env.RING_WEBHOOK_SECRET),
      accountLinked: Boolean(ringLinkedAccount),
      linkedAccountLabel: ringLinkedAccount?.label || null,
      linkedAt: ringLinkedAccount?.linkedAt || null,
      appBaseUrl: baseUrl,
      oauthCallbackUrl: `${baseUrl}/api/ring/oauth/callback`,
      webhookEndpointUrl: `${baseUrl}/api/ring/webhook`,
      partnerAppId: 'stearsafe.ring.appstore.v1',
      scopes: RING_OAUTH_SCOPES,
    });
  });

  app.get('/api/ring/alerts', (_req, res) => {
    res.json({
      alerts: ringAlerts,
      cameras: ringCameras,
      rules: ringRules,
    });
  });

  app.post('/api/ring/rules', (req, res) => {
    const body = req.body || {};
    const nextEventTypes = { ...ringRules.enabledEventTypes };

    if (body.enabledEventTypes && typeof body.enabledEventTypes === 'object') {
      VALID_RING_EVENT_TYPES.forEach((evt) => {
        if (typeof body.enabledEventTypes[evt] === 'boolean') {
          nextEventTypes[evt] = body.enabledEventTypes[evt];
        }
      });
    }

    ringRules = {
      enabled:
        typeof body.enabled === 'boolean' ? body.enabled : ringRules.enabled,
      pushToastOverlay:
        typeof body.pushToastOverlay === 'boolean'
          ? body.pushToastOverlay
          : ringRules.pushToastOverlay,
      playAudioChime:
        typeof body.playAudioChime === 'boolean'
          ? body.playAudioChime
          : ringRules.playAudioChime,
      tvTickerBroadcast:
        typeof body.tvTickerBroadcast === 'boolean'
          ? body.tvTickerBroadcast
          : ringRules.tvTickerBroadcast,
      autoEscalateTamper:
        typeof body.autoEscalateTamper === 'boolean'
          ? body.autoEscalateTamper
          : ringRules.autoEscalateTamper,
      enabledEventTypes: nextEventTypes,
    };

    if (typeof body.toggleCameraId === 'string') {
      const cam = ringCameras.find((c) => c.id === body.toggleCameraId);
      if (cam) {
        cam.alertsEnabled = !cam.alertsEnabled;
      }
    }

    broadcastRingPayload(wss, {
      type: 'ring:rules:updated',
      rules: ringRules,
      cameras: ringCameras,
    });

    res.json({ rules: ringRules, cameras: ringCameras });
  });

  app.post('/api/ring/alerts/acknowledge', (req, res) => {
    const { alertId, acknowledgeAll } = req.body || {};
    const nowIso = new Date().toISOString();

    if (acknowledgeAll === true) {
      ringAlerts.forEach((a) => {
        if (!a.acknowledged) {
          a.acknowledged = true;
          a.acknowledgedAt = nowIso;
        }
      });
      broadcastRingPayload(wss, {
        type: 'ring:alerts:sync',
        alerts: ringAlerts,
        cameras: ringCameras,
      });
      return res.json({ ok: true, alerts: ringAlerts });
    }

    if (typeof alertId !== 'string' || !alertId.trim()) {
      return res.status(400).json({ error: 'alertId is required.' });
    }

    const target = ringAlerts.find((a) => a.id === alertId);
    if (!target) {
      return res.status(404).json({ error: 'Ring alert not found.' });
    }

    target.acknowledged = true;
    target.acknowledgedAt = nowIso;

    broadcastRingPayload(wss, {
      type: 'ring:alert:updated',
      alert: target,
    });

    return res.json({ ok: true, alert: target });
  });

  app.post('/api/ring/alerts/escalate', (req, res) => {
    const { alertId } = req.body || {};
    if (typeof alertId !== 'string' || !alertId.trim()) {
      return res.status(400).json({ error: 'alertId is required.' });
    }

    const target = ringAlerts.find((a) => a.id === alertId);
    if (!target) {
      return res.status(404).json({ error: 'Ring alert not found.' });
    }

    target.escalatedToStearSafe = true;
    target.severity = 'critical';

    broadcastRingPayload(wss, {
      type: 'ring:alert:updated',
      alert: target,
    });

    return res.json({ ok: true, alert: target });
  });

  // Production Ring Appstore Webhook Receiver (HMAC-SHA256 verified when RING_WEBHOOK_SECRET is configured)
  app.post('/api/ring/webhook', (req, res) => {
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const signature =
      (req.headers['x-ring-signature'] as string | undefined) ||
      (req.headers['x-hub-signature-256'] as string | undefined);

    if (!verifyRingWebhookSignature(rawBody, signature)) {
      return res.status(401).json({
        error: 'Invalid Ring webhook HMAC signature.',
      });
    }

    const body = req.body || {};
    // Support Ring Appstore challenge verification if Ring pings the endpoint during onboarding
    if (typeof body.challenge === 'string' && body.challenge.trim()) {
      return res.json({ challenge: body.challenge.trim().slice(0, 128) });
    }

    const { alert, deduplicated } = ingestRingCameraEvent({
      eventId: body.event_id || body.eventId || body.id,
      cameraId: body.device_id || body.cameraId,
      cameraName: body.device_name || body.cameraName,
      location: body.location,
      eventType: body.event_type || body.eventType || body.kind,
      headline: body.headline,
      summary: body.summary,
      snapshotUrl: body.snapshot_url || body.snapshotUrl,
      source: 'ring-webhook',
    });

    return res.status(deduplicated ? 200 : 201).json({
      received: true,
      deduplicated,
      alert,
    });
  });

  // Server-side Ring Webhook Test Trigger (uses the exact same WebSocket ingestion pipeline)
  app.post('/api/ring/alerts/dispatch-test', (req, res) => {
    const { cameraId, eventType } = req.body || {};
    const validType: RingEventType = VALID_RING_EVENT_TYPES.has(
      eventType as RingEventType
    )
      ? (eventType as RingEventType)
      : 'person';

    const { alert } = ingestRingCameraEvent({
      cameraId: typeof cameraId === 'string' ? cameraId : undefined,
      eventType: validType,
      source: 'ring-appstore-test',
    });

    return res.status(201).json({ ok: true, alert });
  });

  // Ring Appstore 3P OAuth 2.0 Authorization URL Builder
  app.get('/api/ring/oauth/url', (_req, res) => {
    const clientId = (process.env.RING_CLIENT_ID || '').trim();
    const baseUrl = getAppBaseUrl();
    const redirectUri = `${baseUrl}/api/ring/oauth/callback`;

    if (!clientId) {
      return res.status(400).json({
        error:
          'RING_CLIENT_ID is not configured yet. Add RING_CLIENT_ID and RING_CLIENT_SECRET in Settings > Secrets after registering S.T.E.A.R.Safe in the Ring Appstore Partner Portal.',
        redirectUri,
      });
    }

    // Prune expired state tokens (>15 min)
    const now = Date.now();
    ringOAuthStateMap.forEach((createdAt, key) => {
      if (now - createdAt > 15 * 60_000) {
        ringOAuthStateMap.delete(key);
      }
    });

    const state = crypto.randomBytes(24).toString('hex');
    ringOAuthStateMap.set(state, now);

    const authorizeEndpoint =
      (process.env.RING_OAUTH_AUTHORIZE_URL || '').trim() ||
      'https://oauth.ring.com/oauth/authorize';

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: RING_OAUTH_SCOPES.join(' '),
      state,
    });

    return res.json({
      url: `${authorizeEndpoint}?${params.toString()}`,
      redirectUri,
    });
  });

  // Ring Appstore OAuth 2.0 Popup Callback Handler (supports with or without trailing slash)
  const handleRingOAuthCallback = async (
    req: express.Request,
    res: express.Response
  ) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !ringOAuthStateMap.has(state)) {
      return res.status(400).send(`<!DOCTYPE html>
<html lang="en"><body style="font-family:system-ui;background:#0b111e;color:#f8fafc;padding:24px;">
  <p>Ring account linking could not be verified. You may close this window and retry from S.T.E.A.R.Safe.</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'RING_OAUTH_ERROR' }, '*');
    }
  </script>
</body></html>`);
    }

    ringOAuthStateMap.delete(state);

    const clientId = (process.env.RING_CLIENT_ID || '').trim();
    const clientSecret = (process.env.RING_CLIENT_SECRET || '').trim();
    const tokenEndpoint =
      (process.env.RING_OAUTH_TOKEN_URL || '').trim() ||
      'https://oauth.ring.com/oauth/token';
    const redirectUri = `${getAppBaseUrl()}/api/ring/oauth/callback`;

    if (clientId && clientSecret) {
      try {
        const tokenRes = await fetch(tokenEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
          }),
        });
        if (!tokenRes.ok) {
          return res.status(502).send(`<!DOCTYPE html>
<html lang="en"><body style="font-family:system-ui;background:#0b111e;color:#f8fafc;padding:24px;">
  <p>Ring authorization code exchange failed. Please verify your Ring Appstore OAuth credentials.</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'RING_OAUTH_ERROR' }, '*');
    }
  </script>
</body></html>`);
        }
      } catch {
        return res.status(502).send(`<!DOCTYPE html>
<html lang="en"><body style="font-family:system-ui;background:#0b111e;color:#f8fafc;padding:24px;">
  <p>Unable to reach the Ring OAuth token server. Please try again shortly.</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'RING_OAUTH_ERROR' }, '*');
    }
  </script>
</body></html>`);
      }
    }

    ringLinkedAccount = {
      label: 'Ring Account Linked (S.T.E.A.R.Safe Partner OAuth)',
      linkedAt: new Date().toISOString(),
    };

    return res.send(`<!DOCTYPE html>
<html lang="en"><body style="font-family:system-ui;background:#0b111e;color:#f8fafc;padding:24px;">
  <p>Ring account linked to S.T.E.A.R.Safe. This window will close automatically.</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'RING_OAUTH_SUCCESS' }, '*');
      window.close();
    } else {
      window.location.href = '/';
    }
  </script>
</body></html>`);
  };

  app.get(['/api/ring/oauth/callback', '/api/ring/oauth/callback/'], handleRingOAuthCallback);

  // Attach Vite middleware in development
  if (!isProd) {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: {
          server,
          path: '/vite-hmr'
        }
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  server.listen(PORT, () => {
    console.log(`T.E.A.R.S. Channel server + WebSocket live on http://localhost:${PORT}`);
  });
}

function broadcastPresence(wss: WebSocketServer) {
  const onlineCount = Math.max(1, wss.clients.size);
  const payload = JSON.stringify({
    type: 'presence',
    onlineCount
  });
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

startServer();
