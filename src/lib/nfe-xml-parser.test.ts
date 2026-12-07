import { describe, it, expect } from 'vitest';
import { parseNFeXML, sanitizarXmlNFe } from '@/lib/nfe-xml-parser';

describe('Parser Completo NF-e Layout 4.00', () => {
  it('lê todos os 5 itens mesmo com BOM e & não escapado e rateia frete/IPI/ST/desconto corretamente', () => {
    const xmlBruto =
      '\uFEFF' +
      `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe50261252657317000107550010000186411705111202" versao="4.00">
      <ide>
        <natOp>VENDA DE MERCADORIA</natOp>
        <serie>1</serie>
        <nNF>18641</nNF>
        <dhEmi>2026-12-05T14:20:00-04:00</dhEmi>
      </ide>
      <emit>
        <CNPJ>52657317000107</CNPJ>
        <xNome>DISTRIBUIDORA PECA &amp; CIA LTDA</xNome>
      </emit>
      <dest>
        <CNPJ>64514013000161</CNPJ>
      </dest>
      <det nItem="1">
        <prod>
          <cProd>PSL55</cProd>
          <cEAN>7891342000550</cEAN>
          <xProd>FILTRO OLEO & LUBRIFICANTE MOTOR</xProd>
          <NCM>84212300</NCM>
          <CEST>0105500</CEST>
          <CFOP>5405</CFOP>
          <uCom>UN</uCom>
          <qCom>2.0000</qCom>
          <vUnCom>50.00</vUnCom>
          <vProd>100.00</vProd>
        </prod>
        <imposto>
          <ICMS><ICMS60><vICMSST>12.00</vICMSST><pICMSST>18.00</pICMSST></ICMS60></ICMS>
          <IPI><IPITrib><pIPI>5.00</pIPI><vIPI>5.00</vIPI></IPITrib></IPI>
        </imposto>
      </det>
      <det nItem="2">
        <prod>
          <cProd>W712/75</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>FILTRO MANN &amp; BOSCH EQUIV</xProd>
          <NCM>84212300</NCM>
          <CFOP>5102</CFOP>
          <uCom>PC</uCom>
          <qCom>4.0000</qCom>
          <vUnCom>25.00</vUnCom>
          <vProd>100.00</vProd>
        </prod>
        <imposto><ICMS><ICMS00><pICMS>17.00</pICMS><vICMS>17.00</vICMS></ICMS00></ICMS></imposto>
      </det>
      <det nItem="3">
        <prod>
          <cProd>NKF1012</cProd>
          <cEAN>7891111222333</cEAN>
          <xProd>PASTILHA FREIO DIANTEIRA</xProd>
          <NCM>87083019</NCM>
          <CFOP>5102</CFOP>
          <uCom>JG</uCom>
          <qCom>1.0000</qCom>
          <vUnCom>120.00</vUnCom>
          <vProd>120.00</vProd>
        </prod>
        <imposto><ICMS><ICMS00><pICMS>17.00</pICMS><vICMS>20.40</vICMS></ICMS00></ICMS></imposto>
      </det>
      <det nItem="4">
        <prod>
          <cProd>5W30SN</cProd>
          <cEAN>7894444555666</cEAN>
          <xProd>OLEO SINTETICO 5W30</xProd>
          <NCM>27101932</NCM>
          <CFOP>5405</CFOP>
          <uCom>LT</uCom>
          <qCom>8.0000</qCom>
          <vUnCom>35.00</vUnCom>
          <vProd>280.00</vProd>
        </prod>
        <imposto><ICMS><ICMS60><vICMSST>28.00</vICMSST></ICMS60></ICMS></imposto>
      </det>
      <det nItem="5">
        <prod>
          <cProd>6PK1890</cProd>
          <cEAN>7897777888999</cEAN>
          <xProd>CORREIA POLY V ALTERNADOR &amp; DH</xProd>
          <NCM>40103100</NCM>
          <CFOP>5102</CFOP>
          <uCom>UN</uCom>
          <qCom>5.0000</qCom>
          <vUnCom>80.00</vUnCom>
          <vProd>400.00</vProd>
        </prod>
        <imposto><ICMS><ICMS00><pICMS>17.00</pICMS><vICMS>68.00</vICMS></ICMS00></ICMS></imposto>
      </det>
      <total>
        <ICMSTot>
          <vICMS>105.40</vICMS>
          <vST>40.00</vST>
          <vProd>1000.00</vProd>
          <vFrete>50.00</vFrete>
          <vSeg>0.00</vSeg>
          <vDesc>20.00</vDesc>
          <vIPI>5.00</vIPI>
          <vOutro>15.00</vOutro>
          <vNF>1090.00</vNF>
        </ICMSTot>
      </total>
      <transp>
        <transporta><xNome>RODONAVES TRANSPORTES</xNome></transporta>
      </transp>
    </infNFe>
  </NFe>
  <protNFe><infProt><nProt>150260001234567</nProt></infProt></protNFe>
</nfeProc>`;

    expect(sanitizarXmlNFe(xmlBruto)).toContain('FILTRO OLEO &amp; LUBRIFICANTE MOTOR');

    const nfe = parseNFeXML(xmlBruto);
    expect(nfe.numero).toBe('18641');
    expect(nfe.chaveAcesso).toBe('50261252657317000107550010000186411705111202');
    expect(nfe.nProt).toBe('150260001234567');
    expect(nfe.transportadoraNome).toBe('RODONAVES TRANSPORTES');
    expect(nfe.itens).toHaveLength(5);

    expect(nfe.itens[0].cEan).toBe('7891342000550');
    expect(nfe.itens[0].cest).toBe('0105500');
    expect(nfe.itens[0].cfop).toBe('5405');
    expect(nfe.itens[0].uCom).toBe('UN');
    expect(nfe.itens[1].cEan).toBeUndefined(); // ignora 'SEM GTIN'

    const somaCustosReais =
      Math.round(nfe.itens.reduce((acc, it) => acc + it.custoRealTotal, 0) * 100) / 100;
    expect(somaCustosReais).toBe(1090);
    expect(nfe.itens[0].custoRealUnitario).toBeGreaterThan(50);
  });

  it('rejeita XML sintaticamente quebrado em vez de devolver lista truncada de itens', () => {
    const xmlCorrompido = `<?xml version="1.0"?>
<nfeProc><NFe><infNFe Id="NFe123"><det nItem="1"><prod><cProd>A</cProd></prod></det><det nItem="2"><prod>`;
    expect(() => parseNFeXML(xmlCorrompido)).toThrow(/XML inválido ou corrompido/i);
  });
});
