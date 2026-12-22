import {
  BRAND_ALIASES,
  VEHICLE_CATALOG,
  type SegmentoVeiculo,
  type VehicleConfigSpec,
  type VehicleModelSpec,
} from './vehicle-catalog-data';

export {
  BRAND_ALIASES,
  VEHICLE_CATALOG,
  type SegmentoVeiculo,
  type VehicleConfigSpec,
  type VehicleModelSpec,
};

export type CambioFiltro = '' | 'automatico' | 'manual';
export type ArFiltro = '' | 'com_ar' | 'sem_ar';
export type TracaoFiltro = '' | '4x4' | '4x2';

export interface VehicleFilterState {
  /** Marca / Montadora */
  montadora: string;
  /** Modelo do veículo */
  veiculo: string;
  /** Ano de produção */
  ano: string;
  /** Motor aplicado no ano */
  motor: string;
  /** Versão aplicada no ano e motor */
  modelo: string;
  cambio: CambioFiltro;
  ar: ArFiltro;
  tracao: TracaoFiltro;
}

export const EMPTY_VEHICLE_FILTER: VehicleFilterState = {
  montadora: '',
  veiculo: '',
  ano: '',
  motor: '',
  modelo: '',
  cambio: '',
  ar: '',
  tracao: '',
};

const VALID_SEGMENTOS: SegmentoVeiculo[] = ['Carro', 'Moto', 'Pesado', 'Agrícola'];

function normalizeSegmento(segmento?: string): SegmentoVeiculo | undefined {
  if (!segmento) return undefined;
  return VALID_SEGMENTOS.includes(segmento as SegmentoVeiculo)
    ? (segmento as SegmentoVeiculo)
    : undefined;
}

function normalizeText(value: string | null | undefined): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTermWithBoundary(corpus: string, rawTerm: string): boolean {
  const term = normalizeText(rawTerm);
  if (!term) return false;

  const variants = new Set<string>([term]);
  if (term.includes('-')) {
    variants.add(term.replace(/-/g, ''));
  }

  for (const v of variants) {
    if (!v) continue;
    if (v.length <= 3) {
      // Avoid matching short terms inside words (e.g. "ka" in "kardian") or hyphenated codes (e.g. "hr" in "hr-v")
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(v)}(?=$|[^a-z0-9-])`);
      if (re.test(corpus)) return true;
    } else if (corpus.includes(v)) {
      return true;
    }
  }

  return false;
}

function findSpecsForMarca(montadora: string, segmento?: string): VehicleModelSpec[] {
  const seg = normalizeSegmento(segmento);
  const marcaNorm = normalizeText(montadora);
  return VEHICLE_CATALOG.filter(
    (item) => normalizeText(item.marca) === marcaNorm && (!seg || item.segmento === seg),
  );
}

function findSpecsForModel(
  montadora: string,
  veiculo: string,
  segmento?: string,
): VehicleModelSpec[] {
  if (!montadora || !veiculo) return [];
  const veicNorm = normalizeText(veiculo);
  return findSpecsForMarca(montadora, segmento).filter(
    (item) => normalizeText(item.modelo) === veicNorm,
  );
}

function findModelAliases(montadora: string, veiculo: string): string[] {
  const veicNorm = normalizeText(veiculo);
  const marcaNorm = normalizeText(montadora);
  const specs = VEHICLE_CATALOG.filter(
    (item) =>
      normalizeText(item.modelo) === veicNorm &&
      (!marcaNorm || normalizeText(item.marca) === marcaNorm),
  );

  const terms = new Set<string>([veiculo]);
  if (veiculo.includes('-')) {
    terms.add(veiculo.replace(/-/g, ''));
  }
  for (const spec of specs) {
    terms.add(spec.modelo);
    for (const alias of spec.aliases || []) {
      terms.add(alias);
    }
  }
  return Array.from(terms).filter(Boolean);
}

function getBrandAliases(montadora: string): string[] {
  const norm = normalizeText(montadora);
  return BRAND_ALIASES[norm] || [norm];
}

export function getMontadorasList(segmento?: string): string[] {
  const seg = normalizeSegmento(segmento);
  const marcas = new Set<string>();
  for (const item of VEHICLE_CATALOG) {
    if (!seg || item.segmento === seg) {
      marcas.add(item.marca);
    }
  }
  return Array.from(marcas).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function getVeiculosForMontadora(montadora: string, segmento?: string): string[] {
  if (!montadora) return [];
  const modelos = new Set<string>();
  for (const item of findSpecsForMarca(montadora, segmento)) {
    modelos.add(item.modelo);
  }
  return Array.from(modelos).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function getAnosForVeiculo(
  montadora: string,
  veiculo: string,
  segmento?: string,
): string[] {
  if (!montadora || !veiculo) return [];
  const anos = new Set<number>();
  for (const spec of findSpecsForModel(montadora, veiculo, segmento)) {
    for (const cfg of spec.configs) {
      const start = Math.min(cfg.anoInicio, cfg.anoFim);
      const end = Math.max(cfg.anoInicio, cfg.anoFim);
      for (let y = start; y <= end; y++) {
        anos.add(y);
      }
    }
  }
  return Array.from(anos)
    .sort((a, b) => b - a)
    .map(String);
}

export function getMotoresForVeiculoAno(
  montadora: string,
  veiculo: string,
  ano: string,
  segmento?: string,
): string[] {
  if (!montadora || !veiculo || !ano) return [];
  const target = parseInt(ano, 10);
  if (!Number.isFinite(target)) return [];

  const motores = new Set<string>();
  for (const spec of findSpecsForModel(montadora, veiculo, segmento)) {
    for (const cfg of spec.configs) {
      if (target >= cfg.anoInicio && target <= cfg.anoFim) {
        motores.add(cfg.motor);
      }
    }
  }
  return Array.from(motores).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

export function getVersoesForVeiculoAnoMotor(
  montadora: string,
  veiculo: string,
  ano: string,
  motor: string,
  segmento?: string,
): string[] {
  if (!montadora || !veiculo || !ano || !motor) return [];
  const target = parseInt(ano, 10);
  if (!Number.isFinite(target)) return [];
  const motorNorm = normalizeText(motor);

  const versoes = new Set<string>();
  for (const spec of findSpecsForModel(montadora, veiculo, segmento)) {
    for (const cfg of spec.configs) {
      if (
        target >= cfg.anoInicio &&
        target <= cfg.anoFim &&
        normalizeText(cfg.motor) === motorNorm
      ) {
        for (const v of cfg.versoes) versoes.add(v);
      }
    }
  }
  return Array.from(versoes).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

export function sanitizeVehicleFilterForSegment(
  filter: VehicleFilterState,
  segmento?: string,
): VehicleFilterState {
  const seg = normalizeSegmento(segmento);
  if (!filter.montadora) {
    return {
      ...filter,
      veiculo: '',
      ano: '',
      motor: '',
      modelo: '',
    };
  }

  const marcasValidas = getMontadorasList(seg);
  if (!marcasValidas.includes(filter.montadora)) {
    return {
      ...filter,
      montadora: '',
      veiculo: '',
      ano: '',
      motor: '',
      modelo: '',
    };
  }

  const modelosValidos = getVeiculosForMontadora(filter.montadora, seg);
  const veiculo = filter.veiculo && modelosValidos.includes(filter.veiculo) ? filter.veiculo : '';
  if (!veiculo) {
    return { ...filter, veiculo: '', ano: '', motor: '', modelo: '' };
  }

  const anosValidos = getAnosForVeiculo(filter.montadora, veiculo, seg);
  const ano = filter.ano && anosValidos.includes(filter.ano) ? filter.ano : '';
  if (!ano) {
    return { ...filter, veiculo, ano: '', motor: '', modelo: '' };
  }

  const motoresValidos = getMotoresForVeiculoAno(filter.montadora, veiculo, ano, seg);
  const motor = filter.motor && motoresValidos.includes(filter.motor) ? filter.motor : '';
  if (!motor) {
    return { ...filter, veiculo, ano, motor: '', modelo: '' };
  }

  const versoesValidas = getVersoesForVeiculoAnoMotor(filter.montadora, veiculo, ano, motor, seg);
  const modelo = filter.modelo && versoesValidas.includes(filter.modelo) ? filter.modelo : '';
  return { ...filter, veiculo, ano, motor, modelo };
}

export function hasActiveVehicleFilter(filter: VehicleFilterState): boolean {
  return Boolean(
    filter.montadora ||
      filter.veiculo ||
      filter.ano ||
      filter.motor ||
      filter.modelo ||
      filter.cambio ||
      filter.ar ||
      filter.tracao,
  );
}

function matchesYear(text: string, anoStr: string): boolean {
  const target = parseInt(anoStr, 10);
  if (!Number.isFinite(target)) return true;
  const shortTarget = String(target).slice(-2);

  // Explicit 4-digit year match
  if (new RegExp(`\\b${target}\\b`).test(text)) return true;

  // 4-digit year ranges like 2014-2020, 2014 a 2020, 2014/2020, 2014 até 2020
  const range4 = text.matchAll(/\b((?:19|20)\d{2})\s*(?:-|\/|a|ate)\s*((?:19|20)\d{2})\b/g);
  for (const m of range4) {
    const start = parseInt(m[1], 10);
    const end = parseInt(m[2], 10);
    if (target >= Math.min(start, end) && target <= Math.max(start, end)) return true;
  }

  // Open-ended 4-digit ranges like 2018->, 2018 em diante, 2018+, 2021/
  const open4 = text.matchAll(/\b((?:19|20)\d{2})\s*(?:\+|em diante|->|\/(?!\d))/g);
  for (const m of open4) {
    const start = parseInt(m[1], 10);
    if (target >= start) return true;
  }

  // 2-digit year ranges like 14/20, 14-20, 14 a 20
  const range2 = text.matchAll(/\b(\d{2})\s*(?:-|\/|a|ate)\s*(\d{2})\b/g);
  for (const m of range2) {
    const y1 = parseInt(m[1], 10);
    const y2 = parseInt(m[2], 10);
    const full1 = y1 >= 80 ? 1900 + y1 : 2000 + y1;
    const full2 = y2 >= 80 ? 1900 + y2 : 2000 + y2;
    if (target >= Math.min(full1, full2) && target <= Math.max(full1, full2)) return true;
  }

  // Open-ended 2-digit slash range like "VERSA/KICKS 17/"
  const open2 = text.matchAll(/(?:^|[\s/])(\d{2})\/(?!\d)/g);
  for (const m of open2) {
    const y = parseInt(m[1], 10);
    const full = y >= 80 ? 1900 + y : 2000 + y;
    if (target >= full) return true;
  }

  // Common Brazil shorthand like "18/18" or "/18"
  if (new RegExp(`(?:^|\\s|/)${shortTarget}(?:\\s|/|$)`).test(text)) return true;

  return false;
}

const TURBO_MARKERS = ['turbo', 'tsi', 't200', 't270', 'tgdi', 'tce', 'ecoboost'];

function extractMotorMainToken(motorNorm: string): string | null {
  const dec = motorNorm.match(/\b(\d+\.\d+)\b/);
  if (dec) return dec[1];
  const moto = motorNorm.match(/\b(\d{3})\b/);
  if (moto) return moto[1];
  if (motorNorm.includes('eletrico')) return 'eletrico';
  const code = motorNorm.match(/\b(om\s*\d{3}|dc\d{2}|d13[ck]?|d8k|mwm|cummins|man\s*d\d{2}|paccar|powertech|perkins|agco|fpt|cursor\s*\d+)\b/);
  if (code) return code[1];
  return null;
}

function matchesMotor(corpus: string, rawMotor: string): boolean {
  const corpusDot = corpus.replace(/(\d),(\d)/g, '$1.$2');
  const motorNorm = normalizeText(rawMotor).replace(/(\d),(\d)/g, '$1.$2');
  if (!motorNorm) return true;

  if (corpusDot.includes(motorNorm)) return true;

  const mainToken = extractMotorMainToken(motorNorm);
  if (mainToken) {
    const reMain = new RegExp(`(?:^|[^0-9])${escapeRegExp(mainToken)}(?=$|[^0-9])`);
    if (!reMain.test(corpusDot)) return false;
  } else if (!matchesTermWithBoundary(corpusDot, motorNorm)) {
    return false;
  }

  const motorHasTurbo = TURBO_MARKERS.some((t) => motorNorm.includes(t));
  if (motorHasTurbo) {
    const hasTurboInCorpus =
      TURBO_MARKERS.some((t) => corpusDot.includes(t)) ||
      Boolean(mainToken && /^\d+\.\d+$/.test(mainToken) && new RegExp(`(?:^|[^0-9])${escapeRegExp(mainToken)}\\s*t\\b`).test(corpusDot));
    if (!hasTurboInCorpus) return false;
  }

  const motorDiesel = motorNorm.includes('diesel');
  const motorFlexOuGas = motorNorm.includes('flex') || motorNorm.includes('gasolina');
  const corpusDiesel = corpusDot.includes('diesel');
  const corpusFlexOuGas = corpusDot.includes('flex') || corpusDot.includes('gasolina');

  if (motorDiesel && corpusFlexOuGas && !corpusDiesel) return false;
  if (motorFlexOuGas && corpusDiesel && !corpusFlexOuGas) return false;

  const valveMatch = motorNorm.match(/\b(8v|12v|16v|20v|24v)\b/);
  if (valveMatch) {
    const wantedValve = valveMatch[1];
    const corpusValves = Array.from(corpusDot.matchAll(/\b(8v|12v|16v|20v|24v)\b/g)).map((m) => m[1]);
    if (corpusValves.length > 0 && !corpusValves.includes(wantedValve)) {
      return false;
    }
  }

  return true;
}

const CAMBIO_AUTOMATICO_TERMS = ['automatico', 'automatica', 'aut.', 'cvt', 'dsg', 'tiptronic', 'powershift', 'at6', 'at8'];
const CAMBIO_MANUAL_TERMS = ['manual', 'mecanico', 'mecanica', 'mt5', 'mt6'];
const COM_AR_TERMS = ['com ar', 'c/ ar', 'c/ar', 'ar condicionado', 'ar-condicionado', 'c/ ac', 'a/c'];
const SEM_AR_TERMS = ['sem ar', 's/ ar', 's/ar', 's/ ac'];
const TRACAO_4X4_TERMS = ['4x4', '4 x 4', '4wd', 'awd', 'integral'];
const TRACAO_4X2_TERMS = ['4x2', '4 x 2', '2wd'];

function matchesAnyTerm(text: string, terms: string[]): boolean {
  return terms.some((term) => text.includes(term));
}

export interface ProdutoSearchable {
  nome?: string | null;
  aplicacao?: string | null;
  marca?: string | null;
  categoria?: string | null;
  tipo_veiculo?: string | null;
}

export function matchesVehicleFilter(produto: ProdutoSearchable, filter: VehicleFilterState): boolean {
  if (!hasActiveVehicleFilter(filter)) return true;

  const corpus = normalizeText(
    [produto.nome, produto.aplicacao, produto.marca, produto.categoria, produto.tipo_veiculo]
      .filter(Boolean)
      .join(' '),
  );

  if (filter.veiculo) {
    const aliases = findModelAliases(filter.montadora, filter.veiculo);
    if (!aliases.some((alias) => matchesTermWithBoundary(corpus, alias))) {
      return false;
    }
  } else if (filter.montadora) {
    const brandAliases = getBrandAliases(filter.montadora);
    const brandMatches = brandAliases.some((a) => matchesTermWithBoundary(corpus, a));
    if (!brandMatches) {
      const modelCandidates = new Set<string>();
      for (const spec of findSpecsForMarca(filter.montadora)) {
        if (normalizeText(spec.modelo).length >= 4) {
          modelCandidates.add(spec.modelo);
        }
        for (const alias of spec.aliases || []) {
          if (normalizeText(alias).length >= 4) {
            modelCandidates.add(alias);
          }
        }
      }
      const anyModelMatches = Array.from(modelCandidates).some((m) =>
        matchesTermWithBoundary(corpus, m),
      );
      if (!anyModelMatches) return false;
    }
  }

  if (filter.ano && !matchesYear(corpus, filter.ano)) {
    return false;
  }

  if (filter.motor && !matchesMotor(corpus, filter.motor)) {
    return false;
  }

  if (filter.modelo && !matchesTermWithBoundary(corpus, filter.modelo)) {
    return false;
  }

  if (filter.cambio === 'automatico' && !matchesAnyTerm(corpus, CAMBIO_AUTOMATICO_TERMS)) {
    return false;
  }
  if (filter.cambio === 'manual' && !matchesAnyTerm(corpus, CAMBIO_MANUAL_TERMS)) {
    return false;
  }

  if (filter.ar === 'com_ar' && !matchesAnyTerm(corpus, COM_AR_TERMS)) {
    return false;
  }
  if (filter.ar === 'sem_ar' && !matchesAnyTerm(corpus, SEM_AR_TERMS)) {
    return false;
  }

  if (filter.tracao === '4x4' && !matchesAnyTerm(corpus, TRACAO_4X4_TERMS)) {
    return false;
  }
  if (filter.tracao === '4x2' && !matchesAnyTerm(corpus, TRACAO_4X2_TERMS)) {
    return false;
  }

  return true;
}

export function buildVehicleSearchTokenGroups(filter: VehicleFilterState): string[][] {
  const groups: string[][] = [];

  if (filter.veiculo) {
    const aliases = findModelAliases(filter.montadora, filter.veiculo);
    if (aliases.length > 0) groups.push(aliases);
  } else if (filter.montadora) {
    const brandAliases = getBrandAliases(filter.montadora);
    const terms = new Set<string>([filter.montadora, ...brandAliases]);
    groups.push(Array.from(terms).filter(Boolean));
  }

  if (filter.motor) {
    const motorNorm = normalizeText(filter.motor).replace(/(\d),(\d)/g, '$1.$2');
    const mainToken = extractMotorMainToken(motorNorm);
    const token = mainToken || filter.motor.split(' ')[0];
    if (token) groups.push([token]);
  }

  if (filter.modelo) {
    const terms = [filter.modelo];
    if (filter.modelo.includes('-')) terms.push(filter.modelo.replace(/-/g, ''));
    groups.push(terms);
  }

  if (filter.tracao) groups.push([filter.tracao]);
  if (filter.cambio === 'automatico') groups.push(['automatico', 'cvt', 'dsg']);
  if (filter.cambio === 'manual') groups.push(['manual']);

  return groups;
}

export function buildVehicleSearchTokens(filter: VehicleFilterState): string[] {
  return buildVehicleSearchTokenGroups(filter)
    .map((group) => group[0])
    .filter(Boolean);
}

export interface GrupoCaracteristicas {
  id: string;
  titulo: string;
  opcoes: string[];
  tiposVeiculo?: string[];
}

export const GRUPOS_CARACTERISTICAS_PECA: GrupoCaracteristicas[] = [
  { id: 'cambio', titulo: 'Câmbio', opcoes: ['Automático', 'Manual'] },
  { id: 'ar', titulo: 'Ar-condicionado', opcoes: ['Com Ar', 'Sem Ar'] },
  { id: 'tracao', titulo: 'Tração', opcoes: ['4x4', '4x2'] },
  { id: 'posicao', titulo: 'Posição / Lado', opcoes: ['Dianteiro', 'Traseiro', 'Lado Direito', 'Lado Esquerdo'] },
  { id: 'freio_direcao', titulo: 'Freio / Direção', opcoes: ['Com ABS', 'Sem ABS', 'Dir. Hidráulica', 'Dir. Elétrica'] },
  { id: 'motor', titulo: 'Motor / Combustível', opcoes: ['Flex', 'Diesel', 'Gasolina', 'Turbo', '8V', '16V'] },
  {
    id: 'motos',
    titulo: 'Motos',
    tiposVeiculo: ['Moto'],
    opcoes: ['Injetada', 'Carburada', 'Freio Disco', 'Freio Tambor', 'JASO MA2', 'Com O-Ring'],
  },
  {
    id: 'pesado',
    titulo: 'Linha Pesada / Diesel',
    tiposVeiculo: ['Pesado'],
    opcoes: ['Euro 3', 'Euro 5', 'Euro 6 / Arla', 'Freio Pneumático', '6x2 / 6x4'],
  },
  {
    id: 'agricola',
    titulo: 'Agrícola',
    tiposVeiculo: ['Agrícola'],
    opcoes: ['TDP 540/1000', 'Hidráulico', 'UTTO', 'Primário / Secundário', 'Kevlar'],
  },
];

export function getGruposCaracteristicasPorTipo(tipoVeiculo?: string): GrupoCaracteristicas[] {
  return GRUPOS_CARACTERISTICAS_PECA.filter(
    (g) => !g.tiposVeiculo || (tipoVeiculo && g.tiposVeiculo.includes(tipoVeiculo)),
  );
}

const CHAR_ACCENT_CLASS: Record<string, string> = {
  a: '[aáàâã]',
  e: '[eéèê]',
  i: '[iíìî]',
  o: '[oóòôõ]',
  u: '[uúùû]',
  c: '[cç]',
};

function buildFlexibleOptionRegex(opcao: string): RegExp {
  const base = opcao
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let pattern = '';
  for (const ch of base) {
    if (CHAR_ACCENT_CLASS[ch]) {
      pattern += CHAR_ACCENT_CLASS[ch];
    } else if (/\s/.test(ch)) {
      pattern += '\\s+';
    } else {
      pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }

  return new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}(?=$|[^\\p{L}\\p{N}])`, 'iu');
}

export function hasCaracteristicaNoTexto(aplicacao: string, opcao: string): boolean {
  if (!aplicacao || !opcao) return false;
  return buildFlexibleOptionRegex(opcao).test(aplicacao);
}

export function toggleCaracteristicaNaAplicacao(aplicacao: string, opcao: string): string {
  const atual = (aplicacao || '').trim();
  const ehPlaceholder = atual.toLowerCase().startsWith('a definir');

  if (!atual || ehPlaceholder) {
    return opcao;
  }

  if (hasCaracteristicaNoTexto(atual, opcao)) {
    const regexGlobal = new RegExp(buildFlexibleOptionRegex(opcao).source, 'igu');
    return atual
      .replace(regexGlobal, '$1')
      .replace(/\s*[·|]\s*(?=[·|]|$)/g, ' ')
      .replace(/^\s*[·|\-/,]+\s*|\s*[·|\-/,]+\s*$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return `${atual} · ${opcao}`;
}
