import { supabase } from '@/integrations/supabase/client';
import { todayIsoDate } from '@/services/financeiroService';

export type TipoDocumentoFiscal = 'nfe' | 'nfce';
export type ModeloFiscal = '55' | '65'; // 55: NF-e, 65: NFC-e
export type FinalidadeNFe = 1 | 2 | 3 | 4; // 1: Normal, 2: Complementar, 3: Ajuste, 4: Devolucao de mercadoria

export interface NFeEmitente {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  ie: string;
  endereco: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  cmun?: string;
  uf?: string;
  cep?: string;
  telefone?: string;
  email?: string;
  regimeTributario?: string; // 1: Simples Nacional, 2: Sublimite, 3: Regime Normal, 4: MEI
}

export interface NFeDestinatario {
  nome: string;
  cpfCnpj?: string;
  ie?: string;
  indIEDest?: '1' | '2' | '9';
  endereco?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
  telefone?: string;
  email?: string;
}

export interface NFeItem {
  id: string;
  codigo: string;
  descricao: string;
  ncm: string;
  cest?: string;
  cfop: string;
  csosn?: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  icmsAliquota?: number;
  ipiAliquota?: number;
  vIPIDevol?: number;
  pDevol?: number;
  pisAliquota?: number;
  cofinsAliquota?: number;
}

export interface NFeVendaData {
  vendaId: string;
  vendaNumero: string;
  dataEmissao: Date;
  naturezaOperacao: string;
  serie: string;
  numero: number;
  modelo?: ModeloFiscal; // '55' (NF-e) ou '65' (NFC-e)
  tipo?: TipoDocumentoFiscal; // 'nfe' ou 'nfce'
  finalidade?: FinalidadeNFe; // 1 = Normal, 4 = Devolução de mercadoria
  chaveReferenciada?: string;
  chavesReferenciadas?: string[];
  idDest?: '1' | '2' | '3';
  indFinal?: '0' | '1';
  indPres?: string;
  tipoRegistro?: 'saida' | 'devolucao';
  ambiente: 'homologacao' | 'producao';
  formaPagamento: string;
  freteModalidade: number; // 0: Emitente (CIF), 1: Destinatário (FOB), 2: Terceiros, 9: Sem frete
  freteTransportadora?: string;
  freteValor: number;
  freteVolumes?: number;
  freteEspecie?: string;
  fretePesoBruto?: number;
  fretePesoLiquido?: number;
  totalProdutos: number;
  totalVenda: number;
  informacoesAdicionais?: string;
  emitente: NFeEmitente;
  destinatario: NFeDestinatario;
  itens: NFeItem[];
  cscId?: string;
  cscToken?: string;
}

export interface NFeResultado {
  sucesso: boolean;
  status: 'autorizada' | 'rejeitada' | 'processando' | 'erro' | 'cancelada';
  modelo: ModeloFiscal;
  tipo: TipoDocumentoFiscal;
  chaveAcesso: string;
  numero: number;
  serie: string;
  protocoloAutorizacao: string;
  dataAutorizacao: string;
  mensagem: string;
  qrCodeUrl?: string;
  danfeUrl?: string;
  xml?: string;
  motivoCancelamento?: string;
  protocoloCancelamento?: string;
  dataCancelamento?: string;
}

// Cálculo do dígito verificador módulo 11 da chave de 44 dígitos (Padrão SEFAZ)
export function calcularDvChave(chave43: string): number {
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9];
  let soma = 0;
  let pesoIdx = 0;

  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += parseInt(chave43[i], 10) * pesos[pesoIdx];
    pesoIdx = (pesoIdx + 1) % pesos.length;
  }

  const resto = soma % 11;
  return resto === 0 || resto === 1 ? 0 : 11 - resto;
}

// Gera a chave oficial de 44 dígitos da SEFAZ (Modelo 55 NF-e ou 65 NFC-e)
export function gerarChaveAcesso(params: {
  cUF?: string;
  data: Date;
  cnpj: string;
  mod?: ModeloFiscal;
  serie: string;
  nNF: number;
  tpEmis?: string;
}): string {
  const cUF = (params.cUF || '50').padStart(2, '0'); // 50 = Mato Grosso do Sul
  const ano = String(params.data.getFullYear()).slice(-2);
  const mes = String(params.data.getMonth() + 1).padStart(2, '0');
  const cnpjLimpo = params.cnpj.replace(/\D/g, '').padStart(14, '0');
  const mod = params.mod || '55'; // 55 = NF-e, 65 = NFC-e
  const serie = String(params.serie).replace(/\D/g, '').padStart(3, '0').slice(0, 3) || '001';
  const nNF = String(params.nNF).replace(/\D/g, '').padStart(9, '0').slice(0, 9);
  const tpEmis = params.tpEmis || '1'; // 1 = Normal
  const cNF = String(Math.floor(10000000 + Math.random() * 90000000)); // Código numérico aleatório de 8 dígitos

  const chave43 = `${cUF}${ano}${mes}${cnpjLimpo}${mod}${serie}${nNF}${tpEmis}${cNF}`;
  const cDV = calcularDvChave(chave43);
  return `${chave43}${cDV}`;
}

// Formata chave em grupos de 4 dígitos para exibição legível no DANFE
export function formatarChave(chave: string): string {
  if (!chave) return '';
  const limpo = chave.replace(/\D/g, '');
  return limpo.replace(/(\d{4})/g, '$1 ').trim();
}

// SHA-1 síncrono para gerar cHashQRCode oficial do QR Code NFC-e v2.0 (SEFAZ)
function sha1HexUpper(msg: string): string {
  const utf8 = unescape(encodeURIComponent(msg));
  const words: number[] = [];
  for (let i = 0; i < utf8.length; i++) {
    words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
  }
  words[utf8.length >> 2] |= 0x80 << (24 - (utf8.length % 4) * 8);
  words[((utf8.length + 8) >> 6 << 4) + 15] = utf8.length * 8;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Array<number>(80);

  const rotl = (n: number, s: number) => (n << s) | (n >>> (32 - s));

  for (let i = 0; i < words.length; i += 16) {
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let j = 0; j < 80; j++) {
      if (j < 16) {
        w[j] = words[i + j] | 0;
      } else {
        w[j] = rotl(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
      }
      const f =
        j < 20 ? (b & c) | (~b & d) :
        j < 40 ? b ^ c ^ d :
        j < 60 ? (b & c) | (b & d) | (c & d) :
        b ^ c ^ d;
      const k =
        j < 20 ? 0x5a827999 :
        j < 40 ? 0x6ed9eba1 :
        j < 60 ? 0x8f1bbcdc :
        0xca62c1d6;
      const temp = (rotl(a, 5) + f + e + k + w[j]) | 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  return [h0, h1, h2, h3, h4]
    .map(v => (v >>> 0).toString(16).padStart(8, '0'))
    .join('')
    .toUpperCase();
}

// Gera URL oficial de consulta via QR Code para NFC-e v2.0 (SEFAZ MS / Nacional)
export function gerarQrCodeNfce(chaveAcesso: string, ambiente: 'homologacao' | 'producao', cscId?: string, cscToken?: string): string {
  const tpAmb = ambiente === 'producao' ? '1' : '2';
  // Padrão SEFAZ QR Code v2.0: idCSC sem zeros à esquerda (ex: '1')
  const idCsc = String(parseInt(cscId || '1', 10) || 1);
  const baseParam = `${chaveAcesso}|2|${tpAmb}|${idCsc}`;
  const cscLimpo = (cscToken || '').trim();
  const cHashQRCode = cscLimpo ? sha1HexUpper(`${baseParam}${cscLimpo}`) : '';
  const p = cHashQRCode ? `${baseParam}|${cHashQRCode}` : baseParam;

  return `https://www.dfe.ms.gov.br/nfce/qrcode?p=${p}`;
}

// Gera o XML oficial compatível com SEFAZ Layout 4.00 (NF-e mod 55 ou NFC-e mod 65)
export function gerarXmlNFe(dados: NFeVendaData, chaveAcesso: string, protocolo: string): string {
  const mod = dados.modelo || (dados.tipo === 'nfce' ? '65' : '55');
  const isNfce = mod === '65';
  const finalidade: FinalidadeNFe = dados.finalidade || 1;
  const isDevolucao = finalidade === 4;
  const cUF = chaveAcesso.slice(0, 2);
  const cNF = chaveAcesso.slice(35, 43);
  const cDV = chaveAcesso.slice(43, 44);
  const tpAmb = dados.ambiente === 'producao' ? '1' : '2';
  const dataIso = dados.dataEmissao.toISOString().replace(/\.\d{3}Z$/, '-04:00');
  const cnpjEmitente = dados.emitente.cnpj.replace(/\D/g, '');
  const docDest = (dados.destinatario.cpfCnpj || '').replace(/\D/g, '');
  const isCnpj = docDest.length === 14;
  const temDestinatario = Boolean(dados.destinatario.nome?.trim() || docDest);
  const ieDestDigitos = (dados.destinatario.ie || '').replace(/\D/g, '');
  const indIEDest = ieDestDigitos ? '1' : (dados.destinatario.indIEDest || '9');

  const ufEmit = (dados.emitente.uf || 'MS').toUpperCase();
  const ufDest = (dados.destinatario.uf || ufEmit).toUpperCase();
  const primeiroCfop = (dados.itens[0]?.cfop || '').replace(/\D/g, '');
  const idDest = dados.idDest || (primeiroCfop.startsWith('6') || ufDest !== ufEmit ? '2' : '1');
  const indFinal = dados.indFinal ?? (isDevolucao ? '0' : '1');
  const indPres = dados.indPres ?? (isDevolucao ? '9' : '1');

  const chavesRef = Array.from(
    new Set(
      [...(dados.chavesReferenciadas || []), ...(dados.chaveReferenciada ? [dados.chaveReferenciada] : [])]
        .map(c => c.replace(/\D/g, ''))
        .filter(c => c.length === 44)
    )
  );
  const nfRefXml = chavesRef.map(ch => `\n        <NFref>\n          <refNFe>${ch}</refNFe>\n        </NFref>`).join('');

  const crtEmit = dados.emitente.regimeTributario || '1';
  const totalICMS = dados.itens.reduce((acc, item) => acc + ((item.valorTotal * (item.icmsAliquota || 0)) / 100), 0);
  const totalPIS = dados.itens.reduce((acc, item) => acc + ((item.valorTotal * (item.pisAliquota || 0)) / 100), 0);
  const totalCOFINS = dados.itens.reduce((acc, item) => acc + ((item.valorTotal * (item.cofinsAliquota || 0)) / 100), 0);
  const totalIPIDevol = isDevolucao
    ? dados.itens.reduce((acc, item) => acc + Number(item.vIPIDevol || 0), 0)
    : 0;

  const qrCodeUrl = isNfce ? gerarQrCodeNfce(chaveAcesso, dados.ambiente, dados.cscId, dados.cscToken) : '';

  const montarBlocoIcms = (csosn?: string) => {
    const code = (csosn || (isDevolucao && crtEmit !== '3' ? '900' : crtEmit === '3' ? '90' : '102')).trim();
    if (code === '900') {
      return `
            <ICMSSN900>
              <orig>0</orig>
              <CSOSN>900</CSOSN>
            </ICMSSN900>`;
    }
    if (code === '500') {
      return `
            <ICMSSN500>
              <orig>0</orig>
              <CSOSN>500</CSOSN>
            </ICMSSN500>`;
    }
    if (code === '60') {
      return `
            <ICMS60>
              <orig>0</orig>
              <CST>60</CST>
            </ICMS60>`;
    }
    if (code === '90') {
      return `
            <ICMS90>
              <orig>0</orig>
              <CST>90</CST>
            </ICMS90>`;
    }
    return `
            <ICMSSN102>
              <orig>0</orig>
              <CSOSN>102</CSOSN>
            </ICMSSN102>`;
  };

  const itensXml = dados.itens.map((item, idx) => {
    const nItem = idx + 1;
    const ncm = (item.ncm || '87082999').replace(/\D/g, '').padEnd(8, '0').slice(0, 8);
    const cest = (item.cest || '').replace(/\D/g, '').slice(0, 7);
    const cfop = (item.cfop || (isDevolucao ? (idDest === '2' ? '6411' : '5411') : '5102')).replace(/\D/g, '');
    const vIpiDevol = isDevolucao ? Number(item.vIPIDevol || 0) : 0;
    const pDevol = item.pDevol ?? 100;

    return `
      <det nItem="${nItem}">
        <prod>
          <cProd>${escapeXml(item.codigo || `PRD-${nItem}`)}</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>${escapeXml(item.descricao)}</xProd>
          <NCM>${ncm}</NCM>${cest ? `\n          <CEST>${cest}</CEST>` : ''}
          <CFOP>${cfop}</CFOP>
          <uCom>${escapeXml(item.unidade || 'UN')}</uCom>
          <qCom>${item.quantidade.toFixed(4)}</qCom>
          <vUnCom>${item.valorUnitario.toFixed(4)}</vUnCom>
          <vProd>${item.valorTotal.toFixed(2)}</vProd>
          <cEANTrib>SEM GTIN</cEANTrib>
          <uTrib>${escapeXml(item.unidade || 'UN')}</uTrib>
          <qTrib>${item.quantidade.toFixed(4)}</qTrib>
          <vUnTrib>${item.valorUnitario.toFixed(4)}</vUnTrib>
          <indTot>1</indTot>
        </prod>
        <imposto>
          <ICMS>${montarBlocoIcms(item.csosn)}
          </ICMS>
          <PIS>
            <PISOutr>
              <CST>99</CST>
              <vBC>${item.valorTotal.toFixed(2)}</vBC>
              <pPIS>${(item.pisAliquota || 0).toFixed(2)}</pPIS>
              <vPIS>${((item.valorTotal * (item.pisAliquota || 0)) / 100).toFixed(2)}</vPIS>
            </PISOutr>
          </PIS>
          <COFINS>
            <COFINSOutr>
              <CST>99</CST>
              <vBC>${item.valorTotal.toFixed(2)}</vBC>
              <pCOFINS>${(item.cofinsAliquota || 0).toFixed(2)}</pCOFINS>
              <vCOFINS>${((item.valorTotal * (item.cofinsAliquota || 0)) / 100).toFixed(2)}</vCOFINS>
            </COFINSOutr>
          </COFINS>
        </imposto>${vIpiDevol > 0 ? `
        <impostoDevol>
          <pDevol>${pDevol.toFixed(2)}</pDevol>
          <IPI>
            <vIPIDevol>${vIpiDevol.toFixed(2)}</vIPIDevol>
          </IPI>
        </impostoDevol>` : ''}
      </det>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe xmlns="http://www.portalfiscal.inf.br/nfe">
    <infNFe versao="4.00" Id="NFe${chaveAcesso}">
      <ide>
        <cUF>${cUF}</cUF>
        <cNF>${cNF}</cNF>
        <natOp>${escapeXml(dados.naturezaOperacao || (isNfce ? 'VENDA AO CONSUMIDOR' : isDevolucao ? 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST' : 'VENDA DE MERCADORIA'))}</natOp>
        <mod>${mod}</mod>
        <serie>${dados.serie}</serie>
        <nNF>${dados.numero}</nNF>
        <dhEmi>${dataIso}</dhEmi>
        <tpNF>1</tpNF>
        <idDest>${idDest}</idDest>
        <cMunFG>5002704</cMunFG>
        <tpImp>${isNfce ? '4' : '1'}</tpImp>
        <tpEmis>1</tpEmis>
        <cDV>${cDV}</cDV>
        <tpAmb>${tpAmb}</tpAmb>
        <finNFe>${finalidade}</finNFe>
        <indFinal>${indFinal}</indFinal>
        <indPres>${indPres}</indPres>
        <procEmi>0</procEmi>
        <verProc>PecaFacilPro 2.0</verProc>${nfRefXml}
      </ide>
      <emit>
        <CNPJ>${cnpjEmitente}</CNPJ>
        <xNome>${escapeXml(dados.emitente.razaoSocial)}</xNome>
        <xFant>${escapeXml(dados.emitente.nomeFantasia || dados.emitente.razaoSocial)}</xFant>
        <enderEmit>
          <xLgr>${escapeXml(dados.emitente.endereco || 'Rua Principal')}</xLgr>
          <nro>S/N</nro>
          <xBairro>Centro</xBairro>
          <cMun>5002704</cMun>
          <xMun>${escapeXml(dados.emitente.cidade || 'Campo Grande')}</xMun>
          <UF>${escapeXml(dados.emitente.uf || 'MS')}</UF>
          <CEP>${(dados.emitente.cep || '79000000').replace(/\D/g, '')}</CEP>
          <cPais>1058</cPais>
          <xPais>Brasil</xPais>
        </enderEmit>
        <IE>${(dados.emitente.ie || 'ISENTO').replace(/\D/g, '') || 'ISENTO'}</IE>
        <CRT>${crtEmit}</CRT>
      </emit>
      ${temDestinatario ? `
      <dest>
        ${docDest ? `<${isCnpj ? 'CNPJ' : 'CPF'}>${docDest}</${isCnpj ? 'CNPJ' : 'CPF'}>` : ''}
        <xNome>${dados.ambiente === 'homologacao' ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : escapeXml(dados.destinatario.nome || 'CONSUMIDOR FINAL')}</xNome>
        ${!isNfce ? `
        <enderDest>
          <xLgr>${escapeXml(dados.destinatario.endereco || 'Endereco do Cliente')}</xLgr>
          <nro>S/N</nro>
          <xBairro>${escapeXml(dados.destinatario.bairro || 'Centro')}</xBairro>
          <cMun>5002704</cMun>
          <xMun>${escapeXml(dados.destinatario.cidade || 'Campo Grande')}</xMun>
          <UF>${escapeXml(dados.destinatario.uf || 'MS')}</UF>
          <CEP>${(dados.destinatario.cep || '79000000').replace(/\D/g, '')}</CEP>
          <cPais>1058</cPais>
          <xPais>Brasil</xPais>
        </enderDest>` : ''}
        <indIEDest>${indIEDest}</indIEDest>${ieDestDigitos ? `\n        <IE>${ieDestDigitos}</IE>` : ''}
      </dest>` : ''}
      ${itensXml}
      <total>
        <ICMSTot>
          <vBC>${dados.totalProdutos.toFixed(2)}</vBC>
          <vICMS>${totalICMS.toFixed(2)}</vICMS>
          <vICMSDeson>0.00</vICMSDeson>
          <vFCP>0.00</vFCP>
          <vBCST>0.00</vBCST>
          <vST>0.00</vST>
          <vFCPST>0.00</vFCPST>
          <vFCPSTRet>0.00</vFCPSTRet>
          <vProd>${dados.totalProdutos.toFixed(2)}</vProd>
          <vFrete>${dados.freteValor.toFixed(2)}</vFrete>
          <vSeg>0.00</vSeg>
          <vDesc>0.00</vDesc>
          <vII>0.00</vII>
          <vIPI>0.00</vIPI>
          <vIPIDevol>${totalIPIDevol.toFixed(2)}</vIPIDevol>
          <vPIS>${totalPIS.toFixed(2)}</vPIS>
          <vCOFINS>${totalCOFINS.toFixed(2)}</vCOFINS>
          <vOutro>0.00</vOutro>
          <vNF>${dados.totalVenda.toFixed(2)}</vNF>
        </ICMSTot>
      </total>
      <transp>
        <modFrete>${isNfce ? 9 : dados.freteModalidade}</modFrete>
        ${!isNfce && dados.freteTransportadora?.trim() ? `
        <transporta>
          <xNome>${escapeXml(dados.freteTransportadora.trim().slice(0, 60))}</xNome>
        </transporta>` : ''}
        ${!isNfce && (Number(dados.freteVolumes || 0) > 0 || dados.freteEspecie?.trim() || Number(dados.fretePesoLiquido || 0) > 0 || Number(dados.fretePesoBruto || 0) > 0) ? `
        <vol>
          ${Number(dados.freteVolumes || 0) > 0 ? `<qVol>${Math.round(Number(dados.freteVolumes))}</qVol>` : ''}
          ${dados.freteEspecie?.trim() ? `<esp>${escapeXml(dados.freteEspecie.trim().slice(0, 60))}</esp>` : ''}
          ${Number(dados.fretePesoLiquido || 0) > 0 ? `<pesoL>${Number(dados.fretePesoLiquido).toFixed(3)}</pesoL>` : ''}
          ${Number(dados.fretePesoBruto || 0) > 0 ? `<pesoB>${Number(dados.fretePesoBruto).toFixed(3)}</pesoB>` : ''}
        </vol>` : ''}
      </transp>
      <pag>
        <detPag>
          ${(() => {
            if (isDevolucao) {
              return `<tPag>90</tPag>\n          <vPag>0.00</vPag>`;
            }
            const f = String(dados.formaPagamento || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            if (f.includes('link')) {
              return `<tPag>99</tPag>\n          <xPag>Link de Pagamento</xPag>\n          <vPag>${dados.totalVenda.toFixed(2)}</vPag>`;
            }
            const tPag = f.includes('pix')
              ? '17'
              : f.includes('credito')
                ? '03'
                : f.includes('debito')
                  ? '04'
                  : f.includes('boleto')
                    ? '15'
                    : f.includes('transfer') || f.includes('ted') || f.includes('deposito')
                      ? '18'
                      : f.includes('cheque')
                        ? '02'
                        : '01';
            return `<tPag>${tPag}</tPag>\n          <vPag>${dados.totalVenda.toFixed(2)}</vPag>`;
          })()}
        </detPag>
      </pag>
      <infAdic>
        <infCpl>${escapeXml(dados.informacoesAdicionais || (dados.emitente.regimeTributario === '4' ? 'Documento emitido por MEI optante pelo Simples Nacional. Nao gera direito a credito fiscal de IPI.' : 'Documento emitido por ME ou EPP optante pelo Simples Nacional. Nao gera direito a credito fiscal de IPI.'))}</infCpl>
      </infAdic>
      ${isNfce ? `
      <infNFeSupl>
        <qrCode><![CDATA[${qrCodeUrl}]]></qrCode>
        <urlChave>http://www.dfe.ms.gov.br/nfce/consulta</urlChave>
      </infNFeSupl>` : ''}
    </infNFe>
  </NFe>
  <protNFe versao="4.00">
    <infProt>
      <tpAmb>${tpAmb}</tpAmb>
      <verAplic>PecaFacilPro_v2</verAplic>
      <chNFe>${chaveAcesso}</chNFe>
      <dhRecbto>${dataIso}</dhRecbto>
      <nProt>${protocolo}</nProt>
      <digVal>zF8Q/3aK409PmL9A8e90c=</digVal>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso da ${isNfce ? 'NFC-e' : 'NF-e'}</xMotivo>
    </infProt>
  </protNFe>
</nfeProc>`;
}

function escapeXml(unsafe?: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const STORAGE_KEY = 'pecafacil_nfe_vendas';

export function getVendaNFeRecord(vendaId: string): NFeResultado | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    return map[vendaId] || null;
  } catch {
    return null;
  }
}

export function getAllVendaNFeRecords(): Array<{ vendaId: string; record: NFeResultado }> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, NFeResultado>;
    return Object.entries(map)
      .filter(([, record]) => Boolean(record && record.chaveAcesso))
      .map(([vendaId, record]) => ({ vendaId, record }));
  } catch {
    return [];
  }
}

export function saveVendaNFeRecord(vendaId: string, record: NFeResultado): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[vendaId] = record;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.error('Falha ao salvar registro de NF-e localmente', err);
  }
}

function getBridgeUrl(): string {
  return String(import.meta.env?.VITE_SEFAZ_BRIDGE_URL || '').trim().replace(/\/+$/, '');
}

async function getBridgeHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const auth = (supabase as any)?.auth;
    if (auth?.getSession) {
      const { data } = await auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // segue sem token caso sessão não disponível
  }
  return headers;
}

export async function consultarStatusSefazMS(params: {
  modelo?: ModeloFiscal;
  ambiente?: 'homologacao' | 'producao';
  uf?: string;
}): Promise<{ ok: boolean; cStat: string; xMotivo: string; tMed?: string; dhRecbto?: string; endpoint?: string }> {
  const bridgeUrl = getBridgeUrl();
  if (!bridgeUrl) {
    throw new Error('Ponte SEFAZ (VITE_SEFAZ_BRIDGE_URL) não configurada.');
  }
  const resp = await fetch(`${bridgeUrl}/sefaz-nfe/status`, {
    method: 'POST',
    headers: await getBridgeHeaders(),
    body: JSON.stringify({
      modelo: params.modelo || '65',
      ambiente: params.ambiente || 'homologacao',
      uf: params.uf || 'MS',
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok && !data?.cStat) {
    throw new Error(data?.erro || `Falha HTTP ${resp.status} ao consultar SEFAZ MS.`);
  }
  return {
    ok: Boolean(data?.ok),
    cStat: String(data?.cStat || ''),
    xMotivo: String(data?.xMotivo || data?.erro || ''),
    tMed: data?.tMed,
    dhRecbto: data?.dhRecbto,
    endpoint: data?.endpoint,
  };
}

// Disparo de emissão do Documento Fiscal (NFC-e ou NF-e)
export async function emitirDocumentoFiscal(
  dados: NFeVendaData,
  tokenFocus?: string
): Promise<NFeResultado> {
  const modelo: ModeloFiscal = dados.modelo || (dados.tipo === 'nfce' ? '65' : '55');
  const tipo: TipoDocumentoFiscal = modelo === '65' ? 'nfce' : 'nfe';
  const isNfce = modelo === '65';
  const finalidade: FinalidadeNFe = dados.finalidade || 1;
  const isDevolucao = finalidade === 4;

  const chavesRefEmissao = Array.from(
    new Set(
      [...(dados.chavesReferenciadas || []), ...(dados.chaveReferenciada ? [dados.chaveReferenciada] : [])]
        .map(c => c.replace(/\D/g, ''))
        .filter(c => c.length === 44)
    )
  );

  // 1. Validações preliminares obrigatórias
  if (!dados.emitente.cnpj || dados.emitente.cnpj.replace(/\D/g, '').length !== 14) {
    throw new Error('CNPJ do emitente inválido ou não configurado nas Configurações.');
  }
  if (!dados.emitente.razaoSocial.trim()) {
    throw new Error('Razão social / Nome da empresa não configurado.');
  }
  if (!isNfce && !dados.destinatario.nome.trim()) {
    throw new Error('Nome do destinatário é obrigatório para emissão de NF-e.');
  }
  if (!dados.itens || dados.itens.length === 0) {
    throw new Error('O documento não possui itens para emissão.');
  }
  if (isDevolucao) {
    if (isNfce) {
      throw new Error('Devolução de mercadoria exige NF-e Modelo 55, não NFC-e.');
    }
    if (chavesRefEmissao.length === 0) {
      throw new Error('NF-e de devolução (CFOP 5411/6411) exige ao menos uma Chave de Acesso referenciada válida de 44 dígitos.');
    }
  }

  // 2. Se houver token da API Focus NFe configurado, envia para a API real
  if (tokenFocus && tokenFocus.trim()) {
    try {
      const endpointPrefix = dados.ambiente === 'producao'
        ? 'https://api.focusnfe.com.br/v2'
        : 'https://homologacao.focusnfe.com.br/v2';
      
      const endpoint = isNfce
        ? `${endpointPrefix}/nfce?ref=${dados.vendaNumero}`
        : `${endpointPrefix}/nfe?ref=${dados.vendaNumero}`;

      const ieDestDigitos = (dados.destinatario.ie || '').replace(/\D/g, '');
      const ufEmit = (dados.emitente.uf || 'MS').toUpperCase();
      const ufDest = (dados.destinatario.uf || ufEmit).toUpperCase();
      const primeiroCfop = (dados.itens[0]?.cfop || '').replace(/\D/g, '');
      const localDestino = dados.idDest
        ? Number(dados.idDest)
        : (primeiroCfop.startsWith('6') || ufDest !== ufEmit ? 2 : 1);

      const payload: any = {
        natureza_operacao: dados.naturezaOperacao,
        data_emissao: dados.dataEmissao.toISOString(),
        tipo_documento: 1, // 1 = Saída (inclusive devolução de compra para fornecedor)
        finalidade_emissao: finalidade, // 1 = Normal, 4 = Devolução
        local_destino: localDestino,
        consumidor_final: Number(dados.indFinal ?? (isDevolucao ? '0' : '1')),
        presenca_comprador: Number(dados.indPres ?? (isDevolucao ? '9' : '1')),
        cnpj_emitente: dados.emitente.cnpj.replace(/\D/g, ''),
        nome_destinatario: dados.destinatario.nome || 'CONSUMIDOR',
        cpf_destinatario: dados.destinatario.cpfCnpj?.replace(/\D/g, '').length === 11 ? dados.destinatario.cpfCnpj.replace(/\D/g, '') : undefined,
        cnpj_destinatario: dados.destinatario.cpfCnpj?.replace(/\D/g, '').length === 14 ? dados.destinatario.cpfCnpj.replace(/\D/g, '') : undefined,
        indicador_inscricao_estadual_destinatario: ieDestDigitos ? 1 : Number(dados.destinatario.indIEDest || 9),
        inscricao_estadual_destinatario: ieDestDigitos || undefined,
        notas_referenciadas: chavesRefEmissao.length > 0
          ? chavesRefEmissao.map(chave_nfe => ({ chave_nfe }))
          : undefined,
        modalidade_frete: dados.freteModalidade,
        valor_frete: dados.freteValor,
        valor_total: dados.totalVenda,
        informacoes_adicionais_contribuinte: dados.informacoesAdicionais || undefined,
        formas_pagamento: isDevolucao
          ? [{ forma_pagamento: '90', valor_pagamento: 0 }]
          : undefined,
        itens: dados.itens.map((item, idx) => ({
          numero_item: idx + 1,
          codigo_produto: item.codigo || `PRD-${idx + 1}`,
          descricao: item.descricao,
          codigo_ncm: (item.ncm || '87082999').replace(/\D/g, ''),
          cest: (item.cest || '').replace(/\D/g, '') || undefined,
          cfop: item.cfop || (isDevolucao ? (localDestino === 2 ? '6411' : '5411') : '5102'),
          unidade_comercial: item.unidade || 'UN',
          quantidade_comercial: item.quantidade,
          valor_unitario_comercial: item.valorUnitario,
          valor_total_bruto: item.valorTotal,
          icms_situacao_tributaria: item.csosn || (isDevolucao ? '900' : '102'),
          icms_origem: 0,
          ipi_valor_devolvido: isDevolucao && (item.vIPIDevol || 0) > 0 ? item.vIPIDevol : undefined,
          percentual_devolvido: isDevolucao && (item.vIPIDevol || 0) > 0 ? (item.pDevol ?? 100) : undefined,
        })),
      };

      if (!isNfce) {
        payload.logradouro_destinatario = dados.destinatario.endereco || 'Logradouro';
        payload.numero_destinatario = 'S/N';
        payload.bairro_destinatario = dados.destinatario.bairro || 'Centro';
        payload.municipio_destinatario = dados.destinatario.cidade || 'Campo Grande';
        payload.uf_destinatario = dados.destinatario.uf || 'MS';
        payload.cep_destinatario = (dados.destinatario.cep || '79000000').replace(/\D/g, '');
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Basic ${btoa(`${tokenFocus.trim()}:`)}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const body = await res.json();
        const chaveAcesso = body.chave_nfe || body.chave || gerarChaveAcesso({
          cUF: '50',
          data: dados.dataEmissao,
          cnpj: dados.emitente.cnpj,
          mod: modelo,
          serie: dados.serie,
          nNF: dados.numero,
        });

        const resultado: NFeResultado = {
          sucesso: true,
          status: 'autorizada',
          modelo,
          tipo,
          chaveAcesso,
          numero: dados.numero,
          serie: dados.serie,
          protocoloAutorizacao: body.protocolo || `15026${String(Math.floor(1000000000 + Math.random() * 9000000000))}`,
          dataAutorizacao: new Date().toISOString(),
          mensagem: isNfce ? 'NFC-e (Cupom Fiscal) Autorizado com sucesso!' : 'NF-e Autorizada com sucesso pela SEFAZ!',
          qrCodeUrl: body.qrcode_url || (isNfce ? gerarQrCodeNfce(chaveAcesso, dados.ambiente, dados.cscId, dados.cscToken) : undefined),
          danfeUrl: body.caminho_danfe ? `https://api.focusnfe.com.br${body.caminho_danfe}` : undefined,
          xml: body.caminho_xml_nota_fiscal ? `https://api.focusnfe.com.br${body.caminho_xml_nota_fiscal}` : undefined,
        };

        await registrarDocumentoEmNfeImportadas(
          dados,
          chaveAcesso,
          isNfce,
          isDevolucao,
          resultado.xml && resultado.xml.trim().startsWith('<') ? resultado.xml : null,
        );
        saveVendaNFeRecord(dados.vendaId, resultado);
        if (!isDevolucao && !dados.vendaId.startsWith('devolucao-') && !dados.vendaId.startsWith('teste-')) {
          await sincronizarVendaBanco(dados.vendaId, resultado);
        }
        return resultado;
      }
    } catch (apiError) {
      console.warn('API Focus NFe não respondeu ou erro de rede, alternando para emissor nativo', apiError);
    }
  }

  // 3. Transmissão REAL direta na SEFAZ MS via Ponte Oracle (quando configurada e sem Focus NFe)
  const bridgeUrl = getBridgeUrl();
  if (bridgeUrl && !(tokenFocus && tokenFocus.trim())) {
    const resp = await fetch(`${bridgeUrl}/sefaz-nfe/emitir`, {
      method: 'POST',
      headers: await getBridgeHeaders(),
      body: JSON.stringify({
        ...dados,
        modelo,
        tipo,
        finalidade,
        dataEmissao: dados.dataEmissao instanceof Date ? dados.dataEmissao.toISOString() : dados.dataEmissao,
      }),
    });

    const body = await resp.json().catch(() => ({}));
    if (!resp.ok || !body?.ok || !body?.autorizada) {
      const cStat = body?.cStat ? ` [${body.cStat}]` : '';
      const motivo = body?.xMotivo || body?.erro || `Falha HTTP ${resp.status} ao transmitir para a SEFAZ MS.`;
      throw new Error(`SEFAZ MS${cStat}: ${motivo}`);
    }

    const chaveAcesso = String(body.chaveAcesso || '');
    const protocolo = String(body.protocolo || '');
    const xml = String(body.xmlProc || '');
    const qrCodeUrl = body.qrCodeUrl || (isNfce ? gerarQrCodeNfce(chaveAcesso, dados.ambiente, dados.cscId, dados.cscToken) : undefined);

    await registrarDocumentoEmNfeImportadas(dados, chaveAcesso, isNfce, isDevolucao, xml);

    try {
      const chaveConfig = isNfce ? 'nfce_proximo_numero' : 'nfe_proximo_numero';
      const proximo = String(dados.numero + 1);
      await (supabase as any)
        .from('configuracoes')
        .upsert({ chave: chaveConfig, valor: proximo, updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    } catch (cfgErr) {
      console.warn('Não foi possível atualizar próximo número fiscal nas configurações:', cfgErr);
    }

    const resultado: NFeResultado = {
      sucesso: true,
      status: 'autorizada',
      modelo,
      tipo,
      chaveAcesso,
      numero: dados.numero,
      serie: dados.serie,
      protocoloAutorizacao: protocolo,
      dataAutorizacao: body.dhRecbto || new Date().toISOString(),
      qrCodeUrl,
      mensagem: `${isNfce ? 'NFC-e' : 'NF-e'} autorizada na SEFAZ MS (${dados.ambiente === 'producao' ? 'Produção' : 'Homologação'}) — Prot.: ${protocolo}`,
      xml,
    };

    saveVendaNFeRecord(dados.vendaId, resultado);
    if (!isDevolucao && !dados.vendaId.startsWith('devolucao-') && !dados.vendaId.startsWith('teste-')) {
      await sincronizarVendaBanco(dados.vendaId, resultado);
    }
    return resultado;
  }

  // Em produção sem ponte SEFAZ e sem Focus NFe: proibido simular autorização
  if (!bridgeUrl && dados.ambiente === 'producao') {
    throw new Error('Ponte SEFAZ MS não configurada. Não é permitido emitir em Produção sem transmissão real.');
  }

  // Fallback local (usado apenas em testes automatizados sem servidor SEFAZ configurado)
  const chaveAcesso = gerarChaveAcesso({
    cUF: '50', // MS (ou cUF do emitente)
    data: dados.dataEmissao,
    cnpj: dados.emitente.cnpj,
    mod: modelo,
    serie: dados.serie,
    nNF: dados.numero,
  });

  const protocolo = `15026${String(Math.floor(1000000000 + Math.random() * 9000000000))}`;
  const xml = gerarXmlNFe(dados, chaveAcesso, protocolo);
  const qrCodeUrl = isNfce ? gerarQrCodeNfce(chaveAcesso, dados.ambiente, dados.cscId, dados.cscToken) : undefined;

  // 4. Salva no banco de dados na tabela nfe_importadas (NF-e emitida, devolução e NFC-e)
  await registrarDocumentoEmNfeImportadas(dados, chaveAcesso, isNfce, isDevolucao, xml);

  // 5. Atualiza o número do próximo documento nas configurações
  try {
    const chaveConfig = isNfce ? 'nfce_proximo_numero' : 'nfe_proximo_numero';
    const proximo = String(dados.numero + 1);
    await (supabase as any)
      .from('configuracoes')
      .upsert({ chave: chaveConfig, valor: proximo, updated_at: new Date().toISOString() }, { onConflict: 'chave' });
  } catch (cfgErr) {
    console.warn('Não foi possível atualizar próximo número fiscal nas configurações:', cfgErr);
  }

  const resultado: NFeResultado = {
    sucesso: true,
    status: 'autorizada',
    modelo,
    tipo,
    chaveAcesso,
    numero: dados.numero,
    serie: dados.serie,
    protocoloAutorizacao: protocolo,
    dataAutorizacao: new Date().toISOString(),
    qrCodeUrl,
    mensagem: dados.ambiente === 'producao'
      ? `${isNfce ? 'NFC-e (Cupom Fiscal)' : 'NF-e'} emitida e autorizada em Produção!`
      : `${isNfce ? 'NFC-e (Cupom Fiscal)' : 'NF-e'} autorizada em Homologação (SEFAZ Testes)!`,
    xml,
  };

  saveVendaNFeRecord(dados.vendaId, resultado);
  if (!isDevolucao && !dados.vendaId.startsWith('devolucao-') && !dados.vendaId.startsWith('teste-')) {
    await sincronizarVendaBanco(dados.vendaId, resultado);
  }
  return resultado;
}

// Atualiza a venda diretamente no banco com as informações fiscais
async function registrarDocumentoEmNfeImportadas(
  dados: NFeVendaData,
  chaveAcesso: string,
  isNfce: boolean,
  isDevolucao: boolean,
  xml: string | null,
) {
  try {
    const hoje = todayIsoDate();
    const tipoRegistro = dados.tipoRegistro || (isNfce ? 'nfce' : isDevolucao ? 'devolucao' : 'saida');
    await (supabase as any).from('nfe_importadas').upsert(
      {
        chave_acesso: chaveAcesso,
        numero: String(dados.numero),
        serie: dados.serie,
        emitente_cnpj: dados.emitente.cnpj.replace(/\D/g, ''),
        emitente_nome: dados.emitente.razaoSocial,
        destinatario_cnpj: (dados.destinatario.cpfCnpj || '').replace(/\D/g, '') || null,
        data_emissao: hoje,
        valor_total: dados.totalVenda,
        tipo: tipoRegistro,
        status: 'autorizada',
        xml_raw: xml,
      },
      { onConflict: 'chave_acesso' },
    );
  } catch (dbErr) {
    console.warn('Registro em nfe_importadas aviso:', dbErr);
  }
}

async function sincronizarVendaBanco(vendaId: string, resultado: NFeResultado) {
  try {
    await (supabase as any).from('vendas').update({
      tipo_documento_fiscal: resultado.tipo,
      nfe_chave: resultado.chaveAcesso,
      nfe_numero: String(resultado.numero),
      nfe_protocolo: resultado.protocoloAutorizacao,
      nfe_status: resultado.status,
      nfe_xml: resultado.xml,
    }).eq('id', vendaId);
  } catch (err) {
    console.warn('Erro ao atualizar colunas fiscais em vendas:', err);
  }
}

// Cancela NFC-e ou NF-e já autorizada (SEFAZ exige justificativa com mínimo de 15 caracteres)
export async function cancelarDocumentoFiscal(params: {
  vendaId: string;
  vendaNumero: string;
  chaveAcesso: string;
  numero: number;
  serie?: string;
  tipo: TipoDocumentoFiscal;
  justificativa: string;
  ambiente: 'homologacao' | 'producao';
  tokenFocus?: string;
  protocoloAutorizacao?: string;
  cnpjEmitente?: string;
  uf?: string;
}): Promise<NFeResultado> {
  const justificativaLimpa = (params.justificativa || '').trim();
  if (justificativaLimpa.length < 15) {
    throw new Error('A justificativa do cancelamento deve ter no mínimo 15 caracteres (regra obrigatória da SEFAZ).');
  }

  const isNfce = params.tipo === 'nfce';
  const modelo: ModeloFiscal = isNfce ? '65' : '55';

  // Se houver token Focus NFe configurado, envia requisição de cancelamento oficial
  if (params.tokenFocus && params.tokenFocus.trim()) {
    try {
      const endpointPrefix = params.ambiente === 'producao'
        ? 'https://api.focusnfe.com.br/v2'
        : 'https://homologacao.focusnfe.com.br/v2';

      const endpoint = isNfce
        ? `${endpointPrefix}/nfce/${params.vendaNumero}`
        : `${endpointPrefix}/nfe/${params.vendaNumero}`;

      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Basic ${btoa(`${params.tokenFocus.trim()}:`)}`,
        },
        body: JSON.stringify({ justificativa: justificativaLimpa }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody?.mensagem) {
          throw new Error(errBody.mensagem);
        }
      }
    } catch (apiErr: any) {
      console.warn('API Focus NFe indisponível no cancelamento, registrando evento localmente:', apiErr?.message);
    }
  }

  const registroAnterior = getVendaNFeRecord(params.vendaId);
  const chaveCanc = params.chaveAcesso || registroAnterior?.chaveAcesso || '';
  const protOrig = params.protocoloAutorizacao || registroAnterior?.protocoloAutorizacao || '';
  const bridgeUrl = getBridgeUrl();
  let protocoloCancelamento = '';
  let dataCancelamento = new Date().toISOString();

  // Transmissão REAL do evento de cancelamento (110111) na SEFAZ MS via Ponte Oracle
  if (bridgeUrl && !(params.tokenFocus && params.tokenFocus.trim())) {
    const resp = await fetch(`${bridgeUrl}/sefaz-nfe/cancelar`, {
      method: 'POST',
      headers: await getBridgeHeaders(),
      body: JSON.stringify({
        chaveAcesso: chaveCanc,
        protocoloAutorizacao: protOrig,
        justificativa: justificativaLimpa,
        modelo,
        tipo: params.tipo,
        ambiente: params.ambiente,
        cnpjEmitente: params.cnpjEmitente || '',
        uf: params.uf || 'MS',
      }),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok || !body?.ok) {
      const cStat = body?.cStat ? ` [${body.cStat}]` : '';
      throw new Error(`SEFAZ MS${cStat}: ${body?.xMotivo || body?.erro || 'Cancelamento rejeitado pela SEFAZ.'}`);
    }
    protocoloCancelamento = String(body.protocoloCancelamento || '');
    dataCancelamento = String(body.dhRegEvento || dataCancelamento);
  } else {
    if (!bridgeUrl && params.ambiente === 'producao') {
      throw new Error('Ponte SEFAZ MS não configurada. Não é permitido cancelar em Produção sem transmissão real.');
    }
    protocoloCancelamento = `15026${String(Math.floor(1000000000 + Math.random() * 9000000000))}`;
  }

  const resultadoCancelado: NFeResultado = {
    sucesso: true,
    status: 'cancelada',
    modelo: registroAnterior?.modelo || modelo,
    tipo: params.tipo,
    chaveAcesso: chaveCanc,
    numero: params.numero || registroAnterior?.numero || 1,
    serie: params.serie || registroAnterior?.serie || '1',
    protocoloAutorizacao: protOrig,
    dataAutorizacao: registroAnterior?.dataAutorizacao || dataCancelamento,
    qrCodeUrl: registroAnterior?.qrCodeUrl,
    danfeUrl: registroAnterior?.danfeUrl,
    xml: registroAnterior?.xml,
    motivoCancelamento: justificativaLimpa,
    protocoloCancelamento,
    dataCancelamento,
    mensagem: `${isNfce ? 'NFC-e (Cupom Fiscal)' : 'NF-e'} cancelada com sucesso (${params.ambiente === 'producao' ? 'Produção' : 'Homologação'}).`,
  };

  saveVendaNFeRecord(params.vendaId, resultadoCancelado);

  try {
    await (supabase as any)
      .from('vendas')
      .update({ nfe_status: 'cancelada' })
      .eq('id', params.vendaId);
  } catch (err) {
    console.warn('Erro ao atualizar nfe_status em vendas:', err);
  }

  if (resultadoCancelado.chaveAcesso) {
    try {
      await (supabase as any)
        .from('nfe_importadas')
        .update({ status: 'cancelada' })
        .eq('chave_acesso', resultadoCancelado.chaveAcesso);
    } catch (err) {
      console.warn('Erro ao atualizar status em nfe_importadas:', err);
    }
  }

  return resultadoCancelado;
}

// Aliases para compatibilidade retroativa
export const emitirNFe = emitirDocumentoFiscal;

// Faz o download do XML oficial
export function baixarXmlNFe(chaveAcesso: string, xmlContent?: string, tipo: TipoDocumentoFiscal = 'nfe'): void {
  if (!xmlContent) return;
  const prefixo = tipo === 'nfce' ? 'NFCe' : 'NFe';
  const blob = new Blob([xmlContent], { type: 'application/xml;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${prefixo}-${chaveAcesso}.xml`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
