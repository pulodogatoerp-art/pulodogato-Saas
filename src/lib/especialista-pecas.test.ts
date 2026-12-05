import { describe, it, expect, vi } from 'vitest';
import {
  buscarNoRepositorio,
  construirRespostaLocalFallback,
  type DocumentoRepositorio,
} from '@/services/especialistaPecasService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: async () => ({ error: null }),
    }),
    functions: {
      invoke: async () => ({ data: null, error: null }),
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
});
