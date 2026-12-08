import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let mockConfigValor: string | null = null;
let mockProdutosRows: Array<{ categoria: string | null }> = [];
const mockUpsert = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'produtos') {
        return {
          select: () => Promise.resolve({ data: mockProdutosRows, error: null }),
        };
      }
      if (table === 'configuracoes') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: mockConfigValor ? { valor: mockConfigValor } : null,
                  error: null,
                }),
            }),
          }),
          upsert: (payload: { valor: string }) => {
            mockUpsert(payload);
            mockConfigValor = payload.valor;
            return Promise.resolve({ error: null });
          },
        };
      }
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      };
    },
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ role: 'admin' }),
}));

import {
  CATEGORIAS_STORAGE_KEY,
  adicionarCategoriaCustom,
  carregarCategoriasLocais,
  carregarTodasCategorias,
  normalizarListaCategorias,
} from './categoriasService';
import ProdutoModal from '@/components/ProdutoModal';

function renderWithQuery(ui: React.ReactElement, client?: QueryClient) {
  const qc =
    client ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  return {
    qc,
    ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>),
  };
}

describe('categoriasService & ProdutoModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockConfigValor = null;
    mockProdutosRows = [];
  });

  it('normaliza, deduplica case-insensitive e ordena em pt-BR', () => {
    const lista = normalizarListaCategorias(
      ['Filtros', 'Freios'],
      ['  filtros ', 'Elétrica', '', null, 'Suspensão', 'ELÉTRICA'],
    );
    expect(lista).toEqual(['Elétrica', 'Filtros', 'Freios', 'Suspensão']);
  });

  it('persiste nova categoria no localStorage e na tabela configuracoes', async () => {
    const res = await adicionarCategoriaCustom('  Lubrificantes  ');

    expect(res.categoria).toBe('Lubrificantes');
    expect(res.categorias).toContain('Lubrificantes');
    expect(carregarCategoriasLocais()).toContain('Lubrificantes');
    expect(JSON.parse(localStorage.getItem(CATEGORIAS_STORAGE_KEY) || '[]')).toContain('Lubrificantes');
    expect(mockUpsert).toHaveBeenCalledTimes(1);

    const carregadas = await carregarTodasCategorias();
    expect(carregadas).toContain('Lubrificantes');
  });

  it('fixa nova categoria no ProdutoModal ao clicar OK / Enter e mantém após reabrir o modal', async () => {
    const onSave = vi.fn();
    const { qc, unmount } = renderWithQuery(
      <ProdutoModal onClose={() => {}} onSave={onSave} />,
    );

    fireEvent.click(screen.getByTitle('Nova categoria'));

    const inputNovaCat = screen.getByPlaceholderText('Nova categoria...');
    fireEvent.change(inputNovaCat, { target: { value: 'Lubrificantes' } });
    fireEvent.keyDown(inputNovaCat, { key: 'Enter' });

    const selectCat = document.querySelector('select[name="categoria"]') as HTMLSelectElement;
    expect(selectCat.value).toBe('Lubrificantes');
    expect(Array.from(selectCat.options).map(o => o.value)).toContain('Lubrificantes');

    await waitFor(() => {
      expect(mockUpsert).toHaveBeenCalled();
    });

    // Fecha e reabre o modal em outro QueryClient simulando retorno posterior ao sistema
    unmount();
    renderWithQuery(<ProdutoModal onClose={() => {}} onSave={onSave} />, qc);

    const selectReaberto = document.querySelector('select[name="categoria"]') as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(selectReaberto.options).map(o => o.value)).toContain('Lubrificantes');
    });
  });
});
