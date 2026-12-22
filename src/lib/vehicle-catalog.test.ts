import { describe, it, expect } from 'vitest';
import {
  EMPTY_VEHICLE_FILTER,
  VEHICLE_CATALOG,
  buildVehicleSearchTokenGroups,
  getAnosForVeiculo,
  getGruposCaracteristicasPorTipo,
  getMontadorasList,
  getMotoresForVeiculoAno,
  getVeiculosForMontadora,
  getVersoesForVeiculoAnoMotor,
  hasActiveVehicleFilter,
  hasCaracteristicaNoTexto,
  matchesVehicleFilter,
  sanitizeVehicleFilterForSegment,
  toggleCaracteristicaNaAplicacao,
  type VehicleFilterState,
} from './vehicle-catalog';

const makeFilter = (overrides: Partial<VehicleFilterState>): VehicleFilterState => ({
  ...EMPTY_VEHICLE_FILTER,
  ...overrides,
});

describe('vehicle-catalog filter matching', () => {
  const hiluxPart = {
    nome: 'Filtro de Óleo Motor',
    marca: 'Tecfil',
    aplicacao: 'Toyota Hilux SW4 2.8 Diesel 2016-2023 4x4 Automático Com Ar',
  };

  const golPart = {
    nome: 'Kit Embreagem',
    marca: 'Sachs',
    aplicacao: 'Volkswagen Gol G5 G6 1.0 1.6 2009 a 2016 Manual Sem Ar',
  };

  it('matches everything when filter is empty', () => {
    expect(hasActiveVehicleFilter(EMPTY_VEHICLE_FILTER)).toBe(false);
    expect(matchesVehicleFilter(hiluxPart, EMPTY_VEHICLE_FILTER)).toBe(true);
    expect(matchesVehicleFilter(golPart, EMPTY_VEHICLE_FILTER)).toBe(true);
  });

  it('matches cascading montadora, veiculo, year range, motor, and modelo', () => {
    const f = makeFilter({
      montadora: 'Toyota',
      veiculo: 'Hilux',
      ano: '2019',
      motor: '2.8',
      modelo: 'SW4',
    });
    expect(matchesVehicleFilter(hiluxPart, f)).toBe(true);
    expect(matchesVehicleFilter(golPart, f)).toBe(false);
  });

  it('supports VW alias and year ranges with "a"', () => {
    const vwPart = { nome: 'Pastilha Freio', aplicacao: 'VW Gol G5 1.6 2010 a 2014' };
    expect(
      matchesVehicleFilter(
        vwPart,
        makeFilter({ montadora: 'Volkswagen', veiculo: 'Gol', ano: '2012', motor: '1.6', modelo: 'G5' }),
      ),
    ).toBe(true);
    expect(
      matchesVehicleFilter(vwPart, makeFilter({ montadora: 'Volkswagen', veiculo: 'Gol', ano: '2018' })),
    ).toBe(false);
  });

  it('matches checkbox filters: Automático/Manual, Com Ar/Sem Ar, 4x4/4x2', () => {
    expect(
      matchesVehicleFilter(hiluxPart, makeFilter({ cambio: 'automatico', ar: 'com_ar', tracao: '4x4' })),
    ).toBe(true);
    expect(
      matchesVehicleFilter(hiluxPart, makeFilter({ cambio: 'manual' })),
    ).toBe(false);
    expect(
      matchesVehicleFilter(golPart, makeFilter({ cambio: 'manual', ar: 'sem_ar' })),
    ).toBe(true);
    expect(
      matchesVehicleFilter(golPart, makeFilter({ ar: 'com_ar' })),
    ).toBe(false);
    expect(
      matchesVehicleFilter(hiluxPart, makeFilter({ tracao: '4x2' })),
    ).toBe(false);
  });

  it('toggles characteristics cleanly in aplicacao text and integrates with search filters', () => {
    let app = 'Toyota Hilux 2.8 2018-2023';
    app = toggleCaracteristicaNaAplicacao(app, 'Automático');
    app = toggleCaracteristicaNaAplicacao(app, 'Com Ar');
    app = toggleCaracteristicaNaAplicacao(app, '4x4');
    app = toggleCaracteristicaNaAplicacao(app, 'Dianteiro');

    expect(hasCaracteristicaNoTexto(app, 'Automático')).toBe(true);
    expect(hasCaracteristicaNoTexto(app, 'Com Ar')).toBe(true);
    expect(hasCaracteristicaNoTexto(app, 'Sem Ar')).toBe(false);
    expect(hasCaracteristicaNoTexto(app, '4x4')).toBe(true);
    expect(hasCaracteristicaNoTexto(app, 'Dianteiro')).toBe(true);

    expect(
      matchesVehicleFilter(
        { nome: 'Pastilha Freio', aplicacao: app },
        makeFilter({ montadora: 'Toyota', veiculo: 'Hilux', cambio: 'automatico', ar: 'com_ar', tracao: '4x4' }),
      ),
    ).toBe(true);

    app = toggleCaracteristicaNaAplicacao(app, 'Com Ar');
    expect(hasCaracteristicaNoTexto(app, 'Com Ar')).toBe(false);
    expect(app).toContain('Automático');
    expect(app).toContain('4x4');
  });

  it('returns segment-specific characteristic groups (e.g. Agrícola vs Moto)', () => {
    const idsAgro = getGruposCaracteristicasPorTipo('Agrícola').map((g) => g.id);
    expect(idsAgro).toContain('cambio');
    expect(idsAgro).toContain('agricola');
    expect(idsAgro).not.toContain('motos');

    const idsMoto = getGruposCaracteristicasPorTipo('Moto').map((g) => g.id);
    expect(idsMoto).toContain('motos');
    expect(idsMoto).not.toContain('agricola');
  });

  it('keeps VEHICLE_CATALOG structurally valid', () => {
    expect(VEHICLE_CATALOG.length).toBeGreaterThan(0);
    for (const item of VEHICLE_CATALOG) {
      expect(item.marca.trim().length).toBeGreaterThan(0);
      expect(item.modelo.trim().length).toBeGreaterThan(0);
      expect(item.configs.length).toBeGreaterThan(0);
      for (const cfg of item.configs) {
        expect(cfg.anoInicio).toBeLessThanOrEqual(cfg.anoFim);
        expect(cfg.motor.trim().length).toBeGreaterThan(0);
        expect(cfg.versoes.length).toBeGreaterThan(0);
      }
    }
  });

  it('enforces strict cascading options: Marca -> Modelo -> Ano -> Motor -> Versão', () => {
    expect(getVeiculosForMontadora('')).toEqual([]);

    const onixAnos = getAnosForVeiculo('Chevrolet', 'Onix');
    expect(onixAnos).toContain('2013');
    expect(onixAnos).toContain('2026');
    expect(onixAnos).not.toContain('2012');
    expect(onixAnos).not.toContain('1995');

    const onix2018Motores = getMotoresForVeiculoAno('Chevrolet', 'Onix', '2018');
    expect(onix2018Motores).toContain('1.0');
    expect(onix2018Motores).toContain('1.4');
    expect(onix2018Motores).not.toContain('1.0 Turbo');

    const onix2022Motores = getMotoresForVeiculoAno('Chevrolet', 'Onix', '2022');
    expect(onix2022Motores).toContain('1.0');
    expect(onix2022Motores).toContain('1.0 Turbo');
    expect(onix2022Motores).not.toContain('1.4');

    const onix2022TurboVersoes = getVersoesForVeiculoAnoMotor('Chevrolet', 'Onix', '2022', '1.0 Turbo');
    expect(onix2022TurboVersoes).toContain('Premier');
    expect(onix2022TurboVersoes).toContain('RS');
    expect(onix2022TurboVersoes).not.toContain('Joy');
    expect(onix2022TurboVersoes).not.toContain('Activ');

    const onix2022AspiradoVersoes = getVersoesForVeiculoAnoMotor('Chevrolet', 'Onix', '2022', '1.0');
    expect(onix2022AspiradoVersoes).toContain('LT');
    expect(onix2022AspiradoVersoes).not.toContain('Premier');
    expect(onix2022AspiradoVersoes).not.toContain('RS');
  });

  it('filters brands by segment and sanitizes filter state when switching segment', () => {
    expect(getMontadorasList('Moto')).toContain('Yamaha');
    expect(getMontadorasList('Moto')).not.toContain('Chevrolet');
    expect(getMontadorasList('Pesado')).toContain('Scania');
    expect(getMontadorasList('Agrícola')).toContain('John Deere');

    const carFilter = makeFilter({
      montadora: 'Chevrolet',
      veiculo: 'Onix',
      ano: '2022',
      motor: '1.0 Turbo',
      modelo: 'Premier',
      ar: 'com_ar',
    });
    const sanitizedForMoto = sanitizeVehicleFilterForSegment(carFilter, 'Moto');
    expect(sanitizedForMoto).toEqual(makeFilter({ ar: 'com_ar' }));

    const hondaCarFilter = makeFilter({
      montadora: 'Honda',
      veiculo: 'Civic',
      ano: '2020',
      motor: '2.0',
      modelo: 'EXL',
    });
    const hondaForMoto = sanitizeVehicleFilterForSegment(hondaCarFilter, 'Moto');
    expect(hondaForMoto.montadora).toBe('Honda');
    expect(hondaForMoto.veiculo).toBe('');
    expect(hondaForMoto.ano).toBe('');
    expect(hondaForMoto.motor).toBe('');
    expect(hondaForMoto.modelo).toBe('');
  });

  it('matches real stock product descriptions and avoids short-token false positives', () => {
    const kicksPastilha = {
      nome: 'Pastilha Freio Dianteiro Trw Kicks 1.6 16v 2017 A 2025',
      aplicacao: 'Kicks 1.6 16v 2017 A 2025',
    };
    expect(
      matchesVehicleFilter(
        kicksPastilha,
        makeFilter({ montadora: 'Nissan', veiculo: 'Kicks', ano: '2020', motor: '1.6 16V' }),
      ),
    ).toBe(true);
    expect(matchesVehicleFilter(kicksPastilha, makeFilter({ montadora: 'Nissan' }))).toBe(true);

    const kitVersaKicks = {
      nome: 'KIT AMORTECEDOR DT VERSA/KICKS 17/',
      aplicacao: 'VERSA/KICKS 17/',
    };
    expect(
      matchesVehicleFilter(kitVersaKicks, makeFilter({ montadora: 'Nissan', veiculo: 'Kicks', ano: '2022' })),
    ).toBe(true);
    expect(
      matchesVehicleFilter(kitVersaKicks, makeFilter({ montadora: 'Nissan', veiculo: 'Kicks', ano: '2016' })),
    ).toBe(false);

    const condensadorStrada = {
      nome: 'CONDENSADOR AR CONDICIONADO FIAT STRADA 2021/ FLEX AUTOMATICO/MANUAL 1.3/1.4 · Com Ar',
      aplicacao: 'Fiat Strada: motores 1.3 (Firefly) e 1.4 (Fire), modelos de 2017/2019 em diante',
    };
    expect(
      matchesVehicleFilter(
        condensadorStrada,
        makeFilter({ montadora: 'Fiat', veiculo: 'Strada', ano: '2023', motor: '1.3 Firefly' }),
      ),
    ).toBe(true);

    const palheta = {
      nome: 'PALHETA DT',
      aplicacao: 'FIT/CITY/HRV/WRV/KICKS',
    };
    expect(
      matchesVehicleFilter(palheta, makeFilter({ montadora: 'Honda', veiculo: 'HR-V' })),
    ).toBe(true);

    const lifanX60 = {
      nome: 'Amortecedor - OESpectrum - Traseiro',
      aplicacao: 'Veículo: Lifan X60 1.8 16V Versões: Talent e VIP Anos: 2013 a 2021',
    };
    expect(
      matchesVehicleFilter(
        lifanX60,
        makeFilter({ montadora: 'Lifan', veiculo: 'X60', ano: '2018', motor: '1.8 16V', modelo: 'VIP' }),
      ),
    ).toBe(true);

    // Short word boundary checks
    expect(
      matchesVehicleFilter(
        { nome: 'Filtro', aplicacao: 'Renault Kardian 1.0 Turbo 2024' },
        makeFilter({ montadora: 'Ford', veiculo: 'Ka' }),
      ),
    ).toBe(false);
    expect(
      matchesVehicleFilter(
        { nome: 'Palheta', aplicacao: 'Honda HR-V 1.8 2018' },
        makeFilter({ montadora: 'Hyundai', veiculo: 'HR' }),
      ),
    ).toBe(false);
  });

  it('builds OR token groups for alias-aware Supabase search', () => {
    const hrvGroups = buildVehicleSearchTokenGroups(makeFilter({ montadora: 'Honda', veiculo: 'HR-V' }));
    expect(hrvGroups[0]).toEqual(expect.arrayContaining(['HR-V', 'HRV']));

    const vwGroups = buildVehicleSearchTokenGroups(makeFilter({ montadora: 'Volkswagen' }));
    expect(vwGroups[0]).toEqual(expect.arrayContaining(['Volkswagen', 'vw']));

    const onixTurboGroups = buildVehicleSearchTokenGroups(
      makeFilter({ montadora: 'Chevrolet', veiculo: 'Onix', motor: '1.0 Turbo', modelo: 'Premier' }),
    );
    expect(onixTurboGroups).toEqual([['Onix'], ['1.0'], ['Premier']]);
  });
});
