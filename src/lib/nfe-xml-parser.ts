export interface NFeItem {
  nItem: number;
  cProd: string;
  cEan?: string;
  xProd: string;
  ncm: string;
  cest?: string;
  cfop?: string;
  uCom?: string;
  qCom: number;
  vUnCom: number;
  vProd: number;
  vDesc: number;
  vFrete: number;
  vSeg: number;
  vOutro: number;
  vICMS: number;
  pICMS: number;
  vICMSST: number;
  pICMSST: number;
  vIPI: number;
  pIPI: number;
  vPIS: number;
  pPIS: number;
  vCOFINS: number;
  pCOFINS: number;
  custoRealTotal: number;
  custoRealUnitario: number;
}

export interface NFeData {
  chaveAcesso: string;
  numero: string;
  serie: string;
  emitenteCnpj: string;
  emitenteNome: string;
  destinatarioCnpj: string;
  dataEmissao: string;
  natOp: string;
  nProt: string;
  transportadoraNome: string;
  infCpl: string;
  vProdTotal: number;
  vFreteTotal: number;
  vSegTotal: number;
  vDescTotal: number;
  vOutroTotal: number;
  vIPITotal: number;
  vSTTotal: number;
  vICMSTotal: number;
  valorTotal: number;
  tipo: 'entrada' | 'saida';
  itens: NFeItem[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function toNum(val: string | undefined | null): number {
  if (!val) return 0;
  const parsed = parseFloat(String(val).replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Lê um arquivo .xml tratando UTF-8 vs ISO-8859-1 / Windows-1252 automaticamente.
 */
export async function lerArquivoXmlComEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8Text = new TextDecoder('utf-8').decode(buffer);
  const headerSlice = utf8Text.slice(0, 350);
  const declaredLatin1 = /encoding\s*=\s*["']\s*(iso-8859-1|latin1|windows-1252)\s*["']/i.test(headerSlice);
  if (declaredLatin1 || utf8Text.includes('\uFFFD')) {
    try {
      return new TextDecoder('iso-8859-1').decode(buffer);
    } catch {
      return utf8Text;
    }
  }
  return utf8Text;
}

/**
 * Remove BOM, prefixos inválidos antes de `<` e escapa `&` soltos que quebram o DOMParser.
 */
export function sanitizarXmlNFe(xmlText: string): string {
  let clean = (xmlText || '').replace(/^\uFEFF/, '').trim();
  const firstTagIdx = clean.indexOf('<');
  if (firstTagIdx > 0) {
    clean = clean.slice(firstTagIdx);
  }
  // Escapa apenas `&` que não são entidades XML válidas (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&#123;`, `&#x1A;`)
  clean = clean.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
  return clean;
}

function ratearSeAusenteNosItens(itens: NFeItem[], campo: 'vFrete' | 'vSeg' | 'vOutro' | 'vDesc', totalNota: number): void {
  if (totalNota <= 0 || itens.length === 0) return;
  const somaNosItens = itens.reduce((acc, it) => acc + (it[campo] || 0), 0);
  if (somaNosItens > 0.005) return;

  const baseTotal = itens.reduce((acc, it) => acc + (it.vProd > 0 ? it.vProd : it.qCom * it.vUnCom), 0);
  if (baseTotal <= 0) return;

  let acumulado = 0;
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i];
    if (i === itens.length - 1) {
      it[campo] = round2(Math.max(0, totalNota - acumulado));
    } else {
      const baseItem = it.vProd > 0 ? it.vProd : it.qCom * it.vUnCom;
      const parcela = round2((totalNota * baseItem) / baseTotal);
      it[campo] = parcela;
      acumulado = round2(acumulado + parcela);
    }
  }
}

export function parseNFeXML(xmlText: string): NFeData {
  const sanitized = sanitizarXmlNFe(xmlText);
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitized, 'application/xml');

  const parserError =
    doc.getElementsByTagName('parsererror')[0] ||
    doc.getElementsByTagNameNS('*', 'parsererror')[0];
  if (parserError) {
    const msg = parserError.textContent?.replace(/\s+/g, ' ').trim() || 'Erro de sintaxe no XML';
    throw new Error(`XML inválido ou corrompido (possível arquivo incompleto): ${msg.slice(0, 180)}`);
  }

  const get = (tag: string, ctx: Element | Document = doc): string =>
    ctx.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() ?? '';

  const infNFe = doc.getElementsByTagNameNS('*', 'infNFe')[0];
  if (!infNFe) throw new Error('XML inválido: tag infNFe não encontrada');

  const chaveAcesso = (infNFe.getAttribute('Id')?.replace(/^NFe/i, '') || get('chNFe') || '').replace(/\D/g, '');
  const ide = doc.getElementsByTagNameNS('*', 'ide')[0] || infNFe;
  const emit = doc.getElementsByTagNameNS('*', 'emit')[0] || infNFe;
  const dest = doc.getElementsByTagNameNS('*', 'dest')[0] || infNFe;
  const icmsTot = doc.getElementsByTagNameNS('*', 'ICMSTot')[0] || doc;
  const transp = doc.getElementsByTagNameNS('*', 'transp')[0];
  const transporta = transp ? transp.getElementsByTagNameNS('*', 'transporta')[0] : undefined;
  const infAdic = doc.getElementsByTagNameNS('*', 'infAdic')[0];
  const infProt = doc.getElementsByTagNameNS('*', 'infProt')[0];

  const numero = get('nNF', ide) || (chaveAcesso.length === 44 ? String(parseInt(chaveAcesso.slice(25, 34), 10)) : '');
  const serie = get('serie', ide) || (chaveAcesso.length === 44 ? chaveAcesso.slice(22, 25) : '');
  const natOp = get('natOp', ide);
  const nProt = infProt ? get('nProt', infProt) : get('nProt');
  const transportadoraNome = transporta ? get('xNome', transporta) : '';
  const infCpl = infAdic ? get('infCpl', infAdic) : '';

  const emitenteCnpj = get('CNPJ', emit) || get('CPF', emit);
  const emitenteNome = get('xNome', emit) || get('xFant', emit);
  const destinatarioCnpj = get('CNPJ', dest) || get('CPF', dest);
  const dataEmissao = (get('dhEmi', ide) || get('dEmi', ide) || new Date().toISOString()).split('T')[0];

  const vProdTotal = toNum(get('vProd', icmsTot));
  const vFreteTotal = toNum(get('vFrete', icmsTot));
  const vSegTotal = toNum(get('vSeg', icmsTot));
  const vDescTotal = toNum(get('vDesc', icmsTot));
  const vOutroTotal = toNum(get('vOutro', icmsTot));
  const vIPITotal = toNum(get('vIPI', icmsTot));
  const vSTTotal = round2(toNum(get('vST', icmsTot)) + toNum(get('vFCPST', icmsTot)));
  const vICMSTotal = toNum(get('vICMS', icmsTot));
  const valorTotal = toNum(get('vNF', icmsTot));

  // Na importação de compra de fornecedor, toda nota importada representa entrada de mercadoria
  const tipo: 'entrada' | 'saida' = 'entrada';

  const detElements = Array.from(doc.getElementsByTagNameNS('*', 'det'));
  const itens: NFeItem[] = detElements.map((det, idx) => {
    const nItemAttr = parseInt(det.getAttribute('nItem') || String(idx + 1), 10);
    const prod = det.getElementsByTagNameNS('*', 'prod')[0] || det;
    const imposto = det.getElementsByTagNameNS('*', 'imposto')[0];

    const getTax = (parentTag: string, tTag: string): number => {
      if (!imposto) return 0;
      const parent = imposto.getElementsByTagNameNS('*', parentTag)[0];
      if (!parent) return 0;
      return toNum(parent.getElementsByTagNameNS('*', tTag)[0]?.textContent);
    };

    const rawEan = (get('cEAN', prod) || get('cEANTrib', prod)).trim();
    const cEan = rawEan && rawEan.toUpperCase() !== 'SEM GTIN' ? rawEan : undefined;

    const qCom = toNum(get('qCom', prod));
    const vUnCom = toNum(get('vUnCom', prod));
    const vProd = toNum(get('vProd', prod)) || round2(qCom * vUnCom);
    const vDesc = toNum(get('vDesc', prod));
    const vFrete = toNum(get('vFrete', prod));
    const vSeg = toNum(get('vSeg', prod));
    const vOutro = toNum(get('vOutro', prod));

    const pICMS = getTax('ICMS', 'pICMS');
    const vICMS = getTax('ICMS', 'vICMS');
    const pICMSST = getTax('ICMS', 'pICMSST');
    const vICMSST = round2(getTax('ICMS', 'vICMSST') + getTax('ICMS', 'vFCPST'));
    const pIPI = getTax('IPI', 'pIPI');
    const vIPI = getTax('IPI', 'vIPI');
    const pPIS = getTax('PIS', 'pPIS');
    const vPIS = getTax('PIS', 'vPIS');
    const pCOFINS = getTax('COFINS', 'pCOFINS');
    const vCOFINS = getTax('COFINS', 'vCOFINS');

    return {
      nItem: Number.isFinite(nItemAttr) ? nItemAttr : idx + 1,
      cProd: get('cProd', prod),
      cEan,
      xProd: get('xProd', prod),
      ncm: get('NCM', prod),
      cest: get('CEST', prod) || undefined,
      cfop: get('CFOP', prod) || undefined,
      uCom: get('uCom', prod) || undefined,
      qCom,
      vUnCom,
      vProd,
      vDesc,
      vFrete,
      vSeg,
      vOutro,
      vICMS,
      pICMS,
      vICMSST,
      pICMSST,
      vIPI,
      pIPI,
      vPIS,
      pPIS,
      vCOFINS,
      pCOFINS,
      custoRealTotal: 0,
      custoRealUnitario: 0,
    };
  });

  // Se frete/seguro/outras despesas/desconto vieram só no ICMSTot, rateia entre todos os itens
  ratearSeAusenteNosItens(itens, 'vFrete', vFreteTotal);
  ratearSeAusenteNosItens(itens, 'vSeg', vSegTotal);
  ratearSeAusenteNosItens(itens, 'vOutro', vOutroTotal);
  ratearSeAusenteNosItens(itens, 'vDesc', vDescTotal);

  for (const it of itens) {
    const custoTotal = Math.max(
      0,
      round2(it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro + it.vIPI + it.vICMSST)
    );
    it.custoRealTotal = custoTotal;
    it.custoRealUnitario = it.qCom > 0 ? round4(custoTotal / it.qCom) : round4(it.vUnCom);
  }

  return {
    chaveAcesso,
    numero,
    serie,
    emitenteCnpj,
    emitenteNome,
    destinatarioCnpj,
    dataEmissao,
    natOp,
    nProt,
    transportadoraNome,
    infCpl,
    vProdTotal: vProdTotal || round2(itens.reduce((acc, i) => acc + i.vProd, 0)),
    vFreteTotal,
    vSegTotal,
    vDescTotal,
    vOutroTotal,
    vIPITotal,
    vSTTotal,
    vICMSTotal,
    valorTotal: valorTotal || round2(itens.reduce((acc, i) => acc + i.custoRealTotal, 0)),
    tipo,
    itens,
  };
}
