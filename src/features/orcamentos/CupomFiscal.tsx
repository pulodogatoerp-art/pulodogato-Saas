import { useRef, useState } from 'react';
import { Loader2, Printer, Trash2 } from 'lucide-react';
import logoGAutopecas from '@/assets/logo-g-autopecas.jpg';
import { recuperarDescontoItemSalvo } from '@/lib/desconto-item';
import { fmt, fmtDate, type ItemOrcamentoDB, type OrcamentoDB } from './orcamentosQueries';

export function CupomFiscal({ orcamento, itens, empresa }: {
  orcamento: OrcamentoDB; itens: ItemOrcamentoDB[]; empresa: Record<string, string>;
}) {
  const cupomRef = useRef<HTMLDivElement>(null);
  const [showCodigo, setShowCodigo] = useState(true);
  const [showFabrica, setShowFabrica] = useState(false);
  const [showInterno, setShowInterno] = useState(false);

  const handlePrint = () => {
    const content = cupomRef.current;
    if (!content) return;
    const w = window.open('', '_blank', 'width=320,height=600');
    if (!w) return;
    w.document.title = 'Cupom';
    const style = w.document.createElement('style');
    style.textContent = `
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { font-family: 'Courier New', monospace; font-size: 11px; padding: 8px; width: 280px; }
      .center { text-align: center; }
      .bold { font-weight: bold; }
      .line { border-top: 1px dashed #333; margin: 6px 0; }
      .row { display: flex; justify-content: space-between; }
      .item-name { font-size: 10px; }
      .total-row { font-size: 13px; font-weight: bold; }
    `;
    w.document.head.replaceChildren(style);
    w.document.body.replaceChildren(w.document.importNode(content, true));
    w.focus();
    w.print();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 rounded-lg border bg-card px-3 py-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-muted-foreground uppercase tracking-wide">Exibir códigos:</span>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showCodigo} onChange={e => setShowCodigo(e.target.checked)} className="accent-primary" />
            <span>Produto</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showFabrica} onChange={e => setShowFabrica(e.target.checked)} className="accent-primary" />
            <span>Fábrica</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showInterno} onChange={e => setShowInterno(e.target.checked)} className="accent-primary" />
            <span>Interno</span>
          </label>
        </div>
        <button
          onClick={handlePrint}
          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted transition-colors"
        >
          <Printer size={14} /> Imprimir Cupom
        </button>
      </div>
      <div
        ref={cupomRef}
        className="mx-auto bg-white text-black rounded-lg border shadow-sm p-5 max-w-[320px]"
        style={{ fontFamily: "'Courier New', monospace", fontSize: '11px' }}
      >
        <div className="text-center mb-1">
          <img
            src={logoGAutopecas.startsWith('data:') || logoGAutopecas.startsWith('http') ? logoGAutopecas : `${window.location.origin}${logoGAutopecas}`}
            alt="G Autopeças & Acessórios"
            style={{ width: '110px', height: 'auto', margin: '0 auto 6px', display: 'block', borderRadius: '10px' }}
            crossOrigin="anonymous"
          />
          <p className="font-bold text-sm">{empresa.empresa_nome_fantasia || 'G Autopeças & Acessórios'}</p>
          {empresa.empresa_nome && empresa.empresa_nome !== (empresa.empresa_nome_fantasia || 'G Autopeças & Acessórios') && (
            <p className="text-[10px] font-semibold">{empresa.empresa_nome}</p>
          )}
          {empresa.empresa_cnpj && <p>CNPJ: {empresa.empresa_cnpj}</p>}
          {empresa.empresa_endereco && <p className="text-[10px]">{empresa.empresa_endereco}</p>}
          {empresa.empresa_telefone && <p>Tel: {empresa.empresa_telefone}</p>}
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        <p className="text-center font-bold">ORÇAMENTO</p>
        <div className="flex justify-between text-[10px]">
          <span>Nº {orcamento.numero}</span>
          <span>{fmtDate(orcamento.created_at)}</span>
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        <p className="font-bold text-[10px]">CLIENTE:</p>
        <p>{orcamento.cliente_nome}</p>
        {orcamento.cliente_cpf_cnpj && <p className="text-[10px]">CPF/CNPJ: {orcamento.cliente_cpf_cnpj}</p>}

        <div className="border-t border-dashed border-gray-400 my-2" />

        <div className="flex justify-between font-bold text-[10px]">
          <span>ITEM</span>
          <span>TOTAL</span>
        </div>

        <div className="border-t border-dashed border-gray-400 my-1" />

        {itens.map((item, i) => {
          const descInfo = recuperarDescontoItemSalvo(item);
          return (
            <div key={item.id} className="mb-1.5">
              <p className="text-[10px] font-bold">
                {String(i + 1).padStart(3, '0')}
                {showCodigo && item.produto_codigo ? ` ${item.produto_codigo}` : ''}
                {showFabrica && item.produto_codigo_fabrica ? ` · F:${item.produto_codigo_fabrica}` : ''}
                {showInterno && item.produto_codigo_interno ? ` · I:${item.produto_codigo_interno}` : ''}
              </p>
              <p className="text-[10px]">{item.produto_nome}{item.produto_marca ? ` (${item.produto_marca})` : ''}</p>
              <div className="flex justify-between text-[10px]">
                <span>{item.quantidade}x {fmt(item.preco_unitario)}</span>
                <span className="font-bold">{fmt(item.subtotal)}</span>
              </div>
              {descInfo.descontoReais > 0 && (
                <div className="flex justify-between text-[9px] text-gray-600">
                  <span>Desc. peça ({descInfo.descontoPct.toFixed(1)}%)</span>
                  <span>-{fmt(descInfo.descontoReais)}</span>
                </div>
              )}
            </div>
          );
        })}

        <div className="border-t border-dashed border-gray-400 my-2" />

        {(() => {
          const totalDescPecas = itens.reduce((acc, it) => acc + recuperarDescontoItemSalvo(it).descontoReais, 0);
          const subBruto = totalDescPecas > 0 ? Number(orcamento.subtotal) + totalDescPecas : Number(orcamento.subtotal);
          return (
            <>
              {totalDescPecas > 0 && (
                <>
                  <div className="flex justify-between text-[10px]">
                    <span>SUBTOTAL BRUTO</span>
                    <span>{fmt(subBruto)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>DESC. NAS PEÇAS</span>
                    <span>-{fmt(totalDescPecas)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-[10px]">
                <span>SUBTOTAL</span>
                <span>{fmt(orcamento.subtotal)}</span>
              </div>
            </>
          );
        })()}
        {orcamento.desconto > 0 && (
          <div className="flex justify-between text-[10px]">
            <span>DESCONTO</span>
            <span>-{fmt(orcamento.desconto)}</span>
          </div>
        )}
        {Number(orcamento.frete_valor) > 0 && (
          <div className="flex justify-between text-[10px]">
            <span>FRETE{orcamento.frete_transportadora ? ` (${orcamento.frete_transportadora})` : ''}</span>
            <span>{fmt(Number(orcamento.frete_valor))}</span>
          </div>
        )}

        <div className="border-t border-dashed border-gray-400 my-2" />

        <div className="flex justify-between font-bold text-sm">
          <span>TOTAL</span>
          <span>{fmt(orcamento.total)}</span>
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        <p className="text-center text-[10px]">Orçamento válido por 3 dias</p>
        <p className="text-center text-[10px]">Obrigado pela preferência!</p>
      </div>
    </div>
  );
}

export function ConfirmDelete({ onCancel, onConfirm, loading }: { onCancel: () => void; onConfirm: () => void; loading: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative bg-background rounded-2xl shadow-lg w-full max-w-sm animate-fade-in">
        <div className="px-6 py-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center">
              <Trash2 size={18} className="text-destructive" />
            </div>
            <h2 className="font-bold text-lg">Excluir orçamento?</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Esta ação removerá o orçamento e todos os seus itens. Não pode ser desfeita.
          </p>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t">
          <button onClick={onCancel} className="flex-1 rounded-lg border px-4 py-2.5 text-sm font-medium hover:bg-muted">
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white bg-destructive hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading && <Loader2 size={14} className="animate-spin" />} Excluir
          </button>
        </div>
      </div>
    </div>
  );
}
