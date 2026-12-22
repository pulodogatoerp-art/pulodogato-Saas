import { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { AuthProvider, useAuth } from './useAuth';

let authCallback: ((event: AuthChangeEvent, session: Session | null) => void) | null = null;
const mockGetSession = vi.fn();
const mockUnsubscribe = vi.fn();
let roleDelayMs = 0;
let mockDbRole = 'admin';
let mockAalData: { currentLevel: string; nextLevel: string } | null = null;

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      onAuthStateChange: (cb: (event: AuthChangeEvent, session: Session | null) => void) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: () =>
          Promise.resolve({ data: mockAalData, error: null }),
      },
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === 'user_roles') {
            if (roleDelayMs > 0) {
              return new Promise((resolve) =>
                setTimeout(() => resolve({ data: [{ role: mockDbRole }], error: null }), roleDelayMs)
              );
            }
            return Promise.resolve({ data: [{ role: mockDbRole }], error: null });
          }
          return {
            maybeSingle: () => Promise.resolve({ data: { nome: 'Marcelo' }, error: null }),
          };
        },
      }),
      upsert: () => Promise.resolve({ error: null }),
    }),
  },
}));

const fakeSession = {
  access_token: 'token-1',
  refresh_token: 'refresh-1',
  expires_in: 3600,
  token_type: 'bearer',
  user: {
    id: 'user-123',
    email: 'admin@pulodogato.com.br',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
  },
} as unknown as Session;

describe('AuthProvider tab switch & focus stability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authCallback = null;
    roleDelayMs = 0;
    mockDbRole = 'admin';
    mockAalData = null;
    mockGetSession.mockResolvedValue({ data: { session: fakeSession } });
  });

  it('does not get stuck loading when INITIAL_SESSION fires while getSession is still resolving user data', async () => {
    roleDelayMs = 50;
    let mountCount = 0;

    function ProtectedPage() {
      useEffect(() => {
        mountCount += 1;
      }, []);
      return <div data-testid="mounted">Pronto</div>;
    }

    function Harness() {
      const { user, loading } = useAuth();
      if (loading) return <div data-testid="loading">Carregando...</div>;
      if (!user) return <div data-testid="logged-out">Deslogado</div>;
      return <ProtectedPage />;
    }

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    // Fire INITIAL_SESSION immediately while loadUserData is still in-flight (50ms)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
      authCallback?.('INITIAL_SESSION', fakeSession);
      await new Promise((r) => setTimeout(r, 80));
    });

    await waitFor(() => {
      expect(screen.getByTestId('mounted')).toBeInTheDocument();
    });
    expect(mountCount).toBe(1);
  });

  it('keeps page mounted and preserves local state across SIGNED_IN / TOKEN_REFRESHED on same user', async () => {
    let mountCount = 0;
    const seenLoadingStates: boolean[] = [];

    function ProtectedPage() {
      const [draft, setDraft] = useState('valor-nao-salvo');
      useEffect(() => {
        mountCount += 1;
      }, []);
      return (
        <div>
          <span data-testid="draft">{draft}</span>
          <button type="button" onClick={() => setDraft('editado-pelo-usuario')}>
            Editar
          </button>
        </div>
      );
    }

    function Harness() {
      const { user, loading } = useAuth();
      seenLoadingStates.push(loading);
      if (loading) return <div data-testid="loading">Carregando...</div>;
      if (!user) return <div data-testid="logged-out">Deslogado</div>;
      return <ProtectedPage />;
    }

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('draft')).toHaveTextContent('valor-nao-salvo');
    });
    expect(mountCount).toBe(1);

    fireEvent.click(screen.getByText('Editar'));
    expect(screen.getByTestId('draft')).toHaveTextContent('editado-pelo-usuario');

    seenLoadingStates.length = 0;

    // Simulate Supabase firing SIGNED_IN & TOKEN_REFRESHED when user switches browser tabs and returns
    await act(async () => {
      authCallback?.('SIGNED_IN', fakeSession);
      await new Promise((r) => setTimeout(r, 20));
      authCallback?.('TOKEN_REFRESHED', { ...fakeSession, access_token: 'token-2' } as Session);
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(seenLoadingStates).not.toContain(true);
    expect(mountCount).toBe(1);
    expect(screen.getByTestId('draft')).toHaveTextContent('editado-pelo-usuario');

    // Explicit sign-out must still transition to logged-out state cleanly
    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
      await new Promise((r) => setTimeout(r, 20));
    });

    await waitFor(() => {
      expect(screen.getByTestId('logged-out')).toBeInTheDocument();
    });
  });

  it('blocks localStorage role escalation for non-admin users and clears tampered key', async () => {
    mockDbRole = 'vendedor';
    localStorage.setItem('pecafacil_active_role', 'admin');

    function Harness() {
      const { role, loading, setUserRole } = useAuth();
      if (loading) return <div data-testid="loading">Carregando...</div>;
      return (
        <div>
          <span data-testid="role">{role}</span>
          <button type="button" onClick={() => setUserRole('admin')}>
            Escalar
          </button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('role')).toHaveTextContent('vendedor');
    });
    expect(localStorage.getItem('pecafacil_active_role')).toBeNull();

    fireEvent.click(screen.getByText('Escalar'));
    expect(screen.getByTestId('role')).toHaveTextContent('vendedor');
  });

  it('flags mfaRequired when authenticator assurance level is aal1 -> aal2', async () => {
    mockAalData = { currentLevel: 'aal1', nextLevel: 'aal2' };

    function Harness() {
      const { mfaRequired, loading } = useAuth();
      if (loading) return <div data-testid="loading">Carregando...</div>;
      return <div data-testid="mfa">{String(mfaRequired)}</div>;
    }

    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mfa')).toHaveTextContent('true');
    });
  });
});
