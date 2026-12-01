import React, { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Volume2,
  Wifi,
  WifiOff,
  AlertCircle,
  Link2,
  Send,
} from 'lucide-react';
import {
  RingCameraAlert,
  RingCameraDevice,
  RingEventType,
  RingIntegrationStatus,
  RingNotificationRules,
} from '../types/ring';

interface RingAppStoreHubProps {
  alerts: RingCameraAlert[];
  cameras: RingCameraDevice[];
  rules: RingNotificationRules;
  status: RingIntegrationStatus | null;
  wsConnected: boolean;
  onAcknowledge: (alertId: string) => Promise<void>;
  onAcknowledgeAll: () => Promise<void>;
  onEscalate: (alertId: string) => Promise<void>;
  onUpdateRules: (
    patch: Partial<RingNotificationRules> & { toggleCameraId?: string }
  ) => Promise<void>;
  onTriggerTestAlert: (
    cameraId: string,
    eventType: RingEventType
  ) => Promise<RingCameraAlert>;
  onRefreshConfig: () => Promise<void>;
  onNotify?: (msg: string) => void;
}

const EVENT_LABELS: Record<RingEventType, string> = {
  ding: 'Doorbell Ring',
  person: 'Person Detected',
  motion: 'Motion',
  vehicle: 'Vehicle',
  package: 'Package',
  tamper: 'Camera Tamper',
};

const ALL_EVENT_TYPES: RingEventType[] = [
  'ding',
  'person',
  'vehicle',
  'motion',
  'package',
  'tamper',
];

const DEV_APP_ORIGIN =
  'https://ais-dev-hwog2qx7hqwpm2cxzpdrgt-401364820245.us-west2.run.app';
const SHARED_APP_ORIGIN =
  'https://ais-pre-hwog2qx7hqwpm2cxzpdrgt-401364820245.us-west2.run.app';

export const RingAppStoreHub: React.FC<RingAppStoreHubProps> = ({
  alerts,
  cameras,
  rules,
  status,
  wsConnected,
  onAcknowledge,
  onAcknowledgeAll,
  onEscalate,
  onUpdateRules,
  onTriggerTestAlert,
  onRefreshConfig,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'alerts' | 'cameras' | 'appstore'>('alerts');
  const [eventFilter, setEventFilter] = useState<'all' | 'unacknowledged' | RingEventType>('all');
  const [testCameraId, setTestCameraId] = useState<string>(
    cameras[0]?.id || 'ring-cam-front-door'
  );
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [oauthMessage, setOauthMessage] = useState<{
    kind: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (cameras.length > 0 && !cameras.some((c) => c.id === testCameraId)) {
      setTestCameraId(cameras[0].id);
    }
  }, [cameras, testCameraId]);

  // Listen for OAuth 2.0 popup postMessage completion from /api/ring/oauth/callback
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'RING_OAUTH_SUCCESS') {
        setOauthMessage({
          kind: 'success',
          text: 'Ring account linked via S.T.E.A.R.Safe Ring Appstore OAuth.',
        });
        onRefreshConfig();
        onNotify?.('Ring account connected to S.T.E.A.R.Safe.');
      } else if (event.data?.type === 'RING_OAUTH_ERROR') {
        setOauthMessage({
          kind: 'error',
          text: 'Ring OAuth authorization could not be completed. Verify your Ring Appstore Client ID and Redirect URI.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onRefreshConfig, onNotify]);

  const copyText = (text: string, key: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    onNotify?.(`Copied ${label}.`);
    window.setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleConnectRingOAuth = async () => {
    setOauthMessage(null);
    try {
      const res = await fetch('/api/ring/oauth/url');
      const data = await res.json();
      if (!res.ok || !data.url) {
        setOauthMessage({
          kind: 'error',
          text:
            data?.error ||
            'Configure RING_CLIENT_ID and RING_CLIENT_SECRET in Settings > Secrets to launch Ring OAuth.',
        });
        setActiveTab('appstore');
        return;
      }

      const popup = window.open(
        data.url,
        'stearsafe_ring_oauth',
        'width=600,height=720'
      );
      if (!popup) {
        setOauthMessage({
          kind: 'error',
          text: 'Popup was blocked by your browser. Allow popups for this site and click Connect Ring Account again.',
        });
      } else {
        setOauthMessage({
          kind: 'info',
          text: 'Complete Ring sign-in in the popup window to link your Ring cameras to S.T.E.A.R.Safe.',
        });
      }
    } catch {
      setOauthMessage({
        kind: 'error',
        text: 'Unable to contact S.T.E.A.R.Safe OAuth service.',
      });
    }
  };

  const handleSendTest = async (eventType: RingEventType) => {
    setIsSendingTest(true);
    try {
      const alert = await onTriggerTestAlert(testCameraId, eventType);
      onNotify?.(`Live Ring alert pushed: ${alert.headline} (${alert.cameraName}).`);
    } catch (err: any) {
      onNotify?.(err?.message || 'Failed to send test Ring camera alert.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const ringManifestJson = JSON.stringify(
    {
      partnerAppName: 'S.T.E.A.R.Safe — Life & Asset Shield',
      partnerAppId: status?.partnerAppId || 'stearsafe.ring.appstore.v1',
      publisher: 'S.T.E.A.R.Safe Technologies Inc.',
      founder: 'Jeanell Land',
      website: 'https://stearsafe.com',
      broadcastCompanion: 'https://tearschannel.online',
      supportEmail: 'support@tearschannel.online',
      category: 'Home, Commercial Property & Personal Safety',
      accountLinking: {
        protocol: 'OAuth 2.0 Authorization Code',
        redirectUris: [
          `${DEV_APP_ORIGIN}/api/ring/oauth/callback`,
          `${SHARED_APP_ORIGIN}/api/ring/oauth/callback`,
        ],
        scopes: status?.scopes || ['cameras:read', 'events:notifications', 'devices:status'],
      },
      eventWebhooks: {
        endpoints: [
          `${DEV_APP_ORIGIN}/api/ring/webhook`,
          `${SHARED_APP_ORIGIN}/api/ring/webhook`,
        ],
        signingAlgorithm: 'HMAC-SHA256',
        signatureHeaders: ['X-Ring-Signature', 'X-Hub-Signature-256'],
        subscribedEvents: ALL_EVENT_TYPES,
      },
      features: [
        'Real-time Ring Doorbell, Person, Vehicle, Package & Tamper notifications',
        'S.T.E.A.R.Safe critical tamper auto-escalation & incident logging',
        'Residential, Commercial Land (All Your Needs Reality LLC) & Fleet Yard camera zoning',
        'Optional T.E.A.R.S. Channel broadcast & Roku companion alert ticker',
      ],
    },
    null,
    2
  );

  const handleDownloadManifest = () => {
    const blob = new Blob([ringManifestJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'stearsafe-ring-appstore-manifest.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.('Downloaded stearsafe-ring-appstore-manifest.json for Ring Appstore submission.');
  };

  const filteredAlerts = alerts.filter((alert) => {
    if (eventFilter === 'all') return true;
    if (eventFilter === 'unacknowledged') return !alert.acknowledged;
    return alert.eventType === eventFilter;
  });

  const unackedCount = alerts.filter((a) => !a.acknowledged).length;
  const escalatedCount = alerts.filter((a) => a.escalatedToStearSafe).length;
  const activeCamerasCount = cameras.filter((c) => c.alertsEnabled).length;

  return (
    <div className="space-y-6">
      {/* Header Surface */}
      <div className="p-6 rounded-2xl bg-[#0c1322] border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-mono text-sky-400">
            <Shield className="w-4 h-4 shrink-0" />
            <span>S.T.E.A.R.Safe × Ring Appstore · Real-Time Camera Notifications</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
            Ring Camera Alerts &amp; Appstore Integration
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Receive live Ring doorbell, person, vehicle, package, and tamper webhooks across your residential, commercial land, and fleet cameras, with Ring Appstore OAuth account linking built in.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
            <span className={wsConnected ? 'text-emerald-400 flex items-center gap-1' : 'text-amber-400 flex items-center gap-1'}>
              {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{wsConnected ? 'Live Stream Connected' : 'Reconnecting'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeCamerasCount}/{cameras.length} Cameras Armed</span>
            <span aria-hidden="true">·</span>
            <span>{unackedCount} Unacknowledged</span>
            <span aria-hidden="true">·</span>
            <span>{escalatedCount} Escalated</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleConnectRingOAuth}
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>
              {status?.accountLinked ? 'Ring Account Linked' : 'Connect Ring Account'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadManifest}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Ring Appstore Manifest</span>
          </button>
        </div>
      </div>

      {oauthMessage && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            oauthMessage.kind === 'error'
              ? 'bg-red-950/50 border-red-500/40 text-red-200'
              : oauthMessage.kind === 'success'
              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              : 'bg-sky-950/50 border-sky-500/40 text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {oauthMessage.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{oauthMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setOauthMessage(null)}
            className="font-semibold hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Segmented Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
          {[
            { id: 'alerts', label: `Live Alerts (${alerts.length})` },
            { id: 'cameras', label: `Cameras & Rules (${cameras.length})` },
            { id: 'appstore', label: 'Ring Appstore Partner Setup' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'alerts' && unackedCount > 0 && (
          <button
            type="button"
            onClick={() => onAcknowledgeAll()}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Acknowledge All ({unackedCount})</span>
          </button>
        )}
      </div>

      {/* TAB 1: LIVE RING CAMERA ALERTS FEED */}
      {activeTab === 'alerts' && (
        <div className="space-y-5">
          {/* End-to-End Server Webhook Test Dispatcher */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Live Ring Webhook Push Tester</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Send a real server-side Ring camera event through WebSocket broadcast to verify live notifications, chimes, and escalation rules.
                </p>
              </div>

              <select
                value={testCameraId}
                onChange={(e) => setTestCameraId(e.target.value)}
                aria-label="Select Ring camera for webhook test"
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.name} ({cam.zone})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { type: 'ding', label: 'Trigger Doorbell Ring' },
                  { type: 'person', label: 'Trigger Person Alert' },
                  { type: 'vehicle', label: 'Trigger Vehicle Alert' },
                  { type: 'package', label: 'Trigger Package Alert' },
                  { type: 'tamper', label: 'Trigger Tamper Alert' },
                ] as Array<{ type: RingEventType; label: string }>
              ).map((item) => (
                <button
                  key={item.type}
                  type="button"
                  disabled={isSendingTest}
                  onClick={() => handleSendTest(item.type)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    item.type === 'tamper'
                      ? 'bg-red-950/70 hover:bg-red-900/80 border border-red-500/40 text-red-200'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Filter Strip + Alert Ledger */}
          <div className="rounded-2xl bg-[#0c1322] border border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                {[
                  { id: 'all', label: 'All Events' },
                  { id: 'unacknowledged', label: `Unacknowledged (${unackedCount})` },
                  { id: 'ding', label: 'Doorbell' },
                  { id: 'person', label: 'Person' },
                  { id: 'vehicle', label: 'Vehicle' },
                  { id: 'tamper', label: 'Tamper' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEventFilter(f.id as typeof eventFilter)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      eventFilter === f.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                Showing {filteredAlerts.length} of {alerts.length}
              </span>
            </div>

            {filteredAlerts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Bell className="w-7 h-7 text-slate-600 mx-auto" />
                <div className="text-sm font-semibold text-white">No Ring notifications match this filter</div>
                <p className="text-xs text-slate-400">
                  Incoming webhooks from Ring cameras or test dispatches will appear here in real time.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {filteredAlerts.map((alert) => {
                  const isCritical = alert.severity === 'critical';
                  const isElevated = alert.severity === 'elevated';
                  const timeStr = new Date(alert.timestamp).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  return (
                    <div
                      key={alert.id}
                      className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                        alert.acknowledged ? 'bg-transparent' : 'bg-slate-900/50'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                          <span
                            className={
                              isCritical
                                ? 'text-red-400 font-semibold'
                                : isElevated
                                ? 'text-amber-300 font-semibold'
                                : 'text-sky-300 font-semibold'
                            }
                          >
                            {EVENT_LABELS[alert.eventType]}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-slate-300">{alert.cameraName}</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-slate-400">{alert.zone}</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-slate-400">{timeStr}</span>
                        </div>

                        <div className="text-sm font-bold text-white">{alert.headline}</div>
                        <div className="text-xs text-slate-400 leading-relaxed">
                          {alert.summary}
                        </div>

                        <div className="pt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="text-slate-500">{alert.location}</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className={alert.acknowledged ? 'text-emerald-400' : 'text-amber-300'}>
                            {alert.acknowledged ? 'Acknowledged' : 'Awaiting Review'}
                          </span>
                          {alert.escalatedToStearSafe && (
                            <>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-red-400 font-semibold">
                                Escalated to S.T.E.A.R.Safe Dispatch
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!alert.acknowledged && (
                          <button
                            type="button"
                            onClick={() => onAcknowledge(alert.id)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Acknowledge</span>
                          </button>
                        )}
                        {!alert.escalatedToStearSafe && (
                          <button
                            type="button"
                            onClick={() => onEscalate(alert.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Escalate</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CAMERAS & NOTIFICATION ROUTING RULES */}
      {activeTab === 'cameras' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Camera Roster */}
          <div className="lg:col-span-7 rounded-2xl bg-[#0c1322] border border-slate-800 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Monitored Ring Camera Fleet</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Enable or pause S.T.E.A.R.Safe alert ingestion per Ring device across home, commercial land, and fleet locations.
              </p>
            </div>

            <div className="divide-y divide-slate-800">
              {cameras.map((cam) => (
                <div
                  key={cam.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-bold text-white">{cam.name}</div>
                    <div className="text-xs text-slate-400">{cam.location}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="text-emerald-400">Online</span>
                      <span aria-hidden="true">·</span>
                      <span>{cam.model}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {cam.powerSource}
                        {cam.batteryPct !== null ? ` (${cam.batteryPct}%)` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{cam.zone}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUpdateRules({ toggleCameraId: cam.id })}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      cam.alertsEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    {cam.alertsEnabled ? 'Alerts Armed' : 'Alerts Paused'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Routing Rules */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0c1322] border border-slate-800 p-5 space-y-5">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Notification Delivery &amp; Escalation Rules</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Server-synced routing rules applied across all connected devices.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  key: 'enabled' as const,
                  label: 'Master Ring Notification Ingestion',
                  desc: 'Receive live WebSocket alerts from linked Ring cameras.',
                },
                {
                  key: 'pushToastOverlay' as const,
                  label: 'In-App Live Alert Popups',
                  desc: 'Show incoming Ring camera alerts while using T.E.A.R.S. Channel or CMS.',
                },
                {
                  key: 'playAudioChime' as const,
                  label: 'Doorbell & Alert Chime Audio',
                  desc: 'Play crisp broadcast chime when a doorbell or person alert arrives.',
                },
                {
                  key: 'autoEscalateTamper' as const,
                  label: 'Auto-Escalate Tamper Events',
                  desc: 'Automatically flag camera tamper webhooks as critical S.T.E.A.R.Safe dispatches.',
                },
                {
                  key: 'tvTickerBroadcast' as const,
                  label: 'Roku & Live Player Security Banner',
                  desc: 'Allow private owner alert strip on authenticated studio viewports.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-400 leading-relaxed">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={rules[item.key]}
                    onChange={(e) => onUpdateRules({ [item.key]: e.target.checked })}
                    className="mt-1 accent-amber-400 w-4 h-4 shrink-0"
                  />
                </label>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Subscribed Ring Event Types</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_EVENT_TYPES.map((evt) => (
                  <label
                    key={evt}
                    className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={rules.enabledEventTypes[evt]}
                      onChange={(e) =>
                        onUpdateRules({
                          enabledEventTypes: {
                            ...rules.enabledEventTypes,
                            [evt]: e.target.checked,
                          },
                        })
                      }
                      className="accent-amber-400"
                    />
                    <span>{EVENT_LABELS[evt]}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RING APPSTORE PARTNER SUBMISSION & OAUTH SETUP */}
      {activeTab === 'appstore' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            {/* Credentials & Security Status */}
            <div className="p-5 rounded-2xl bg-[#0c1322] border border-slate-800 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Ring Appstore OAuth &amp; Webhook Readiness
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure these exact URLs when submitting S.T.E.A.R.Safe to the Ring Appstore Partner Portal. Secrets are stored strictly on the server via Settings &gt; Secrets.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">OAuth Credentials</div>
                  <div className={`font-semibold ${status?.oauthConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {status?.oauthConfigured ? 'Configured on Server' : 'Add RING_CLIENT_ID & SECRET'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">Webhook HMAC Verification</div>
                  <div className={`font-semibold ${status?.webhookSecretConfigured ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {status?.webhookSecretConfigured ? 'HMAC-SHA256 Enforced' : 'Add RING_WEBHOOK_SECRET'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-slate-400">Partner App Status</div>
                  <div className={`font-semibold ${status?.accountLinked ? 'text-emerald-400' : 'text-sky-300'}`}>
                    {status?.accountLinked ? 'Account Linked' : 'Ready for Ring Review'}
                  </div>
                </div>
              </div>

              {/* Exact Copyable Endpoints */}
              <div className="space-y-3 pt-2">
                {[
                  {
                    key: 'oauth-dev',
                    label: 'OAuth 2.0 Redirect URI (Development)',
                    value: `${DEV_APP_ORIGIN}/api/ring/oauth/callback`,
                  },
                  {
                    key: 'oauth-prod',
                    label: 'OAuth 2.0 Redirect URI (Shared / Production)',
                    value: `${SHARED_APP_ORIGIN}/api/ring/oauth/callback`,
                  },
                  {
                    key: 'webhook-dev',
                    label: 'Ring Camera Webhook Endpoint (Development)',
                    value: `${DEV_APP_ORIGIN}/api/ring/webhook`,
                  },
                  {
                    key: 'webhook-prod',
                    label: 'Ring Camera Webhook Endpoint (Shared / Production)',
                    value: `${SHARED_APP_ORIGIN}/api/ring/webhook`,
                  },
                ].map((endpoint) => (
                  <div
                    key={endpoint.key}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400">{endpoint.label}</div>
                      <div className="text-xs font-mono text-slate-100 truncate mt-0.5">
                        {endpoint.value}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(endpoint.value, endpoint.key, endpoint.label)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {copiedKey === endpoint.key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-300" />
                      )}
                      <span>{copiedKey === endpoint.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Submission Manifest Preview */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0c1322] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">Ring Appstore Submission Spec</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pre-configured for S.T.E.A.R.Safe Technologies Inc.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadManifest}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>

            <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-80 leading-relaxed">
              {ringManifestJson}
            </pre>

            <a
              href="https://developer.ring.com"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>Open Ring Developer Portal</span>
              <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
