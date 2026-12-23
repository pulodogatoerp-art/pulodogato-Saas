import { parseNFeXML, sanitizarXmlNFe } from '@/lib/nfe-xml-parser';
import { todayIsoDate } from '@/services/financeiroService';
import {
  gerarQrCodeNfce,
  type ModeloFiscal,
  type NFeResultado,
  type NFeVendaData,
} from '@/services/nfeService';

export type CategoriaDocumentoFiscal = 'entrada' | 'nfe_emitida' | 'devolucao' | 'nfce';

export interface DocumentoFiscalHistorico {
  id: string;
  chave_acesso: string;
  numero: string;
  serie: string;
  emitente_cnpj: string;
  emitente_nome: string;
  destinatario_cnpj: string | null;
  destinatario_nome: string;
  data_emissao: string;
  valor_total: number;
  tipo: string;
  status: string;
  xml_raw: string | null;
  created_at?: string;
  categoria: CategoriaDocumentoFiscal;
  natureza_operacao?: string;
  protocolo?: string;
  qr_code_url?: string;
  chave_referenciada?: string;
  venda_id?: string;
  venda_numero?: string;
  forma_pagamento?: string;
  ambiente?: 'homologacao' | 'producao';
  origem: 'nfe_importadas' | 'vendas' | 'local';
}

export interface VendaFiscalRow {
  id: string;
  numero?: string | null;
  cliente_nome?: string | null;
  total?: number | string | null;
  forma_pagamento?: string | null;
  frete_transportadora?: string | null;
  frete_valor?: number | string | null;
  created_at?: string | null;
  tipo_documento_fiscal?: string | null;
  nfe_chave?: string | null;
  nfe_numero?: string | null;
  nfe_protocolo?: string | null;
  nfe_status?: string | null;
  nfe_xml?: string | null;
}

export interface RegistroLocalNFe {
  vendaId: string;
  record: NFeResultado;
}

export interface ResumoXmlFiscal {
  modelo?: ModeloFiscal;
  finalidade?: number;
  destinatarioNome?: string;
  destinatarioCnpjCpf?: string;
  destinatarioEndereco?: string;
  destinatarioBairro?: string;
  destinatarioCidade?: string;
  destinatarioUf?: string;
  destinatarioCep?: string;
  naturezaOperacao?: string;
  protocolo?: string;
  dataAutorizacao?: string;
  qrCodeUrl?: string;
  chaveReferenciada?: string;
  ambiente?: 'homologacao' | 'producao';
  formaPagamento?: string;
  valorTotal?: number;
  valorFrete?: number;
  valorProdutos?: number;
}

const PAGAMENTO_LABELS: Record<string, string> = {
  '01': 'Dinheiro',
  '02': 'Cheque',
  '03': 'Cartão de Crédito',
  '04': 'Cartão de Débito',
  '17': 'PIX',
  '90': 'Sem Pagamento (Devolução)',
  '99': 'Outros',
};

function limparDigitos(val?: string | null): string {
  return String(val || '').replace(/\D/g, '');
}

function extrairTagSimples(bloco: string, tag: string): string {
  const regex = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}>`, 'i');
  const match = bloco.match(regex);
  return match ? match[1].trim() : '';
}

function extrairBlocoTag(xml: string, tag: string): string {
  const regex = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}>`, 'i');
  const match = xml.match(regex);
  return match ? match[1] : '';
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

export function extrairResumoXmlFiscal(xmlRaw?: string | null): ResumoXmlFiscal {
  if (!xmlRaw || typeof xmlRaw !== 'string' || !xmlRaw.includes('<')) return {};

  const xml = sanitizarXmlNFe(xmlRaw);
  const ideBloco = extrairBlocoTag(xml, 'ide') || xml;
  const destBloco = extrairBlocoTag(xml, 'dest');
  const enderDestBloco = extrairBlocoTag(destBloco, 'enderDest') || destBloco;
  const icmsTotBloco = extrairBlocoTag(xml, 'ICMSTot');
  const pagBloco = extrairBlocoTag(xml, 'pag');
  const infNFeSupl = extrairBlocoTag(xml, 'infNFeSupl');
  const protNFe = extrairBlocoTag(xml, 'protNFe');

  const modRaw = extrairTagSimples(ideBloco, 'mod');
  const finRaw = parseInt(extrairTagSimples(ideBloco, 'finNFe'), 10);
  const tpAmbRaw = extrairTagSimples(ideBloco, 'tpAmb');
  const tPagRaw = extrairTagSimples(pagBloco, 'tPag');

  const xLgr = decodeXmlEntities(extrairTagSimples(enderDestBloco, 'xLgr'));
  const nro = decodeXmlEntities(extrairTagSimples(enderDestBloco, 'nro'));
  const endereco = [xLgr, nro].filter(Boolean).join(', ');

  const vNF = parseFloat(extrairTagSimples(icmsTotBloco, 'vNF').replace(',', '.'));
  const vProd = parseFloat(extrairTagSimples(icmsTotBloco, 'vProd').replace(',', '.'));
  const vFrete = parseFloat(extrairTagSimples(icmsTotBloco, 'vFrete').replace(',', '.'));

  const qrCodeRaw = decodeXmlEntities(extrairTagSimples(infNFeSupl || xml, 'qrCode'));
  const qrMatchCdata = qrCodeRaw.match(/<!\[CDATA\[([\s\S]*?)\]\]>/i);

  return {
    modelo: modRaw === '65' ? '65' : modRaw === '55' ? '55' : undefined,
    finalidade: Number.isFinite(finRaw) ? finRaw : undefined,
    destinatarioNome: decodeXmlEntities(extrairTagSimples(destBloco, 'xNome')) || undefined,
    destinatarioCnpjCpf:
      limparDigitos(extrairTagSimples(destBloco, 'CNPJ') || extrairTagSimples(destBloco, 'CPF')) || undefined,
    destinatarioEndereco: endereco || undefined,
    destinatarioBairro: decodeXmlEntities(extrairTagSimples(enderDestBloco, 'xBairro')) || undefined,
    destinatarioCidade: decodeXmlEntities(extrairTagSimples(enderDestBloco, 'xMun')) || undefined,
    destinatarioUf: decodeXmlEntities(extrairTagSimples(enderDestBloco, 'UF')) || undefined,
    destinatarioCep: decodeXmlEntities(extrairTagSimples(enderDestBloco, 'CEP')) || undefined,
    naturezaOperacao: decodeXmlEntities(extrairTagSimples(ideBloco, 'natOp')) || undefined,
    protocolo: extrairTagSimples(protNFe || xml, 'nProt') || undefined,
    dataAutorizacao: extrairTagSimples(protNFe || xml, 'dhRecbto') || undefined,
    qrCodeUrl: (qrMatchCdata ? qrMatchCdata[1].trim() : qrCodeRaw) || undefined,
    chaveReferenciada: limparDigitos(extrairTagSimples(ideBloco, 'refNFe')) || undefined,
    ambiente: tpAmbRaw === '1' ? 'producao' : tpAmbRaw === '2' ? 'homologacao' : undefined,
    formaPagamento: PAGAMENTO_LABELS[tPagRaw] || undefined,
    valorTotal: Number.isFinite(vNF) ? vNF : undefined,
    valorProdutos: Number.isFinite(vProd) ? vProd : undefined,
    valorFrete: Number.isFinite(vFrete) ? vFrete : undefined,
  };
}

export function classificarDocumentoFiscal(row: {
  tipo?: string | null;
  chave_acesso?: string | null;
  xml_raw?: string | null;
}): CategoriaDocumentoFiscal {
  const tipo = String(row.tipo || '').toLowerCase().trim();
  const chave = limparDigitos(row.chave_acesso);
  const modeloChave = chave.length === 44 ? chave.slice(20, 22) : '';
  const xml = row.xml_raw || '';

  if (tipo === 'nfce' || tipo === 'cupom' || modeloChave === '65' || /<mod>\s*65\s*<\/mod>/i.test(xml)) {
    return 'nfce';
  }
  if (tipo === 'devolucao' || /<finNFe>\s*4\s*<\/finNFe>/i.test(xml)) {
    return 'devolucao';
  }
  if (tipo === 'entrada') {
    return 'entrada';
  }
  return 'nfe_emitida';
}

function extrairNumeroChave(chave: string): string {
  const digits = limparDigitos(chave);
  if (digits.length !== 44) return '';
  return String(parseInt(digits.slice(25, 34), 10) || '');
}

function extrairSerieChave(chave: string): string {
  const digits = limparDigitos(chave);
  if (digits.length !== 44) return '1';
  return String(parseInt(digits.slice(22, 25), 10) || 1);
}

function normalizarDataIso(val?: string | null): string {
  if (!val) return todayIsoDate();
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return todayIsoDate();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function unificarHistoricoFiscal(params: {
  nfeImportadas?: any[];
  vendasFiscais?: VendaFiscalRow[];
  registrosLocais?: RegistroLocalNFe[];
  config?: Record<string, string>;
}): DocumentoFiscalHistorico[] {
  const map = new Map<string, DocumentoFiscalHistorico>();
  const { nfeImportadas = [], vendasFiscais = [], registrosLocais = [], config = {} } = params;

  const vendasPorChave = new Map<string, VendaFiscalRow>();
  for (const v of vendasFiscais) {
    const ch = limparDigitos(v.nfe_chave);
    if (ch) vendasPorChave.set(ch, v);
  }

  const adicionarOuMesclar = (chaveNorm: string, item: DocumentoFiscalHistorico) => {
    const existing = map.get(chaveNorm);
    if (!existing) {
      map.set(chaveNorm, item);
      return;
    }
    // Completa metadados faltantes sem sobrescrever a origem prioritária
    map.set(chaveNorm, {
      ...existing,
      destinatario_nome: existing.destinatario_nome || item.destinatario_nome,
      destinatario_cnpj: existing.destinatario_cnpj || item.destinatario_cnpj,
      xml_raw: existing.xml_raw || item.xml_raw,
      protocolo: existing.protocolo || item.protocolo,
      qr_code_url: existing.qr_code_url || item.qr_code_url,
      venda_id: existing.venda_id || item.venda_id,
      venda_numero: existing.venda_numero || item.venda_numero,
      forma_pagamento: existing.forma_pagamento || item.forma_pagamento,
      status: existing.status === 'cancelada' || item.status === 'cancelada' ? 'cancelada' : existing.status,
      valor_total: existing.valor_total || item.valor_total,
    });
  };

  // 1. Banco principal: nfe_importadas (entradas, saídas, devoluções e NFC-e)
  for (const raw of nfeImportadas) {
    const chaveNorm = limparDigitos(raw.chave_acesso) || `id-${raw.id}`;
    const vendaRel = vendasPorChave.get(chaveNorm);
    const resumo = extrairResumoXmlFiscal(raw.xml_raw || vendaRel?.nfe_xml);
    const categoria = classificarDocumentoFiscal({
      tipo: raw.tipo,
      chave_acesso: chaveNorm,
      xml_raw: raw.xml_raw || vendaRel?.nfe_xml,
    });

    adicionarOuMesclar(chaveNorm, {
      id: String(raw.id || chaveNorm),
      chave_acesso: chaveNorm.startsWith('id-') ? String(raw.chave_acesso || '') : chaveNorm,
      numero: String(raw.numero || extrairNumeroChave(chaveNorm) || '1'),
      serie: String(raw.serie || extrairSerieChave(chaveNorm) || '1'),
      emitente_cnpj: limparDigitos(raw.emitente_cnpj || config['empresa_cnpj']),
      emitente_nome: String(raw.emitente_nome || config['empresa_nome'] || ''),
      destinatario_cnpj: limparDigitos(raw.destinatario_cnpj || resumo.destinatarioCnpjCpf) || null,
      destinatario_nome:
        resumo.destinatarioNome ||
        vendaRel?.cliente_nome ||
        (categoria === 'nfce' ? 'Consumidor Final' : ''),
      data_emissao: normalizarDataIso(raw.data_emissao || raw.created_at),
      valor_total: Number(raw.valor_total || vendaRel?.total || resumo.valorTotal || 0),
      tipo: String(raw.tipo || categoria),
      status: String(vendaRel?.nfe_status === 'cancelada' ? 'cancelada' : raw.status || 'autorizada'),
      xml_raw: raw.xml_raw || vendaRel?.nfe_xml || null,
      created_at: raw.created_at || vendaRel?.created_at || undefined,
      categoria,
      natureza_operacao: resumo.naturezaOperacao,
      protocolo: vendaRel?.nfe_protocolo || resumo.protocolo,
      qr_code_url: resumo.qrCodeUrl,
      chave_referenciada: resumo.chaveReferenciada,
      venda_id: vendaRel?.id,
      venda_numero: vendaRel?.numero || undefined,
      forma_pagamento: vendaRel?.forma_pagamento || resumo.formaPagamento,
      ambiente: resumo.ambiente,
      origem: 'nfe_importadas',
    });
  }

  // 2. Vendas com coluna fiscal preenchida (recupera emissões anteriores que não gravaram em nfe_importadas)
  for (const v of vendasFiscais) {
    const chaveNorm = limparDigitos(v.nfe_chave);
    if (!chaveNorm) continue;
    const resumo = extrairResumoXmlFiscal(v.nfe_xml);
    const categoria = classificarDocumentoFiscal({
      tipo: v.tipo_documento_fiscal,
      chave_acesso: chaveNorm,
      xml_raw: v.nfe_xml,
    });

    adicionarOuMesclar(chaveNorm, {
      id: `venda-${v.id}`,
      chave_acesso: chaveNorm,
      numero: String(v.nfe_numero || extrairNumeroChave(chaveNorm) || v.numero || '1'),
      serie: extrairSerieChave(chaveNorm),
      emitente_cnpj: limparDigitos(config['empresa_cnpj']),
      emitente_nome: config['empresa_nome'] || config['empresa_nome_fantasia'] || 'Emitente',
      destinatario_cnpj: resumo.destinatarioCnpjCpf || null,
      destinatario_nome: resumo.destinatarioNome || v.cliente_nome || (categoria === 'nfce' ? 'Consumidor Final' : 'Cliente'),
      data_emissao: normalizarDataIso(v.created_at),
      valor_total: Number(v.total || resumo.valorTotal || 0),
      tipo: categoria === 'nfce' ? 'nfce' : 'saida',
      status: String(v.nfe_status || 'autorizada'),
      xml_raw: v.nfe_xml || null,
      created_at: v.created_at || undefined,
      categoria,
      natureza_operacao: resumo.naturezaOperacao,
      protocolo: v.nfe_protocolo || resumo.protocolo,
      qr_code_url: resumo.qrCodeUrl,
      chave_referenciada: resumo.chaveReferenciada,
      venda_id: v.id,
      venda_numero: v.numero || undefined,
      forma_pagamento: v.forma_pagamento || resumo.formaPagamento,
      ambiente: resumo.ambiente,
      origem: 'vendas',
    });
  }

  // 3. Registros locais (localStorage) como último fallback (ex.: homologação offline)
  for (const { vendaId, record } of registrosLocais) {
    const chaveNorm = limparDigitos(record?.chaveAcesso);
    if (!chaveNorm) continue;
    const xmlStr = record.xml && record.xml.trim().startsWith('<') ? record.xml : null;
    const resumo = extrairResumoXmlFiscal(xmlStr);
    const categoria = classificarDocumentoFiscal({
      tipo: record.tipo,
      chave_acesso: chaveNorm,
      xml_raw: xmlStr,
    });

    adicionarOuMesclar(chaveNorm, {
      id: `local-${vendaId}-${chaveNorm.slice(-6)}`,
      chave_acesso: chaveNorm,
      numero: String(record.numero || extrairNumeroChave(chaveNorm) || '1'),
      serie: String(record.serie || extrairSerieChave(chaveNorm) || '1'),
      emitente_cnpj: limparDigitos(config['empresa_cnpj']),
      emitente_nome: config['empresa_nome'] || config['empresa_nome_fantasia'] || 'Emitente',
      destinatario_cnpj: resumo.destinatarioCnpjCpf || null,
      destinatario_nome:
        resumo.destinatarioNome || (categoria === 'nfce' ? 'Consumidor Final' : 'Destinatário'),
      data_emissao: normalizarDataIso(record.dataAutorizacao || resumo.dataAutorizacao),
      valor_total: Number(resumo.valorTotal || 0),
      tipo: categoria === 'nfce' ? 'nfce' : categoria === 'devolucao' ? 'devolucao' : 'saida',
      status: String(record.status || 'autorizada'),
      xml_raw: xmlStr,
      created_at: record.dataAutorizacao,
      categoria,
      natureza_operacao: resumo.naturezaOperacao,
      protocolo: record.protocoloAutorizacao || resumo.protocolo,
      qr_code_url: record.qrCodeUrl || resumo.qrCodeUrl,
      chave_referenciada: resumo.chaveReferenciada,
      venda_id: vendaId,
      forma_pagamento: resumo.formaPagamento,
      ambiente: resumo.ambiente,
      origem: 'local',
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const cmpDate = b.data_emissao.localeCompare(a.data_emissao);
    if (cmpDate !== 0) return cmpDate;
    const cmpCreated = (b.created_at || '').localeCompare(a.created_at || '');
    if (cmpCreated !== 0) return cmpCreated;
    return (parseInt(b.numero, 10) || 0) - (parseInt(a.numero, 10) || 0);
  });
}

export function construirDocumentoParaImpressao(
  doc: DocumentoFiscalHistorico,
  config: Record<string, string> = {},
): { dados: NFeVendaData; resultado: NFeResultado; isNfce: boolean } {
  const isNfce = doc.categoria === 'nfce';
  const isDevolucao = doc.categoria === 'devolucao';
  const xmlStr = doc.xml_raw && doc.xml_raw.trim().startsWith('<') ? doc.xml_raw : null;

  const resumo = extrairResumoXmlFiscal(xmlStr);
  const parsed = xmlStr ? parseNFeXML(xmlStr) : null;

  const numeroNum = parseInt(String(doc.numero || parsed?.numero || '1'), 10) || 1;
  const ambiente =
    resumo.ambiente || (config['nfe_ambiente'] === 'producao' ? 'producao' : 'homologacao');

  const itens = (parsed?.itens || []).map((it, idx) => ({
    id: `hist-item-${idx + 1}`,
    codigo: it.cProd || `ITEM-${idx + 1}`,
    descricao: it.xProd || 'Mercadoria',
    ncm: it.ncm || '87082999',
    cfop: it.cfop || (isDevolucao ? '5411' : '5102'),
    unidade: it.uCom || 'UN',
    quantidade: it.qCom || 1,
    valorUnitario: it.vUnCom || 0,
    valorTotal: it.vProd || 0,
    icmsAliquota: it.pICMS || 0,
    pisAliquota: it.pPIS || 0,
    cofinsAliquota: it.pCOFINS || 0,
  }));

  const valorTotal = Number(doc.valor_total || parsed?.valorTotal || resumo.valorTotal || 0);
  const valorFrete = Number(parsed?.vFreteTotal ?? resumo.valorFrete ?? 0);
  const totalProdutos = Number(
    parsed?.vProdTotal ||
      resumo.valorProdutos ||
      itens.reduce((acc, it) => acc + it.valorTotal, 0) ||
      Math.max(0, valorTotal - valorFrete),
  );

  if (itens.length === 0) {
    itens.push({
      id: 'hist-item-1',
      codigo: 'DOC-1',
      descricao: isDevolucao
        ? 'Mercadoria referente à NF-e de Devolução'
        : isNfce
          ? 'Venda de mercadorias (Cupom Fiscal)'
          : 'Mercadoria referente à NF-e emitida',
      ncm: '87082999',
      cfop: isDevolucao ? config['nfe_devolucao_cfop_estadual'] || '5411' : config['nfe_cfop_padrao'] || '5102',
      unidade: 'UN',
      quantidade: 1,
      valorUnitario: valorTotal,
      valorTotal,
      icmsAliquota: 0,
      pisAliquota: 0,
      cofinsAliquota: 0,
    });
  }

  const chaveRef = resumo.chaveReferenciada || doc.chave_referenciada;
  const qrCodeUrl =
    doc.qr_code_url ||
    resumo.qrCodeUrl ||
    (isNfce
      ? gerarQrCodeNfce(
          doc.chave_acesso,
          ambiente,
          ambiente === 'homologacao'
            ? config['nfce_id_csc_homologacao'] || config['nfce_id_csc']
            : config['nfce_id_csc'],
          ambiente === 'homologacao'
            ? config['nfce_csc_homologacao'] || config['nfce_csc']
            : config['nfce_csc'],
        )
      : undefined);

  const dados: NFeVendaData = {
    vendaId: doc.venda_id || doc.id,
    vendaNumero:
      doc.venda_numero ||
      `${isDevolucao ? 'DEV' : isNfce ? 'CUPOM' : 'NFE'}-${String(numeroNum).padStart(5, '0')}`,
    dataEmissao: doc.data_emissao ? new Date(`${doc.data_emissao}T12:00:00`) : new Date(),
    naturezaOperacao:
      parsed?.natOp ||
      resumo.naturezaOperacao ||
      doc.natureza_operacao ||
      (isDevolucao
        ? 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST'
        : isNfce
          ? 'VENDA AO CONSUMIDOR'
          : 'VENDA DE MERCADORIA'),
    serie: doc.serie || parsed?.serie || '1',
    numero: numeroNum,
    modelo: isNfce ? '65' : '55',
    tipo: isNfce ? 'nfce' : 'nfe',
    finalidade: isDevolucao ? 4 : 1,
    chaveReferenciada: chaveRef,
    chavesReferenciadas: chaveRef ? [chaveRef] : undefined,
    tipoRegistro: isDevolucao ? 'devolucao' : 'saida',
    ambiente,
    formaPagamento:
      doc.forma_pagamento ||
      resumo.formaPagamento ||
      (isDevolucao ? 'Sem Pagamento (Devolução)' : 'À Vista / Cartão / PIX'),
    freteModalidade: valorFrete > 0 ? 0 : 9,
    freteTransportadora: parsed?.transportadoraNome || undefined,
    freteValor: valorFrete,
    totalProdutos,
    totalVenda: valorTotal,
    informacoesAdicionais: parsed?.infCpl || undefined,
    emitente: {
      cnpj: doc.emitente_cnpj || parsed?.emitenteCnpj || config['empresa_cnpj'] || '',
      razaoSocial:
        parsed?.emitenteNome ||
        doc.emitente_nome ||
        config['empresa_nome'] ||
        'G Autopeças & Acessórios',
      nomeFantasia: config['empresa_nome_fantasia'] || config['empresa_nome'] || 'G Autopeças & Acessórios',
      ie: config['empresa_ie'] || 'ISENTO',
      endereco: config['empresa_endereco'] || 'Rua Principal',
      cidade: config['empresa_cidade'] || 'Campo Grande',
      uf: config['empresa_uf'] || 'MS',
      cep: config['empresa_cep'] || '79000-000',
      telefone: config['empresa_telefone'] || '',
      email: config['empresa_email'] || '',
      regimeTributario: config['nfe_regime_tributario'] || '1',
    },
    destinatario: {
      nome:
        resumo.destinatarioNome ||
        doc.destinatario_nome ||
        (isNfce ? 'CONSUMIDOR FINAL' : 'Destinatário não informado'),
      cpfCnpj: resumo.destinatarioCnpjCpf || doc.destinatario_cnpj || '',
      endereco: resumo.destinatarioEndereco,
      bairro: resumo.destinatarioBairro,
      cidade: resumo.destinatarioCidade || config['empresa_cidade'] || 'Campo Grande',
      uf: resumo.destinatarioUf || config['empresa_uf'] || 'MS',
      cep: resumo.destinatarioCep || config['empresa_cep'] || '79000-000',
    },
    itens,
  };

  const statusNorm = (
    ['autorizada', 'rejeitada', 'processando', 'erro', 'cancelada'].includes(doc.status)
      ? doc.status
      : 'autorizada'
  ) as NFeResultado['status'];

  const resultado: NFeResultado = {
    sucesso: statusNorm !== 'erro' && statusNorm !== 'rejeitada',
    status: statusNorm,
    modelo: isNfce ? '65' : '55',
    tipo: isNfce ? 'nfce' : 'nfe',
    chaveAcesso: doc.chave_acesso,
    numero: numeroNum,
    serie: dados.serie,
    protocoloAutorizacao: doc.protocolo || parsed?.nProt || resumo.protocolo || '—',
    dataAutorizacao: resumo.dataAutorizacao || doc.created_at || `${doc.data_emissao}T12:00:00Z`,
    mensagem: `${isNfce ? 'NFC-e' : isDevolucao ? 'NF-e de Devolução' : 'NF-e'} carregada do histórico.`,
    qrCodeUrl,
    xml: doc.xml_raw || undefined,
  };

  return { dados, resultado, isNfce };
}

export type StatusNotaEntrada = 'feito' | 'baixado' | 'cancelada' | 'pendente';

export interface StatusNotaInfo {
  status: StatusNotaEntrada;
  label: string;
  descricao: string;
  xmlRaw?: string | null;
  numero?: string;
  dataEmissao?: string;
}

export function resolverStatusNotaEntrada(params: {
  statusBanco?: string | null;
  statusDFe?: string | null;
  importadaNoEstoque?: boolean;
  temLoteNoEstoque?: boolean;
  temLancamentoFinanceiro?: boolean;
  temXml?: boolean;
  xmlRaw?: string | null;
  numero?: string;
  dataEmissao?: string;
}): StatusNotaInfo {
  const statusBanco = (params.statusBanco || '').toLowerCase();
  const statusDFe = (params.statusDFe || '').toLowerCase();
  const base = {
    xmlRaw: params.xmlRaw,
    numero: params.numero,
    dataEmissao: params.dataEmissao,
  };

  if (statusBanco === 'cancelada' || statusDFe === 'cancelada') {
    return {
      ...base,
      status: 'cancelada',
      label: 'Cancelada',
      descricao: 'Nota cancelada na SEFAZ',
    };
  }

  if (
    statusBanco === 'processada' ||
    Boolean(params.importadaNoEstoque) ||
    Boolean(params.temLoteNoEstoque) ||
    Boolean(params.temLancamentoFinanceiro)
  ) {
    return {
      ...base,
      status: 'feito',
      label: 'Feito',
      descricao: 'Nota já baixada e lançada no estoque',
    };
  }

  const temXmlValido = Boolean(params.temXml) || Boolean(params.xmlRaw && params.xmlRaw.includes('<infNFe'));
  if (statusBanco === 'baixada' || temXmlValido) {
    return {
      ...base,
      status: 'baixado',
      label: 'Baixado',
      descricao: 'XML já baixado no sistema (aguardando dar entrada)',
    };
  }

  return {
    ...base,
    status: 'pendente',
    label: 'Pendente',
    descricao: 'Ainda não baixada nem lançada no estoque',
  };
}
