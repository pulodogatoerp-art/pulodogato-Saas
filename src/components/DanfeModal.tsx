import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, X, CheckCircle, ShieldCheck, Truck } from 'lucide-react';
import { NFeVendaData, NFeResultado, formatarChave, baixarXmlNFe } from '@/services/nfeService';
import EtiquetaTransporteModal from '@/components/EtiquetaTransporteModal';
import logoGAutopecas from '@/assets/logo-g-autopecas.jpg';

interface DanfeModalProps {
  dados: NFeVendaData;
  resultado: NFeResultado;
  onClose: () => void;
}

const CRT_LABELS: Record<string, string> = {
  '1': '1 - SIMPLES NACIONAL',
  '2': '2 - SIMPLES NACIONAL - EXCESSO SUBLIMITE',
  '3': '3 - REGIME NORMAL',
  '4': '4 - SIMPLES NACIONAL - MEI',
};

const FRETE_LABELS: Record<number, string> = {
  0: '0 - Emitente (CIF)',
  1: '1 - Destinatário (FOB)',
  2: '2 - Terceiros',
  3: '3 - Próprio Remetente',
  4: '4 - Próprio Destinatário',
  9: '9 - Sem Ocorrência de Transporte',
};

// Renderiza um código de barras simulado em SVG proporcional e limpo no padrão Code 128
function BarcodeSvg({ value }: { value: string }) {
  const bars: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const d = parseInt(value[i], 10) || 1;
    bars.push((d % 3) + 1, ((d * 2) % 3) + 1, ((d + 1) % 2) + 1);
  }

  let x = 8;
  return (
    <svg viewBox="0 0 400 48" className="w-full h-10 object-contain" preserveAspectRatio="none">
      <rect width="400" height="48" fill="#fff" />
      {bars.slice(0, 108).map((width, idx) => {
        const currentX = x;
        x += width * 2.5 + (idx % 2 === 0 ? 1.4 : 2.2);
        if (currentX > 388) return null;
        return (
          <rect
            key={idx}
            x={currentX}
            y={2}
            width={width * 1.45}
            height={44}
            fill="#000"
          />
        );
      })}
    </svg>
  );
}

function TributosLinha({ label, valor }: { label: string; valor?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-0.5 leading-[1.25]">
      <span className="shrink-0">{label}</span>
      <span className="flex-1 border-b border-dotted border-gray-500 mx-0.5" />
      <span className="shrink-0 font-mono text-right">{valor || '\u00A0'}</span>
    </div>
  );
}

export default function DanfeModal({ dados, resultado, onClose }: DanfeModalProps) {
  const [modoEtiqueta, setModoEtiqueta] = useState(false);

  const fmtNum = (v: number, decimals = 2) =>
    v.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  useEffect(() => {
    if (modoEtiqueta) {
      document.body.classList.remove('printing-danfe');
      return;
    }
    document.body.classList.add('printing-danfe');
    return () => {
      document.body.classList.remove('printing-danfe');
    };
  }, [modoEtiqueta]);

  const handlePrint = () => {
    const previousTitle = document.title;
    const printTitle = dados.finalidade === 4
      ? `DANFE-Devolucao-NFe-${dados.numero}`
      : `DANFE-NFe-${dados.numero}`;
    document.title = printTitle;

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

  const handleDownloadXml = () => {
    baixarXmlNFe(resultado.chaveAcesso, resultado.xml);
  };

  const crt = String(dados.emitente.regimeTributario || '1');
  const crtLabel = CRT_LABELS[crt] || '1 - SIMPLES NACIONAL';
  const isSimples = crt === '1' || crt === '2' || crt === '4';
  const isHomologacao = dados.ambiente === 'homologacao';
  const chaveReferenciada = dados.chaveReferenciada || dados.chavesReferenciadas?.[0];

  const itensCalculados = dados.itens.map((item) => {
    const csosnOuCst = item.csosn || (dados.finalidade === 4 ? '900' : '102');
    const cstFormatado = csosnOuCst.length === 3 ? `0${csosnOuCst}` : csosnOuCst;
    const destacaIcms = !isSimples || csosnOuCst === '900';
    const aliqIcms = destacaIcms ? Number(item.icmsAliquota || 0) : 0;
    const bcIcms = aliqIcms > 0 ? Number(item.valorTotal || 0) : 0;
    const vlrIcms = Number(((bcIcms * aliqIcms) / 100).toFixed(2));

    const aliqIpi = Number(item.ipiAliquota || 0);
    const vlrIpi = Number(
      item.vIPIDevol !== undefined
        ? item.vIPIDevol
        : ((Number(item.valorTotal || 0) * aliqIpi) / 100).toFixed(2),
    );
    const bcIpi = aliqIpi > 0 || vlrIpi > 0 ? Number(item.valorTotal || 0) : 0;

    return {
      item,
      cstFormatado,
      aliqIcms,
      bcIcms,
      vlrIcms,
      aliqIpi,
      bcIpi,
      vlrIpi,
    };
  });

  const totalBaseIcms = itensCalculados.reduce((acc, it) => acc + it.bcIcms, 0);
  const totalICMS = itensCalculados.reduce((acc, it) => acc + it.vlrIcms, 0);
  const totalIPI = itensCalculados.reduce((acc, it) => acc + it.vlrIpi, 0);
  const descontoNota = Math.max(
    0,
    Number((dados.totalProdutos + dados.freteValor - dados.totalVenda).toFixed(2)),
  );

  const infoComplementarTexto =
    dados.informacoesAdicionais ||
    'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL. NAO GERA DIREITO A CREDITO FISCAL DE ICMS, ISS E IPI.';

  const razaoSocialEmitente = (dados.emitente.razaoSocial || dados.emitente.nomeFantasia || 'EMITENTE').toUpperCase();
  const labelClass = 'block text-[6.5px] uppercase text-gray-800 leading-none mb-0.5';
  const valClass = 'text-[8.5px] text-black leading-tight break-words';
  const sectionHeaderClass = 'text-[7.5px] font-bold uppercase tracking-tight text-black mt-2 mb-0.5';

  if (modoEtiqueta) {
    return (
      <EtiquetaTransporteModal
        dados={{
          numeroVenda: dados.vendaNumero,
          dataEmissao: dados.dataEmissao,
          chaveNfe: resultado.chaveAcesso,
          modelo: '55',
          numeroNfe: String(dados.numero),
          serie: dados.serie,
          protocolo: resultado.protocoloAutorizacao,
          finalidade: dados.finalidade,
          naturezaOperacao: dados.naturezaOperacao,
          valorTotal: dados.totalVenda,
          freteTransportadora: dados.freteTransportadora,
          freteValor: dados.freteValor,
          freteVolumes: dados.freteVolumes,
          freteEspecie: dados.freteEspecie,
          fretePesoBruto: dados.fretePesoBruto,
          remetente: {
            nomeFantasia: dados.emitente.nomeFantasia || dados.emitente.razaoSocial || 'Emitente',
            razaoSocial: dados.emitente.razaoSocial,
            cnpj: dados.emitente.cnpj,
            ie: dados.emitente.ie,
            endereco: dados.emitente.endereco,
            cidade: dados.emitente.cidade,
            uf: dados.emitente.uf,
            cep: dados.emitente.cep,
            telefone: dados.emitente.telefone,
          },
          destinatario: {
            nome: dados.destinatario.nome,
            cpfCnpj: dados.destinatario.cpfCnpj,
            ie: dados.destinatario.ie,
            endereco: dados.destinatario.endereco,
            bairro: dados.destinatario.bairro,
            cidade: dados.destinatario.cidade,
            uf: dados.destinatario.uf,
            cep: dados.destinatario.cep,
            telefone: dados.destinatario.telefone,
          },
          itens: dados.itens.map((it) => ({
            codigo: it.codigo,
            descricao: it.descricao,
            quantidade: it.quantidade,
          })),
        }}
        onClose={() => setModoEtiqueta(false)}
      />
    );
  }

  const content = (
    <div className="danfe-print-portal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="danfe-print-sheet relative w-full max-w-4xl bg-white text-black rounded-xl shadow-2xl overflow-hidden my-auto print:shadow-none print:w-full print:max-w-none print:rounded-none">
        {/* Header de Ações (Oculto na Impressão) */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-slate-900 text-white print:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="text-emerald-400" size={20} />
            <span className="font-semibold text-sm">DANFE — Nota Fiscal Eletrônica</span>
            {dados.finalidade === 4 && (
              <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-mono">
                DEVOLUÇÃO (finNFe 4)
              </span>
            )}
            <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-mono flex items-center gap-1">
              <CheckCircle size={12} /> {resultado.status.toUpperCase()}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {resultado.xml && (
              <button
                onClick={handleDownloadXml}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1.5"
                title="Baixar XML oficial da NF-e"
              >
                <Download size={14} />
                Baixar XML
              </button>
            )}

            <button
              type="button"
              onClick={() => setModoEtiqueta(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors flex items-center gap-1.5 shadow-sm"
              title="Gerar Etiqueta Reduzida para Caixa (Padrão Mercado Livre 100×150mm)"
            >
              <Truck size={14} />
              Etiqueta Caixa (ML)
            </button>

            <button
              onClick={handlePrint}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1.5 shadow-sm"
              title="Imprimir DANFE para Envio"
            >
              <Printer size={14} />
              Imprimir DANFE
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Corpo do DANFE no Layout Padrão SEFAZ 2026 (Folha A4) */}
        <div className="overflow-x-auto print:overflow-visible bg-white">
          <div className="relative min-w-[740px] print:min-w-0 p-4 sm:p-5 text-[8.5px] leading-tight font-sans bg-white text-black print:p-0">
          {isHomologacao && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-10"
            >
              <span className="-rotate-[28deg] text-black/15 font-black text-4xl sm:text-6xl tracking-[0.18em] uppercase whitespace-nowrap">
                SEM VALIDADE FISCAL
              </span>
            </div>
          )}

          {/* CANHOTO DESTACÁVEL */}
          <div style={{ display: 'grid', gridTemplateColumns: '84% 16%' }} className="border border-black">
            <div className="min-w-0 border-r border-black flex flex-col">
              <div className="px-1.5 py-1 border-b border-black">
                <p className="text-[7px] font-bold uppercase text-black leading-tight">
                  RECEBEMOS DE {razaoSocialEmitente} OS PRODUTOS/SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO
                </p>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '30% 70%' }} className="flex-1">
                <div className="min-w-0 border-r border-black px-1.5 py-1 min-h-[28px]">
                  <span className={labelClass}>DATA DE RECEBIMENTO</span>
                </div>
                <div className="min-w-0 px-1.5 py-1 min-h-[28px]">
                  <span className={labelClass}>IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR</span>
                </div>
              </div>
            </div>
            <div className="min-w-0 px-1.5 py-1 flex flex-col items-center justify-center text-center">
              <span className="font-bold text-[10px]">NF-e</span>
              <span className="text-[8.5px] font-semibold">Nº {dados.numero}</span>
              <span className="text-[8px]">SÉRIE {dados.serie}</span>
            </div>
          </div>

          <div className="border-t border-dashed border-black my-2" />

          {/* TOPO: Emitente | DANFE | Código de Barras & Chave */}
          <div style={{ display: 'grid', gridTemplateColumns: '42% 18% 40%' }} className="border border-black">
            {/* Emitente */}
            <div className="min-w-0 p-1.5 border-r border-black flex items-center gap-2">
              <div className="w-14 h-16 border border-gray-300 shrink-0 flex items-center justify-center overflow-hidden bg-white">
                <img
                  src={logoGAutopecas}
                  alt={dados.emitente.nomeFantasia || dados.emitente.razaoSocial || 'Logo Emitente'}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1 text-center">
                <h1 className="font-bold text-[9.5px] uppercase leading-tight">
                  {razaoSocialEmitente}
                </h1>
                <p className="text-[7.5px] mt-1 leading-snug">
                  {dados.emitente.endereco || 'Rua Principal'}
                </p>
                <p className="text-[7.5px] leading-snug">
                  {dados.emitente.cidade || 'Campo Grande'}/{dados.emitente.uf || 'MS'} – CEP {dados.emitente.cep || '79000-000'}
                </p>
                {dados.emitente.telefone && (
                  <p className="text-[7.5px] leading-snug">Fone: {dados.emitente.telefone}</p>
                )}
              </div>
            </div>

            {/* Identificação DANFE */}
            <div className="min-w-0 p-1.5 border-r border-black text-center flex flex-col justify-between">
              <div>
                <h2 className="font-bold text-[12px] tracking-wide">DANFE</h2>
                <p className="text-[6.5px] uppercase leading-tight mt-0.5">
                  DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA
                </p>
              </div>
              <div className="my-1 flex flex-col items-center">
                <span className="inline-flex items-center justify-center border border-black font-bold text-xs w-6 h-6">
                  1
                </span>
                <div className="flex justify-center gap-2 text-[6.5px] mt-0.5 leading-tight whitespace-nowrap">
                  <span>0 - ENTRADA</span>
                  <span>1 - SAÍDA</span>
                </div>
              </div>
              <div className="leading-tight">
                <p className="font-bold text-[9px]">Nº {dados.numero}</p>
                <p className="font-bold text-[7.5px]">SÉRIE {dados.serie} &nbsp; FOLHA 1/1</p>
              </div>
            </div>

            {/* Código de Barras & Chave de Acesso */}
            <div className="min-w-0 p-1.5 flex flex-col justify-between">
              <div className="bg-white">
                <BarcodeSvg value={resultado.chaveAcesso} />
              </div>
              <div className="mt-1">
                <span className={labelClass}>CHAVE DE ACESSO</span>
                <p className="font-bold text-[8.5px] text-center tracking-wide leading-tight break-all">
                  {formatarChave(resultado.chaveAcesso)}
                </p>
              </div>
              <div className="text-[7px] border-t border-black pt-1 mt-1 text-center leading-tight">
                <p>
                  Consulte a autenticidade no portal nacional da NF-e{' '}
                  <span className="font-medium">www.nfe.fazenda.gov.br/portal</span> ou no site da SEFAZ autorizadora
                </p>
              </div>
            </div>
          </div>

          {/* FAIXAS FISCAIS DO CABEÇALHO */}
          <div className="border-x border-b border-black">
            <div style={{ display: 'grid', gridTemplateColumns: '58% 42%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>NATUREZA DA OPERAÇÃO</span>
                <span className={valClass}>{dados.naturezaOperacao}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>PROTOCOLO DE AUTORIZAÇÃO DE USO</span>
                <span className={`${valClass} block text-right font-mono`}>
                  {isHomologacao
                    ? (resultado.protocoloAutorizacao && resultado.protocoloAutorizacao !== '—'
                        ? `${resultado.protocoloAutorizacao} [SEM VALIDADE]`
                        : '[SEM VALIDADE]')
                    : `${resultado.protocoloAutorizacao} - ${new Date(resultado.dataAutorizacao).toLocaleString('pt-BR')}`}
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '34% 34% 32%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>INSCRIÇÃO ESTADUAL</span>
                <span className={valClass}>{dados.emitente.ie || 'ISENTO'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>INSCRIÇÃO ESTADUAL DO SUBSTITUTO TRIBUTÁRIO</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>CNPJ / CPF</span>
                <span className={`${valClass} block text-right font-mono`}>{dados.emitente.cnpj}</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '45% 55%' }}>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>CÓDIGO DO REGIME TRIBUTÁRIO</span>
                <span className={valClass}>{crtLabel}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>TIPO DE REGIME DE APURAÇÃO DO IBS E DA CBS</span>
                <span className={valClass}>&nbsp;</span>
              </div>
            </div>

            {dados.finalidade === 4 && chaveReferenciada && (
              <div className="px-1.5 py-0.5 border-t border-black bg-amber-50 print:bg-gray-50">
                <span className="text-[7px] uppercase font-bold text-gray-800">
                  Chave da NF-e Referenciada (Devolução):{' '}
                </span>
                <span className="font-mono font-bold text-[8px]">
                  {formatarChave(chaveReferenciada)}
                </span>
              </div>
            )}
          </div>

          {/* DESTINATÁRIO / REMETENTE */}
          <div className={sectionHeaderClass}>DESTINATÁRIO / REMETENTE</div>
          <div className="border border-black">
            <div style={{ display: 'grid', gridTemplateColumns: '58% 25% 17%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>NOME / RAZÃO SOCIAL</span>
                <span className={valClass}>{dados.destinatario.nome}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>CNPJ / CPF</span>
                <span className={`${valClass} font-mono`}>{dados.destinatario.cpfCnpj || '—'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>DATA DE EMISSÃO</span>
                <span className={valClass}>{dados.dataEmissao.toLocaleDateString('pt-BR')}</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '48% 18% 17% 17%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>ENDEREÇO</span>
                <span className={valClass}>{dados.destinatario.endereco || 'Não informado'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>BAIRRO / DISTRITO</span>
                <span className={valClass}>{dados.destinatario.bairro || 'Centro'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>CEP</span>
                <span className={`${valClass} font-mono`}>{dados.destinatario.cep || '79000-000'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>DATA DE ENTRADA / SAÍDA</span>
                <span className={valClass}>&nbsp;</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '40% 18% 7% 18% 17%' }}>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>MUNICÍPIO</span>
                <span className={valClass}>{dados.destinatario.cidade || 'Campo Grande'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>FONE / FAX</span>
                <span className={valClass}>{dados.destinatario.telefone || '\u00A0'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>UF</span>
                <span className={valClass}>{dados.destinatario.uf || 'MS'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>INSCRIÇÃO ESTADUAL</span>
                <span className={valClass}>{dados.destinatario.ie || '\u00A0'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>HORA DE SAÍDA</span>
                <span className={valClass}>&nbsp;</span>
              </div>
            </div>
          </div>

          {/* TOTAL DOS PRODUTOS E TOTAL DA NOTA */}
          <div className={sectionHeaderClass}>TOTAL DOS PRODUTOS E TOTAL DA NOTA</div>
          <div className="border border-black">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>VALOR TOTAL DOS PRODUTOS</span>
                <span className={`${valClass} font-mono`}>{fmtNum(dados.totalProdutos)}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>VALOR DO FRETE</span>
                <span className={`${valClass} font-mono`}>{fmtNum(dados.freteValor)}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>VALOR DO SEGURO</span>
                <span className={`${valClass} font-mono`}>0,00</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>DESCONTO</span>
                <span className={`${valClass} font-mono`}>{fmtNum(descontoNota)}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>OUTRAS DESPESAS</span>
                <span className={`${valClass} font-mono`}>0,00</span>
              </div>
            </div>
            <div className="px-1.5 py-0.5">
              <span className={labelClass}>VALOR TOTAL DA NOTA</span>
              <span className="font-mono font-bold text-[9.5px] text-black">{fmtNum(dados.totalVenda)}</span>
            </div>
          </div>

          {/* TOTAL DO ICMS / IPI */}
          <div className={sectionHeaderClass}>TOTAL DO ICMS / IPI</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }} className="border border-black">
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
              <span className={labelClass}>BASE DE CÁLCULO DO ICMS</span>
              <span className={`${valClass} font-mono`}>{fmtNum(totalBaseIcms)}</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
              <span className={labelClass}>VALOR DO ICMS</span>
              <span className={`${valClass} font-mono`}>{fmtNum(totalICMS)}</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
              <span className={labelClass}>BASE DE CÁLCULO DO ICMS ST</span>
              <span className={`${valClass} font-mono`}>0,00</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
              <span className={labelClass}>VALOR DO ICMS ST</span>
              <span className={`${valClass} font-mono`}>0,00</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5">
              <span className={labelClass}>VALOR DO IPI</span>
              <span className={`${valClass} font-mono`}>{fmtNum(totalIPI)}</span>
            </div>
          </div>

          {/* TOTAL DO IBS / CBS / IS */}
          <div className={sectionHeaderClass}>TOTAL DO IBS / CBS / IS</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} className="border border-black">
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black min-h-[24px]">
              <span className={labelClass}>VALOR DA CBS</span>
              <span className={valClass}>&nbsp;</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black min-h-[24px]">
              <span className={labelClass}>VALOR DO IBS UF</span>
              <span className={valClass}>&nbsp;</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 border-r border-black min-h-[24px]">
              <span className={labelClass}>VALOR DO IBS MUNICÍPIO</span>
              <span className={valClass}>&nbsp;</span>
            </div>
            <div className="min-w-0 px-1.5 py-0.5 min-h-[24px]">
              <span className={labelClass}>VALOR DO IMPOSTO SELETIVO</span>
              <span className={valClass}>&nbsp;</span>
            </div>
          </div>

          {/* TRANSPORTADOR / VOLUMES TRANSPORTADOS */}
          <div className={sectionHeaderClass}>TRANSPORTADOR / VOLUMES TRANSPORTADOS</div>
          <div className="border border-black">
            <div style={{ display: 'grid', gridTemplateColumns: '34% 22% 13% 10% 6% 15%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>RAZÃO SOCIAL</span>
                <span className={valClass}>{dados.freteTransportadora || '\u00A0'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>FRETE POR CONTA</span>
                <span className={valClass}>
                  {FRETE_LABELS[dados.freteModalidade] || '9 - Sem Ocorrência de Transporte'}
                </span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>CÓDIGO ANTT</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>PLACA DO VEÍCULO</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>UF</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>CNPJ / CPF</span>
                <span className={valClass}>&nbsp;</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '48% 27% 8% 17%' }} className="border-b border-black">
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>ENDEREÇO</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>MUNICÍPIO</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>UF</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>INSCRIÇÃO ESTADUAL</span>
                <span className={valClass}>&nbsp;</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>QUANTIDADE</span>
                <span className={valClass}>
                  {dados.freteVolumes && dados.freteVolumes > 0 ? String(dados.freteVolumes) : '\u00A0'}
                </span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>ESPÉCIE</span>
                <span className={valClass}>{dados.freteEspecie || '\u00A0'}</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>MARCA</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>NUMERAÇÃO</span>
                <span className={valClass}>&nbsp;</span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5 border-r border-black">
                <span className={labelClass}>PESO BRUTO</span>
                <span className={`${valClass} font-mono`}>
                  {dados.fretePesoBruto && dados.fretePesoBruto > 0
                    ? dados.fretePesoBruto.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
                    : '\u00A0'}
                </span>
              </div>
              <div className="min-w-0 px-1.5 py-0.5">
                <span className={labelClass}>PESO LÍQUIDO</span>
                <span className={`${valClass} font-mono`}>
                  {dados.fretePesoLiquido && dados.fretePesoLiquido > 0
                    ? dados.fretePesoLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
                    : '\u00A0'}
                </span>
              </div>
            </div>
          </div>

          {/* DADOS DOS PRODUTOS / SERVIÇOS */}
          <div className={sectionHeaderClass}>DADOS DOS PRODUTOS / SERVIÇOS</div>
          <div className="border border-black overflow-x-auto print:overflow-visible">
            <table className="w-full table-fixed text-[7.5px] border-collapse">
              <thead>
                <tr className="border-b border-black text-[6.5px] uppercase font-bold text-black">
                  <th className="w-[26%] px-1 py-1 text-left border-r border-black">DESCRIÇÃO DO PRODUTO / SERVIÇO</th>
                  <th className="w-[9%] px-1 py-1 text-left border-r border-black">CST / CFOP</th>
                  <th className="w-[8%] px-1 py-1 text-right border-r border-black">QTD / UN</th>
                  <th className="w-[8%] px-1 py-1 text-right border-r border-black">VLR UNIT</th>
                  <th className="w-[8%] px-1 py-1 text-right border-r border-black">VLR TOTAL</th>
                  <th className="w-[13%] px-1 py-1 text-left border-r border-black">BASES DE CÁLCULO</th>
                  <th className="w-[15%] px-1 py-1 text-left border-r border-black">ALÍQUOTAS</th>
                  <th className="w-[13%] px-1 py-1 text-left">VALOR DOS TRIBUTOS</th>
                </tr>
              </thead>
              <tbody>
                {itensCalculados.map(
                  ({ item, cstFormatado, aliqIcms, bcIcms, vlrIcms, aliqIpi, bcIpi, vlrIpi }, idx) => {
                    const ncmLimpo = (item.ncm || '87082999').replace(/\D/g, '');
                    return (
                      <tr key={idx} className="border-b border-black last:border-b-0 align-top">
                        <td className="px-1 py-1 border-r border-black break-words">
                          <div className="leading-snug">
                            {item.codigo || `PRD-${idx + 1}`} - {item.descricao}
                          </div>
                          <div className="text-[7px] text-right font-mono mt-0.5">
                            [NCM {ncmLimpo}]
                          </div>
                        </td>
                        <td className="px-1 py-1 border-r border-black font-mono text-[7px]">
                          <TributosLinha label="CST" valor={cstFormatado} />
                          <TributosLinha label="CFOP" valor={item.cfop || '5102'} />
                        </td>
                        <td className="px-1 py-1 border-r border-black text-right font-mono">
                          <div>{fmtNum(item.quantidade, 3)}</div>
                          <div className="text-[7px]">[{item.unidade || 'UN'}]</div>
                        </td>
                        <td className="px-1 py-1 border-r border-black text-right font-mono">
                          {fmtNum(item.valorUnitario)}
                        </td>
                        <td className="px-1 py-1 border-r border-black text-right font-mono">
                          {fmtNum(item.valorTotal)}
                        </td>
                        <td className="px-1 py-1 border-r border-black text-[6.8px]">
                          <TributosLinha label="ICMS" valor={fmtNum(bcIcms)} />
                          <TributosLinha label="IBS / CBS" />
                          <TributosLinha label="IS" />
                          <TributosLinha label="IPI" valor={fmtNum(bcIpi)} />
                        </td>
                        <td className="px-1 py-1 border-r border-black text-[6.8px]">
                          <TributosLinha label="ICMS" valor={`${fmtNum(aliqIcms)}% / CBS`} />
                          <TributosLinha label="IBS UF" valor={`/ IPI ${fmtNum(aliqIpi)}%`} />
                          <TributosLinha label="IBS MUN" valor="/ IS" />
                        </td>
                        <td className="px-1 py-1 text-[6.8px]">
                          <TributosLinha label="ICMS" valor={`${fmtNum(vlrIcms)} / CBS`} />
                          <TributosLinha label="IBS UF" valor={`/ IPI ${fmtNum(vlrIpi)}`} />
                          <TributosLinha label="IBS MUN" valor="/ IS" />
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>

          {/* DADOS ADICIONAIS */}
          <div className={sectionHeaderClass}>DADOS ADICIONAIS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '65% 35%' }} className="border border-black min-h-[70px]">
            <div className="min-w-0 px-1.5 py-1 border-r border-black flex flex-col justify-between">
              <div>
                <span className={labelClass}>INFORMAÇÕES COMPLEMENTARES</span>
                <p className="text-[7.5px] uppercase leading-snug">{infoComplementarTexto}</p>
              </div>
              <p className="mt-2 text-[7px] text-gray-700 font-mono">
                {dados.finalidade === 4 ? 'Devolução ref:' : 'Venda ref:'} {dados.vendaNumero}
              </p>
            </div>
            <div className="min-w-0 px-1.5 py-1">
              <span className={labelClass}>RESERVADO AO FISCO</span>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
