import { useState, useEffect, useCallback } from 'react';

const STREAM_URL_STORAGE_KEY = 'tears_sovereign_hls_stream_url';
const STREAM_URL_EVENT = 'tears:stream-url-updated';

export const SOVEREIGN_DOMAIN_URL = 'https://tearschannel.online';
export const SOVEREIGN_BUNDLE_ID = 'com.tearschannel.app';

export function getSavedStreamUrl(): string {
  try {
    return (localStorage.getItem(STREAM_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveStreamUrl(url: string): string {
  const cleaned = url.trim();
  try {
    if (cleaned) {
      localStorage.setItem(STREAM_URL_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(STREAM_URL_STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(STREAM_URL_EVENT, { detail: cleaned }));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
  return cleaned;
}

export function isValidStreamUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function useBroadcastStreamUrl() {
  const [streamUrl, setStreamUrlState] = useState<string>(() => getSavedStreamUrl());

  useEffect(() => {
    const handleCustomEvent = (event: Event) => {
      const custom = event as CustomEvent<string>;
      setStreamUrlState(typeof custom.detail === 'string' ? custom.detail : getSavedStreamUrl());
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STREAM_URL_STORAGE_KEY) {
        setStreamUrlState((event.newValue || '').trim());
      }
    };

    window.addEventListener(STREAM_URL_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(STREAM_URL_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateStreamUrl = useCallback((nextUrl: string) => {
    const saved = saveStreamUrl(nextUrl);
    setStreamUrlState(saved);
    return saved;
  }, []);

  return {
    streamUrl,
    updateStreamUrl,
    hasConfiguredStream: isValidStreamUrl(streamUrl),
  };
}
