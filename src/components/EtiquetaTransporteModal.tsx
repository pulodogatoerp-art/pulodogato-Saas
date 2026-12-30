import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Truck, Package, MapPin } from 'lucide-react';
import logoGAutopecas from '@/assets/logo-g-autopecas.jpg';
import { formatarChave } from '@/services/nfeService';
import CepInput from '@/components/CepInput';

export interface EtiquetaTransporteProps {
  dados: {
    numeroVenda: string;
    dataEmissao: Date;
    chaveNfe?: string;
    modelo?: '55' | '65';
    numeroNfe?: string;
    numeroNfce?: string;
    serie?: string;
    protocolo?: string;
    finalidade?: number;
    naturezaOperacao?: string;
    valorTotal: number;
    freteTransportadora?: string;
    freteValor?: number;
    freteVolumes?: number;
    freteEspecie?: string;
    fretePesoBruto?: number;
    remetente: {
      nomeFantasia: string;
      razaoSocial?: string;
      cnpj?: string;
      ie?: string;
      endereco?: string;
      cidade?: string;
      uf?: string;
      cep?: string;
      telefone?: string;
    };
    destinatario: {
      nome: string;
      cpfCnpj?: string;
      ie?: string;
      endereco?: string;
      bairro?: string;
      cidade?: string;
      uf?: string;
      cep?: string;
      telefone?: string;
    };
    itens: Array<{
      codigo?: string;
      descricao: string;
      quantidade: number;
    }>;
  };
  onClose: () => void;
}

function BarcodeEtiqueta({ value }: { value: string }) {
  const clean = value.replace(/[^0-9A-Za-z]/g, '') || '0000000000';
  const bars: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const d = clean.charCodeAt(i);
    bars.push((d % 3) + 1, ((d * 2) % 3) + 1);
  }
  let x = 6;
  return (
    <svg viewBox="0 0 320 42" className="w-full h-14 sm:h-16 print:h-16 object-contain" preserveAspectRatio="none">
      <rect width="320" height="42" fill="#fff" />
      {bars.slice(0, 92).map((width, idx) => {
        const cx = x;
        x += width * 2.2 + (idx % 2 === 0 ? 1.2 : 1.7);
        if (cx > 312) return null;
        return <rect key={idx} x={cx} y={2} width={width * 1.25} height={38} fill="#000" />;
      })}
    </svg>
  );
}

export default function EtiquetaTransporteModal({ dados, onClose }: EtiquetaTransporteProps) {
  const [transportadora, setTransportadora] = useState(
    dados.freteTransportadora || 'Transporte Próprio / Correios / Balcão',
  );
  const [volumes, setVolumes] = useState(() => {
    if (dados.freteVolumes && dados.freteVolumes > 0) {
      return dados.freteEspecie ? `${dados.freteVolumes} ${dados.freteEspecie}` : `${dados.freteVolumes} Vol.`;
    }
    return '1 / 1';
  });
  const [peso, setPeso] = useState(() =>
    dados.fretePesoBruto && dados.fretePesoBruto > 0
      ? `${dados.fretePesoBruto.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} kg`
      : '',
  );
  const [observacao, setObservacao] = useState('FRÁGIL - AUTOPEÇAS');
  const [exibirValor, setExibirValor] = useState(true);
  const [exibirItens, setExibirItens] = useState(true);

  const [destNome, setDestNome] = useState(dados.destinatario.nome || 'Consumidor Final');
  const [destEnd, setDestEnd] = useState(
    [dados.destinatario.endereco, dados.destinatario.bairro].filter(Boolean).join(' - '),
  );
  const [destCidadeUf, setDestCidadeUf] = useState(
    [dados.destinatario.cidade, dados.destinatario.uf].filter(Boolean).join(' - ') || 'Campo Grande - MS',
  );
  const [destCep, setDestCep] = useState(dados.destinatario.cep || '');
  const [destTel, setDestTel] = useState(dados.destinatario.telefone || '');

  const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  useEffect(() => {
    document.body.classList.add('printing-etiqueta');
    return () => {
      document.body.classList.remove('printing-etiqueta');
    };
  }, []);

  const chaveLimpa = (dados.chaveNfe || '').replace(/\D/g, '');
  const modeloDetectado: '55' | '65' =
    dados.modelo ||
    (chaveLimpa.length === 44 && chaveLimpa.slice(20, 22) === '65'
      ? '65'
      : chaveLimpa.length === 44
        ? '55'
        : dados.numeroNfce && !dados.numeroNfe
          ? '65'
          : '55');

  const isNfce = modeloDetectado === '65';
  const temDocumentoFiscal = Boolean(chaveLimpa || dados.numeroNfe || dados.numeroNfce);
  const numeroDocumento = dados.numeroNfe || dados.numeroNfce || dados.numeroVenda;
  const serieDocumento = dados.serie || '1';
  const isDevolucao = dados.finalidade === 4;

  const handlePrint = () => {
    const previousTitle = document.title;
    document.title = `Etiqueta-DANFE-${numeroDocumento}`;

    const restoreTitle = () => {
      document.title = previousTitle;
    };
    window.addEventListener('afterprint', restoreTitle, { once: true });

    try {
      window.print();
    } finally {
      restoreTitle();
    }
  };

  const tituloEtiqueta = temDocumentoFiscal
    ? 'DANFE SIMPLIFICADO - ETIQUETA'
    : 'ETIQUETA DE TRANSPORTE';

  const content = (
    <div className="etiqueta-print-portal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="relative w-full max-w-3xl bg-background rounded-2xl shadow-2xl overflow-hidden my-auto border print:border-none print:shadow-none print:rounded-none print:w-full print:max-w-none">
        {/* Header de Ações (Oculto na Impressão) */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white print:hidden">
          <div className="flex items-center gap-2">
            <Truck className="text-amber-400" size={20} />
            <div>
              <span className="font-semibold text-sm block leading-none">
                Etiqueta de Transporte · Formato A4 (Ajuste Automático)
              </span>
              <span className="text-[10px] text-slate-300 font-mono">
                {temDocumentoFiscal
                  ? `${isNfce ? 'NFC-e' : 'NF-e'} Nº ${numeroDocumento}`
                  : `Pedido ${dados.numeroVenda}`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <Printer size={14} /> Imprimir Etiqueta
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Campos Rápidos de Ajuste antes de Imprimir */}
        <div className="p-4 border-b bg-muted/30 grid grid-cols-2 gap-2.5 text-xs print:hidden">
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Transportadora / Envio</label>
            <input
              value={transportadora}
              onChange={(e) => setTransportadora(e.target.value)}
              className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">Volumes</label>
              <input
                value={volumes}
                onChange={(e) => setVolumes(e.target.value)}
                className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">Peso (kg)</label>
              <input
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                placeholder="Ex: 2,5 kg"
                className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Destinatário</label>
            <input
              value={destNome}
              onChange={(e) => setDestNome(e.target.value)}
              className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Telefone Dest.</label>
            <input
              value={destTel}
              onChange={(e) => setDestTel(e.target.value)}
              placeholder="(67) 99999-9999"
              className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="col-span-2 grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block font-semibold text-muted-foreground mb-1">Endereço de Entrega</label>
              <input
                value={destEnd}
                onChange={(e) => setDestEnd(e.target.value)}
                placeholder="Rua, Número, Bairro"
                className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">CEP</label>
              <CepInput
                name="dest_cep_etiqueta"
                value={destCep}
                onChange={setDestCep}
                inputClassName="px-2.5 py-1.5 text-xs"
                onEnderecoEncontrado={(end) => {
                  setDestCep(end.cep);
                  const endMontado = [end.logradouro, end.bairro].filter(Boolean).join(', ');
                  if (endMontado) setDestEnd(endMontado);
                  if (end.cidade || end.uf) {
                    setDestCidadeUf([end.cidade, end.uf].filter(Boolean).join(' - '));
                  }
                }}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Cidade / UF</label>
            <input
              value={destCidadeUf}
              onChange={(e) => setDestCidadeUf(e.target.value)}
              className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Observação na Etiqueta</label>
            <input
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium">
              <input
                type="checkbox"
                checked={exibirValor}
                onChange={(e) => setExibirValor(e.target.checked)}
                className="accent-amber-500"
              />
              Mostrar Valor Total na etiqueta
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium">
              <input
                type="checkbox"
                checked={exibirItens}
                onChange={(e) => setExibirItens(e.target.checked)}
                className="accent-amber-500"
              />
              Listar peças resumidas
            </label>
          </div>
        </div>

        {/* Etiqueta de Transporte (Área Impressa - Formato A4 / DANFE Simplificado) */}
        <div className="p-4 bg-slate-100/70 print:p-0 print:bg-white">
          <div
            data-print-format="A4"
            className="etiqueta-print-sheet mx-auto bg-white text-black border-2 border-black flex flex-col gap-3.5 p-5 print:p-[7mm]"
            style={{
              width: '100%',
              maxWidth: '720px',
              fontFamily: 'Arial, Helvetica, sans-serif',
              fontSize: '13px',
            }}
          >
            {/* Tarja Superior DANFE Simplificado */}
            <div className="border-b-2 border-black pb-2">
              <div className="flex items-center justify-between gap-2 bg-black text-white px-3 py-1.5">
                <span className="font-black text-sm tracking-wide uppercase">
                  {tituloEtiqueta}
                </span>
                <span className="font-mono font-bold text-xs shrink-0">
                  {isDevolucao ? 'DEVOLUÇÃO · 1-SAÍDA' : '1 - SAÍDA'}
                </span>
              </div>

              <div
                style={{ display: 'grid', gridTemplateColumns: '52% 48%' }}
                className="border-x border-b border-black text-xs"
              >
                <div className="min-w-0 px-2.5 py-1.5 border-r border-black">
                  <span className="block text-[10px] uppercase text-gray-700 font-bold">
                    {temDocumentoFiscal ? (isNfce ? 'NFC-e / Série' : 'NF-e / Série') : 'Pedido'}
                  </span>
                  <span className="font-black text-base">
                    {temDocumentoFiscal
                      ? `Nº ${String(numeroDocumento).padStart(6, '0')} · S${serieDocumento}`
                      : dados.numeroVenda}
                  </span>
                </div>
                <div className="min-w-0 px-2.5 py-1.5 text-right">
                  <span className="block text-[10px] uppercase text-gray-700 font-bold">Emissão</span>
                  <span className="font-bold text-sm">
                    {dados.dataEmissao.toLocaleDateString('pt-BR')}
                  </span>
                </div>
              </div>

              {dados.protocolo && dados.protocolo !== '—' && (
                <div className="border-x border-b border-black px-2.5 py-1 text-xs font-mono flex justify-between">
                  <span className="font-bold uppercase text-gray-700">Protocolo:</span>
                  <span className="font-bold">{dados.protocolo}</span>
                </div>
              )}
            </div>

            {/* Código de Barras & Chave de Acesso */}
            <div className="border border-black p-2.5 text-center bg-white">
              <BarcodeEtiqueta value={chaveLimpa || dados.numeroVenda} />
              {chaveLimpa ? (
                <>
                  <p className="text-[10px] font-bold uppercase text-gray-700 mt-1">
                    Chave de Acesso {isNfce ? 'NFC-e' : 'NF-e'}
                  </p>
                  <p className="text-xs font-mono font-bold tracking-wide leading-snug break-all">
                    {formatarChave(chaveLimpa)}
                  </p>
                </>
              ) : (
                <p className="text-xs font-mono font-bold mt-1">{dados.numeroVenda}</p>
              )}
            </div>

            {/* DESTINATÁRIO (Destaque Principal para Leitura do Entregador) */}
            <div className="border-2 border-black">
              <div className="bg-black text-white px-3 py-1.5 flex items-center justify-between text-xs font-black uppercase">
                <span className="flex items-center gap-1.5">
                  <MapPin size={14} /> Destinatário
                </span>
                <span className="font-mono text-sm">
                  {destCep ? `CEP ${destCep}` : 'SEM CEP'}
                </span>
              </div>
              <div className="p-3.5 space-y-1 leading-snug">
                <p className="font-black text-xl uppercase break-words">{destNome}</p>
                {(dados.destinatario.cpfCnpj || dados.destinatario.ie) && (
                  <p className="text-xs font-mono">
                    {dados.destinatario.cpfCnpj ? `CPF/CNPJ: ${dados.destinatario.cpfCnpj}` : ''}
                    {dados.destinatario.ie ? ` · IE: ${dados.destinatario.ie}` : ''}
                  </p>
                )}
                {destEnd && <p className="text-base font-bold pt-0.5">{destEnd}</p>}
                <p className="text-lg font-black uppercase">{destCidadeUf}</p>
                {destTel && <p className="text-sm font-medium">Fone: {destTel}</p>}
              </div>
            </div>

            {/* REMETENTE / EMITENTE */}
            <div
              style={{ display: 'grid', gridTemplateColumns: '64px 1fr' }}
              className="border border-black p-2.5 gap-3 items-center"
            >
              <img
                src={logoGAutopecas}
                alt={dados.remetente.nomeFantasia || 'Logo Remetente'}
                className="w-16 h-16 object-contain border border-gray-300 bg-white"
              />
              <div className="min-w-0 leading-snug text-xs">
                <span className="block text-[10px] font-bold uppercase text-gray-700">
                  Remetente / Emitente
                </span>
                <p className="font-black text-sm uppercase truncate">
                  {dados.remetente.razaoSocial || dados.remetente.nomeFantasia || 'G Autopeças & Acessórios'}
                </p>
                <p className="font-mono text-xs">
                  {dados.remetente.cnpj ? `CNPJ: ${dados.remetente.cnpj}` : ''}
                  {dados.remetente.ie ? ` · IE: ${dados.remetente.ie}` : ''}
                </p>
                {dados.remetente.endereco && (
                  <p className="truncate">{dados.remetente.endereco}</p>
                )}
                <p className="truncate">
                  {[dados.remetente.cidade, dados.remetente.uf].filter(Boolean).join('/') || 'Campo Grande/MS'}
                  {dados.remetente.cep ? ` · CEP ${dados.remetente.cep}` : ''}
                  {dados.remetente.telefone ? ` · ${dados.remetente.telefone}` : ''}
                </p>
              </div>
            </div>

            {/* TRANSPORTE / VOLUMES / VALOR */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: exibirValor ? '48% 26% 26%' : '65% 35%',
              }}
              className="border border-black text-xs"
            >
              <div className="min-w-0 px-2.5 py-2 border-r border-black">
                <span className="block text-[10px] uppercase text-gray-700 font-bold">
                  Transportadora / Envio
                </span>
                <span className="font-bold uppercase leading-snug block break-words">
                  {transportadora}
                </span>
              </div>
              <div
                className={
                  exibirValor ? 'min-w-0 px-2.5 py-2 border-r border-black' : 'min-w-0 px-2.5 py-2'
                }
              >
                <span className="block text-[10px] uppercase text-gray-700 font-bold">
                  Vol. / Peso
                </span>
                <span className="font-bold block">
                  {volumes}
                  {peso ? ` · ${peso}` : ''}
                </span>
              </div>
              {exibirValor && (
                <div className="min-w-0 px-2.5 py-2 text-right">
                  <span className="block text-[10px] uppercase text-gray-700 font-bold">
                    Valor Nota
                  </span>
                  <span className="font-black font-mono text-base">{fmt(dados.valorTotal)}</span>
                </div>
              )}
            </div>

            {/* RESUMO DOS ITENS (Opcional na caixa) */}
            {exibirItens && dados.itens.length > 0 && (
              <div className="border border-black p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase border-b border-gray-400 pb-1">
                  <span className="flex items-center gap-1.5">
                    <Package size={12} /> Conteúdo Resumido ({dados.itens.length})
                  </span>
                  {dados.naturezaOperacao && (
                    <span className="truncate max-w-[320px] text-[10px] font-normal">
                      {dados.naturezaOperacao}
                    </span>
                  )}
                </div>
                <div className="space-y-1 text-xs">
                  {dados.itens.slice(0, 7).map((it, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="truncate font-medium">
                        {it.quantidade}x {it.descricao}
                      </span>
                      {it.codigo && (
                        <span className="font-mono text-[11px] text-gray-700 shrink-0">
                          {it.codigo}
                        </span>
                      )}
                    </div>
                  ))}
                  {dados.itens.length > 7 && (
                    <p className="text-[11px] text-gray-700 italic">
                      + {dados.itens.length - 7} outro(s) item(ns) na nota
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* OBSERVAÇÃO + RODAPÉ FISCAL */}
            <div className="mt-auto space-y-1.5">
              {observacao && (
                <div className="text-center bg-black text-white text-sm font-black py-2 px-3 uppercase tracking-wider">
                  {observacao}
                </div>
              )}

              {temDocumentoFiscal && (
                <p className="text-[10px] text-center text-gray-700 leading-tight">
                  DANFE Simplificado · Consulte em www.nfe.fazenda.gov.br/portal
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
