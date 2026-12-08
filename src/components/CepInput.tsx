import React, { useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import {
  buscarEnderecoPorCep,
  formatarCep,
  limparCep,
  type EnderecoPorCep,
} from '@/services/cepService';

export interface CepInputProps {
  id?: string;
  name?: string;
  value?: string | null;
  onChange: (cepFormatado: string) => void;
  onEnderecoEncontrado: (endereco: EnderecoPorCep) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}

export default function CepInput({
  id,
  name,
  value,
  onChange,
  onEnderecoEncontrado,
  disabled = false,
  placeholder = '00000-000',
  className,
  inputClassName,
}: CepInputProps) {
  const { toast } = useToast();
  const [buscando, setBuscando] = useState(false);
  const ultimoCepConsultadoRef = useRef<string>('');

  const consultar = async (cepAlvo: string) => {
    const limpo = limparCep(cepAlvo);
    if (limpo.length !== 8 || buscando) return;

    ultimoCepConsultadoRef.current = limpo;
    setBuscando(true);
    try {
      const end = await buscarEnderecoPorCep(limpo);
      onEnderecoEncontrado(end);
    } catch (err: any) {
      toast({
        title: 'CEP não encontrado',
        description: err?.message || 'Verifique os 8 dígitos do CEP informado.',
        variant: 'destructive',
      });
    } finally {
      setBuscando(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatado = formatarCep(e.target.value);
    onChange(formatado);

    const limpo = limparCep(formatado);
    if (limpo.length === 8 && limpo !== ultimoCepConsultadoRef.current) {
      void consultar(limpo);
    } else if (limpo.length < 8) {
      ultimoCepConsultadoRef.current = '';
    }
  };

  const digits = limparCep(value);

  return (
    <div className={cn('relative flex items-center gap-1', className)}>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={9}
        value={value || ''}
        disabled={disabled}
        onChange={handleChange}
        onKeyDown={e => {
          if (e.key === 'Enter' && digits.length === 8) {
            e.preventDefault();
            void consultar(digits);
          }
        }}
        placeholder={placeholder}
        className={cn(
          'w-full rounded-lg border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary disabled:opacity-60',
          inputClassName,
        )}
      />
      <button
        type="button"
        disabled={disabled || buscando || digits.length !== 8}
        onClick={() => void consultar(digits)}
        title="Buscar endereço pelo CEP"
        aria-label="Buscar endereço pelo CEP"
        className="shrink-0 rounded-lg border bg-muted/40 hover:bg-muted px-2.5 py-2 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
      >
        {buscando ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
      </button>
    </div>
  );
}
