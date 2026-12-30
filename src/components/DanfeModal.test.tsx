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
    expect(screen.getByText('TRANSPORTADOR / VOLUMES TRANSPORTADOS')).toBeInTheDocument();

    const portal = document.body.querySelector(':scope > .danfe-print-portal');
    expect(portal).not.toBeNull();
    expect(appShell.querySelector('.danfe-print-portal')).toBeNull();
    expect(portal?.querySelector('.danfe-print-sheet')).not.toBeNull();

    const actionHeader = portal?.querySelector('.print\\:hidden');
    expect(actionHeader).not.toBeNull();

    expect(screen.getByText('DEVOLUÇÃO (finNFe 4)')).toBeInTheDocument();
    expect(screen.getByText(/Chave da NF-e Referenciada \(Devolução\):/)).toBeInTheDocument();
    expect(screen.getByText(/Devolução ref: DEV-00042/)).toBeInTheDocument();
    expect(screen.getByText(/RECEBEMOS DE PULO DO GATO AUTOPECAS LTDA/)).toBeInTheDocument();
    expect(screen.getByText('CÓDIGO DO REGIME TRIBUTÁRIO')).toBeInTheDocument();
    expect(screen.getByText('1 - SIMPLES NACIONAL')).toBeInTheDocument();
    expect(screen.getByText('TOTAL DO ICMS / IPI')).toBeInTheDocument();
    expect(screen.getByText('TOTAL DO IBS / CBS / IS')).toBeInTheDocument();
    expect(screen.getByText('RESERVADO AO FISCO')).toBeInTheDocument();
    expect(screen.getByText('[NCM 84212300]')).toBeInTheDocument();
    expect(screen.getByText('SEM VALIDADE FISCAL')).toBeInTheDocument();

    unmount();
    expect(document.body.classList.contains('printing-danfe')).toBe(false);
    appShell.remove();
  });

  it('oculta marca d’água SEM VALIDADE FISCAL em produção e zera destaque ICMS no Simples Nacional (CSOSN 102)', () => {
    const dadosProducao: NFeVendaData = {
      ...dadosDevolucaoMock,
      finalidade: 1,
      ambiente: 'producao',
      emitente: {
        ...dadosDevolucaoMock.emitente,
        regimeTributario: '1',
      },
      itens: [
        {
          id: 'item-1',
          codigo: '2000000000001',
          descricao: 'COND TOYOTA HILUX 2.8 DIESEL 2016 IMP.',
          ncm: '84159090',
          cfop: '5405',
          csosn: '102',
          unidade: 'CX',
          quantidade: 1,
          valorUnitario: 690,
          valorTotal: 690,
          icmsAliquota: 17,
        },
      ],
      totalProdutos: 690,
      totalVenda: 690,
    };

    render(<DanfeModal dados={dadosProducao} resultado={resultadoMock} onClose={() => {}} />);

    expect(screen.queryByText('SEM VALIDADE FISCAL')).not.toBeInTheDocument();
    expect(screen.getByText('0102')).toBeInTheDocument();
    expect(screen.getByText('0,00% / CBS')).toBeInTheDocument();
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

  it('alterna para Etiqueta Caixa (A4) em 1 clique trocando printing-danfe por printing-etiqueta', () => {
    render(<DanfeModal dados={dadosDevolucaoMock} resultado={resultadoMock} onClose={() => {}} />);

    expect(document.body.classList.contains('printing-danfe')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Etiqueta Caixa \(A4\)/i }));

    expect(document.body.classList.contains('printing-danfe')).toBe(false);
    expect(document.body.classList.contains('printing-etiqueta')).toBe(true);
    expect(screen.getByText('DANFE SIMPLIFICADO - ETIQUETA')).toBeInTheDocument();
    expect(screen.getByText(/DEVOLUÇÃO · 1-SAÍDA/)).toBeInTheDocument();
  });

  it('exibe transportadora, quantidade de volumes, espécie e pesos no DANFE A4', () => {
    render(
      <DanfeModal
        dados={{
          ...dadosDevolucaoMock,
          freteModalidade: 0,
          freteTransportadora: 'EXPRESSO CAMPO GRANDE',
          freteVolumes: 3,
          freteEspecie: 'CAIXA',
          fretePesoBruto: 4.5,
          fretePesoLiquido: 4.2,
        }}
        resultado={resultadoMock}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('EXPRESSO CAMPO GRANDE')).toBeInTheDocument();
    expect(screen.getByText('0 - Emitente (CIF)')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('CAIXA')).toBeInTheDocument();
    expect(screen.getByText('4,500')).toBeInTheDocument();
    expect(screen.getByText('4,200')).toBeInTheDocument();
  });
});
