import { createContext, createElement, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { AuthChangeEvent, User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

export type AppRole = 'admin' | 'vendedor' | 'caixa' | 'estoque';

export interface AuthUser {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  nome: string;
  loading: boolean;
  mfaRequired: boolean;
  setUserRole: (newRole: AppRole) => void;
  refreshUser: () => Promise<void>;
  completeMfa: () => Promise<void>;
}

type UserRoleRow = Pick<Database['public']['Tables']['user_roles']['Row'], 'role'>;

const ROLE_PRIORITY: AppRole[] = ['admin', 'vendedor', 'caixa', 'estoque'];

function pickRole(rows: UserRoleRow[] | null | undefined): AppRole {
  const roles = new Set((rows ?? []).map(row => row.role).filter(Boolean) as AppRole[]);
  return ROLE_PRIORITY.find(role => roles.has(role)) ?? 'vendedor';
}

const AuthContext = createContext<AuthUser | null>(null);

async function loadUserData(userId: string): Promise<{ role: AppRole; nome: string }> {
  try {
    const [roleRes, profileRes] = await Promise.all([
      supabase.from('user_roles').select('role').eq('user_id', userId),
      supabase.from('profiles').select('nome').eq('id', userId).maybeSingle(),
    ]);

    return {
      role: pickRole(roleRes.data),
      nome: profileRes.data?.nome ?? '',
    };
  } catch (err) {
    console.error('Falha ao carregar perfil do usuário:', err);
    return {
      role: 'vendedor',
      nome: '',
    };
  }
}

async function checkMfaRequired(): Promise<boolean> {
  try {
    const res = await supabase.auth.mfa?.getAuthenticatorAssuranceLevel?.();
    const data = res?.data;
    return Boolean(data && data.currentLevel === 'aal1' && data.nextLevel === 'aal2');
  } catch {
    return false;
  }
}

function resolveEffectiveRole(realRole: AppRole): AppRole {
  if (realRole !== 'admin') {
    try {
      localStorage.removeItem('pecafacil_active_role');
    } catch {}
    return realRole;
  }
  try {
    const savedOverride = localStorage.getItem('pecafacil_active_role') as AppRole | null;
    if (savedOverride && ROLE_PRIORITY.includes(savedOverride)) {
      return savedOverride;
    }
  } catch {}
  return realRole;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [nome, setNome] = useState('');
  const [loading, setLoading] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const requestIdRef = useRef(0);
  const loadedUserIdRef = useRef<string | null>(null);
  const loadingUserIdRef = useRef<string | null>(null);
  const realRoleRef = useRef<AppRole | null>(null);

  const setUserRole = (newRole: AppRole) => {
    // Somente admin real (validado no Postgres) pode alternar visualização local de papel
    if (realRoleRef.current !== 'admin') return;
    setRole(newRole);
    try {
      localStorage.setItem('pecafacil_active_role', newRole);
    } catch {}
  };

  const completeMfa = async () => {
    const required = await checkMfaRequired();
    setMfaRequired(required);
    const { data: { session: curSession } } = await supabase.auth.getSession();
    if (curSession) {
      setSession(curSession);
      setUser(curSession.user);
    }
  };

  const applySession = async (
    nextSession: Session | null,
    event?: AuthChangeEvent | 'MANUAL_REFRESH'
  ) => {
    if (!nextSession?.user) {
      requestIdRef.current += 1;
      loadedUserIdRef.current = null;
      loadingUserIdRef.current = null;
      realRoleRef.current = null;
      setSession(null);
      setUser(null);
      setRole(null);
      setNome('');
      setMfaRequired(false);
      setLoading(false);
      return;
    }

    const nextUserId = nextSession.user.id;
    setSession(nextSession);

    const alreadyLoadedSameUser = loadedUserIdRef.current === nextUserId;
    const alreadyLoadingSameUser = loadingUserIdRef.current === nextUserId;

    if (alreadyLoadedSameUser) {
      if (event === 'USER_UPDATED') {
        setUser(nextSession.user);
      }
      if (event !== 'USER_UPDATED' && event !== 'MANUAL_REFRESH') {
        return;
      }

      const requestId = ++requestIdRef.current;
      const [userData, needsMfa] = await Promise.all([
        loadUserData(nextUserId),
        checkMfaRequired(),
      ]);
      if (requestId !== requestIdRef.current) return;

      realRoleRef.current = userData.role;
      setRole(resolveEffectiveRole(userData.role));
      setMfaRequired(needsMfa);
      setNome(userData.nome || (nextSession.user.email ? nextSession.user.email.split('@')[0] : 'Usuário'));
      return;
    }

    if (alreadyLoadingSameUser) {
      return;
    }

    const requestId = ++requestIdRef.current;
    loadingUserIdRef.current = nextUserId;
    setUser(nextSession.user);
    setLoading(true);
    try {
      const [userData, needsMfa] = await Promise.all([
        loadUserData(nextUserId),
        checkMfaRequired(),
      ]);
      if (requestId !== requestIdRef.current) return;

      realRoleRef.current = userData.role;
      loadedUserIdRef.current = nextUserId;
      setRole(resolveEffectiveRole(userData.role));
      setMfaRequired(needsMfa);
      setNome(userData.nome || (nextSession.user.email ? nextSession.user.email.split('@')[0] : 'Usuário'));
    } finally {
      if (requestId === requestIdRef.current) {
        loadingUserIdRef.current = null;
        setLoading(false);
      }
    }
  };

  const refreshUser = async () => {
    const { data: { session: curSession } } = await supabase.auth.getSession();
    await applySession(curSession, 'MANUAL_REFRESH');
  };

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        if (!cancelled) {
          void applySession(session);
        }
      })
      .catch((err) => {
        console.error('Falha ao obter sessão:', err);
        if (!cancelled) {
          setLoading(false);
        }
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        setTimeout(() => {
          if (!cancelled) void applySession(nextSession, event);
        }, 0);
      }
    );

    return () => {
      cancelled = true;
      loadingUserIdRef.current = null;
      subscription.unsubscribe();
    };
  }, []);

  return createElement(
    AuthContext.Provider,
    { value: { user, session, role, nome, loading, mfaRequired, setUserRole, refreshUser, completeMfa } },
    children
  );
}

export function useAuth(): AuthUser {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider');
  }

  return auth;
}
