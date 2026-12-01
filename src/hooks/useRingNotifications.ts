import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RingCameraAlert,
  RingCameraDevice,
  RingEventType,
  RingIntegrationStatus,
  RingNotificationRules,
} from '../types/ring';

const DEFAULT_RULES: RingNotificationRules = {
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

function playRingDoorbellChime(severity: RingCameraAlert['severity']): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      severity === 'critical'
        ? [880, 659.25, 880]
        : severity === 'elevated'
        ? [783.99, 659.25, 523.25]
        : [659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'critical' ? 'triangle' : 'sine';
      const at = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.09, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.36);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 850);
  } catch {
    // ignore browser autoplay restriction
  }
}

export function useRingNotifications() {
  const [alerts, setAlerts] = useState<RingCameraAlert[]>([]);
  const [cameras, setCameras] = useState<RingCameraDevice[]>([]);
  const [rules, setRules] = useState<RingNotificationRules>(DEFAULT_RULES);
  const [status, setStatus] = useState<RingIntegrationStatus | null>(null);
  const [activeToasts, setActiveToasts] = useState<RingCameraAlert[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const rulesRef = useRef<RingNotificationRules>(DEFAULT_RULES);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    rulesRef.current = rules;
  }, [rules]);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [alertsRes, configRes] = await Promise.all([
        fetch('/api/ring/alerts'),
        fetch('/api/ring/config'),
      ]);
      if (alertsRes.ok) {
        const data = await alertsRes.json();
        if (Array.isArray(data.alerts)) {
          data.alerts.forEach((a: RingCameraAlert) => seenAlertIdsRef.current.add(a.id));
          setAlerts(data.alerts);
        }
        if (Array.isArray(data.cameras)) setCameras(data.cameras);
        if (data.rules) setRules(data.rules);
      }
      if (configRes.ok) {
        const cfg = (await configRes.json()) as RingIntegrationStatus;
        setStatus(cfg);
      }
    } catch {
      // ignore transient network errors on boot
    }
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/ring/config');
      if (res.ok) {
        const cfg = (await res.json()) as RingIntegrationStatus;
        setStatus(cfg);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchSnapshot();
  }, [fetchSnapshot]);

  // Real-time WebSocket subscription (/ws) with automatic reconnect & idempotent deduplication
  useEffect(() => {
    let unmounted = false;
    let attempt = 0;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);

            if (payload.type === 'ring:init') {
              if (Array.isArray(payload.alerts)) {
                payload.alerts.forEach((a: RingCameraAlert) => seenAlertIdsRef.current.add(a.id));
                setAlerts(payload.alerts);
              }
              if (Array.isArray(payload.cameras)) setCameras(payload.cameras);
              if (payload.rules) setRules(payload.rules);
              return;
            }

            if (payload.type === 'ring:alert' && payload.alert) {
              const incoming = payload.alert as RingCameraAlert;
              if (Array.isArray(payload.cameras)) setCameras(payload.cameras);

              const isNew = !seenAlertIdsRef.current.has(incoming.id);
              seenAlertIdsRef.current.add(incoming.id);

              setAlerts((prev) => {
                if (prev.some((a) => a.id === incoming.id)) return prev;
                return [incoming, ...prev].slice(0, 60);
              });

              if (isNew && rulesRef.current.enabled) {
                if (rulesRef.current.pushToastOverlay) {
                  setActiveToasts((prev) => {
                    if (prev.some((t) => t.id === incoming.id)) return prev;
                    return [incoming, ...prev].slice(0, 3);
                  });
                }
                if (rulesRef.current.playAudioChime) {
                  playRingDoorbellChime(incoming.severity);
                }
              }
              return;
            }

            if (payload.type === 'ring:alert:updated' && payload.alert) {
              const updated = payload.alert as RingCameraAlert;
              setAlerts((prev) =>
                prev.map((a) => (a.id === updated.id ? updated : a))
              );
              setActiveToasts((prev) =>
                updated.acknowledged
                  ? prev.filter((t) => t.id !== updated.id)
                  : prev.map((t) => (t.id === updated.id ? updated : t))
              );
              return;
            }

            if (payload.type === 'ring:alerts:sync') {
              if (Array.isArray(payload.alerts)) {
                payload.alerts.forEach((a: RingCameraAlert) => seenAlertIdsRef.current.add(a.id));
                setAlerts(payload.alerts);
                const unackedIds = new Set(
                  payload.alerts
                    .filter((a: RingCameraAlert) => !a.acknowledged)
                    .map((a: RingCameraAlert) => a.id)
                );
                setActiveToasts((prev) => prev.filter((t) => unackedIds.has(t.id)));
              }
              if (Array.isArray(payload.cameras)) setCameras(payload.cameras);
              return;
            }

            if (payload.type === 'ring:rules:updated') {
              if (payload.rules) setRules(payload.rules);
              if (Array.isArray(payload.cameras)) setCameras(payload.cameras);
            }
          } catch {
            // ignore malformed websocket payloads
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!unmounted) {
            attempt += 1;
            const delay = Math.min(12000, 1200 * Math.pow(1.6, attempt));
            reconnectTimerRef.current = window.setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, []);

  const dismissToast = useCallback((alertId: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== alertId));
  }, []);

  const acknowledgeAlert = useCallback(async (alertId: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== alertId));
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
    try {
      await fetch('/api/ring/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
    } catch {
      fetchSnapshot();
    }
  }, [fetchSnapshot]);

  const acknowledgeAllAlerts = useCallback(async () => {
    setActiveToasts([]);
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
    try {
      await fetch('/api/ring/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acknowledgeAll: true }),
      });
    } catch {
      fetchSnapshot();
    }
  }, [fetchSnapshot]);

  const escalateAlert = useCallback(async (alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId ? { ...a, escalatedToStearSafe: true, severity: 'critical' } : a
      )
    );
    try {
      await fetch('/api/ring/alerts/escalate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
    } catch {
      fetchSnapshot();
    }
  }, [fetchSnapshot]);

  const updateRules = useCallback(
    async (patch: Partial<RingNotificationRules> & { toggleCameraId?: string }) => {
      try {
        const res = await fetch('/api/ring/rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.rules) setRules(data.rules);
          if (Array.isArray(data.cameras)) setCameras(data.cameras);
        }
      } catch {
        // ignore transient error
      }
    },
    []
  );

  const triggerTestAlert = useCallback(async (cameraId: string, eventType: RingEventType) => {
    const res = await fetch('/api/ring/alerts/dispatch-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cameraId, eventType }),
    });
    if (!res.ok) {
      throw new Error('Could not dispatch test Ring camera notification.');
    }
    const data = await res.json();
    return data.alert as RingCameraAlert;
  }, []);

  const unacknowledgedCount = alerts.filter((a) => !a.acknowledged).length;

  return {
    alerts,
    cameras,
    rules,
    status,
    activeToasts,
    wsConnected,
    unacknowledgedCount,
    dismissToast,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    escalateAlert,
    updateRules,
    triggerTestAlert,
    refreshConfig,
  };
}
