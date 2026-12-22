import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Loader2, Copy, CheckCircle2, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

interface EnrollState {
  factorId: string;
  qrCode: string;
  secret: string;
}

export default function MfaConfigCard() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrollData, setEnrollData] = useState<EnrollState | null>(null);
  const [verifyCode, setVerifyCode] = useState('');

  const loadFactors = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const verified = (data?.totp ?? []).filter((f) => f.status === 'verified');
      setFactors(verified);
    } catch (err: any) {
      toast({
        title: 'Aviso ao verificar 2FA',
        description: err?.message || 'Não foi possível consultar os fatores 2FA.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFactors();
  }, []);

  const handleStartEnroll = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Pulo do Gato ERP',
      });
      if (error) throw error;
      setEnrollData({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setVerifyCode('');
    } catch (err: any) {
      toast({
        title: 'Erro ao iniciar 2FA',
        description: err?.message || 'Verifique se o MFA TOTP está habilitado no Supabase Auth.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollData) return;
    const cleanCode = verifyCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      toast({ title: 'Digite os 6 dígitos do aplicativo autenticador', variant: 'destructive' });
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollData.factorId,
        code: cleanCode,
      });
      if (error) throw error;
      setEnrollData(null);
      setVerifyCode('');
      await loadFactors();
      toast({
        title: '2FA ativado com sucesso!',
        description: 'No próximo login será exigido o código de 6 dígitos do seu aplicativo.',
      });
    } catch (err: any) {
      toast({
        title: 'Código inválido',
        description: err?.message || 'Confira o código no app e tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelEnroll = async () => {
    if (!enrollData) return;
    try {
      await supabase.auth.mfa.unenroll({ factorId: enrollData.factorId });
    } catch {}
    setEnrollData(null);
    setVerifyCode('');
  };

  const handleUnenroll = async (factorId: string) => {
    if (!confirm('Desativar a verificação em 2 etapas (2FA) desta conta?')) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      await loadFactors();
      toast({ title: '2FA desativado.' });
    } catch (err: any) {
      toast({
        title: 'Erro ao desativar 2FA',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const isEnabled = factors.length > 0;

  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center justify-between gap-2 px-5 py-4 border-b">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-primary" />
          <h2 className="font-semibold text-sm">Autenticação em 2 Etapas (2FA)</h2>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
            isEnabled
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
              : 'border-border bg-muted text-muted-foreground',
          )}
        >
          {isEnabled ? <CheckCircle2 size={12} /> : <ShieldOff size={12} />}
          {isEnabled ? 'Ativo' : 'Desativado'}
        </span>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-xs text-muted-foreground">
          Proteja sua conta mesmo se a senha vazar. Use Google Authenticator, Microsoft Authenticator ou Authy para gerar códigos temporários de 6 dígitos.
        </p>

        {loading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 size={14} className="animate-spin" />
            Verificando status...
          </div>
        ) : enrollData ? (
          <form onSubmit={handleConfirmEnroll} className="space-y-4 max-w-md rounded-xl border bg-muted/20 p-4">
            <p className="text-xs font-semibold text-foreground">
              1. Escaneie o QR Code no aplicativo autenticador:
            </p>
            <div className="flex justify-center rounded-lg bg-white p-3 w-fit border">
              <img src={enrollData.qrCode} alt="QR Code 2FA" className="h-44 w-44" />
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground mb-1">Ou digite esta chave manualmente:</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-mono break-all">
                  {enrollData.secret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(enrollData.secret);
                    toast({ title: 'Chave copiada!' });
                  }}
                  className="p-2 rounded-lg border bg-background hover:bg-muted"
                  title="Copiar chave"
                >
                  <Copy size={14} />
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                2. Informe o código de 6 dígitos gerado
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full rounded-lg border bg-background px-3 py-2 text-center font-mono text-lg tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy || verifyCode.length !== 6}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                Confirmar e Ativar 2FA
              </button>
              <button
                type="button"
                onClick={() => void handleCancelEnroll()}
                className="rounded-lg border px-4 py-2 text-xs font-semibold hover:bg-muted"
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : isEnabled ? (
          <div className="space-y-2.5 max-w-md">
            {factors.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">{f.friendly_name || 'App Autenticador (TOTP)'}</p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Verificado e ativo</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUnenroll(f.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-40"
                >
                  <Trash2 size={13} />
                  Desativar 2FA
                </button>
              </div>
            ))}
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartEnroll()}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            Ativar 2FA (App Autenticador)
          </button>
        )}
      </div>
    </div>
  );
}
