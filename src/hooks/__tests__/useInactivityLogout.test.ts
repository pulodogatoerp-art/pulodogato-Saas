import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INACTIVITY_TIMEOUT_MS,
  LAST_ACTIVITY_STORAGE_KEY,
  LOGOUT_REASON_STORAGE_KEY,
  consumeInactivityLogoutNotice,
  touchLastActivity,
  useInactivityLogout,
} from '../useInactivityLogout';

describe('useInactivityLogout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('não desloga quando enabled é false', async () => {
    const onLogout = vi.fn();
    renderHook(() => useInactivityLogout({ enabled: false, onLogout }));

    await act(async () => {
      vi.advanceTimersByTime(INACTIVITY_TIMEOUT_MS * 2);
    });

    expect(onLogout).not.toHaveBeenCalled();
  });

  it('desloga após 60 minutos sem atividade, limpa localStorage e grava aviso', async () => {
    const onLogout = vi.fn();
    renderHook(() => useInactivityLogout({ enabled: true, onLogout }));

    await act(async () => {
      vi.advanceTimersByTime(INACTIVITY_TIMEOUT_MS - 30_000);
    });
    expect(onLogout).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(LOGOUT_REASON_STORAGE_KEY)).toBe('inactivity');
    expect(consumeInactivityLogoutNotice()).toBe(true);
    expect(consumeInactivityLogoutNotice()).toBe(false);
  });

  it('reinicia o contador quando há atividade do usuário', async () => {
    const onLogout = vi.fn();
    renderHook(() => useInactivityLogout({ enabled: true, onLogout }));

    await act(async () => {
      vi.advanceTimersByTime(45 * 60 * 1000);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });

    await act(async () => {
      vi.advanceTimersByTime(20 * 60 * 1000);
    });
    expect(onLogout).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(40 * 60 * 1000);
    });
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('respeita atividade recente registrada em outra aba via localStorage', async () => {
    const onLogout = vi.fn();
    renderHook(() => useInactivityLogout({ enabled: true, onLogout }));

    await act(async () => {
      vi.advanceTimersByTime(50 * 60 * 1000);
      touchLastActivity(Date.now());
      vi.advanceTimersByTime(15 * 60 * 1000);
    });

    expect(onLogout).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(45 * 60 * 1000);
    });

    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('desloga imediatamente se a última atividade salva já passou de 60 minutos', async () => {
    const onLogout = vi.fn();
    touchLastActivity(Date.now() - INACTIVITY_TIMEOUT_MS - 1_000);

    await act(async () => {
      renderHook(() => useInactivityLogout({ enabled: true, onLogout }));
    });

    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(LOGOUT_REASON_STORAGE_KEY)).toBe('inactivity');
  });

  it('desloga ao voltar a aba para visível após mais de 60 minutos inativo', async () => {
    const onLogout = vi.fn();
    renderHook(() => useInactivityLogout({ enabled: true, onLogout }));

    await act(async () => {
      vi.setSystemTime(Date.now() + INACTIVITY_TIMEOUT_MS + 5_000);
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
