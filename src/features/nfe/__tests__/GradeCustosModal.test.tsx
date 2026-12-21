import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GradeCustosModal } from '../GradeCustosModal';
import type { NFeItem } from '@/lib/nfe-xml-parser';

const sampleNota = {
  id: 'nota-1',
  numero: '1234',
  serie: '1',
  emitente_nome: 'DISTRIBUIDORA TESTE LTDA',
  emitente_cnpj: '12345678000195',
  data_emissao: '2026-12-10',
  valor_total: 250.5,
  chave_acesso: '50261212345678000195550010000012341000012345',
  xml_raw: '<nfeProc/>',
};

const sampleItem = {
  cProd: 'PSL55',
  xProd: 'FILTRO DE OLEO PSL55',
  ncm: '84212300',
  cfop: '5102',
  uCom: 'UN',
  qCom: 2,
  vUnCom: 100,
  vProd: 200,
  vFrete: 10,
  vSeg: 0,
  vOutro: 0,
  vIPI: 0,
  vICMSST: 40.5,
  vDesc: 0,
  pICMS: 17,
  pIPI: 0,
  custoRealUnitario: 125.25,
  custoRealTotal: 250.5,
} as NFeItem;

describe('GradeCustosModal', () => {
  it('renderiza dados da nota, fornecedor e custos reais dos itens', () => {
    const onClose = vi.fn();
    const onDownloadXml = vi.fn();

    render(
      <GradeCustosModal
        nota={sampleNota}
        itens={[sampleItem]}
        onClose={onClose}
        onDownloadXml={onDownloadXml}
      />,
    );

    expect(screen.getByText(/Grade de Custos · NF-e nº 1234/)).toBeInTheDocument();
    expect(screen.getByText('DISTRIBUIDORA TESTE LTDA')).toBeInTheDocument();
    expect(screen.getByText('FILTRO DE OLEO PSL55')).toBeInTheDocument();
    expect(screen.getByText('PSL55')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Fechar Grade de Custos/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exibe estado vazio quando não há itens extraídos', () => {
    render(
      <GradeCustosModal
        nota={{ ...sampleNota, xml_raw: null }}
        itens={[]}
        onClose={vi.fn()}
        onDownloadXml={vi.fn()}
      />,
    );

    expect(screen.getByText(/não puderam ser extraídos do XML/i)).toBeInTheDocument();
  });
});
