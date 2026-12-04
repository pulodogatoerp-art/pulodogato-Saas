import React from 'react';
import { X, Printer, Copy, MessageCircle, ExternalLink, CheckCircle2, Barcode } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import {
  GATEWAY_LABELS,
  type BoletoCliente,
  type ConfiguracaoFinanceira,
} from '@/services/financeiroService';

interface BoletoClienteModalProps {
  boleto: BoletoCliente;
  config: ConfiguracaoFinanceira;
  onClose: () => void;
}

const fmt = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function BoletoClienteModal({ boleto, config, onClose }: BoletoClienteModalProps) {
  const copiarTexto = async (texto: string, label: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: `${label} copiada!` });
    } catch {
      toast({ title: `Não foi possível copiar ${label}`, variant: 'destructive' });
    }
  };

  const abrirWhatsApp = () => {
    const fone = (boleto.cliente_telefone || '').replace(/\D/g, '');
    const vencFmt = boleto.data_vencimento
      ? new Date(`${boleto.data_vencimento}T12:00:00`).toLocaleDateString('pt-BR')
      : '-';
    const linhas = [
      `Olá ${boleto.cliente_nome}! Segue seu boleto de *${config.beneficiario_nome}*:`,
      ``,
      `📄 *Referência:* ${boleto.referencia}`,
      `💰 *Valor:* ${fmt(boleto.valor_bruto)}`,
      `📅 *Vencimento:* ${vencFmt}`,
      ``,
      `🔢 *Linha Digitável:*`,
      boleto.linha_digitavel,
      ...(boleto.pix_copia_cola ? ['', `⚡ *PIX Copia e Cola:*`, boleto.pix_copia_cola] : []),
      ...(boleto.boleto_url ? ['', `🔗 *Link do Boleto:* ${boleto.boleto_url}`] : []),
    ];
    const url = `https://wa.me/${fone ? `55${fone.replace(/^55/, '')}` : ''}?text=${encodeURIComponent(linhas.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const vencFmt = boleto.data_vencimento
    ? new Date(`${boleto.data_vencimento}T12:00:00`).toLocaleDateString('pt-BR')
    : '—';
  const emissaoFmt = boleto.data_emissao
    ? new Date(`${boleto.data_emissao}T12:00:00`).toLocaleDateString('pt-BR')
    : '—';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-2xl border overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header (oculto na impressão) */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b bg-muted/20 print:hidden">
          <div className="flex items-center gap-2">
            <Barcode size={18} className="text-primary" />
            <div>
              <h3 className="font-bold text-sm">Boleto de Cobrança — {boleto.referencia}</h3>
              <p className="text-[11px] text-muted-foreground">
                Gateway: {GATEWAY_LABELS[boleto.gateway]}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
            <X size={18} />
          </button>
        </div>

        {/* Corpo imprimível */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {/* Ficha resumo para o admin (oculta na impressão do cliente) */}
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">
                Resumo Financeiro (Uso Interno)
              </span>
              <span className="text-xs text-foreground">
                Cobrado: <strong>{fmt(boleto.valor_bruto)}</strong> · Taxa:{' '}
                <strong className="text-amber-600">-{fmt(boleto.taxa_valor)}</strong> · Líquido:{' '}
                <strong className="text-emerald-600">{fmt(boleto.valor_liquido)}</strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-background border">
              {boleto.status === 'pago' && <CheckCircle2 size={12} className="text-emerald-600" />}
              {boleto.status.toUpperCase()}
            </span>
          </div>

          {/* Ficha de Compensação */}
          <div className="rounded-xl border-2 border-zinc-800 bg-white text-zinc-900 p-4 space-y-3 font-sans">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-zinc-800 pb-2">
              <div>
                <p className="text-sm font-black tracking-tight uppercase">{config.beneficiario_nome}</p>
                {config.beneficiario_cnpj && (
                  <p className="text-[11px] text-zinc-600">CNPJ: {config.beneficiario_cnpj}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase text-zinc-500 font-semibold">Nosso Número</p>
                <p className="font-mono font-bold text-xs">{boleto.nosso_numero}</p>
              </div>
            </div>

            <div className="bg-zinc-100 rounded-lg p-2.5 border border-zinc-300">
              <p className="text-[10px] uppercase text-zinc-500 font-semibold mb-1">Linha Digitável</p>
              <p className="font-mono font-bold text-xs sm:text-sm break-all select-all text-zinc-900">
                {boleto.linha_digitavel}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-y border-zinc-300 py-2.5">
              <div>
                <p className="text-[10px] uppercase text-zinc-500 font-semibold">Emissão</p>
                <p className="font-semibold">{emissaoFmt}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-zinc-500 font-semibold">Nº Documento</p>
                <p className="font-mono font-semibold">{boleto.referencia}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-zinc-500 font-semibold">Vencimento</p>
                <p className="font-bold text-sm">{vencFmt}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase text-zinc-500 font-semibold">Valor do Documento</p>
                <p className="font-black text-base">{fmt(boleto.valor_bruto)}</p>
              </div>
            </div>

            <div>
              <p className="text-[10px] uppercase text-zinc-500 font-semibold">Pagador / Cliente</p>
              <p className="font-bold text-xs">{boleto.cliente_nome}</p>
              <p className="text-[11px] text-zinc-600">
                {boleto.cliente_documento ? `CPF/CNPJ: ${boleto.cliente_documento}` : 'Documento não informado'}
                {boleto.cliente_email ? ` · ${boleto.cliente_email}` : ''}
              </p>
            </div>

            <div>
              <p className="text-[10px] uppercase text-zinc-500 font-semibold">Descrição / Referente a</p>
              <p className="text-xs text-zinc-800">{boleto.descricao}</p>
            </div>

            <div className="border-t border-zinc-300 pt-2">
              <p className="text-[10px] uppercase text-zinc-500 font-semibold">Instruções do Caixa</p>
              <p className="text-[11px] text-zinc-700 leading-relaxed">
                {config.instrucoes_boleto} (Multa: {config.multa_atraso_pct}% · Juros: {config.juros_mensal_pct}% a.m.)
              </p>
            </div>

            {boleto.pix_copia_cola && (
              <div className="border-t border-dashed border-zinc-400 pt-2.5 flex items-center gap-3">
                {boleto.pix_qr_base64 && (
                  <img
                    src={`data:image/png;base64,${boleto.pix_qr_base64}`}
                    alt="QR Code PIX"
                    className="h-20 w-20 rounded border bg-white p-1 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">PIX Copia e Cola (Gateway)</p>
                  <p className="font-mono text-[10px] break-all text-zinc-700 mt-0.5">{boleto.pix_copia_cola}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t bg-muted/10 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copiarTexto(boleto.linha_digitavel, 'Linha digitável')}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
            >
              <Copy size={13} /> Copiar Linha
            </button>
            {boleto.pix_copia_cola && (
              <button
                type="button"
                onClick={() => copiarTexto(boleto.pix_copia_cola!, 'PIX Copia e Cola')}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                <Copy size={13} /> Copiar PIX
              </button>
            )}
            <button
              type="button"
              onClick={abrirWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
            >
              <MessageCircle size={13} /> Enviar WhatsApp
            </button>
            {boleto.boleto_url && (
              <a
                href={boleto.boleto_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                <ExternalLink size={13} /> Abrir Fatura
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-bold text-white"
            style={{ background: 'hsl(var(--primary))' }}
          >
            <Printer size={14} /> Imprimir / PDF
          </button>
        </div>
      </div>
    </div>
  );
}
