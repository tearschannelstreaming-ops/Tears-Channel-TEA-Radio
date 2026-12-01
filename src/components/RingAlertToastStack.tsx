import React from 'react';
import { Bell, ShieldAlert, Check, X, ArrowUpRight, Camera } from 'lucide-react';
import { RingCameraAlert } from '../types/ring';

interface RingAlertToastStackProps {
  toasts: RingCameraAlert[];
  onDismiss: (alertId: string) => void;
  onAcknowledge: (alertId: string) => void;
  onEscalate: (alertId: string) => void;
  onOpenRingHub: () => void;
}

const EVENT_LABELS: Record<RingCameraAlert['eventType'], string> = {
  ding: 'Doorbell Ring',
  person: 'Person Detected',
  motion: 'Motion Detected',
  vehicle: 'Vehicle Detected',
  package: 'Package Delivery',
  tamper: 'Camera Tamper',
};

export const RingAlertToastStack: React.FC<RingAlertToastStackProps> = ({
  toasts,
  onDismiss,
  onAcknowledge,
  onEscalate,
  onOpenRingHub,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Live Ring camera notifications"
      className="fixed bottom-4 left-4 z-50 w-[min(92vw,390px)] space-y-2.5 pointer-events-none"
    >
      {toasts.map((alert) => {
        const isCritical = alert.severity === 'critical';
        const isElevated = alert.severity === 'elevated';
        const timeStr = new Date(alert.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        return (
          <div
            key={alert.id}
            className={`pointer-events-auto rounded-xl bg-[#0b1220]/96 backdrop-blur-md border shadow-2xl p-4 space-y-2.5 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
              isCritical
                ? 'border-red-500/70'
                : isElevated
                ? 'border-amber-400/60'
                : 'border-sky-500/50'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                  {isCritical ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : alert.eventType === 'ding' ? (
                    <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  )}
                  <span
                    className={
                      isCritical
                        ? 'text-red-300 font-semibold'
                        : isElevated
                        ? 'text-amber-300 font-semibold'
                        : 'text-sky-300 font-semibold'
                    }
                  >
                    Ring · {EVENT_LABELS[alert.eventType]}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="text-slate-400">{timeStr}</span>
                </div>
                <div className="text-sm font-bold text-white leading-snug mt-1">
                  {alert.cameraName}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  {alert.summary}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDismiss(alert.id)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Acknowledge</span>
                </button>

                {!alert.escalatedToStearSafe && (
                  <button
                    type="button"
                    onClick={() => onEscalate(alert.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    Escalate
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onDismiss(alert.id);
                  onOpenRingHub();
                }}
                className="text-xs font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Ring Hub</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
