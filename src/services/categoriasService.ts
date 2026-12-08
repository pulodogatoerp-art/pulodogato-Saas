import { supabase } from '@/integrations/supabase/client';

export const CATEGORIAS_PADRAO = [
  'Filtros',
  'Freios',
  'Suspensão',
  'Motor',
  'Arrefecimento',
] as const;

export const CATEGORIAS_CONFIG_KEY = 'produtos_categorias_custom';
export const CATEGORIAS_STORAGE_KEY = 'pulodogato_categorias_custom';

export function normalizarListaCategorias(
  ...listas: Array<readonly (string | null | undefined)[] | undefined>
): string[] {
  const byLower = new Map<string, string>();
  for (const lista of listas) {
    if (!lista) continue;
    for (const raw of lista) {
      const limpo = String(raw || '').trim().replace(/\s+/g, ' ');
      if (!limpo) continue;
      const key = limpo.toLowerCase();
      if (!byLower.has(key)) {
        byLower.set(key, limpo);
      }
    }
  }
  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function carregarCategoriasLocais(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CATEGORIAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizarListaCategorias(parsed) : [];
  } catch {
    return [];
  }
}

export function salvarCategoriasLocais(categorias: readonly (string | null | undefined)[]): string[] {
  const normalizadas = normalizarListaCategorias(categorias);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CATEGORIAS_STORAGE_KEY, JSON.stringify(normalizadas));
    }
  } catch {
    // Ignora falha de quota em modo privado
  }
  return normalizadas;
}

function parseCategoriasConfig(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function carregarTodasCategorias(): Promise<string[]> {
  const locais = carregarCategoriasLocais();
  let doBancoProdutos: string[] = [];
  let doBancoConfig: string[] = [];

  try {
    const { data } = await (supabase as any).from('produtos').select('categoria');
    if (Array.isArray(data)) {
      doBancoProdutos = data.map((r: any) => r?.categoria).filter(Boolean);
    }
  } catch {
    // Mantém fallback local/padrão se offline
  }

  try {
    const { data } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', CATEGORIAS_CONFIG_KEY)
      .maybeSingle();
    doBancoConfig = parseCategoriasConfig(data?.valor);
  } catch {
    // Mantém fallback local/padrão se offline
  }

  const unificadas = normalizarListaCategorias(
    CATEGORIAS_PADRAO,
    doBancoConfig,
    doBancoProdutos,
    locais,
  );
  salvarCategoriasLocais(unificadas);
  return unificadas;
}

export async function adicionarCategoriaCustom(
  nome: string,
): Promise<{ categoria: string; categorias: string[] }> {
  const limpo = String(nome || '').trim().replace(/\s+/g, ' ');
  if (!limpo) {
    const atuais = normalizarListaCategorias(CATEGORIAS_PADRAO, carregarCategoriasLocais());
    return { categoria: '', categorias: atuais };
  }

  const locaisAtuais = carregarCategoriasLocais();
  const mescladas = normalizarListaCategorias(CATEGORIAS_PADRAO, locaisAtuais, [limpo]);
  const categoriaFinal =
    mescladas.find(c => c.toLowerCase() === limpo.toLowerCase()) || limpo;

  salvarCategoriasLocais(mescladas);

  let customBanco: string[] = [];
  try {
    const { data } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', CATEGORIAS_CONFIG_KEY)
      .maybeSingle();
    customBanco = parseCategoriasConfig(data?.valor);
  } catch {
    // Ignora falha de leitura prévia
  }

  const paraPersistir = normalizarListaCategorias(customBanco, mescladas);
  try {
    await (supabase as any)
      .from('configuracoes')
      .upsert(
        {
          chave: CATEGORIAS_CONFIG_KEY,
          valor: JSON.stringify(paraPersistir),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'chave' },
      );
  } catch {
    // Usuário não-admin continua com categoria salva no localStorage e será salva no produto ao submeter
  }

  return {
    categoria: categoriaFinal,
    categorias: paraPersistir,
  };
}
