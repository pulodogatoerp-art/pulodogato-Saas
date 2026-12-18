import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';

export const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;
export const LAST_ACTIVITY_STORAGE_KEY = 'pulodogato_last_activity_at';
export const LOGOUT_REASON_STORAGE_KEY = 'pulodogato_logout_reason';
const ACTIVITY_THROTTLE_MS = 15_000;
const DEFAULT_CHECK_INTERVAL_MS = 30_000;
const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'scroll',
  'touchstart',
  'pointerdown',
  'click',
] as const;

export function getStoredLastActivity(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function touchLastActivity(now = Date.now()): void {
  try {
    window.localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
  } catch {
    // Ignora falha de armazenamento (modo privado/quota)
  }
}

export function clearLastActivity(): void {
  try {
    window.localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
  } catch {
    // Ignora falha de armazenamento
  }
}

export function consumeInactivityLogoutNotice(): boolean {
  try {
    const reason = window.sessionStorage.getItem(LOGOUT_REASON_STORAGE_KEY);
    if (reason === 'inactivity') {
      window.sessionStorage.removeItem(LOGOUT_REASON_STORAGE_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface UseInactivityLogoutOptions {
  enabled: boolean;
  timeoutMs?: number;
  checkIntervalMs?: number;
  onLogout?: () => Promise<void> | void;
}

export function useInactivityLogout({
  enabled,
  timeoutMs = INACTIVITY_TIMEOUT_MS,
  checkIntervalMs = DEFAULT_CHECK_INTERVAL_MS,
  onLogout,
}: UseInactivityLogoutOptions): void {
  const lastActivityRef = useRef<number>(Date.now());
  const lastPersistedRef = useRef<number>(0);
  const loggingOutRef = useRef<boolean>(false);
  const onLogoutRef = useRef(onLogout);

  useEffect(() => {
    onLogoutRef.current = onLogout;
  }, [onLogout]);

  useEffect(() => {
    if (!enabled) {
      loggingOutRef.current = false;
      return;
    }

    const triggerLogout = async () => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      clearLastActivity();
      try {
        window.localStorage.removeItem('pecafacil_active_role');
      } catch {
        // Ignora falha de armazenamento
      }
      try {
        window.sessionStorage.setItem(LOGOUT_REASON_STORAGE_KEY, 'inactivity');
      } catch {
        // Ignora falha de armazenamento
      }
      if (onLogoutRef.current) {
        await onLogoutRef.current();
      } else {
        await supabase.auth.signOut();
      }
    };

    const checkInactivity = () => {
      if (loggingOutRef.current) return;
      const latestActivity = Math.max(lastActivityRef.current, getStoredLastActivity() ?? 0);
      if (Date.now() - latestActivity >= timeoutMs) {
        void triggerLogout();
      }
    };

    const now = Date.now();
    const stored = getStoredLastActivity();
    if (stored === null) {
      lastActivityRef.current = now;
      lastPersistedRef.current = now;
      touchLastActivity(now);
    } else if (now - stored >= timeoutMs) {
      lastActivityRef.current = stored;
      void triggerLogout();
      return;
    } else {
      lastActivityRef.current = stored;
      lastPersistedRef.current = stored;
    }

    const handleActivity = () => {
      const eventNow = Date.now();
      lastActivityRef.current = eventNow;
      if (eventNow - lastPersistedRef.current >= ACTIVITY_THROTTLE_MS) {
        lastPersistedRef.current = eventNow;
        touchLastActivity(eventNow);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, handleActivity, { passive: true });
    });
    window.addEventListener('focus', checkInactivity);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(checkInactivity, checkIntervalMs);

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, handleActivity);
      });
      window.removeEventListener('focus', checkInactivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [enabled, timeoutMs, checkIntervalMs]);
}
