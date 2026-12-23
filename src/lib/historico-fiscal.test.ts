import { describe, expect, it } from 'vitest';
import {
  classificarDocumentoFiscal,
  construirDocumentoParaImpressao,
  resolverStatusNotaEntrada,
  unificarHistoricoFiscal,
} from './historico-fiscal';
import type { NFeResultado } from '@/services/nfeService';

const XML_NFE_SAIDA = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc>
  <NFe>
    <infNFe Id="NFe50261264514013000161550010000001011000001011">
      <ide>
        <natOp>VENDA DE MERCADORIA</natOp>
        <mod>55</mod>
        <serie>1</serie>
        <nNF>101</nNF>
        <tpAmb>2</tpAmb>
        <finNFe>1</finNFe>
      </ide>
      <emit>
        <CNPJ>64514013000161</CNPJ>
        <xNome>PULO DO GATO AUTOPECAS LTDA</xNome>
      </emit>
      <dest>
        <CNPJ>11222333000181</CNPJ>
        <xNome>OFICINA CENTRAL LTDA</xNome>
      </dest>
      <det nItem="1">
        <prod>
          <cProd>FLT-10</cProd>
          <xProd>Filtro de Ar</xProd>
          <NCM>84213100</NCM>
          <CFOP>5102</CFOP>
          <uCom>UN</uCom>
          <qCom>2</qCom>
          <vUnCom>50.00</vUnCom>
          <vProd>100.00</vProd>
        </prod>
      </det>
      <total>
        <ICMSTot>
          <vProd>100.00</vProd>
          <vFrete>0.00</vFrete>
          <vNF>100.00</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
  <protNFe>
    <infProt>
      <nProt>150260000999888</nProt>
    </infProt>
  </protNFe>
</nfeProc>`;

const XML_DEVOLUCAO = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc>
  <NFe>
    <infNFe Id="NFe50261264514013000161550010000000421000000421">
      <ide>
        <natOp>DEVOLUCAO DE COMPRA COM ST</natOp>
        <mod>55</mod>
        <serie>1</serie>
        <nNF>42</nNF>
        <tpAmb>2</tpAmb>
        <finNFe>4</finNFe>
        <NFref>
          <refNFe>50261148263262000418550010000134081002400155</refNFe>
        </NFref>
      </ide>
      <emit>
        <CNPJ>64514013000161</CNPJ>
        <xNome>PULO DO GATO AUTOPECAS LTDA</xNome>
      </emit>
      <dest>
        <CNPJ>48263262000418</CNPJ>
        <xNome>DISTRIBUIDORA EXEMPLO LTDA</xNome>
      </dest>
      <det nItem="1">
        <prod>
          <cProd>PEC-99</cProd>
          <xProd>Pastilha de Freio</xProd>
          <NCM>87083019</NCM>
          <CFOP>5411</CFOP>
          <uCom>JG</uCom>
          <qCom>1</qCom>
          <vUnCom>180.00</vUnCom>
          <vProd>180.00</vProd>
        </prod>
      </det>
      <total>
        <ICMSTot>
          <vProd>180.00</vProd>
          <vFrete>0.00</vFrete>
          <vNF>180.00</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
</nfeProc>`;

describe('historico-fiscal', () => {
  it('classifica corretamente entrada, nf-e emitida, devolução e cupom NFC-e (inclusive legado tipo=saida com mod 65)', () => {
    expect(classificarDocumentoFiscal({ tipo: 'entrada', chave_acesso: '50261148263262000418550010000134081002400155' })).toBe('entrada');
    expect(classificarDocumentoFiscal({ tipo: 'saida', chave_acesso: '50261264514013000161550010000001011000001011' })).toBe('nfe_emitida');
    expect(classificarDocumentoFiscal({ tipo: 'devolucao', chave_acesso: '50261264514013000161550010000000421000000421' })).toBe('devolucao');
    expect(classificarDocumentoFiscal({ tipo: 'saida', xml_raw: XML_DEVOLUCAO })).toBe('devolucao');
    expect(classificarDocumentoFiscal({ tipo: 'nfce' })).toBe('nfce');
    // Registro antigo de cupom salvo com tipo='saida' e modelo 65 na chave de 44 dígitos
    expect(classificarDocumentoFiscal({ tipo: 'saida', chave_acesso: '50261264514013000161650010000000151000000159' })).toBe('nfce');
  });

  it('unifica e deduplica documentos de nfe_importadas, vendas e registros locais', () => {
    const chaveNfce = '50261264514013000161650010000000151000000159';
    const localNfce: NFeResultado = {
      sucesso: true,
      status: 'autorizada',
      modelo: '65',
      tipo: 'nfce',
      chaveAcesso: chaveNfce,
      numero: 15,
      serie: '1',
      protocoloAutorizacao: '150260000777777',
      dataAutorizacao: '2026-12-08T09:00:00Z',
      mensagem: 'OK',
      qrCodeUrl: 'https://www.dfe.ms.gov.br/nfce/qrcode?p=teste',
    };

    const lista = unificarHistoricoFiscal({
      nfeImportadas: [
        {
          id: 'nfe-1',
          chave_acesso: '50261264514013000161550010000001011000001011',
          numero: '101',
          serie: '1',
          emitente_cnpj: '64514013000161',
          emitente_nome: 'PULO DO GATO',
          destinatario_cnpj: '11222333000181',
          data_emissao: '2026-12-07',
          valor_total: 100,
          tipo: 'saida',
          status: 'autorizada',
          xml_raw: XML_NFE_SAIDA,
        },
        {
          id: 'nfe-dev-1',
          chave_acesso: '50261264514013000161550010000000421000000421',
          numero: '42',
          serie: '1',
          emitente_cnpj: '64514013000161',
          emitente_nome: 'PULO DO GATO',
          destinatario_cnpj: '48263262000418',
          data_emissao: '2026-12-08',
          valor_total: 180,
          tipo: 'devolucao',
          status: 'autorizada',
          xml_raw: XML_DEVOLUCAO,
        },
      ],
      vendasFiscais: [
        {
          id: 'v-15',
          numero: 'V-0015',
          cliente_nome: 'Consumidor Balcão',
          total: 89.9,
          forma_pagamento: 'PIX',
          created_at: '2026-12-08T09:00:00Z',
          tipo_documento_fiscal: 'nfce',
          nfe_chave: chaveNfce,
          nfe_numero: '15',
          nfe_protocolo: '150260000777777',
          nfe_status: 'autorizada',
        },
      ],
      registrosLocais: [
        // Mesmo cupom que já veio em vendas -> deve deduplicar preservando o QR code
        { vendaId: 'v-15', record: localNfce },
      ],
    });

    expect(lista).toHaveLength(3);
    expect(lista.map(d => d.categoria).sort()).toEqual(['devolucao', 'nfce', 'nfe_emitida']);

    const cupom = lista.find(d => d.categoria === 'nfce')!;
    expect(cupom.valor_total).toBe(89.9);
    expect(cupom.destinatario_nome).toBe('Consumidor Balcão');
    expect(cupom.qr_code_url).toBe('https://www.dfe.ms.gov.br/nfce/qrcode?p=teste');

    const emitida = lista.find(d => d.categoria === 'nfe_emitida')!;
    expect(emitida.destinatario_nome).toBe('OFICINA CENTRAL LTDA');
  });

  it('reconstrói DANFE de devolução e Cupom NFC-e para visualização/impressão do histórico', () => {
    const [devolucao] = unificarHistoricoFiscal({
      nfeImportadas: [
        {
          id: 'dev-1',
          chave_acesso: '50261264514013000161550010000000421000000421',
          numero: '42',
          serie: '1',
          emitente_cnpj: '64514013000161',
          emitente_nome: 'PULO DO GATO',
          data_emissao: '2026-12-08',
          valor_total: 180,
          tipo: 'devolucao',
          status: 'autorizada',
          xml_raw: XML_DEVOLUCAO,
        },
      ],
    });

    const docDev = construirDocumentoParaImpressao(devolucao, { empresa_uf: 'MS' });
    expect(docDev.isNfce).toBe(false);
    expect(docDev.dados.finalidade).toBe(4);
    expect(docDev.dados.chaveReferenciada).toBe('50261148263262000418550010000134081002400155');
    expect(docDev.dados.destinatario.nome).toBe('DISTRIBUIDORA EXEMPLO LTDA');
    expect(docDev.dados.itens[0].cfop).toBe('5411');

    const [cupom] = unificarHistoricoFiscal({
      vendasFiscais: [
        {
          id: 'v-99',
          numero: 'V-0099',
          cliente_nome: 'João Silva',
          total: 55,
          forma_pagamento: 'Dinheiro',
          created_at: '2026-12-08T11:00:00Z',
          tipo_documento_fiscal: 'nfce',
          nfe_chave: '50261264514013000161650010000000991000000991',
          nfe_numero: '99',
          nfe_status: 'autorizada',
        },
      ],
    });

    const docCupom = construirDocumentoParaImpressao(cupom, {
      nfce_id_csc_homologacao: '000001',
      nfce_csc_homologacao: 'ffa0a4ef9c0175f8e08893a1b45c5ef39661',
    });
    expect(docCupom.isNfce).toBe(true);
    expect(docCupom.resultado.modelo).toBe('65');
    expect(docCupom.resultado.qrCodeUrl).toContain('https://www.dfe.ms.gov.br/nfce/qrcode?p=');
    expect(docCupom.dados.destinatario.nome).toBe('João Silva');
  });

  it('resolve status visual das notas de entrada (cancelada > feito > baixado > pendente)', () => {
    expect(
      resolverStatusNotaEntrada({
        statusBanco: 'cancelada',
        importadaNoEstoque: true,
        temXml: true,
      }).status,
    ).toBe('cancelada');

    expect(
      resolverStatusNotaEntrada({
        statusBanco: 'processada',
        temXml: true,
      }),
    ).toMatchObject({
      status: 'feito',
      label: 'Feito',
    });

    expect(
      resolverStatusNotaEntrada({
        importadaNoEstoque: true,
      }).status,
    ).toBe('feito');

    expect(
      resolverStatusNotaEntrada({
        statusBanco: 'baixada',
      }),
    ).toMatchObject({
      status: 'baixado',
      label: 'Baixado',
    });

    expect(
      resolverStatusNotaEntrada({
        xmlRaw: '<nfeProc><NFe><infNFe/></NFe></nfeProc>',
      }).status,
    ).toBe('baixado');

    expect(
      resolverStatusNotaEntrada({
        statusBanco: 'baixada',
        temLoteNoEstoque: true,
      }).status,
    ).toBe('feito');

    expect(
      resolverStatusNotaEntrada({
        temLancamentoFinanceiro: true,
      }).status,
    ).toBe('feito');

    expect(resolverStatusNotaEntrada({})).toMatchObject({
      status: 'pendente',
      label: 'Pendente',
    });
  });
});
