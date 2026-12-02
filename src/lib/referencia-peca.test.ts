import { describe, it, expect, vi } from 'vitest';
import {
  buscarDadosPorReferencia,
  buscarAplicacaoResumida,
  resumirAplicacaoTexto,
} from '@/services/referenciaPecaService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        or: () => ({
          limit: async () => ({ data: [], error: null }),
        }),
      }),
    }),
  },
}));

describe('Assistente de Busca por Referência de Peça', () => {
  it('identifica referência exata de catálogo cruzado (ex: PSL55)', async () => {
    const res = await buscarDadosPorReferencia('PSL55');
    expect(res.encontrado).toBe(true);
    expect(res.marca).toBe('TECFIL');
    expect(res.categoria).toBe('Filtros');
    expect(res.ncm).toBe('84212300');
    expect(res.aplicacao).toContain('ONIX');
  });

  it('infere fabricante, categoria, NCM e aplicação pelo padrão de código (ex: N-999 Cobreq)', async () => {
    const res = await buscarDadosPorReferencia('N-999');
    expect(res.encontrado).toBe(true);
    expect(res.marca).toBe('COBREQ');
    expect(res.categoria).toBe('Freios');
    expect(res.ncm).toBe('87083019');
    expect(res.aplicacao).toBeTruthy();
  });

  it('retorna encontrado=false para código muito curto', async () => {
    const res = await buscarDadosPorReferencia('A');
    expect(res.encontrado).toBe(false);
  });

  it('limpa placeholders e resume textos longos de aplicação', () => {
    expect(resumirAplicacaoTexto('A definir / Consultar catálogo')).toBe('');
    expect(resumirAplicacaoTexto('  VW Gol 1.0  \n  1.6 Flex  ')).toBe('VW Gol 1.0 / 1.6 Flex');
    const longo =
      'Toyota Hilux SW4 2.8 Diesel 4x4 Automático Com Ar Condicionado Direção Hidráulica Completa Versão SRX Top';
    const resumido = resumirAplicacaoTexto(longo, 50);
    expect(resumido.length).toBeLessThanOrEqual(50);
    expect(resumido.endsWith('...')).toBe(true);
  });

  it('busca aplicação resumida pelo código de referência, pelo nome da peça ou ao digitar o veículo', async () => {
    const porCodigo = await buscarAplicacaoResumida({ codigoFabrica: 'PSL55' });
    expect(porCodigo.length).toBeGreaterThan(0);
    expect(porCodigo[0].texto).toContain('ONIX');

    const porNome = await buscarAplicacaoResumida({ nome: 'Pastilha Freio Dianteira Hilux 2.8' });
    expect(porNome.some((s) => s.texto.includes('Hilux'))).toBe(true);

    const porTermo = await buscarAplicacaoResumida({ termo: 'gol' });
    expect(porTermo.some((s) => s.texto.includes('Gol'))).toBe(true);
  });
});
