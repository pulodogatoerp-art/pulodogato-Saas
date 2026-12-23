import { supabase } from '@/integrations/supabase/client';
import { calcularDvChave } from './nfeService';
import { todayIsoDate } from './financeiroService';

const DEFAULT_BRIDGE_URL = (import.meta.env?.VITE_SEFAZ_BRIDGE_URL || 'http://127.0.0.1:8765').replace(/\/+$/, '');
const BRIDGE_URL_STORAGE_KEY = 'pulodogato_especialista_bridge_url';
const SUPABASE_URL_FALLBACK = 'https://kxloxvlguxvvqckiahur.supabase.co';
const SUPABASE_KEY_FALLBACK = 'sb_publishable_Ml4kZ3wdccfCZ_TAiu1tzg__-mgizb7';

export interface ChaveDecodificada {
  valida: boolean;
  motivoInvalido?: string;
  chaveLimpa: string;
  chaveFormatada: string;
  cUF: string;
  ufSigla: string;
  anoMes: string;
  cnpjEmitente: string;
  modelo: string;
  modeloNome: string;
  serie: string;
  numero: string;
  tipoEmissao: string;
  codigoNumerico: string;
  digitoVerificador: number;
}

export interface NotaRecebidaDFe {
  chaveAcesso: string;
  numero: string;
  serie: string;
  emitenteNome: string;
  emitenteCnpj: string;
  destinatarioCnpj: string;
  dataEmissao: string;
  valorTotal: number;
  status: 'autorizada' | 'cancelada' | 'pendente';
  temXmlLocal: boolean;
  temXmlCompleto?: boolean;
  xmlRaw?: string;
  baixadaNoBanco?: boolean;
  importadaNoEstoque?: boolean;
  tipoDocumento?: 'procNFe' | 'resNFe' | 'local';
  nsu?: string;
}

export interface ResultadoConsultaDFe {
  notas: NotaRecebidaDFe[];
  origem: 'sefaz_local' | 'sefaz_edge' | 'focus_api' | 'cache_local';
  cStat?: string;
  xMotivo?: string;
  aviso?: string;
  ultNSU: string;
  maxNSU: string;
  temMaisPaginas: boolean;
  ultimaSync?: string;
  ponteLocalDisponivel: boolean;
}

export interface ResultadoBaixaLoteItem {
  chaveAcesso: string;
  ok: boolean;
  xmlText?: string;
  origem?: 'sefaz_dfe' | 'banco_local' | 'memoria' | 'focus_api';
  cStat?: string;
  manifestada?: boolean;
  erro?: string;
}

export interface ResultadoBaixaLote {
  total: number;
  baixados: number;
  erros: number;
  resultados: ResultadoBaixaLoteItem[];
}

const UF_CODIGOS: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

async function getBridgeHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // segue sem token se sessão indisponível
  }
  return headers;
}

export function getPonteLocalUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_BRIDGE_URL;
  try {
    return (window.localStorage.getItem(BRIDGE_URL_STORAGE_KEY) || DEFAULT_BRIDGE_URL).replace(/\/+$/, '');
  } catch {
    return DEFAULT_BRIDGE_URL;
  }
}

let bridgeHasServerVault = false;

export function ponteTemCofreA1Servidor(): boolean {
  return bridgeHasServerVault;
}

export async function verificarPonteSefazLocal(): Promise<boolean> {
  const url = getPonteLocalUrl();
  // Em produção HTTPS, o navegador bloqueia http:// local (Mixed Content); falha rápido para usar Edge Function
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && /^http:\/\//i.test(url)) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch(`${url}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    bridgeHasServerVault = Boolean(data?.a1_vault_configured);
    return Boolean(data?.ok && data?.sefaz_dfe_available);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function getSupabaseBridgeConfig() {
  const supabaseUrl =
    import.meta.env?.VITE_SUPABASE_URL ||
    import.meta.env?.NEXT_PUBLIC_SUPABASE_URL ||
    SUPABASE_URL_FALLBACK;
  const supabaseKey =
    import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env?.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    SUPABASE_KEY_FALLBACK;

  let accessToken = '';
  try {
    const { data } = await supabase.auth.getSession();
    accessToken = data?.session?.access_token || '';
  } catch {
    accessToken = '';
  }

  return {
    supabase_url: supabaseUrl,
    supabase_key: supabaseKey,
    supabase_access_token: accessToken,
  };
}

let a1PfxCache: { arquivo: string; pfxBase64: string } | null = null;

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

async function getCredenciaisA1Cache(): Promise<{ pfxBase64?: string; pfxPassword?: string }> {
  // Quando o cofre AES-256-GCM do servidor Oracle está ativo, o navegador nunca baixa .pfx nem lê a senha
  if (bridgeHasServerVault) {
    return {};
  }
  try {
    const { data: rows } = await (supabase as any)
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['nfe_certificado_arquivo', 'nfe_certificado_senha']);

    const cfgMap: Record<string, string> = {};
    (rows ?? []).forEach((r: any) => {
      cfgMap[r.chave] = r.valor;
    });

    const arquivo = (cfgMap.nfe_certificado_arquivo || '').trim();
    const pfxPassword = (cfgMap.nfe_certificado_senha || '').trim() || undefined;

    if (a1PfxCache && a1PfxCache.pfxBase64 && (!arquivo || a1PfxCache.arquivo === arquivo)) {
      return { pfxBase64: a1PfxCache.pfxBase64, pfxPassword };
    }

    const candidatos: string[] = [];
    if (arquivo) candidatos.push(arquivo);

    try {
      const { data: lista } = await supabase.storage.from('certificados-a1').list('empresa', { limit: 15 });
      for (const item of lista ?? []) {
        if (item?.name && /\.(pfx|p12)$/i.test(item.name) && !candidatos.includes(item.name)) {
          candidatos.push(item.name);
        }
      }
    } catch {
      // ignora erro de listagem e tenta caminho direto
    }

    for (const nome of candidatos) {
      try {
        const { data: fileBlob, error: dlErr } = await supabase.storage
          .from('certificados-a1')
          .download(`empresa/${nome}`);
        if (!dlErr && fileBlob) {
          const pfxBase64 = await blobToBase64(fileBlob);
          if (pfxBase64) {
            a1PfxCache = { arquivo: nome, pfxBase64 };
            return { pfxBase64, pfxPassword };
          }
        }
      } catch {
        continue;
      }
    }

    return { pfxPassword };
  } catch {
    return {};
  }
}

// Formata chave em 11 grupos de 4 dígitos
export function formatarChave44(chave: string): string {
  const limpo = chave.replace(/\D/g, '').slice(0, 44);
  return limpo.replace(/(\d{4})/g, '$1 ').trim();
}

// Formata CNPJ (00.000.000/0000-00)
export function formatarCnpj(cnpj: string): string {
  const limpo = cnpj.replace(/\D/g, '').padStart(14, '0').slice(0, 14);
  return limpo.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

// Decodifica e valida a estrutura da chave de 44 dígitos da SEFAZ
export function decodificarChaveAcesso(chaveRaw: string): ChaveDecodificada {
  const chaveLimpa = chaveRaw.replace(/\D/g, '');

  if (chaveLimpa.length !== 44) {
    return {
      valida: false,
      motivoInvalido: `A chave possui ${chaveLimpa.length} dígitos (o padrão oficial da SEFAZ exige exatamente 44 dígitos).`,
      chaveLimpa,
      chaveFormatada: formatarChave44(chaveLimpa),
      cUF: '', ufSigla: '', anoMes: '', cnpjEmitente: '', modelo: '', modeloNome: '', serie: '', numero: '', tipoEmissao: '', codigoNumerico: '', digitoVerificador: 0,
    };
  }

  const cUF = chaveLimpa.slice(0, 2);
  const ano = '20' + chaveLimpa.slice(2, 4);
  const mes = chaveLimpa.slice(4, 6);
  const cnpjEmitente = chaveLimpa.slice(6, 20);
  const modelo = chaveLimpa.slice(20, 22);
  const serie = chaveLimpa.slice(22, 25);
  const numero = String(parseInt(chaveLimpa.slice(25, 34), 10));
  const tipoEmissao = chaveLimpa.slice(34, 35);
  const codigoNumerico = chaveLimpa.slice(35, 43);
  const dvEsperado = parseInt(chaveLimpa.slice(43, 44), 10);

  const dvCalculado = calcularDvChave(chaveLimpa.slice(0, 43));
  const dvValido = dvCalculado === dvEsperado;

  const ufSigla = UF_CODIGOS[cUF] || 'BR';
  const modeloNome = modelo === '55' ? 'NF-e (Modelo 55)' : modelo === '65' ? 'NFC-e (Modelo 65)' : `Modelo ${modelo}`;

  return {
    valida: dvValido,
    motivoInvalido: dvValido ? undefined : `Dígito verificador inválido (calculado: ${dvCalculado}, informado: ${dvEsperado}). Verifique a chave digitada.`,
    chaveLimpa,
    chaveFormatada: formatarChave44(chaveLimpa),
    cUF,
    ufSigla,
    anoMes: `${mes}/${ano}`,
    cnpjEmitente: formatarCnpj(cnpjEmitente),
    modelo,
    modeloNome,
    serie,
    numero,
    tipoEmissao,
    codigoNumerico,
    digitoVerificador: dvEsperado,
  };
}

// Busca o XML real de uma NF-e por chave de acesso diretamente da SEFAZ / Focus NFe
export async function baixarXmlSefazPorChave(params: {
  chaveAcesso: string;
  cnpjDestinatario: string;
  ufEmitente?: string;
  tokenFocus?: string;
  ambiente?: 'homologacao' | 'producao';
  manifestarCiencia?: boolean;
}): Promise<{ xmlText: string; origem: 'focus_api' | 'sefaz_dfe' | 'banco_local' }> {
  const chaveLimpa = params.chaveAcesso.replace(/\D/g, '');
  if (chaveLimpa.length !== 44) {
    throw new Error('Chave de acesso inválida. Deve conter exatamente 44 dígitos numéricos.');
  }

  const dec = decodificarChaveAcesso(chaveLimpa);
  if (!dec.valida && dec.motivoInvalido) {
    throw new Error(dec.motivoInvalido);
  }

  // 1. Verificar se o XML real já foi salvo anteriormente no banco local
  try {
    const { data: notaExistente } = await (supabase as any)
      .from('nfe_importadas')
      .select('xml_raw, chave_acesso')
      .eq('chave_acesso', chaveLimpa)
      .maybeSingle();

    if (
      notaExistente?.xml_raw &&
      notaExistente.xml_raw.includes('<infNFe') &&
      !notaExistente.xml_raw.includes('SEFAZ_DFe_Distribuicao_v4.00')
    ) {
      return { xmlText: notaExistente.xml_raw, origem: 'banco_local' };
    }
  } catch (err) {
    console.warn('Consulta no banco local aviso:', err);
  }

  // 2. Tenta primeiro via Ponte Local Python HTTP/1.1 mTLS (evita bloqueio HTTP/2 da SEFAZ na nuvem)
  let erroPonteLocal = '';
  try {
    if (await verificarPonteSefazLocal()) {
      const [bridgeConfig, credsA1, bridgeHeaders] = await Promise.all([
        getSupabaseBridgeConfig(),
        getCredenciaisA1Cache(),
        getBridgeHeaders(),
      ]);
      const resBridge = await fetch(`${getPonteLocalUrl()}/sefaz-dfe/baixar`, {
        method: 'POST',
        headers: bridgeHeaders,
        body: JSON.stringify({
          chaveAcesso: chaveLimpa,
          cnpjDestinatario: params.cnpjDestinatario,
          ufEmitente: params.ufEmitente,
          ambiente: 'producao',
          manifestarCiencia: params.manifestarCiencia ?? true,
          pfxBase64: credsA1.pfxBase64,
          pfxPassword: credsA1.pfxPassword,
          config: bridgeConfig,
        }),
      });
      const bodyBridge = await resBridge.json().catch(() => null);
      if (resBridge.ok && bodyBridge?.ok && bodyBridge?.xmlText?.includes('<infNFe')) {
        return { xmlText: bodyBridge.xmlText, origem: 'sefaz_dfe' };
      }
      if (bodyBridge?.erro) {
        erroPonteLocal = bodyBridge.erro;
      } else if (bodyBridge?.eventoCStat || bodyBridge?.eventoMotivo) {
        erroPonteLocal = `Ciência 210210 (${bodyBridge.eventoCStat || '—'}): ${bodyBridge.eventoMotivo || ''}`;
      }
    }
  } catch (errBridge: any) {
    erroPonteLocal = errBridge?.message || '';
  }

  // 3. Fallback: Edge Function `sefaz-dfe`
  try {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke('sefaz-dfe', {
      body: {
        action: 'baixar',
        chaveAcesso: chaveLimpa,
        cnpjDestinatario: params.cnpjDestinatario,
        tokenFocus: params.tokenFocus?.trim() || undefined,
        ambiente: 'producao',
      },
    });

    if (!fnErr && fnData?.xmlText && fnData.xmlText.includes('<infNFe')) {
      return { xmlText: fnData.xmlText, origem: fnData.origem || 'sefaz_dfe' };
    }
    if (fnData?.error) {
      throw new Error(fnData.error);
    }
    if (fnErr) {
      const ctx = (fnErr as any)?.context;
      if (ctx instanceof Response) {
        const errBody = await ctx.json().catch(() => null);
        if (errBody?.error) throw new Error(errBody.error);
      }
      throw new Error(fnErr.message);
    }
  } catch (edgeErr: any) {
    if (!params.tokenFocus || !params.tokenFocus.trim()) {
      throw new Error(
        erroPonteLocal ||
          edgeErr?.message ||
          `Chave decodificada (NF nº ${dec.numero} · Série ${dec.serie} · CNPJ ${dec.cnpjEmitente}), mas não foi possível baixar o XML da SEFAZ.`
      );
    }
  }

  // 4. Fallback: Focus NFe direta
  if (params.tokenFocus && params.tokenFocus.trim()) {
    try {
      const endpointPrefix =
        params.ambiente === 'homologacao'
          ? 'https://homologacao.focusnfe.com.br/v2'
          : 'https://api.focusnfe.com.br/v2';

      const resRecebida = await fetch(`${endpointPrefix}/nfes_recebidas/${chaveLimpa}.xml`, {
        method: 'GET',
        headers: {
          Authorization: `Basic ${btoa(`${params.tokenFocus.trim()}:`)}`,
          Accept: 'application/xml, text/xml',
        },
      });

      if (resRecebida.ok) {
        const xml = await resRecebida.text();
        if (xml.includes('<infNFe')) {
          return { xmlText: xml, origem: 'sefaz_dfe' };
        }
      }

      const resEmitida = await fetch(`${endpointPrefix}/nfe/${chaveLimpa}?completa=1`, {
        method: 'GET',
        headers: {
          Authorization: `Basic ${btoa(`${params.tokenFocus.trim()}:`)}`,
          Accept: 'application/json, application/xml',
        },
      });

      if (resEmitida.ok) {
        const contentType = resEmitida.headers.get('content-type') || '';
        if (contentType.includes('xml')) {
          const xml = await resEmitida.text();
          if (xml.includes('<infNFe')) {
            return { xmlText: xml, origem: 'focus_api' };
          }
        } else {
          const body = await resEmitida.json();
          if (body.caminho_xml_nota_fiscal) {
            const xmlRes = await fetch(`https://api.focusnfe.com.br${body.caminho_xml_nota_fiscal}`);
            if (xmlRes.ok) {
              const xml = await xmlRes.text();
              if (xml.includes('<infNFe')) {
                return { xmlText: xml, origem: 'focus_api' };
              }
            }
          }
        }
      }
    } catch (apiErr) {
      console.warn('API Focus NFe falhou:', apiErr);
    }

    throw new Error(
      `Chave válida (NF nº ${dec.numero} · CNPJ ${dec.cnpjEmitente}), mas a API Focus NFe não retornou o XML dos itens. Verifique se o Token está correto e com DF-e (NF-es Recebidas) habilitado, ou faça o upload do arquivo .xml da nota.`
    );
  }

  throw new Error(
    erroPonteLocal ||
      `Chave decodificada (NF nº ${dec.numero} · Série ${dec.serie} · CNPJ ${dec.cnpjEmitente}), porém não foi possível baixar o XML direto da SEFAZ.`
  );
}

function mergeNotasDFe(base: NotaRecebidaDFe[], novas: NotaRecebidaDFe[]): NotaRecebidaDFe[] {
  const map = new Map<string, NotaRecebidaDFe>();
  for (const item of [...base, ...novas]) {
    const ch = String(item.chaveAcesso || '').replace(/\D/g, '');
    if (ch.length !== 44) continue;
    const prev = map.get(ch);
    if (!prev) {
      map.set(ch, { ...item, chaveAcesso: ch });
      continue;
    }
    const xmlRaw = item.xmlRaw || prev.xmlRaw;
    const temXmlLocal = Boolean(item.temXmlLocal || prev.temXmlLocal || (xmlRaw && xmlRaw.includes('<infNFe')));
    const temXmlCompleto = Boolean(item.temXmlCompleto || prev.temXmlCompleto || temXmlLocal);
    const importadaNoEstoque = Boolean(item.importadaNoEstoque || prev.importadaNoEstoque);
    const baixadaNoBanco = Boolean(item.baixadaNoBanco || prev.baixadaNoBanco || temXmlLocal);
    map.set(ch, {
      ...prev,
      ...item,
      chaveAcesso: ch,
      emitenteNome:
        item.emitenteNome && !item.emitenteNome.startsWith('Fornecedor ')
          ? item.emitenteNome
          : prev.emitenteNome || item.emitenteNome,
      valorTotal: item.valorTotal > 0 ? item.valorTotal : prev.valorTotal,
      status: item.status === 'cancelada' || prev.status === 'cancelada' ? 'cancelada' : item.status,
      temXmlLocal,
      temXmlCompleto,
      xmlRaw,
      baixadaNoBanco,
      importadaNoEstoque,
      tipoDocumento: temXmlCompleto ? (item.tipoDocumento === 'local' ? 'local' : 'procNFe') : (item.tipoDocumento || prev.tipoDocumento),
      nsu: item.nsu || prev.nsu,
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const da = `${a.dataEmissao || ''}|${a.nsu || ''}|${a.numero || ''}`;
    const db = `${b.dataEmissao || ''}|${b.nsu || ''}|${b.numero || ''}`;
    return db.localeCompare(da);
  });
}

async function salvarCacheDFe(notas: NotaRecebidaDFe[], ultNSU: string, maxNSU: string, ultimaSync: string) {
  try {
    // Armazena apenas metadados leves no cache (XML bruto fica em `nfe_importadas.xml_raw`)
    const leves = notas.slice(0, 150).map(({ xmlRaw: _omit, ...rest }) => rest);
    await (supabase as any).from('configuracoes').upsert(
      [
        { chave: 'sefaz_dfe_cache_notas', valor: JSON.stringify(leves), updated_at: ultimaSync },
        { chave: 'sefaz_dfe_ult_nsu', valor: ultNSU, updated_at: ultimaSync },
        { chave: 'sefaz_dfe_max_nsu', valor: maxNSU, updated_at: ultimaSync },
        { chave: 'sefaz_dfe_ultima_sync', valor: ultimaSync, updated_at: ultimaSync },
      ],
      { onConflict: 'chave' }
    );
  } catch (err) {
    console.warn('Não foi possível salvar cache DistDFe:', err);
  }
}

// Lista e sincroniza notas fiscais emitidas contra o CNPJ na SEFAZ (com NSU + cache)
export async function consultarNotasEmitidasContraCnpj(params: {
  cnpjDestinatario: string;
  ufEmitente?: string;
  tokenFocus?: string;
  ambiente?: 'homologacao' | 'producao';
  forcarSefaz?: boolean;
  reiniciarNsu?: boolean;
  ultNSU?: string;
}): Promise<ResultadoConsultaDFe> {
  const cnpjLimpo = params.cnpjDestinatario.replace(/\D/g, '');
  const ponteLocalDisponivel = await verificarPonteSefazLocal();

  // 1. Lê cache persistido e notas já registradas em `nfe_importadas`
  let cacheNotas: NotaRecebidaDFe[] = [];
  let cacheUltNsu = '000000000000000';
  let cacheMaxNsu = '000000000000000';
  let cacheSync = '';

  try {
    const { data: cfgRows } = await (supabase as any)
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['sefaz_dfe_cache_notas', 'sefaz_dfe_ult_nsu', 'sefaz_dfe_max_nsu', 'sefaz_dfe_ultima_sync']);
    const cfgMap: Record<string, string> = {};
    (cfgRows ?? []).forEach((r: any) => {
      cfgMap[r.chave] = r.valor;
    });
    if (cfgMap.sefaz_dfe_cache_notas) {
      const parsed = JSON.parse(cfgMap.sefaz_dfe_cache_notas);
      if (Array.isArray(parsed)) cacheNotas = parsed;
    }
    if (cfgMap.sefaz_dfe_ult_nsu) cacheUltNsu = cfgMap.sefaz_dfe_ult_nsu.padStart(15, '0');
    if (cfgMap.sefaz_dfe_max_nsu) cacheMaxNsu = cfgMap.sefaz_dfe_max_nsu.padStart(15, '0');
    if (cfgMap.sefaz_dfe_ultima_sync) cacheSync = cfgMap.sefaz_dfe_ultima_sync;
  } catch (err) {
    console.warn('Erro ao ler cache DistDFe:', err);
  }

  const [locaisRes, lotesRes, finRes] = await Promise.all([
    (supabase as any)
      .from('nfe_importadas')
      .select('*')
      .eq('tipo', 'entrada')
      .order('data_emissao', { ascending: false })
      .limit(100),
    (async () => {
      try {
        return await (supabase as any)
          .from('lotes')
          .select('nfe_chave')
          .not('nfe_chave', 'is', null);
      } catch {
        return { data: [] };
      }
    })(),
    (async () => {
      try {
        return await (supabase as any)
          .from('financeiro_contas_pagar')
          .select('nfe_chave')
          .not('nfe_chave', 'is', null);
      } catch {
        return { data: [] };
      }
    })(),
  ]);

  const locais = locaisRes?.data ?? [];
  const chavesJaProcessadas = new Set<string>();
  for (const row of [...(lotesRes?.data ?? []), ...(finRes?.data ?? [])]) {
    const ch = String(row?.nfe_chave || '').replace(/\D/g, '');
    if (ch.length === 44) chavesJaProcessadas.add(ch);
  }

  const notasLocais: NotaRecebidaDFe[] = (locais ?? []).map((n: any) => {
    const chLimpa = String(n.chave_acesso || '').replace(/\D/g, '');
    const temXmlValido = Boolean(n.xml_raw && n.xml_raw.includes('<infNFe'));
    const jaProcessada = n.status === 'processada' || chavesJaProcessadas.has(chLimpa);
    return {
      chaveAcesso: n.chave_acesso,
      numero: n.numero || '1',
      serie: n.serie || '1',
      emitenteNome: n.emitente_nome || 'FORNECEDOR',
      emitenteCnpj: n.emitente_cnpj || '',
      destinatarioCnpj: n.destinatario_cnpj || cnpjLimpo,
      dataEmissao: n.data_emissao,
      valorTotal: Number(n.valor_total || 0),
      status: (n.status === 'cancelada' ? 'cancelada' : 'autorizada') as any,
      temXmlLocal: temXmlValido,
      temXmlCompleto: temXmlValido,
      xmlRaw: temXmlValido ? n.xml_raw : undefined,
      baixadaNoBanco: n.status === 'baixada' || jaProcessada || temXmlValido,
      importadaNoEstoque: jaProcessada,
      tipoDocumento: 'local',
    };
  });

  const baseCombinada = mergeNotasDFe(cacheNotas, notasLocais).map((n) => {
    const chLimpa = String(n.chaveAcesso || '').replace(/\D/g, '');
    return chavesJaProcessadas.has(chLimpa)
      ? { ...n, importadaNoEstoque: true, baixadaNoBanco: true }
      : n;
  });
  const deveConsultarSefaz = Boolean(params.forcarSefaz) || baseCombinada.length === 0;

  if (!deveConsultarSefaz) {
    return {
      notas: baseCombinada,
      origem: 'cache_local',
      ultNSU: cacheUltNsu,
      maxNSU: cacheMaxNsu,
      temMaisPaginas: Number(cacheUltNsu) < Number(cacheMaxNsu),
      ultimaSync: cacheSync || undefined,
      ponteLocalDisponivel,
    };
  }

  const nsuParaConsultar = params.reiniciarNsu
    ? '000000000000000'
    : (params.ultNSU || cacheUltNsu || '000000000000000').padStart(15, '0');

  // 2. Consulta SEFAZ via Ponte Local HTTP/1.1 mTLS
  let avisoBridge = '';
  if (ponteLocalDisponivel && cnpjLimpo.length === 14) {
    try {
      const [bridgeConfig, credsA1, bridgeHeaders] = await Promise.all([
        getSupabaseBridgeConfig(),
        getCredenciaisA1Cache(),
        getBridgeHeaders(),
      ]);
      const res = await fetch(`${getPonteLocalUrl()}/sefaz-dfe/listar`, {
        method: 'POST',
        headers: bridgeHeaders,
        body: JSON.stringify({
          cnpjDestinatario: cnpjLimpo,
          ufEmitente: params.ufEmitente,
          ambiente: 'producao',
          ultNSU: nsuParaConsultar,
          maxPaginas: 10,
          pfxBase64: credsA1.pfxBase64,
          pfxPassword: credsA1.pfxPassword,
          config: bridgeConfig,
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        const vindasSefaz: NotaRecebidaDFe[] = (body.notas || []).map((n: any) => ({
          chaveAcesso: n.chaveAcesso,
          numero: String(n.numero || '1'),
          serie: String(n.serie || '001'),
          emitenteNome: n.emitenteNome || 'Fornecedor',
          emitenteCnpj: n.emitenteCnpj || '',
          destinatarioCnpj: n.destinatarioCnpj || cnpjLimpo,
          dataEmissao: n.dataEmissao || todayIsoDate(),
          valorTotal: Number(n.valorTotal || 0),
          status: n.status === 'cancelada' ? 'cancelada' : 'autorizada',
          temXmlLocal: Boolean(n.temXmlCompleto && n.xmlText),
          temXmlCompleto: Boolean(n.temXmlCompleto),
          xmlRaw: n.xmlText || undefined,
          tipoDocumento: n.tipoDocumento || (n.temXmlCompleto ? 'procNFe' : 'resNFe'),
          nsu: n.nsu,
        }));

        const combinadas = mergeNotasDFe(baseCombinada, vindasSefaz);
        const novoUltNsu = String(body.ultNSU || nsuParaConsultar).padStart(15, '0');
        const novoMaxNsu = String(body.maxNSU || novoUltNsu).padStart(15, '0');
        const agoraIso = new Date().toISOString();

        await salvarCacheDFe(combinadas, novoUltNsu, novoMaxNsu, agoraIso);

        return {
          notas: combinadas,
          origem: 'sefaz_local',
          cStat: body.cStat,
          xMotivo: body.xMotivo,
          aviso: body.aviso || undefined,
          ultNSU: novoUltNsu,
          maxNSU: novoMaxNsu,
          temMaisPaginas: Boolean(body.temMaisPaginas),
          ultimaSync: agoraIso,
          ponteLocalDisponivel: true,
        };
      }
      if (body?.erro) {
        avisoBridge = body.erro;
      }
    } catch (err: any) {
      avisoBridge = err?.message || 'Erro de comunicação com a ponte local SEFAZ.';
    }
  }

  // 3. Fallback: Focus NFe ou Edge Function `sefaz-dfe`
  if (params.tokenFocus && params.tokenFocus.trim()) {
    try {
      const endpoint =
        params.ambiente === 'homologacao'
          ? `https://homologacao.focusnfe.com.br/v2/nfes_recebidas?cnpj=${cnpjLimpo}`
          : `https://api.focusnfe.com.br/v2/nfes_recebidas?cnpj=${cnpjLimpo}`;

      const res = await fetch(endpoint, {
        headers: { Authorization: `Basic ${btoa(`${params.tokenFocus.trim()}:`)}` },
      });
      if (res.ok) {
        const body = await res.json();
        if (Array.isArray(body)) {
          const focusNotas: NotaRecebidaDFe[] = body.map((item: any) => ({
            chaveAcesso: item.chave_nfe || item.chave,
            numero: String(item.numero || '1'),
            serie: String(item.serie || '1'),
            emitenteNome: item.nome_emitente || 'Fornecedor',
            emitenteCnpj: item.cnpj_emitente || '',
            destinatarioCnpj: cnpjLimpo,
            dataEmissao: (item.data_emissao || new Date().toISOString()).split('T')[0],
            valorTotal: Number(item.valor_total || 0),
            status: item.situacao === 'cancelada' ? 'cancelada' : 'autorizada',
            temXmlLocal: false,
            temXmlCompleto: false,
            nsu: item.nsu,
          }));
          const combinadas = mergeNotasDFe(baseCombinada, focusNotas);
          const agoraIso = new Date().toISOString();
          await salvarCacheDFe(combinadas, cacheUltNsu, cacheMaxNsu, agoraIso);
          return {
            notas: combinadas,
            origem: 'focus_api',
            ultNSU: cacheUltNsu,
            maxNSU: cacheMaxNsu,
            temMaisPaginas: false,
            ultimaSync: agoraIso,
            ponteLocalDisponivel,
          };
        }
      }
    } catch (e) {
      console.warn('Erro ao consultar DFe Focus:', e);
    }
  }

  // 4. Fallback Edge Function `sefaz-dfe` (caso ponte local não esteja rodando)
  if (!ponteLocalDisponivel && cnpjLimpo.length === 14) {
    try {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('sefaz-dfe', {
        body: {
          action: 'listar',
          cnpjDestinatario: cnpjLimpo,
          tokenFocus: params.tokenFocus?.trim() || undefined,
          ambiente: 'producao',
          ultNSU: nsuParaConsultar,
        },
      });
      if (!fnErr && Array.isArray(fnData?.notas)) {
        const combinadas = mergeNotasDFe(baseCombinada, fnData.notas);
        return {
          notas: combinadas,
          origem: 'sefaz_edge',
          ultNSU: cacheUltNsu,
          maxNSU: cacheMaxNsu,
          temMaisPaginas: false,
          ultimaSync: new Date().toISOString(),
          ponteLocalDisponivel: false,
        };
      }
      if (fnData?.error) {
        avisoBridge = fnData.error;
      }
    } catch (edgeErr: any) {
      avisoBridge = avisoBridge || edgeErr?.message || '';
    }
  }

  return {
    notas: baseCombinada,
    origem: 'cache_local',
    aviso:
      avisoBridge ||
      (!ponteLocalDisponivel
        ? 'Ponte local HTTP/1.1 SEFAZ offline na porta 8765. Inicie o serviço local (`agente_autopecas.py --serve`) ou configure o Token Focus NFe para listar direto da SEFAZ.'
        : undefined),
    ultNSU: cacheUltNsu,
    maxNSU: cacheMaxNsu,
    temMaisPaginas: Number(cacheUltNsu) < Number(cacheMaxNsu),
    ultimaSync: cacheSync || undefined,
    ponteLocalDisponivel,
  };
}

// Mantém assinatura retrocompatível retornando apenas o array de notas
export async function listarNotasEmitidasContraCnpj(params: {
  cnpjDestinatario: string;
  tokenFocus?: string;
  ambiente?: 'homologacao' | 'producao';
}): Promise<NotaRecebidaDFe[]> {
  const res = await consultarNotasEmitidasContraCnpj(params);
  return res.notas;
}

// Baixa os XMLs completos de múltiplas NF-es em lote
export async function baixarXmlSefazEmLote(params: {
  chaves: string[];
  cnpjDestinatario: string;
  ufEmitente?: string;
  tokenFocus?: string;
  ambiente?: 'homologacao' | 'producao';
  manifestarCiencia?: boolean;
  xmlsEmMemoria?: Record<string, string>;
  onProgress?: (atual: number, total: number, chaveAtual: string) => void;
}): Promise<ResultadoBaixaLote> {
  const chavesUnicas = Array.from(
    new Set(params.chaves.map((c) => c.replace(/\D/g, '')).filter((c) => c.length === 44))
  );

  const resultadosMap = new Map<string, ResultadoBaixaLoteItem>();
  const chavesParaConsultar: string[] = [];

  // 1. Aproveita XMLs já em memória
  for (const ch of chavesUnicas) {
    const xmlMem = params.xmlsEmMemoria?.[ch];
    if (xmlMem && xmlMem.includes('<infNFe') && !xmlMem.includes('SEFAZ_DFe_Distribuicao_v4.00')) {
      resultadosMap.set(ch, { chaveAcesso: ch, ok: true, xmlText: xmlMem, origem: 'memoria' });
    } else {
      chavesParaConsultar.push(ch);
    }
  }

  // 2. Aproveita XMLs reais já salvos no banco local
  if (chavesParaConsultar.length > 0) {
    try {
      const { data: existentes } = await (supabase as any)
        .from('nfe_importadas')
        .select('chave_acesso, xml_raw')
        .in('chave_acesso', chavesParaConsultar);

      const encontradosLocal = new Set<string>();
      for (const row of existentes ?? []) {
        if (
          row?.xml_raw &&
          row.xml_raw.includes('<infNFe') &&
          !row.xml_raw.includes('SEFAZ_DFe_Distribuicao_v4.00')
        ) {
          resultadosMap.set(row.chave_acesso, {
            chaveAcesso: row.chave_acesso,
            ok: true,
            xmlText: row.xml_raw,
            origem: 'banco_local',
          });
          encontradosLocal.add(row.chave_acesso);
        }
      }
      for (let i = chavesParaConsultar.length - 1; i >= 0; i--) {
        if (encontradosLocal.has(chavesParaConsultar[i])) {
          chavesParaConsultar.splice(i, 1);
        }
      }
    } catch (err) {
      console.warn('Aviso ao consultar XMLs em lote no banco local:', err);
    }
  }

  let concluidas = resultadosMap.size;
  const total = chavesUnicas.length;
  if (params.onProgress && concluidas > 0) {
    params.onProgress(concluidas, total, chavesUnicas[0] || '');
  }

  // 3. Baixa chaves faltantes via Ponte Local (em blocos de 10 para atualizar progresso) ou fallback individual
  if (chavesParaConsultar.length > 0) {
    const ponteOk = await verificarPonteSefazLocal();
    if (ponteOk) {
      const [bridgeConfig, credsA1, bridgeHeaders] = await Promise.all([
        getSupabaseBridgeConfig(),
        getCredenciaisA1Cache(),
        getBridgeHeaders(),
      ]);
      const BLOCO = 10;
      for (let i = 0; i < chavesParaConsultar.length; i += BLOCO) {
        const chunk = chavesParaConsultar.slice(i, i + BLOCO);
        params.onProgress?.(concluidas, total, chunk[0]);
        try {
          const res = await fetch(`${getPonteLocalUrl()}/sefaz-dfe/baixar-lote`, {
            method: 'POST',
            headers: bridgeHeaders,
            body: JSON.stringify({
              chaves: chunk,
              cnpjDestinatario: params.cnpjDestinatario,
              ufEmitente: params.ufEmitente,
              ambiente: 'producao',
              manifestarCiencia: params.manifestarCiencia ?? true,
              pfxBase64: credsA1.pfxBase64,
              pfxPassword: credsA1.pfxPassword,
              config: bridgeConfig,
            }),
          });
          const body = await res.json().catch(() => null);
          if (res.ok && Array.isArray(body?.resultados)) {
            for (const item of body.resultados) {
              const erroDetalhado =
                item.erro ||
                (item.eventoCStat || item.eventoMotivo
                  ? `Ciência 210210 (${item.eventoCStat || '—'}): ${item.eventoMotivo || ''}`
                  : undefined);
              resultadosMap.set(item.chaveAcesso, {
                chaveAcesso: item.chaveAcesso,
                ok: Boolean(item.ok && item.xmlText),
                xmlText: item.xmlText,
                origem: 'sefaz_dfe',
                cStat: item.cStat,
                manifestada: Boolean(item.manifestada),
                erro: erroDetalhado,
              });
              concluidas++;
              params.onProgress?.(concluidas, total, item.chaveAcesso);
            }
          } else {
            const erroMsg = body?.erro || `Erro HTTP ${res.status} na ponte local SEFAZ.`;
            for (const ch of chunk) {
              resultadosMap.set(ch, { chaveAcesso: ch, ok: false, erro: erroMsg });
              concluidas++;
            }
            params.onProgress?.(concluidas, total, chunk[chunk.length - 1]);
          }
        } catch (err: any) {
          for (const ch of chunk) {
            resultadosMap.set(ch, { chaveAcesso: ch, ok: false, erro: err?.message || 'Falha de rede na ponte local.' });
            concluidas++;
          }
          params.onProgress?.(concluidas, total, chunk[chunk.length - 1]);
        }
      }
    } else {
      for (const ch of chavesParaConsultar) {
        params.onProgress?.(concluidas, total, ch);
        try {
          const res = await baixarXmlSefazPorChave({
            chaveAcesso: ch,
            cnpjDestinatario: params.cnpjDestinatario,
            ufEmitente: params.ufEmitente,
            tokenFocus: params.tokenFocus,
            ambiente: params.ambiente,
            manifestarCiencia: params.manifestarCiencia,
          });
          resultadosMap.set(ch, {
            chaveAcesso: ch,
            ok: true,
            xmlText: res.xmlText,
            origem: res.origem,
          });
        } catch (err: any) {
          resultadosMap.set(ch, {
            chaveAcesso: ch,
            ok: false,
            erro: err?.message || 'Não foi possível baixar o XML desta chave.',
          });
        }
        concluidas++;
        params.onProgress?.(concluidas, total, ch);
      }
    }
  }

  const resultados = chavesUnicas.map(
    (ch) => resultadosMap.get(ch) || { chaveAcesso: ch, ok: false, erro: 'Sem resposta da SEFAZ.' }
  );
  const baixados = resultados.filter((r) => r.ok).length;
  return {
    total,
    baixados,
    erros: resultados.length - baixados,
    resultados,
  };
}
