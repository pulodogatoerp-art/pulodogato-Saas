export interface EnderecoPorCep {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  ibge: string;
}

export interface EnderecoEstruturado {
  cep: string;
  rua: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
}

const cacheCep = new Map<string, EnderecoPorCep>();

export function limparCep(valor?: string | null): string {
  return String(valor || '').replace(/\D/g, '').slice(0, 8);
}

export function formatarCep(valor?: string | null): string {
  const digits = limparCep(valor);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function montarEnderecoCompleto(end: Partial<EnderecoEstruturado>): string {
  const rua = String(end.rua || '').trim();
  const numero = String(end.numero || '').trim();
  const bairro = String(end.bairro || '').trim();
  const cidade = String(end.cidade || '').trim();
  const uf = String(end.uf || '').trim().toUpperCase();
  const cepLimpo = limparCep(end.cep);

  const logradouro = [rua, numero].filter(Boolean).join(', ');
  const linhaBairro = [logradouro, bairro].filter(Boolean).join(' - ');
  const cidadeUf = [cidade, uf].filter(Boolean).join(' - ');
  const cepFmt = cepLimpo.length === 8 ? `CEP ${formatarCep(cepLimpo)}` : (String(end.cep || '').trim() ? `CEP ${String(end.cep || '').trim()}` : '');
  return [linhaBairro, cidadeUf, cepFmt].filter(Boolean).join(', ');
}

export function parseEnderecoCompleto(endereco?: string | null): EnderecoEstruturado {
  const vazio: EnderecoEstruturado = { cep: '', rua: '', numero: '', bairro: '', cidade: '', uf: '' };
  let texto = String(endereco || '').trim();
  if (!texto) return vazio;

  let cep = '';
  let cidade = '';
  let uf = '';
  let bairro = '';
  let rua = '';
  let numero = '';

  const cepMatch = texto.match(/,?\s*CEP\s*:?\s*(\d{5}-?\d{3})\s*$/i);
  if (cepMatch) {
    cep = formatarCep(cepMatch[1]);
    texto = texto.slice(0, cepMatch.index).trim().replace(/,+\s*$/, '');
  }

  const cidadeUfMatch = texto.match(/,\s*([^,]+?)\s*(?:-|\/)\s*([A-Za-z]{2})\s*$/);
  if (cidadeUfMatch) {
    cidade = cidadeUfMatch[1].trim();
    uf = cidadeUfMatch[2].toUpperCase();
    texto = texto.slice(0, cidadeUfMatch.index).trim().replace(/,+\s*$/, '');
  } else {
    const soCidadeUf = texto.match(/^([^,-/]+?)\s*(?:-|\/)\s*([A-Za-z]{2})$/);
    if (soCidadeUf) {
      cidade = soCidadeUf[1].trim();
      uf = soCidadeUf[2].toUpperCase();
      texto = '';
    }
  }

  if (texto.includes(' - ')) {
    const partes = texto.split(' - ');
    bairro = (partes.pop() || '').trim();
    texto = partes.join(' - ').trim();
  }

  if (texto) {
    const numMatch = texto.match(/^(.*?),\s*(?:n[º°o.]?\s*)?(\d+[A-Za-z0-9/-]*|S\/N)\s*$/i);
    if (numMatch) {
      rua = numMatch[1].trim();
      numero = numMatch[2].trim();
    } else {
      rua = texto.trim();
    }
  }

  return { cep, rua, numero, bairro, cidade, uf };
}

export function formatarEnderecoCompleto(end: EnderecoPorCep, numero?: string | null): string {
  return montarEnderecoCompleto({
    rua: end.logradouro,
    numero: numero || '',
    bairro: end.bairro,
    cidade: end.cidade,
    uf: end.uf,
    cep: end.cep,
  });
}

export function limparCacheCep(): void {
  cacheCep.clear();
}

async function fetchComTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function buscarEnderecoPorCep(cepInput: string): Promise<EnderecoPorCep> {
  const cep = limparCep(cepInput);
  if (cep.length !== 8) {
    throw new Error('Informe um CEP válido com 8 dígitos.');
  }

  const cached = cacheCep.get(cep);
  if (cached) return cached;

  let viaCepNaoEncontrado = false;

  try {
    const res = await fetchComTimeout(`https://viacep.com.br/ws/${cep}/json/`);
    if (res.ok) {
      const data = await res.json();
      if (data?.erro === true || data?.erro === 'true') {
        viaCepNaoEncontrado = true;
      } else {
        const normalizado: EnderecoPorCep = {
          cep: formatarCep(data?.cep || cep),
          logradouro: String(data?.logradouro || '').trim(),
          complemento: String(data?.complemento || '').trim(),
          bairro: String(data?.bairro || '').trim(),
          cidade: String(data?.localidade || '').trim(),
          uf: String(data?.uf || '').trim().toUpperCase(),
          ibge: String(data?.ibge || '').trim(),
        };
        cacheCep.set(cep, normalizado);
        return normalizado;
      }
    }
  } catch {
    // Falha de rede/timeout no ViaCEP -> segue para fallback BrasilAPI
  }

  if (viaCepNaoEncontrado) {
    throw new Error('CEP não encontrado.');
  }

  try {
    const res = await fetchComTimeout(`https://brasilapi.com.br/api/cep/v1/${cep}`);
    if (res.status === 404) {
      throw new Error('CEP não encontrado.');
    }
    if (!res.ok) {
      throw new Error('Serviço de CEP indisponível no momento.');
    }
    const data = await res.json();
    const normalizado: EnderecoPorCep = {
      cep: formatarCep(data?.cep || cep),
      logradouro: String(data?.street || '').trim(),
      complemento: '',
      bairro: String(data?.neighborhood || '').trim(),
      cidade: String(data?.city || '').trim(),
      uf: String(data?.state || '').trim().toUpperCase(),
      ibge: '',
    };
    cacheCep.set(cep, normalizado);
    return normalizado;
  } catch (err: any) {
    if (err?.message === 'CEP não encontrado.') {
      throw err;
    }
    throw new Error(err?.message || 'Não foi possível consultar o CEP.');
  }
}
