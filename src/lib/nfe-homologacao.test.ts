import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  calcularDvChave,
  gerarChaveAcesso,
  gerarQrCodeNfce,
  gerarXmlNFe,
  emitirDocumentoFiscal,
  cancelarDocumentoFiscal,
  NFeVendaData,
} from '@/services/nfeService';
import { decodificarChaveAcesso } from '@/services/sefazDownloadService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: async () => ({ data: null, error: null }),
      upsert: async () => ({ data: null, error: null }),
      update: () => ({ eq: async () => ({ data: null, error: null }) }),
    }),
  },
}));

describe('Cupom Fiscal (NFC-e Modelo 65) em Homologação', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubEnv('VITE_SEFAZ_BRIDGE_URL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const baseDados: NFeVendaData = {
    vendaId: 'venda-teste-homolog-1',
    vendaNumero: 'TESTE-HOMOL-001',
    dataEmissao: new Date('2026-11-25T17:50:00-04:00'),
    naturezaOperacao: 'VENDA AO CONSUMIDOR',
    serie: '1',
    numero: 1,
    modelo: '65',
    tipo: 'nfce',
    ambiente: 'homologacao',
    formaPagamento: 'Dinheiro',
    freteModalidade: 9,
    freteValor: 0,
    totalProdutos: 45,
    totalVenda: 45,
    cscId: '000001',
    cscToken: 'ffa0a4ef9c0175f8e08893a1b45c5ef39661',
    emitente: {
      cnpj: '64.514.013/0001-61',
      razaoSocial: 'AUTO PECAS MGN LTDA',
      nomeFantasia: 'AUTO PECAS MGN',
      ie: 'ISENTO',
      endereco: 'Rua Principal, S/N',
      cidade: 'Campo Grande',
      uf: 'MS',
      cep: '79000-000',
      regimeTributario: '4',
    },
    destinatario: {
      nome: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',
    },
    itens: [
      {
        id: '1',
        codigo: 'TESTE-001',
        descricao: 'FILTRO DE OLEO MOTOR (TESTE HOMOLOGACAO)',
        ncm: '84212300',
        cfop: '5102',
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 45,
        valorTotal: 45,
        icmsAliquota: 17,
        pisAliquota: 1.65,
        cofinsAliquota: 7.6,
      },
    ],
  };

  it('gera chave de acesso de 44 dígitos para NFC-e Modelo 65', () => {
    const chave = gerarChaveAcesso({
      cUF: '50',
      data: baseDados.dataEmissao,
      cnpj: baseDados.emitente.cnpj,
      mod: '65',
      serie: '1',
      nNF: 1,
    });
    expect(chave).toHaveLength(44);
    expect(chave.slice(20, 22)).toBe('65');
  });

  it('gera URL do QR Code v2.0 com tpAmb=2, cIdToken=1 e hash SHA-1 de 40 caracteres', () => {
    const chave = gerarChaveAcesso({
      cUF: '50',
      data: baseDados.dataEmissao,
      cnpj: baseDados.emitente.cnpj,
      mod: '65',
      serie: '1',
      nNF: 1,
    });
    const qr = gerarQrCodeNfce(chave, 'homologacao', '000001', 'ffa0a4ef9c0175f8e08893a1b45c5ef39661');
    expect(qr).toContain(`https://www.dfe.ms.gov.br/nfce/qrcode?p=${chave}|2|2|1|`);
    const hash = qr.split('|').pop();
    expect(hash).toMatch(/^[0-9A-F]{40}$/);
  });

  it('gera XML Layout 4.00 com tpAmb=2, mod=65, CRT=4 (MEI) e infNFeSupl', () => {
    const chave = gerarChaveAcesso({
      cUF: '50',
      data: baseDados.dataEmissao,
      cnpj: baseDados.emitente.cnpj,
      mod: '65',
      serie: '1',
      nNF: 1,
    });
    const xml = gerarXmlNFe(baseDados, chave, '150260000000001');
    expect(xml).toContain('<mod>65</mod>');
    expect(xml).toContain('<tpAmb>2</tpAmb>');
    expect(xml).toContain('<CRT>4</CRT>');
    expect(xml).toContain('<tpImp>4</tpImp>');
    expect(xml).toContain('<infNFeSupl>');
    expect(xml).toContain('NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL');
  });

  it('emite NFC-e de teste em homologação e retorna autorizado com XML e QR Code', async () => {
    const res = await emitirDocumentoFiscal(baseDados);
    expect(res.sucesso).toBe(true);
    expect(res.status).toBe('autorizada');
    expect(res.modelo).toBe('65');
    expect(res.tipo).toBe('nfce');
    expect(res.chaveAcesso).toHaveLength(44);
    expect(res.qrCodeUrl).toContain('|2|2|1|');
    expect(res.xml).toContain('<mod>65</mod>');
    expect(res.mensagem).toContain('Homologação');
  });

  it('cancela NFC-e e NF-e exigindo justificativa mínima de 15 caracteres', async () => {
    const emitida = await emitirDocumentoFiscal(baseDados);
    await expect(
      cancelarDocumentoFiscal({
        vendaId: baseDados.vendaId,
        vendaNumero: baseDados.vendaNumero,
        chaveAcesso: emitida.chaveAcesso,
        numero: emitida.numero,
        tipo: 'nfce',
        justificativa: 'curta',
        ambiente: 'homologacao',
      })
    ).rejects.toThrow(/15 caracteres/i);

    const cancelada = await cancelarDocumentoFiscal({
      vendaId: baseDados.vendaId,
      vendaNumero: baseDados.vendaNumero,
      chaveAcesso: emitida.chaveAcesso,
      numero: emitida.numero,
      tipo: 'nfce',
      justificativa: 'Erro no preenchimento da venda em teste de homologação.',
      ambiente: 'homologacao',
    });
    expect(cancelada.status).toBe('cancelada');
    expect(cancelada.protocoloCancelamento).toBeTruthy();
    expect(cancelada.motivoCancelamento).toContain('Erro no preenchimento');
  });

  it('calcula dígito verificador Módulo 11 corretamente quando resto = 10 (DV = 1) e resto = 0/1 (DV = 0)', () => {
    // Chave real em homologação cujo módulo 11 resulta em resto = 10 -> DV deve ser 1 (não 0)
    expect(calcularDvChave('5026126451401300016155001000000973162320988')).toBe(1);
    const decResto10 = decodificarChaveAcesso('50261264514013000161550010000009731623209881');
    expect(decResto10.valida).toBe(true);
    expect(decResto10.digitoVerificador).toBe(1);

    // Resto = 0 (último dígito reduzido em 5 * peso 2 = -10) -> DV = 0
    expect(calcularDvChave('5026126451401300016155001000000973162320983')).toBe(0);
    // Resto = 1 (último dígito aumentado em 1 * peso 2 = +2 -> 12 mod 11 = 1) -> DV = 0
    expect(calcularDvChave('5026126451401300016155001000000973162320989')).toBe(0);
  });

  it('gera NF-e Modelo 55 de Devolução (finNFe=4, CFOP 5411) com NFref, CSOSN 900/500, tPag=90 e impostoDevol', async () => {
    const chaveCompra = '50261252657317000107550010000186411705111202';
    const devolucaoDados: NFeVendaData = {
      ...baseDados,
      vendaId: 'devolucao-teste-5411',
      vendaNumero: 'DEV-5411-1',
      modelo: '55',
      tipo: 'nfe',
      finalidade: 4,
      chaveReferenciada: chaveCompra,
      naturezaOperacao: 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST',
      destinatario: {
        nome: 'DISTRIBUIDORA DE AUTO PECAS LTDA',
        cpfCnpj: '52657317000107',
        ie: '281234560',
        uf: 'MS',
      },
      itens: [
        {
          ...baseDados.itens[0],
          cfop: '5411',
          csosn: '900',
          cest: '0105500',
          vIPIDevol: 5.5,
          pDevol: 100,
        },
        {
          ...baseDados.itens[0],
          id: '2',
          codigo: 'TESTE-002',
          cfop: '5411',
          csosn: '500',
        },
      ],
      totalProdutos: 90,
      totalVenda: 95.5,
    };

    const res = await emitirDocumentoFiscal(devolucaoDados);
    expect(res.sucesso).toBe(true);
    expect(res.modelo).toBe('55');
    expect(res.xml).toContain('<finNFe>4</finNFe>');
    expect(res.xml).toContain('<indPres>9</indPres>');
    expect(res.xml).toContain(`<NFref>\n          <refNFe>${chaveCompra}</refNFe>\n        </NFref>`);
    expect(res.xml).toContain('<CFOP>5411</CFOP>');
    expect(res.xml).toContain('<CEST>0105500</CEST>');
    expect(res.xml).toContain('<CSOSN>900</CSOSN>');
    expect(res.xml).toContain('<CSOSN>500</CSOSN>');
    expect(res.xml).toContain('<indIEDest>1</indIEDest>');
    expect(res.xml).toContain('<IE>281234560</IE>');
    expect(res.xml).toContain('<vIPIDevol>5.50</vIPIDevol>');
    expect(res.xml).toContain('<tPag>90</tPag>');
    expect(res.xml).toContain('<vPag>0.00</vPag>');

    // Exige Modelo 55 em devoluções
    await expect(
      emitirDocumentoFiscal({ ...devolucaoDados, modelo: '65', tipo: 'nfce' })
    ).rejects.toThrow(/Modelo 55/i);

    // Exige chave referenciada de 44 dígitos
    await expect(
      emitirDocumentoFiscal({ ...devolucaoDados, chaveReferenciada: '' })
    ).rejects.toThrow(/44 dígitos/i);
  });

  it('rejeita emissão e não simula protocolo quando a ponte SEFAZ MS retorna rejeição', async () => {
    vi.stubEnv('VITE_SEFAZ_BRIDGE_URL', 'https://sefaz.exemplo.test');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          autorizada: false,
          cStat: '539',
          xMotivo: 'Duplicidade de NF-e',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    try {
      await expect(emitirDocumentoFiscal(baseDados)).rejects.toThrow(/SEFAZ MS \[539\]: Duplicidade de NF-e/);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      fetchSpy.mockRestore();
    }
  });
});
