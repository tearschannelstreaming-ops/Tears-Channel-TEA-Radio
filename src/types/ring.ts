export type RingEventType =
  | 'ding'
  | 'person'
  | 'motion'
  | 'vehicle'
  | 'package'
  | 'tamper';

export type RingAlertSeverity = 'info' | 'elevated' | 'critical';

export interface RingCameraDevice {
  id: string;
  name: string;
  model: string;
  location: string;
  zone: 'Residential' | 'Commercial Land' | 'Fleet Yard';
  status: 'online' | 'battery-low' | 'offline';
  batteryPct: number | null;
  powerSource: 'Wired' | 'Battery' | 'Solar';
  alertsEnabled: boolean;
  lastEventAt: string;
}

export interface RingCameraAlert {
  id: string;
  eventId: string;
  cameraId: string;
  cameraName: string;
  location: string;
  zone: 'Residential' | 'Commercial Land' | 'Fleet Yard';
  eventType: RingEventType;
  severity: RingAlertSeverity;
  headline: string;
  summary: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
  escalatedToStearSafe: boolean;
  source: 'ring-webhook' | 'ring-appstore-test';
  snapshotUrl?: string;
}

export interface RingNotificationRules {
  enabled: boolean;
  pushToastOverlay: boolean;
  playAudioChime: boolean;
  tvTickerBroadcast: boolean;
  autoEscalateTamper: boolean;
  enabledEventTypes: Record<RingEventType, boolean>;
}

export interface RingIntegrationStatus {
  oauthConfigured: boolean;
  webhookSecretConfigured: boolean;
  accountLinked: boolean;
  linkedAccountLabel: string | null;
  linkedAt: string | null;
  appBaseUrl: string;
  oauthCallbackUrl: string;
  webhookEndpointUrl: string;
  partnerAppId: string;
  scopes: string[];
}
