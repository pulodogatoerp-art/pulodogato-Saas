import { useState } from 'react';
import { ShieldCheck, Loader2, LogOut } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import logoPuloDoGato from '@/assets/logo-pulo-do-gato.jpg';

interface MfaChallengeScreenProps {
  onVerified: () => Promise<void>;
}

export default function MfaChallengeScreen({ onVerified }: MfaChallengeScreenProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      toast({
        title: 'Código incompleto',
        description: 'Digite os 6 dígitos exibidos no seu aplicativo autenticador.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const { data: factorsData, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const totpFactor = factorsData?.totp?.find((f) => f.status === 'verified');
      if (!totpFactor) {
        await onVerified();
        return;
      }

      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totpFactor.id,
        code: cleanCode,
      });
      if (verifyErr) throw verifyErr;

      await onVerified();
      toast({ title: 'Verificação em 2 etapas concluída!' });
    } catch (err: any) {
      toast({
        title: 'Código inválido',
        description: err?.message || 'Confira o código de 6 dígitos e tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'hsl(var(--sidebar-background))' }}>
      <div className="w-full max-w-[400px]">
        <div className="flex justify-center mb-6">
          <img
            src={logoPuloDoGato}
            alt="PULO DO GATO"
            className="h-32 sm:h-36 w-auto object-contain rounded-2xl border border-primary/35 shadow-[0_0_30px_hsl(var(--primary)/0.2)]"
          />
        </div>

        <div className="rounded-2xl border p-8" style={{ background: 'hsl(var(--sidebar-accent))', borderColor: 'hsl(var(--sidebar-border))' }}>
          <div className="flex items-center gap-2.5 mb-2">
            <ShieldCheck size={22} style={{ color: 'hsl(var(--primary))' }} />
            <h1 className="text-xl font-bold text-white">Verificação em 2 etapas</h1>
          </div>
          <p className="text-xs mb-6 leading-relaxed" style={{ color: 'hsl(var(--sidebar-foreground))' }}>
            Abra o Google Authenticator ou Authy e informe o código de 6 dígitos para acessar o sistema.
          </p>

          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(var(--sidebar-foreground))' }}>
                Código do autenticador
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full rounded-lg px-4 py-3 text-center font-mono text-xl tracking-[0.4em] text-white placeholder:text-white/25 outline-none focus:ring-2 border"
                style={{ background: 'hsl(var(--sidebar-background))', borderColor: 'hsl(var(--sidebar-border))' }}
              />
            </div>

            <button
              type="submit"
              disabled={loading || code.replace(/\D/g, '').length !== 6}
              className="w-full py-2.5 rounded-lg text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ background: 'hsl(var(--primary))' }}
            >
              {loading && <Loader2 size={15} className="animate-spin" />}
              Confirmar código
            </button>
          </form>

          <button
            type="button"
            onClick={handleSignOut}
            className="mt-5 w-full flex items-center justify-center gap-1.5 text-xs hover:underline opacity-75 hover:opacity-100"
            style={{ color: 'hsl(var(--sidebar-foreground))' }}
          >
            <LogOut size={13} />
            Sair da conta
          </button>
        </div>
      </div>
    </div>
  );
}
