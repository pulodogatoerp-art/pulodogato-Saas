import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import DanfeNfceModal from './DanfeNfceModal';
import type { NFeResultado, NFeVendaData } from '@/services/nfeService';

const dadosNfceMock: NFeVendaData = {
  vendaId: 'v-10',
  vendaNumero: 'VDA-2026-0010',
  dataEmissao: new Date('2026-12-14T10:00:00Z'),
  naturezaOperacao: 'VENDA AO CONSUMIDOR',
  serie: '1',
  numero: 10,
  modelo: '65',
  tipo: 'nfce',
  ambiente: 'homologacao',
  formaPagamento: 'PIX',
  freteModalidade: 9,
  freteValor: 0,
  totalProdutos: 95,
  totalVenda: 95,
  emitente: {
    cnpj: '64.514.013/0001-61',
    razaoSocial: 'PULO DO GATO AUTOPECAS LTDA',
    nomeFantasia: 'PULO DO GATO',
    ie: '500041750',
    endereco: 'Rua Principal, 120',
    cidade: 'Campo Grande',
    uf: 'MS',
    cep: '79033-180',
  },
  destinatario: {
    nome: 'CONSUMIDOR FINAL',
  },
  itens: [
    {
      id: 'item-1',
      codigo: 'FLT-02',
      descricao: 'Filtro Combustivel',
      ncm: '84212300',
      cfop: '5102',
      unidade: 'UN',
      quantidade: 1,
      valorUnitario: 95,
      valorTotal: 95,
    },
  ],
};

const resultadoNfceMock: NFeResultado = {
  sucesso: true,
  status: 'autorizada',
  modelo: '65',
  tipo: 'nfce',
  chaveAcesso: '50261264514013000161650010000000101000000101',
  numero: 10,
  serie: '1',
  protocoloAutorizacao: '150260000999111',
  dataAutorizacao: '2026-12-14T10:00:05Z',
  mensagem: 'Autorizada',
};

describe('DanfeNfceModal (impressão isolada 80mm)', () => {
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

  it('monta portal direto no document.body, ativa printing-nfce e não injeta <style> inline global', () => {
    const appShell = document.createElement('div');
    appShell.id = 'app-root-mock';
    document.body.appendChild(appShell);

    const { unmount } = render(
      <DanfeNfceModal dados={dadosNfceMock} resultado={resultadoNfceMock} onClose={() => {}} />,
      { container: appShell },
    );

    expect(document.body.classList.contains('printing-nfce')).toBe(true);
    const portal = document.body.querySelector(':scope > .nfce-print-portal');
    expect(portal).not.toBeNull();
    expect(portal?.querySelector('.nfce-print-sheet')).not.toBeNull();
    expect(portal?.querySelector('style')).toBeNull();

    unmount();
    expect(document.body.classList.contains('printing-nfce')).toBe(false);
    appShell.remove();
  });

  it('exibe observações / informações adicionais no cupom quando preenchidas', () => {
    render(
      <DanfeNfceModal
        dados={{ ...dadosNfceMock, informacoesAdicionais: 'Placa ABC-1234 · Garantia 90 dias' }}
        resultado={resultadoNfceMock}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('Observações:')).toBeInTheDocument();
    expect(screen.getByText('Placa ABC-1234 · Garantia 90 dias')).toBeInTheDocument();
  });

  it('define título Cupom-NFCe ao imprimir e restaura document.title', () => {
    let titleDuringPrint = '';
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      titleDuringPrint = document.title;
    });

    render(<DanfeNfceModal dados={dadosNfceMock} resultado={resultadoNfceMock} onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /^Imprimir$/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(titleDuringPrint).toBe('Cupom-NFCe-10');
    expect(document.title).toBe('Pulo do Gato ERP');
  });

  it('renderiza QR Code em SVG local sem depender de api.qrserver.com', () => {
    render(<DanfeNfceModal dados={dadosNfceMock} resultado={resultadoNfceMock} onClose={() => {}} />);

    const qrSvg = screen.getByRole('img', { name: 'QR Code NFC-e SEFAZ' });
    expect(qrSvg.tagName.toLowerCase()).toBe('svg');
    const path = qrSvg.querySelector('path');
    expect(path).not.toBeNull();
    expect((path?.getAttribute('d') || '').length).toBeGreaterThan(100);

    const imgs = Array.from(document.body.querySelectorAll('img'));
    expect(imgs.some((img) => (img.getAttribute('src') || '').includes('api.qrserver.com'))).toBe(false);
  });
});
