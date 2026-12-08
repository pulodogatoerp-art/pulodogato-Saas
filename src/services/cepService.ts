export interface EnderecoPorCep {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  ibge: string;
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

export function formatarEnderecoCompleto(end: EnderecoPorCep, numero?: string | null): string {
  const num = String(numero || '').trim();
  const logradouro = [end.logradouro, num].filter(Boolean).join(', ');
  const linhaBairro = [logradouro, end.bairro].filter(Boolean).join(' - ');
  const cidadeUf = [end.cidade, end.uf].filter(Boolean).join(' - ');
  const cepFmt = end.cep ? `CEP ${formatarCep(end.cep)}` : '';
  return [linhaBairro, cidadeUf, cepFmt].filter(Boolean).join(', ');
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
