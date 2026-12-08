import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buscarEnderecoPorCep,
  formatarCep,
  formatarEnderecoCompleto,
  limparCacheCep,
} from './cepService';
import ClienteModal from '@/components/ClienteModal';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: '1' }, error: null }) }) }),
      update: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: '1' }, error: null }) }) }) }),
    }),
  },
}));

describe('cepService & ClienteModal', () => {
  beforeEach(() => {
    limparCacheCep();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formata CEP e endereço completo corretamente', () => {
    expect(formatarCep('79002070')).toBe('79002-070');
    expect(formatarCep('7900')).toBe('7900');

    expect(
      formatarEnderecoCompleto(
        {
          cep: '79002-070',
          logradouro: 'Avenida Afonso Pena',
          complemento: '',
          bairro: 'Centro',
          cidade: 'Campo Grande',
          uf: 'MS',
          ibge: '5002704',
        },
        '1500',
      ),
    ).toBe('Avenida Afonso Pena, 1500 - Centro, Campo Grande - MS, CEP 79002-070');
  });

  it('consulta ViaCEP e armazena em cache em memória', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        cep: '79002-070',
        logradouro: 'Avenida Afonso Pena',
        complemento: '',
        bairro: 'Centro',
        localidade: 'Campo Grande',
        uf: 'ms',
        ibge: '5002704',
      }),
    } as Response);

    const end1 = await buscarEnderecoPorCep('79002070');
    const end2 = await buscarEnderecoPorCep('79002-070');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(end1).toEqual({
      cep: '79002-070',
      logradouro: 'Avenida Afonso Pena',
      complemento: '',
      bairro: 'Centro',
      cidade: 'Campo Grande',
      uf: 'MS',
      ibge: '5002704',
    });
    expect(end2).toEqual(end1);
  });

  it('faz fallback para BrasilAPI quando ViaCEP falha e lança erro se CEP não existir', async () => {
    const fetchFallback = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('ViaCEP timeout'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          cep: '79002070',
          street: 'Av. Afonso Pena',
          neighborhood: 'Centro',
          city: 'Campo Grande',
          state: 'MS',
        }),
      } as Response);

    const end = await buscarEnderecoPorCep('79002070');
    expect(fetchFallback).toHaveBeenCalledTimes(2);
    expect(end.logradouro).toBe('Av. Afonso Pena');
    expect(end.uf).toBe('MS');

    limparCacheCep();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ erro: true }),
    } as Response);

    await expect(buscarEnderecoPorCep('99999999')).rejects.toThrow('CEP não encontrado.');
  });

  it('preenche automaticamente o endereço no ClienteModal ao digitar o CEP e atualizar número', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        cep: '79002-070',
        logradouro: 'Avenida Afonso Pena',
        complemento: '',
        bairro: 'Centro',
        localidade: 'Campo Grande',
        uf: 'MS',
        ibge: '5002704',
      }),
    } as Response);

    render(<ClienteModal onClose={() => {}} onSaved={() => {}} />);

    const cepInput = document.querySelector('input[name="cep"]') as HTMLInputElement;
    const numeroInput = document.querySelector('input[name="numero_cep"]') as HTMLInputElement;
    const enderecoInput = document.querySelector('input[name="endereco"]') as HTMLInputElement;

    fireEvent.change(cepInput, { target: { value: '79002070' } });

    await waitFor(() => {
      expect(enderecoInput.value).toBe('Avenida Afonso Pena - Centro, Campo Grande - MS, CEP 79002-070');
    });

    fireEvent.change(numeroInput, { target: { value: '2400' } });
    expect(enderecoInput.value).toBe('Avenida Afonso Pena, 2400 - Centro, Campo Grande - MS, CEP 79002-070');
    expect(screen.getByDisplayValue('79002-070')).toBeInTheDocument();
  });
});
