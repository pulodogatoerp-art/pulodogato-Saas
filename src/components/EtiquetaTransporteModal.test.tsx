import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import EtiquetaTransporteModal from './EtiquetaTransporteModal';

const dadosEtiquetaNFe = {
  numeroVenda: 'VDA-2026-0015',
  dataEmissao: new Date('2026-12-09T10:00:00Z'),
  chaveNfe: '50261264514013000161550010000000151000000151',
  modelo: '55' as const,
  numeroNfe: '15',
  serie: '1',
  protocolo: '150260000555444',
  naturezaOperacao: 'Venda de Mercadoria',
  valorTotal: 690,
  freteTransportadora: 'Correios SEDEX',
  remetente: {
    nomeFantasia: 'PULO DO GATO AUTOPECAS',
    razaoSocial: '64514013 MARCELO RIBEIRO ARISTIDES',
    cnpj: '64.514.013/0001-61',
    ie: '500041750',
    endereco: 'Av. Pedro Chaves dos Santos, 120',
    cidade: 'Campo Grande',
    uf: 'MS',
    cep: '79033-180',
    telefone: '(67) 99170-5672',
  },
  destinatario: {
    nome: 'IDAELSON FERREIRA SILVA',
    cpfCnpj: '000.595.541-69',
    endereco: 'T Veronica M D Jes, 170',
    bairro: 'COHAB 1',
    cidade: 'Alcinopolis',
    uf: 'MS',
    cep: '79530-000',
  },
  itens: [
    {
      codigo: '2000000000001',
      descricao: 'COND TOYOTA HILUX 2.8 DIESEL 2016 IMP.',
      quantidade: 1,
    },
  ],
};

describe('EtiquetaTransporteModal (formato A4 / DANFE Simplificado)', () => {
  const originalTitle = document.title;

  beforeEach(() => {
    document.title = 'Pulo do Gato ERP';
    document.body.className = '';
  });

  afterEach(() => {
    document.title = originalTitle;
    document.body.className = '';
    vi.restoreAllMocks();
  });

  it('monta portal direto no document.body, ativa printing-etiqueta e exibe DANFE Simplificado padrão ML', () => {
    const appShell = document.createElement('div');
    appShell.id = 'app-root-mock';
    document.body.appendChild(appShell);

    const { unmount } = render(
      <EtiquetaTransporteModal dados={dadosEtiquetaNFe} onClose={() => {}} />,
      { container: appShell },
    );

    expect(document.body.classList.contains('printing-etiqueta')).toBe(true);
    const portal = document.body.querySelector(':scope > .etiqueta-print-portal');
    expect(portal).not.toBeNull();
    expect(portal?.querySelector('.etiqueta-print-sheet')).not.toBeNull();
    expect(portal?.querySelector('.etiqueta-print-sheet')?.getAttribute('data-print-format')).toBe('A4');
    expect(screen.getByText(/Formato A4/i)).toBeInTheDocument();

    expect(screen.getByText('DANFE SIMPLIFICADO - ETIQUETA')).toBeInTheDocument();
    expect(screen.getByText('Chave de Acesso NF-e')).toBeInTheDocument();
    expect(screen.getByText('CEP 79530-000')).toBeInTheDocument();
    expect(screen.getByText('IDAELSON FERREIRA SILVA')).toBeInTheDocument();
    expect(screen.getByText('64514013 MARCELO RIBEIRO ARISTIDES')).toBeInTheDocument();
    expect(screen.getByText(/COND TOYOTA HILUX 2.8/)).toBeInTheDocument();

    unmount();
    expect(document.body.classList.contains('printing-etiqueta')).toBe(false);
    appShell.remove();
  });

  it('permite ocultar valor total na caixa e imprime restaurando o document.title', () => {
    let titleDuringPrint = '';
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    render(<EtiquetaTransporteModal dados={dadosEtiquetaNFe} onClose={() => {}} />);

    expect(screen.getByText(/Valor Nota/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Mostrar Valor Total na etiqueta/i));
    expect(screen.queryByText(/Valor Nota/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Imprimir Etiqueta/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('Etiqueta-DANFE-15');
    expect(document.title).toBe('Pulo do Gato ERP');
  });
});
