import { AlertOctagon, Download, FileText, Loader2, Package, Trash2, X } from 'lucide-react';
import { type NFeItem } from '@/lib/nfe-xml-parser';
import { formatarChave44, formatarCnpj } from '@/services/sefazDownloadService';

export interface GradeCustosModalProps {
  nota: any;
  itens: NFeItem[];
  onClose: () => void;
  onDownloadXml: (nota: any) => void;
}

export function GradeCustosModal({ nota, itens, onClose, onDownloadXml }: GradeCustosModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-card border rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                Grade de Custos · NF-e nº {nota.numero}
                <span className="text-xs px-2 py-0.5 rounded bg-primary/10 text-primary font-mono">
                  Série {nota.serie || '1'}
                </span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Fornecedor: <strong>{nota.emitente_nome || '—'}</strong> ({formatarCnpj(nota.emitente_cnpj)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-3 bg-muted/10 border-b grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Data Emissão</span>
            <span className="font-semibold text-foreground">
              {nota.data_emissao ? new Date(nota.data_emissao + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Valor Total NF-e</span>
            <span className="font-bold text-emerald-600 text-sm">
              {Number(nota.valor_total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Total de Itens</span>
            <span className="font-semibold text-foreground">
              {itens.length > 0 ? `${itens.length} itens` : 'Calculando...'}
            </span>
          </div>
          <div className="flex items-center justify-end gap-2">
            {nota.xml_raw && (
              <button
                type="button"
                onClick={() => onDownloadXml(nota)}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border hover:bg-muted transition-colors flex items-center gap-1.5"
              >
                <Download size={13} /> Baixar XML
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {itens.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <Package size={32} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">Os itens desta nota não puderam ser extraídos do XML.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Descrição da Peça</th>
                    <th>NCM / CFOP</th>
                    <th>Un / Qtd</th>
                    <th>Vl. Unit. NF</th>
                    <th>Frete/IPI/ST</th>
                    <th>Custo Real Unit.</th>
                    <th>Total Real</th>
                    <th>ICMS / IPI</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((it, idx) => {
                    const encargos = it.vFrete + it.vSeg + it.vOutro + it.vIPI + it.vICMSST - it.vDesc;
                    return (
                      <tr key={idx} className="hover:bg-muted/40 transition-colors">
                        <td className="font-mono text-xs font-semibold">{it.cProd}</td>
                        <td className="font-medium text-xs max-w-xs truncate" title={it.xProd}>{it.xProd}</td>
                        <td className="font-mono text-xs text-muted-foreground">{it.ncm || '—'}{it.cfop ? ` · ${it.cfop}` : ''}</td>
                        <td className="text-xs font-bold text-foreground">{it.qCom} {it.uCom || 'UN'}</td>
                        <td className="text-xs">
                          {it.vUnCom.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </td>
                        <td className="text-[11px] text-muted-foreground">
                          {encargos !== 0 ? encargos.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}
                        </td>
                        <td className="text-xs font-semibold text-emerald-600">
                          {(it.custoRealUnitario || it.vUnCom).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </td>
                        <td className="text-xs font-bold text-foreground">
                          {(it.custoRealTotal || (it.qCom * it.vUnCom)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </td>
                        <td className="text-[11px] text-muted-foreground">
                          {it.pICMS ? `${it.pICMS}%` : '—'} / {it.pIPI ? `${it.pIPI}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/20 font-bold text-xs border-t">
                    <td colSpan={3} className="text-right">TOTAIS DA NOTA:</td>
                    <td>{itens.reduce((acc, i) => acc + i.qCom, 0)} un</td>
                    <td colSpan={3}>—</td>
                    <td className="text-emerald-600 font-bold">
                      {itens.reduce((acc, i) => acc + (i.custoRealTotal || (i.qCom * i.vUnCom)), 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </td>
                    <td>—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t bg-muted/20 flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground font-mono truncate max-w-md">
            Chave: {formatarChave44(nota.chave_acesso)}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn-primary text-xs px-4 py-2 rounded-lg font-semibold"
          >
            Fechar Grade de Custos
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ConfirmLimparHistoricoModalProps {
  totalEntradas: number;
  limpando: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmLimparHistoricoModal({
  totalEntradas,
  limpando,
  onCancel,
  onConfirm,
}: ConfirmLimparHistoricoModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-card border border-red-500/30 rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 text-center">
        <div className="h-12 w-12 rounded-full bg-red-500/10 text-red-600 flex items-center justify-center mx-auto">
          <AlertOctagon size={28} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-foreground">Excluir Todas as Notas de Entrada?</h3>
          <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
            Esta ação apagará permanentemente as <strong>{totalEntradas} nota(s) de entrada importada(s)</strong> e os lotes de estoque associados. Suas NF-e emitidas, devoluções e cupons NFC-e serão mantidos.
          </p>
          <p className="text-xs font-semibold text-amber-600 mt-2">
            Use esta opção para limpar registros com valores/itens incorretos e reimportá-las limpas.
          </p>
        </div>
        <div className="flex gap-3 justify-center pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={limpando}
            className="px-4 py-2 rounded-lg border text-xs font-semibold hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={limpando}
            className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            {limpando ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Sim, Limpar Todo Histórico
          </button>
        </div>
      </div>
    </div>
  );
}
