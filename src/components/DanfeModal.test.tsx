import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DanfeModal from './DanfeModal';
import type { NFeResultado, NFeVendaData } from '@/services/nfeService';

const dadosDevolucaoMock: NFeVendaData = {
  vendaId: 'dev-1',
  vendaNumero: 'DEV-00042',
  dataEmissao: new Date('2026-12-08T10:00:00Z'),
  naturezaOperacao: 'Devolucao de compra para comercializacao ST',
  serie: '1',
  numero: 42,
  modelo: '55',
  tipo: 'nfe',
  finalidade: 4,
  chaveReferenciada: '50261148263262000418550010000134081002400155',
  ambiente: 'homologacao',
  formaPagamento: 'Sem Pagamento (Devolução)',
  freteModalidade: 9,
  freteValor: 0,
  totalProdutos: 150,
  totalVenda: 150,
  emitente: {
    cnpj: '64.514.013/0001-61',
    razaoSocial: 'PULO DO GATO AUTOPECAS LTDA',
    nomeFantasia: 'PULO DO GATO',
    ie: '281234567',
    endereco: 'Rua Principal, 100',
    cidade: 'Campo Grande',
    uf: 'MS',
    cep: '79000-000',
  },
  destinatario: {
    nome: 'DISTRIBUIDORA EXEMPLO LTDA',
    cpfCnpj: '48.263.262/0004-18',
    endereco: 'Av. Industrial, 500',
    bairro: 'Distrito Industrial',
    cidade: 'Campo Grande',
    uf: 'MS',
    cep: '79000-000',
  },
  itens: [
    {
      id: 'item-1',
      codigo: 'FLT-01',
      descricao: 'Filtro de Oleo Motor',
      ncm: '84212300',
      cfop: '5411',
      unidade: 'UN',
      quantidade: 2,
      valorUnitario: 75,
      valorTotal: 150,
      icmsAliquota: 0,
    },
  ],
};

const resultadoMock: NFeResultado = {
  sucesso: true,
  status: 'autorizada',
  modelo: '55',
  tipo: 'nfe',
  chaveAcesso: '50261264514013000161550010000000421000000421',
  numero: 42,
  serie: '1',
  protocoloAutorizacao: '150260000123456',
  dataAutorizacao: '2026-12-08T10:01:00Z',
  mensagem: 'Autorizado o uso da NF-e',
};

describe('DanfeModal (impressão isolada)', () => {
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

  it('monta o portal direto no document.body e ativa classe printing-danfe para imprimir só a nota', () => {
    const appShell = document.createElement('div');
    appShell.id = 'app-root-mock';
    document.body.appendChild(appShell);

    const { unmount } = render(
      <DanfeModal dados={dadosDevolucaoMock} resultado={resultadoMock} onClose={() => {}} />,
      { container: appShell },
    );

    expect(document.body.classList.contains('printing-danfe')).toBe(true);

    const portal = document.body.querySelector(':scope > .danfe-print-portal');
    expect(portal).not.toBeNull();
    expect(appShell.querySelector('.danfe-print-portal')).toBeNull();
    expect(portal?.querySelector('.danfe-print-sheet')).not.toBeNull();

    const actionHeader = portal?.querySelector('.print\\:hidden');
    expect(actionHeader).not.toBeNull();

    expect(screen.getByText('DEVOLUÇÃO (finNFe 4)')).toBeInTheDocument();
    expect(screen.getByText(/Chave da NF-e Referenciada \(Devolução\):/)).toBeInTheDocument();
    expect(screen.getByText(/Devolução ref: DEV-00042/)).toBeInTheDocument();

    unmount();
    expect(document.body.classList.contains('printing-danfe')).toBe(false);
    appShell.remove();
  });

  it('define título específico da NF-e de devolução durante window.print e restaura em seguida', () => {
    let titleDuringPrint = '';
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    render(<DanfeModal dados={dadosDevolucaoMock} resultado={resultadoMock} onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /Imprimir DANFE/i }));

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('DANFE-Devolucao-NFe-42');
    expect(document.title).toBe('Pulo do Gato ERP');
  });
});
