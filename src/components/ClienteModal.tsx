import React, { useState, useEffect } from 'react';
import { X, Loader2, Minus, Maximize2, User, UserPlus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import CepInput from '@/components/CepInput';
import {
  montarEnderecoCompleto,
  parseEnderecoCompleto,
  type EnderecoPorCep,
} from '@/services/cepService';

export interface ClienteData {
  id?: string;
  nome: string;
  cpf_cnpj?: string;
  telefone?: string;
  email?: string;
  cep?: string;
  rua?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  endereco?: string;
  observacoes?: string;
  whatsapp?: string;
  created_at?: string;
}

export interface ClienteModalProps {
  cliente?: ClienteData;
  isOpen?: boolean;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onRestore?: () => void;
  onClose: () => void;
  onSaved: (cliente?: any) => void;
}

const DRAFT_KEY = 'mgn_draft_cliente';

const EMPTY_FORM = {
  nome: '',
  cpf_cnpj: '',
  telefone: '',
  whatsapp: '',
  email: '',
  cep: '',
  rua: '',
  numero: '',
  bairro: '',
  cidade: '',
  uf: '',
  observacoes: '',
};

function normalizarClienteParaForm(cliente: ClienteData) {
  const temSeparado = Boolean(
    cliente.cep?.trim() ||
    cliente.rua?.trim() ||
    cliente.numero?.trim() ||
    cliente.bairro?.trim() ||
    cliente.cidade?.trim() ||
    cliente.uf?.trim(),
  );
  const parsed = temSeparado ? null : parseEnderecoCompleto(cliente.endereco);

  return {
    nome: cliente.nome ?? '',
    cpf_cnpj: cliente.cpf_cnpj ?? '',
    telefone: cliente.telefone ?? '',
    whatsapp: cliente.whatsapp ?? '',
    email: cliente.email ?? '',
    cep: cliente.cep || parsed?.cep || '',
    rua: cliente.rua || parsed?.rua || '',
    numero: cliente.numero || parsed?.numero || '',
    bairro: cliente.bairro || parsed?.bairro || '',
    cidade: cliente.cidade || parsed?.cidade || '',
    uf: (cliente.uf || parsed?.uf || '').toUpperCase(),
    observacoes: cliente.observacoes ?? '',
  };
}

export default function ClienteModal({
  cliente,
  isOpen = true,
  isMinimized = false,
  onMinimize,
  onRestore,
  onClose,
  onSaved,
}: ClienteModalProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const getInitialForm = () => {
    if (cliente) {
      return normalizarClienteParaForm(cliente);
    }
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsedDraft = JSON.parse(saved);
        if (!parsedDraft.rua && parsedDraft.endereco) {
          const endParsed = parseEnderecoCompleto(parsedDraft.endereco);
          return { ...EMPTY_FORM, ...parsedDraft, ...endParsed };
        }
        return { ...EMPTY_FORM, ...parsedDraft };
      }
    } catch {
      // fallback
    }
    return { ...EMPTY_FORM };
  };

  const [form, setForm] = useState(getInitialForm);

  useEffect(() => {
    if (cliente) {
      setForm(normalizarClienteParaForm(cliente));
    }
  }, [cliente]);

  useEffect(() => {
    if (
      !cliente &&
      (form.nome || form.cpf_cnpj || form.telefone || form.email || form.cep || form.rua || form.bairro || form.cidade)
    ) {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      } catch {
        // ignore
      }
    }
  }, [form, cliente]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setForm((f: any) => ({
      ...f,
      [name]: name === 'uf' ? value.toUpperCase().slice(0, 2) : value,
    }));
  };

  const handleClose = () => {
    onClose();
  };

  const handleEnderecoCep = (end: EnderecoPorCep) => {
    setForm((f: any) => ({
      ...f,
      cep: end.cep || f.cep,
      rua: end.logradouro || f.rua,
      bairro: end.bairro || f.bairro,
      cidade: end.cidade || f.cidade,
      uf: (end.uf || f.uf || '').toUpperCase().slice(0, 2),
    }));
  };

  const handleSubmit = async () => {
    if (!form.nome.trim()) {
      toast({ title: 'Nome é obrigatório', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const enderecoCompleto = montarEnderecoCompleto({
        cep: form.cep,
        rua: form.rua,
        numero: form.numero,
        bairro: form.bairro,
        cidade: form.cidade,
        uf: form.uf,
      });

      const payload = {
        nome: form.nome.trim(),
        cpf_cnpj: form.cpf_cnpj.trim(),
        telefone: form.telefone.trim(),
        whatsapp: form.whatsapp.trim(),
        email: form.email.trim(),
        cep: form.cep.trim(),
        rua: form.rua.trim(),
        numero: form.numero.trim(),
        bairro: form.bairro.trim(),
        cidade: form.cidade.trim(),
        uf: form.uf.trim().toUpperCase(),
        endereco: enderecoCompleto,
        observacoes: form.observacoes.trim(),
      };

      let savedData: any = null;
      if (cliente?.id) {
        const { data, error } = await (supabase as any)
          .from('clientes')
          .update(payload)
          .eq('id', cliente.id)
          .select()
          .single();
        if (error) throw error;
        savedData = data;
        toast({ title: 'Cliente atualizado com sucesso!' });
      } else {
        const { data, error } = await (supabase as any)
          .from('clientes')
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        savedData = data;
        clearDraft();
        toast({ title: 'Cliente cadastrado com sucesso!' });
      }
      onSaved(savedData);
      onClose();
    } catch (err: any) {
      toast({ title: 'Erro ao salvar cliente', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const inputClass =
    'w-full rounded-lg border px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all';

  if (isMinimized) {
    return (
      <div
        onClick={onRestore}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-3 bg-card border-2 border-primary/50 shadow-2xl rounded-2xl p-3 px-4 cursor-pointer hover:border-primary transition-all animate-bounce-in max-w-sm"
        style={{ boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)' }}
      >
        <div className="p-2 rounded-xl bg-primary/10 text-primary">
          <User size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
            {cliente ? 'Editando Cliente' : 'Cadastrando Cliente (Aberto)'}
          </p>
          <p className="text-sm font-medium text-foreground truncate">
            {form.nome.trim() || 'Novo Cliente (clique para expandir)'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onRestore?.(); }}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            title="Restaurar / Abrir Janela"
          >
            <Maximize2 size={16} />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleClose(); }}
            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
            title="Fechar"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={handleClose} />
      <div className="relative bg-background rounded-2xl shadow-xl w-full max-w-lg border overflow-hidden flex flex-col max-h-[90vh] animate-fade-in">
        {/* Header com botões de Minimizar e Fechar */}
        <div className="flex items-center justify-between px-6 py-4 border-b bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <UserPlus size={18} />
            </div>
            <div>
              <h2 className="font-bold text-base text-foreground leading-tight">
                {cliente ? 'Editar Cliente' : 'Novo Cliente'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Permanece aberto mesmo se navegar entre páginas
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                title="Minimizar janela para navegar livremente pelo sistema"
              >
                <Minus size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title="Fechar"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Formulário */}
        <div className="px-6 py-5 grid grid-cols-2 gap-3.5 overflow-y-auto">
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              Nome completo <span className="text-destructive">*</span>
            </label>
            <input name="nome" type="text" value={form.nome} onChange={handleChange} className={inputClass} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              CPF / CNPJ
            </label>
            <input name="cpf_cnpj" type="text" value={form.cpf_cnpj} onChange={handleChange} className={inputClass} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              Telefone
            </label>
            <input name="telefone" type="text" value={form.telefone} onChange={handleChange} className={inputClass} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              WhatsApp
            </label>
            <input name="whatsapp" type="text" value={form.whatsapp} onChange={handleChange} className={inputClass} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              E-mail
            </label>
            <input name="email" type="email" value={form.email} onChange={handleChange} className={inputClass} />
          </div>

          {/* Bloco de endereço separado */}
          <div className="col-span-2 pt-2 border-t grid grid-cols-6 gap-3">
            <p className="col-span-6 text-[11px] font-bold uppercase tracking-wider text-primary">
              Endereço
            </p>

            <div className="col-span-4">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                CEP (Busca Automática)
              </label>
              <CepInput
                name="cep"
                value={form.cep}
                onChange={(cep) => setForm((f: any) => ({ ...f, cep }))}
                onEnderecoEncontrado={handleEnderecoCep}
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                UF
              </label>
              <input
                name="uf"
                type="text"
                maxLength={2}
                value={form.uf}
                onChange={handleChange}
                placeholder="MS"
                className={`${inputClass} uppercase text-center font-mono`}
              />
            </div>

            <div className="col-span-4">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                Rua / Logradouro
              </label>
              <input
                name="rua"
                type="text"
                value={form.rua}
                onChange={handleChange}
                placeholder="Ex: Avenida Afonso Pena"
                className={inputClass}
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                Número (Nº)
              </label>
              <input
                name="numero"
                type="text"
                value={form.numero}
                onChange={handleChange}
                placeholder="Ex: 123 / S/N"
                className={inputClass}
              />
            </div>

            <div className="col-span-3">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                Bairro
              </label>
              <input
                name="bairro"
                type="text"
                value={form.bairro}
                onChange={handleChange}
                placeholder="Ex: Centro"
                className={inputClass}
              />
            </div>

            <div className="col-span-3">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                Cidade
              </label>
              <input
                name="cidade"
                type="text"
                value={form.cidade}
                onChange={handleChange}
                placeholder="Ex: Campo Grande"
                className={inputClass}
              />
            </div>
          </div>

          <div className="col-span-2">
            <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
              Observações
            </label>
            <textarea
              name="observacoes"
              value={form.observacoes}
              onChange={handleChange}
              rows={2}
              className={`${inputClass} resize-none`}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t bg-muted/10">
          <button
            type="button"
            onClick={onMinimize || handleClose}
            className="flex-1 rounded-lg border px-4 py-2.5 text-sm font-medium hover:bg-muted transition-colors text-muted-foreground"
          >
            {onMinimize ? 'Minimizar' : 'Cancelar'}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95 disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: 'hsl(var(--primary))' }}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {cliente ? 'Salvar Alterações' : 'Cadastrar Cliente'}
          </button>
        </div>
      </div>
    </div>
  );
}
