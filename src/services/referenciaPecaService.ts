import { supabase } from '@/integrations/supabase/client';

export interface DadosReferenciaPeca {
  encontrado: boolean;
  fonte: 'catalogo_local' | 'base_referencias' | 'padrao_fabricante';
  codigoReferencia: string;
  nome?: string;
  marca?: string;
  categoria?: string;
  tipo_veiculo?: string;
  aplicacao?: string;
  ncm?: string;
  observacao?: string;
}

interface EntradaReferencia {
  codigos: string[];
  nome: string;
  marca: string;
  categoria: string;
  tipo_veiculo: string;
  aplicacao: string;
  ncm: string;
}

// Base de referências automotivas mais comuns no balcão de autopeças
const BASE_REFERENCIAS: EntradaReferencia[] = [
  {
    codigos: ['PSL55', 'PSL 55', 'W712/75', 'W71275', 'PH5949', 'OC90', 'OC 90', 'TM1', 'WO-120', 'WO120'],
    nome: 'FILTRO DE OLEO DO MOTOR',
    marca: 'TECFIL',
    categoria: 'Filtros',
    tipo_veiculo: 'Carro',
    aplicacao: 'GM CELTA / CORSA / PRISMA / ONIX / COBALT / MONTANA / SPIN 1.0 1.4 1.8',
    ncm: '84212300',
  },
  {
    codigos: ['PSL560', 'W7MULTI', 'PH5548', 'OC250', 'WO-200', 'WO200'],
    nome: 'FILTRO DE OLEO DO MOTOR',
    marca: 'TECFIL',
    categoria: 'Filtros',
    tipo_veiculo: 'Carro',
    aplicacao: 'VW GOL / FOX / POLO / VOYAGE / SAVEIRO / UP 1.0 1.6 EA111',
    ncm: '84212300',
  },
  {
    codigos: ['PSL145', 'W719/30', 'PH10904', 'OX388D', 'WO-150'],
    nome: 'FILTRO DE OLEO DO MOTOR',
    marca: 'TECFIL',
    categoria: 'Filtros',
    tipo_veiculo: 'Carro',
    aplicacao: 'FIAT UNO / PALIO / STRADA / SIENA / MOBI / ARGO 1.0 1.3 1.4 FIRE',
    ncm: '84212300',
  },
  {
    codigos: ['ARL6091', 'C2295/2', 'LX1772', 'CA9766'],
    nome: 'FILTRO DE AR DO MOTOR',
    marca: 'TECFIL',
    categoria: 'Filtros',
    tipo_veiculo: 'Carro',
    aplicacao: 'VW GOL / SAVEIRO / VOYAGE G5 G6 1.0 1.6',
    ncm: '84213100',
  },
  {
    codigos: ['GI04/7', 'GI047', 'WK58', 'KL583', 'G10230'],
    nome: 'FILTRO DE COMBUSTIVEL FLEX',
    marca: 'TECFIL',
    categoria: 'Filtros',
    tipo_veiculo: 'Carro',
    aplicacao: 'UNIVERSAL FLEX VW / FIAT / GM / FORD / RENAULT',
    ncm: '84212300',
  },
  {
    codigos: ['N-1445', 'N1445', 'PD/1445', 'SYL1145', 'BB1445'],
    nome: 'JOGO DE PASTILHAS DE FREIO DIANTEIRA',
    marca: 'COBREQ',
    categoria: 'Freios',
    tipo_veiculo: 'Carro',
    aplicacao: 'GM ONIX / PRISMA / COBALT / SPIN 2013 A 2020',
    ncm: '87083019',
  },
  {
    codigos: ['N-372', 'N372', 'PD/51', 'HQJ2151', 'SYL1037'],
    nome: 'JOGO DE PASTILHAS DE FREIO DIANTEIRA',
    marca: 'COBREQ',
    categoria: 'Freios',
    tipo_veiculo: 'Carro',
    aplicacao: 'VW GOL / PARATI / SAVEIRO / VOYAGE G2 G3 G4 1.0 1.6 1.8',
    ncm: '87083019',
  },
  {
    codigos: ['N-517', 'N517', 'PD/82', 'SYL1082'],
    nome: 'JOGO DE PASTILHAS DE FREIO DIANTEIRA',
    marca: 'COBREQ',
    categoria: 'Freios',
    tipo_veiculo: 'Carro',
    aplicacao: 'FIAT PALIO / UNO / SIENA / STRADA 1.0 1.4',
    ncm: '87083019',
  },
  {
    codigos: ['SE 32760', 'SE32760', 'HG32760', 'GP32760', 'B47095'],
    nome: 'AMORTECEDOR DE SUSPENSAO DIANTEIRO',
    marca: 'NAKATA',
    categoria: 'Suspensão',
    tipo_veiculo: 'Carro',
    aplicacao: 'FIAT UNO / PALIO / SIENA / STRADA',
    ncm: '87088000',
  },
  {
    codigos: ['HG33051', 'GP33051', 'B47051', '334051'],
    nome: 'AMORTECEDOR DE SUSPENSAO DIANTEIRO',
    marca: 'NAKATA',
    categoria: 'Suspensão',
    tipo_veiculo: 'Carro',
    aplicacao: 'VW GOL / VOYAGE / SAVEIRO G5 G6 G7',
    ncm: '87088000',
  },
  {
    codigos: ['BKR6E', 'BKR6E-11', 'BKR5E', 'FR7DC', 'SP10'],
    nome: 'VELA DE IGNICAO RESISTIVA',
    marca: 'NGK',
    categoria: 'Motor',
    tipo_veiculo: 'Carro',
    aplicacao: 'FIAT / VW / GM / RENAULT MOTORES 1.0 1.4 1.6 8V FLEX',
    ncm: '85111000',
  },
  {
    codigos: ['6PK1200', '6PK 1200', '6PK1195', '5PK1195', 'KTB259'],
    nome: 'CORREIA POLY-V ALTERNADOR / DIRECAO',
    marca: 'GATES',
    categoria: 'Motor',
    tipo_veiculo: 'Carro',
    aplicacao: 'LINHA LEVE FLEX COM AR CONDICIONADO E DIRECAO',
    ncm: '40103100',
  },
];

// Regras de prefixo por fabricante para inferir dados quando o código exato não estiver na tabela fixa
const REGRAS_PREFIXO: Array<{
  regex: RegExp;
  marca: string;
  nomeBase: string;
  categoria: string;
  ncm: string;
  aplicacao: string;
  tipo_veiculo?: string;
}> = [
  { regex: /^PSL\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE OLEO DO MOTOR', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW / FIAT / GM / FORD / RENAULT LINHA LEVE (CONFIRMAR MOTORIZAÇÃO)' },
  { regex: /^PEL\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE OLEO REFIL (ECOLOGICO)', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW / GM / JEEP / FIAT / MERCEDES / BMW LINHA LEVE E UTILITARIOS' },
  { regex: /^ARL\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE AR DO MOTOR', categoria: 'Filtros', ncm: '84213100', aplicacao: 'VW / FIAT / GM / FORD / HYUNDAI / TOYOTA LINHA LEVE' },
  { regex: /^ACP\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE AR CONDICIONADO (CABINE)', categoria: 'Filtros', ncm: '84213990', aplicacao: 'VEICULOS DE PASSEIO E PICK-UPS COM AR CONDICIONADO' },
  { regex: /^GI\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE COMBUSTIVEL', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW GOL / FIAT UNO PALIO / GM CORSA ONIX / FORD KA FIESTA FLEX' },
  { regex: /^PSC\d+/i, marca: 'TECFIL', nomeBase: 'FILTRO DE COMBUSTIVEL DIESEL', categoria: 'Filtros', ncm: '84212300', aplicacao: 'CAMINHOES / VANS / PICK-UPS DIESEL (S10 / HILUX / RANGER / DUCATO)', tipo_veiculo: 'Pesado' },
  { regex: /^WO-?\d+/i, marca: 'WEGA', nomeBase: 'FILTRO DE OLEO DO MOTOR', categoria: 'Filtros', ncm: '84212300', aplicacao: 'LINHA LEVE E UTILITARIOS (VW / FIAT / GM / FORD / RENAULT)' },
  { regex: /^FAP-?\d+/i, marca: 'WEGA', nomeBase: 'FILTRO DE AR DO MOTOR', categoria: 'Filtros', ncm: '84213100', aplicacao: 'LINHA LEVE FLEX / GASOLINA / DIESEL (CONFIRMAR MODELO)' },
  { regex: /^JFC-?\d+/i, marca: 'WEGA', nomeBase: 'FILTRO DE COMBUSTIVEL', categoria: 'Filtros', ncm: '84212300', aplicacao: 'TOYOTA / HONDA / HYUNDAI / NISSAN / MITSUBISHI' },
  { regex: /^OC\s?\d+/i, marca: 'MAHLE', nomeBase: 'FILTRO DE OLEO DO MOTOR', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW / FIAT / GM / FORD / RENAULT LINHA LEVE' },
  { regex: /^LX\s?\d+/i, marca: 'MAHLE', nomeBase: 'FILTRO DE AR DO MOTOR', categoria: 'Filtros', ncm: '84213100', aplicacao: 'VW / FIAT / GM / FORD / IMPORTADOS LINHA LEVE' },
  { regex: /^KL\s?\d+/i, marca: 'MAHLE', nomeBase: 'FILTRO DE COMBUSTIVEL', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VEICULOS FLEX / GASOLINA / DIESEL' },
  { regex: /^PH\d+/i, marca: 'FRAM', nomeBase: 'FILTRO DE OLEO DO MOTOR', categoria: 'Filtros', ncm: '84212300', aplicacao: 'GM / VW / FIAT / FORD / RENAULT LINHA LEVE' },
  { regex: /^W\d{3,4}/i, marca: 'MANN-FILTER', nomeBase: 'FILTRO DE OLEO DO MOTOR', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW / AUDI / FIAT / GM / FORD / MERCEDES' },
  { regex: /^HU\d+/i, marca: 'MANN-FILTER', nomeBase: 'FILTRO DE OLEO REFIL', categoria: 'Filtros', ncm: '84212300', aplicacao: 'VW / AUDI / BMW / MERCEDES / JEEP / FIAT' },
  { regex: /^N-?\d{3,4}$/i, marca: 'COBREQ', nomeBase: 'JOGO DE PASTILHAS DE FREIO', categoria: 'Freios', ncm: '87083019', aplicacao: 'SISTEMA DE FREIO A DISCO LINHA LEVE (VW / FIAT / GM / FORD)' },
  { regex: /^PD\/?\d+/i, marca: 'FRAS-LE', nomeBase: 'JOGO DE PASTILHAS DE FREIO', categoria: 'Freios', ncm: '87083019', aplicacao: 'SISTEMA DE FREIO A DISCO LINHA LEVE E UTILITARIOS' },
  { regex: /^SYL\d+/i, marca: 'SYL', nomeBase: 'JOGO DE PASTILHAS DE FREIO', categoria: 'Freios', ncm: '87083019', aplicacao: 'LINHA LEVE NACIONAL E IMPORTADA (FREIO DIANTEIRO/TRASEIRO)' },
  { regex: /^BD\d+/i, marca: 'FREMAX', nomeBase: 'DISCO DE FREIO', categoria: 'Freios', ncm: '87083090', aplicacao: 'VW / FIAT / GM / FORD / RENAULT / TOYOTA / HONDA' },
  { regex: /^(HG|SE)\s?\d{4,5}/i, marca: 'NAKATA', nomeBase: 'AMORTECEDOR DE SUSPENSAO', categoria: 'Suspensão', ncm: '87088000', aplicacao: 'LINHA LEVE PASSEIO E UTILITARIOS (DIANTEIRO / TRASEIRO)' },
  { regex: /^(GP|MP|B47)\d+/i, marca: 'COFAP', nomeBase: 'AMORTECEDOR DE SUSPENSAO', categoria: 'Suspensão', ncm: '87088000', aplicacao: 'VW / FIAT / GM / FORD / RENAULT LINHA LEVE' },
  { regex: /^NBJ\d+/i, marca: 'NAKATA', nomeBase: 'PIVO / TERMINAL DE SUSPENSAO', categoria: 'Suspensão', ncm: '87088000', aplicacao: 'SUSPENSAO DIANTEIRA LINHA LEVE' },
  { regex: /^(BKR|BP|DCPR|CPR)\d+/i, marca: 'NGK', nomeBase: 'VELA DE IGNICAO', categoria: 'Motor', ncm: '85111000', aplicacao: 'MOTORES GASOLINA / FLEX 1.0 1.4 1.6 1.8 2.0' },
  { regex: /^[456]PK\d+/i, marca: 'GATES', nomeBase: 'CORREIA POLY-V ALTERNADOR', categoria: 'Motor', ncm: '40103100', aplicacao: 'LINHA LEVE COM ALTERNADOR / AR CONDICIONADO / DIRECAO' },
  { regex: /^KTB\d+/i, marca: 'DAYCO', nomeBase: 'KIT CORREIA DENTADA E TENSOR', categoria: 'Motor', ncm: '40103500', aplicacao: 'MOTORES 8V / 16V (VW / FIAT / GM / RENAULT)' },
  { regex: /^VKBA\d+/i, marca: 'SKF', nomeBase: 'KIT ROLAMENTO DE RODA', categoria: 'Suspensão', ncm: '84821090', aplicacao: 'CUBO / RODA DIANTEIRA OU TRASEIRA LINHA LEVE' },
  { regex: /^F026/i, marca: 'BOSCH', nomeBase: 'FILTRO AUTOMOTIVO BOSCH', categoria: 'Filtros', ncm: '84212300', aplicacao: 'LINHA LEVE E DIESEL BOSCH' },
  { regex: /^0986BB/i, marca: 'BOSCH', nomeBase: 'PASTILHA / COMPONENTE DE FREIO BOSCH', categoria: 'Freios', ncm: '87083019', aplicacao: 'SISTEMA DE FREIO LINHA LEVE BOSCH' },
];

function normalizarCodigo(cod: string): string {
  return cod.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function buscarDadosPorReferencia(codigoRaw: string): Promise<DadosReferenciaPeca> {
  const codigoLimpo = codigoRaw.trim().toUpperCase();
  const codigoNorm = normalizarCodigo(codigoLimpo);

  if (!codigoNorm || codigoNorm.length < 2) {
    return { encontrado: false, fonte: 'padrao_fabricante', codigoReferencia: codigoLimpo };
  }

  // 1. Consulta o catálogo local no Supabase para aproveitar peças já cadastradas/similares
  try {
    const { data: locais } = await (supabase as any)
      .from('produtos')
      .select('codigo, codigo_fabrica, nome, marca, categoria, tipo_veiculo, aplicacao, ncm')
      .or(`codigo.ilike.%${codigoLimpo}%,codigo_fabrica.ilike.%${codigoLimpo}%`)
      .limit(1);

    if (locais && locais.length > 0) {
      const p = locais[0];
      return {
        encontrado: true,
        fonte: 'catalogo_local',
        codigoReferencia: codigoLimpo,
        nome: p.nome || undefined,
        marca: p.marca || undefined,
        categoria: p.categoria || undefined,
        tipo_veiculo: p.tipo_veiculo || undefined,
        aplicacao: p.aplicacao || undefined,
        ncm: p.ncm || undefined,
        observacao: `Dados extraídos de referência existente no catálogo (${p.codigo_fabrica || p.codigo}).`,
      };
    }
  } catch {
    // Segue para a base de referências caso o banco esteja indisponível
  }

  // 2. Busca na base de referências cruzadas de autopeças
  for (const item of BASE_REFERENCIAS) {
    const match = item.codigos.some(c => normalizarCodigo(c) === codigoNorm);
    if (match) {
      return {
        encontrado: true,
        fonte: 'base_referencias',
        codigoReferencia: codigoLimpo,
        nome: `${item.nome} (${codigoLimpo})`,
        marca: item.marca,
        categoria: item.categoria,
        tipo_veiculo: item.tipo_veiculo,
        aplicacao: item.aplicacao,
        ncm: item.ncm,
        observacao: `Referência ${codigoLimpo} identificada na base técnica (${item.marca} · ${item.categoria}).`,
      };
    }
  }

  // 3. Inferência inteligente pelo prefixo/padrão do código do fabricante
  for (const regra of REGRAS_PREFIXO) {
    if (regra.regex.test(codigoLimpo) || regra.regex.test(codigoNorm)) {
      return {
        encontrado: true,
        fonte: 'padrao_fabricante',
        codigoReferencia: codigoLimpo,
        nome: `${regra.nomeBase} ${codigoLimpo}`,
        marca: regra.marca,
        categoria: regra.categoria,
        tipo_veiculo: regra.tipo_veiculo || 'Carro',
        aplicacao: regra.aplicacao,
        ncm: regra.ncm,
        observacao: `Padrão ${regra.marca} identificado pela referência ${codigoLimpo}.`,
      };
    }
  }

  return {
    encontrado: false,
    fonte: 'padrao_fabricante',
    codigoReferencia: codigoLimpo,
  };
}

export interface SugestaoAplicacao {
  texto: string;
  fonte: 'catalogo_local' | 'referencia' | 'veiculos';
  detalhe: string;
}

interface AplicacaoVeiculoEntry {
  keywords: string[];
  resumo: string;
  detalhe: string;
  tipoVeiculo?: string;
}

const STOP_WORDS_BUSCA = new Set([
  'de', 'do', 'da', 'dos', 'das', 'para', 'com', 'sem', 'em', 'na', 'no', 'e', 'ou',
  'kit', 'jogo', 'peca', 'pecas', 'dianteiro', 'dianteira', 'traseiro', 'traseira',
  'direito', 'direita', 'esquerdo', 'esquerda', 'filtro', 'oleo', 'freio', 'pastilha',
  'amortecedor', 'correia', 'vela', 'motor', 'suspensao', 'original', 'paralelo',
]);

const ALIASES_TEXTO: Record<string, string[]> = {
  volkswagen: ['vw', 'volks'],
  vw: ['volkswagen'],
  chevrolet: ['gm'],
  gm: ['chevrolet'],
  mercedes: ['mb', 'mercedes-benz'],
  mb: ['mercedes', 'mercedes-benz'],
};

const APLICACOES_RESUMIDAS_VEICULOS: AplicacaoVeiculoEntry[] = [
  { keywords: ['chevrolet', 'gm', 'onix', 'prisma', '1.0', '1.4', 'lt', 'ltz'], resumo: 'GM Onix / Prisma 1.0 1.4 Flex 2013-2019', detalhe: 'Chevrolet Onix / Prisma 1ª geração', tipoVeiculo: 'Carro' },
  { keywords: ['chevrolet', 'gm', 'onix', 'plus', '1.0', 'turbo', 'premier', 'ltz'], resumo: 'GM Onix / Onix Plus 1.0 1.0 Turbo Flex 2020-2026', detalhe: 'Chevrolet Onix / Plus geração atual', tipoVeiculo: 'Carro' },
  { keywords: ['chevrolet', 'gm', 'celta', 'corsa', 'classic', '1.0', '1.4'], resumo: 'GM Celta / Corsa / Classic 1.0 1.4 2001-2016', detalhe: 'Chevrolet compactos VHC/MPFI', tipoVeiculo: 'Carro' },
  { keywords: ['chevrolet', 'gm', 's10', 'trailblazer', '2.8', 'diesel', '4x4', '4x2'], resumo: 'GM S10 / Trailblazer 2.8 Diesel 4x4 4x2 2012-2025', detalhe: 'Picape / SUV médio GM', tipoVeiculo: 'Carro' },
  { keywords: ['chevrolet', 'gm', 'tracker', 'spin', 'cobalt', '1.4', '1.8', 'turbo'], resumo: 'GM Tracker / Spin / Cobalt 1.4 1.8 / 1.0 Turbo 2013-2025', detalhe: 'Compactos e SUVs GM', tipoVeiculo: 'Carro' },
  { keywords: ['fiat', 'uno', 'palio', 'siena', 'strada', 'fire', '1.0', '1.4', 'way'], resumo: 'Fiat Uno / Palio / Siena / Strada 1.0 1.4 Fire 2001-2021', detalhe: 'Linha Fiat Fire', tipoVeiculo: 'Carro' },
  { keywords: ['fiat', 'mobi', 'argo', 'cronos', '1.0', '1.3', 'firefly', 'drive'], resumo: 'Fiat Mobi / Argo / Cronos 1.0 1.3 Firefly 2017-2026', detalhe: 'Linha Fiat Firefly', tipoVeiculo: 'Carro' },
  { keywords: ['fiat', 'toro', '1.8', '1.3', 'turbo', '2.0', 'diesel', '4x4', 'automatico'], resumo: 'Fiat Toro 1.8 / 1.3 Turbo Flex / 2.0 Diesel 4x4 Automático 2016-2026', detalhe: 'Picape Fiat Toro', tipoVeiculo: 'Carro' },
  { keywords: ['fiat', 'fiorino', 'ducato', '1.4', '2.3', 'multijet', 'diesel'], resumo: 'Fiat Fiorino 1.4 / Ducato 2.3 Diesel 2014-2025', detalhe: 'Utilitários leves Fiat', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'gol', 'parati', 'saveiro', 'voyage', 'g2', 'g3', 'g4', '1.0', '1.6', '1.8'], resumo: 'VW Gol / Parati / Saveiro G2 G3 G4 1.0 1.6 1.8 1995-2013', detalhe: 'Família Gol gerações 2 a 4', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'gol', 'voyage', 'saveiro', 'g5', 'g6', 'g7', 'g8', '1.0', '1.6', 'flex'], resumo: 'VW Gol / Voyage / Saveiro G5 G6 G7 1.0 1.6 Flex 2009-2023', detalhe: 'Família Gol G5 a G8', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'fox', 'crossfox', 'spacefox', 'up', '1.0', '1.6'], resumo: 'VW Fox / SpaceFox / Up! 1.0 1.6 Flex 2004-2021', detalhe: 'Compactos Volkswagen', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'polo', 'virtus', 't-cross', 'nivus', '1.0', 'tsi', 'highline', 'comfortline'], resumo: 'VW Polo / Virtus / T-Cross / Nivus 1.0 TSI 1.6 MSI Automático Com Ar 2018-2026', detalhe: 'Plataforma MQB VW', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'amarok', 'jetta', '2.0', '3.0', 'diesel', 'tdi', '4x4'], resumo: 'VW Amarok 2.0 / 3.0 V6 Diesel 4x4 Automático / Jetta 2.0 TSI 2011-2025', detalhe: 'Amarok e médios VW', tipoVeiculo: 'Carro' },
  { keywords: ['vw', 'volkswagen', 'kombi', '1.4', 'total', 'flex'], resumo: 'VW Kombi 1.4 Flex 2006-2014', detalhe: 'Utilitário VW Kombi', tipoVeiculo: 'Carro' },
  { keywords: ['ford', 'ka', 'fiesta', 'ecosport', 'focus', '1.0', '1.5', '1.6', '2.0'], resumo: 'Ford Ka / Fiesta / EcoSport / Focus 1.0 1.5 1.6 2.0 2008-2021', detalhe: 'Linha leve Ford', tipoVeiculo: 'Carro' },
  { keywords: ['ford', 'ranger', '2.2', '3.2', '2.0', 'diesel', '4x4', 'xls', 'xlt', 'limited'], resumo: 'Ford Ranger 2.2 / 3.2 Diesel 4x4 4x2 Automático 2013-2025', detalhe: 'Picape Ford Ranger', tipoVeiculo: 'Carro' },
  { keywords: ['toyota', 'corolla', 'xei', 'altis', 'gli', '1.8', '2.0', 'automatico'], resumo: 'Toyota Corolla 1.8 / 2.0 Automático Com Ar 2009-2026', detalhe: 'Sedan Toyota Corolla', tipoVeiculo: 'Carro' },
  { keywords: ['toyota', 'hilux', 'sw4', '2.8', '3.0', '2.7', 'diesel', 'srv', 'srx', '4x4', 'automatico'], resumo: 'Toyota Hilux / SW4 2.8 3.0 Diesel 4x4 Automático Com Ar 2006-2026', detalhe: 'Picape e SUV Toyota', tipoVeiculo: 'Carro' },
  { keywords: ['toyota', 'etios', 'yaris', '1.3', '1.5', 'flex'], resumo: 'Toyota Etios / Yaris 1.3 1.5 Flex Com Ar 2013-2025', detalhe: 'Compactos Toyota', tipoVeiculo: 'Carro' },
  { keywords: ['honda', 'civic', 'city', 'fit', 'hr-v', 'hrv', '1.5', '1.8', '2.0', 'ex', 'exl', 'lx', 'automatico'], resumo: 'Honda Civic / City / Fit / HR-V 1.5 1.8 2.0 Automático Com Ar 2007-2025', detalhe: 'Linha Honda', tipoVeiculo: 'Carro' },
  { keywords: ['hyundai', 'hb20', 'hb20s', 'creta', '1.0', '1.6', '2.0', 'turbo', 'flex'], resumo: 'Hyundai HB20 / Creta 1.0 1.6 2.0 Flex Com Ar 2013-2026', detalhe: 'Compactos e SUV Hyundai', tipoVeiculo: 'Carro' },
  { keywords: ['hyundai', 'tucson', 'ix35', '2.0', 'automatico'], resumo: 'Hyundai Tucson / ix35 2.0 Automático Com Ar 2008-2022', detalhe: 'SUVs médios Hyundai', tipoVeiculo: 'Carro' },
  { keywords: ['jeep', 'renegade', 'compass', '1.8', '1.3', 'turbo', '2.0', 'diesel', '4x4', 'longitude', 'sport'], resumo: 'Jeep Renegade / Compass 1.8 / 1.3 Turbo / 2.0 Diesel 4x4 Automático 2015-2026', detalhe: 'SUVs Jeep', tipoVeiculo: 'Carro' },
  { keywords: ['renault', 'sandero', 'logan', 'duster', 'oroch', 'kwid', '1.0', '1.6', '2.0'], resumo: 'Renault Kwid / Sandero / Logan / Duster / Oroch 1.0 1.6 2.0 2012-2025', detalhe: 'Linha leve Renault', tipoVeiculo: 'Carro' },
  { keywords: ['renault', 'master', '2.3', 'diesel'], resumo: 'Renault Master 2.3 Diesel Com Ar 2013-2025', detalhe: 'Utilitário Renault Master', tipoVeiculo: 'Pesado' },
  { keywords: ['mitsubishi', 'l200', 'triton', 'pajero', '2.4', '3.2', 'diesel', '4x4', 'automatico'], resumo: 'Mitsubishi L200 Triton / Pajero 2.4 3.2 Diesel 4x4 Automático 2008-2025', detalhe: 'Picapes e SUVs 4x4 Mitsubishi', tipoVeiculo: 'Carro' },
  { keywords: ['nissan', 'kicks', 'versa', 'march', 'frontier', '1.0', '1.6', '2.3', '2.5', 'diesel', '4x4'], resumo: 'Nissan Kicks / Versa / March 1.0 1.6 & Frontier 2.3 2.5 Diesel 4x4 2012-2025', detalhe: 'Linha Nissan', tipoVeiculo: 'Carro' },
  { keywords: ['peugeot', '208', '2008', '206', '207', 'citroen', 'c3', 'c4', 'cactus', '1.4', '1.6'], resumo: 'Peugeot 206 / 207 / 208 / 2008 & Citroen C3 / C4 1.4 1.6 2005-2025', detalhe: 'Grupo Stellantis / PSA', tipoVeiculo: 'Carro' },
  { keywords: ['kia', 'sportage', 'cerato', 'bongo', '2.0', '2.5', 'diesel'], resumo: 'Kia Sportage / Cerato 2.0 & Bongo K2500 2.5 Diesel 2010-2024', detalhe: 'Linha Kia', tipoVeiculo: 'Carro' },
  { keywords: ['iveco', 'daily', 'tector', 'mercedes', 'mercedes-benz', 'sprinter', 'diesel'], resumo: 'Iveco Daily / Mercedes-Benz Sprinter Diesel 2012-2025', detalhe: 'Vans e utilitários diesel', tipoVeiculo: 'Pesado' },
];

function normalizarTextoBusca(valor: string | undefined | null): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resumirAplicacaoTexto(texto: string, maxLen = 110): string {
  const limpo = texto
    .replace(/\s*\n+\s*/g, ' / ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[;,\-./\s]+|[;,\-./\s]+$/g, '')
    .trim();

  if (!limpo || normalizarTextoBusca(limpo).startsWith('a definir')) {
    return '';
  }

  if (limpo.length <= maxLen) return limpo;

  const corte = limpo.slice(0, maxLen - 3);
  const ultimoEspaco = corte.lastIndexOf(' ');
  const base = ultimoEspaco > Math.floor(maxLen * 0.55) ? corte.slice(0, ultimoEspaco) : corte;
  return `${base.replace(/[;,\-./\s]+$/, '')}...`;
}

function extrairTokensBusca(texto: string): string[] {
  const base = normalizarTextoBusca(texto)
    .replace(/[,;()|/]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS_BUSCA.has(t));

  const expandidos = new Set<string>(base);
  for (const token of base) {
    const aliases = ALIASES_TEXTO[token];
    if (aliases) aliases.forEach((a) => expandidos.add(a));
  }
  return Array.from(expandidos);
}

export async function buscarAplicacaoResumida(params: {
  codigoFabrica?: string;
  nome?: string;
  marca?: string;
  termo?: string;
  tipoVeiculo?: string;
}): Promise<SugestaoAplicacao[]> {
  const sugestoes: SugestaoAplicacao[] = [];
  const vistos = new Set<string>();

  const adicionar = (textoRaw: string | undefined, fonte: SugestaoAplicacao['fonte'], detalhe: string) => {
    if (!textoRaw) return;
    const resumido = resumirAplicacaoTexto(textoRaw);
    if (!resumido) return;
    const chave = normalizarTextoBusca(resumido);
    if (vistos.has(chave)) return;
    vistos.add(chave);
    sugestoes.push({ texto: resumido, fonte, detalhe });
  };

  const codigo = (params.codigoFabrica || '').trim();
  const termo = (params.termo || '').trim();
  const nome = (params.nome || '').trim();
  const marca = (params.marca || '').trim();

  // 1. Aproveita referência técnica / catálogo pelo código de fábrica
  if (codigo.length >= 2) {
    const refDados = await buscarDadosPorReferencia(codigo);
    if (refDados.encontrado && refDados.aplicacao) {
      adicionar(
        refDados.aplicacao,
        refDados.fonte === 'catalogo_local' ? 'catalogo_local' : 'referencia',
        refDados.fonte === 'catalogo_local'
          ? `Catálogo interno (${refDados.codigoReferencia})`
          : `Ref. ${refDados.codigoReferencia}${refDados.marca ? ` · ${refDados.marca}` : ''}`,
      );
    }
  }

  // 2. Busca no catálogo local do Supabase pelas palavras-chave digitadas
  const tokensConsulta = extrairTokensBusca(`${termo} ${nome}`).slice(0, 3);
  if (tokensConsulta.length > 0 || codigo.length >= 2) {
    try {
      const filtrosOr: string[] = [];
      if (codigo.length >= 2) {
        const codEsc = codigo.replace(/[%,]/g, ' ');
        filtrosOr.push(`codigo_fabrica.ilike.%${codEsc}%`);
      }
      for (const tok of tokensConsulta) {
        const tokEsc = tok.replace(/[%,]/g, ' ');
        filtrosOr.push(`aplicacao.ilike.%${tokEsc}%`);
        filtrosOr.push(`nome.ilike.%${tokEsc}%`);
      }
      if (filtrosOr.length > 0) {
        const { data: locais } = await (supabase as any)
          .from('produtos')
          .select('nome, codigo_fabrica, aplicacao')
          .or(filtrosOr.join(','))
          .limit(8);

        for (const item of locais ?? []) {
          if (item?.aplicacao) {
            adicionar(
              item.aplicacao,
              'catalogo_local',
              item.codigo_fabrica ? `Peça já cadastrada · ${item.codigo_fabrica}` : 'Peça já cadastrada no catálogo',
            );
          }
          if (sugestoes.length >= 6) break;
        }
      }
    } catch {
      // Segue para a base resumida embutida se o banco não responder
    }
  }

  // 3. Base resumida de veículos por compatibilidade com termo / nome / marca
  const tokensRanking = extrairTokensBusca(`${termo} ${nome} ${marca}`);
  if (tokensRanking.length > 0) {
    const ranqueados = APLICACOES_RESUMIDAS_VEICULOS.map((entry) => {
      const alvo = normalizarTextoBusca(`${entry.resumo} ${entry.keywords.join(' ')}`);
      let score = 0;
      for (const tok of tokensRanking) {
        if (entry.keywords.includes(tok)) score += 3;
        else if (alvo.includes(tok)) score += 1;
      }
      if (params.tipoVeiculo && entry.tipoVeiculo === params.tipoVeiculo) {
        score += 0.5;
      }
      return { entry, score };
    })
      .filter((r) => r.score >= 2 || (tokensRanking.some((t) => r.entry.keywords.includes(t)) && r.score >= 3))
      .sort((a, b) => b.score - a.score);

    for (const { entry } of ranqueados) {
      adicionar(entry.resumo, 'veiculos', entry.detalhe);
      if (sugestoes.length >= 6) break;
    }
  }

  return sugestoes.slice(0, 6);
}
