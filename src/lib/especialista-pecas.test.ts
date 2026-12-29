import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buscarNoRepositorio,
  construirRespostaLocalFallback,
  normalizarCodigosEquivalentes,
  normalizarDadosPesquisaPeca,
  pesquisarPecaNaInternet,
  type DocumentoRepositorio,
} from '@/services/especialistaPecasService';

const invokeMock = vi.fn((..._args: any[]) => Promise.resolve({ data: null as any, error: null as any }));
const produtosRowsMock: any[] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok-test' } } }),
    },
    from: (table: string) => {
      if (table === 'produtos') {
        return {
          select: () => ({
            or: () => ({
              limit: async () => ({ data: produtosRowsMock, error: null }),
            }),
            order: () => ({
              limit: () => ({
                or: async () => ({ data: produtosRowsMock, error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        upsert: async () => ({ error: null }),
      };
    },
    functions: {
      invoke: (...args: any[]) => invokeMock(...args),
    },
  },
}));

const docsMock: DocumentoRepositorio[] = [
  {
    id: 'doc-agro',
    titulo: 'Catálogo Filtros John Deere 6J',
    fabricante: 'Donaldson',
    segmento: 'Agrícola',
    tipo_arquivo: 'pdf',
    tags: 'john deere 6110j 6125j filtro hidraulico',
    conteudo_texto: 'Trator John Deere 6110J usa filtro hidráulico P764668 equivalente OEM AL203060 e óleo UTTO Hy-Gard.',
    tamanho_bytes: 120,
    paginas: 2,
    created_at: '2026-12-05T10:00:00Z',
  },
  {
    id: 'doc-moto',
    titulo: 'Tabela Transmissão Motos Honda',
    fabricante: 'Riffel',
    segmento: 'Moto',
    tipo_arquivo: 'tabela',
    tags: 'cg 160 titan fan corrente 428h',
    conteudo_texto: 'Honda CG 160 Titan usa corrente passo 428H 118 elos com pinhão 15 dentes e coroa 44 dentes.',
    tamanho_bytes: 100,
    paginas: 1,
    created_at: '2026-12-05T10:00:00Z',
  },
];

describe('Especialista Sênior de Autopeças — Repositório & Fallback', () => {
  it('ranqueia e extrai trechos relevantes do repositório filtrando por segmento', () => {
    const resAgro = buscarNoRepositorio(docsMock, 'filtro hidraulico john deere 6110j', 'Agrícola');
    expect(resAgro).toHaveLength(1);
    expect(resAgro[0].id).toBe('doc-agro');
    expect(resAgro[0].trecho).toContain('AL203060');

    const resMotoFiltrado = buscarNoRepositorio(docsMock, 'john deere 6110j', 'Moto');
    expect(resMotoFiltrado).toHaveLength(0);
  });

  it('gera resposta estruturada de balcão combinando estoque, PDFs e checklist do segmento', () => {
    const resposta = construirRespostaLocalFallback({
      pergunta: 'Filtro John Deere 6110J',
      segmento: 'Agrícola',
      estoque: [
        {
          codigo_fabrica: 'P764668',
          nome: 'FILTRO HIDRAULICO DONALDSON',
          marca: 'DONALDSON',
          estoque_total: 3,
          preco_venda: 245,
        },
      ],
      repositorio: buscarNoRepositorio(docsMock, 'john deere 6110j', 'Agrícola'),
      web: [{ titulo: 'Donaldson Cross Ref', url: 'https://donaldson.com', resumo: 'AL203060 -> P764668' }],
    });

    expect(resposta).toContain('FILTRO HIDRAULICO DONALDSON');
    expect(resposta).toContain('Catálogo Filtros John Deere 6J');
    expect(resposta).toContain('Donaldson Cross Ref');
    expect(resposta).toContain('nº de série da máquina/trator');
  });

  describe('Pesquisa na Internet e Equivalentes no Estoque', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_SEFAZ_BRIDGE_URL', '');
      invokeMock.mockReset();
      produtosRowsMock.length = 0;
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('normaliza e deduplica códigos equivalentes e dados vindos da IA', () => {
      const cods = normalizarCodigosEquivalentes(['psl55', 'PSL55', ' W712/75 ', 'a', 'PH5949']);
      expect(cods).toEqual(['PSL55', 'W712/75', 'PH5949']);

      const norm = normalizarDadosPesquisaPeca({
        nome: 'Filtro de Oleo',
        marca: 'TECFIL',
        ncm: '8421.23-00',
        codigos_equivalentes: ['TECFIL PSL55', 'MANN W712/75'],
        dica_venda: 'Confirmar se e 1.0 Turbo.',
      });
      expect(norm.ncm).toBe('84212300');
      expect(norm.codigos_limpos).toEqual(['PSL55', 'W712/75']);
    });

    it('consulta Edge Function em fallback e cruza códigos equivalentes com o estoque', async () => {
      produtosRowsMock.push({
        id: 'prod-1',
        codigo: 'PSL55',
        codigo_fabrica: 'PSL55',
        codigo_interno: 'INT-001',
        nome: 'FILTRO DE OLEO TECFIL',
        marca: 'TECFIL',
        aplicacao: 'GM Celta / Corsa 1.0 1.4',
        preco_venda: 38.5,
        estoque_total: 7,
      });

      invokeMock.mockResolvedValueOnce({
        data: {
          ok: true,
          provedor: 'gemini',
          modelo: 'gemini-helium',
          google_search_utilizado: true,
          dados: {
            nome: 'Filtro de Oleo',
            marca: 'FRAM',
            categoria: 'Filtros',
            tipo_veiculo: 'Carro',
            aplicacao: 'GM Celta / Corsa / Onix aspirado',
            ncm: '84212300',
            codigos_equivalentes: ['FRAM PH5949', 'TECFIL PSL55'],
            codigos_limpos: ['PH5949', 'PSL55'],
            dica_venda: 'Oferecer anel de vedacao do bujao.',
            perguntas_confirmacao: ['Qual o ano e se e motor aspirado?'],
          },
          fontes_web: [{ titulo: 'Tecfil', url: 'https://tecfil.com.br', resumo: 'Catalogo' }],
        },
        error: null,
      });

      const res = await pesquisarPecaNaInternet({
        codigo: 'PH5949',
        modo_busca: 'venda',
      });

      expect(res.ok).toBe(true);
      expect(res.google_search_utilizado).toBe(true);
      expect(res.dados.codigos_equivalentes).toContain('TECFIL PSL55');
      expect(res.equivalentesNoEstoque).toHaveLength(1);
      expect(res.equivalentesNoEstoque[0].codigo_fabrica).toBe('PSL55');
      expect(invokeMock).toHaveBeenCalledWith(
        'especialista-autopecas',
        expect.objectContaining({
          body: expect.objectContaining({ modo: 'cadastro', codigo: 'PH5949', modo_busca: 'venda' }),
        }),
      );
    });
  });
});
