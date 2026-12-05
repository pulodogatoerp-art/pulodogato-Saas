import { describe, it, expect } from 'vitest';
import {
  EMPTY_VEHICLE_FILTER,
  getGruposCaracteristicasPorTipo,
  hasActiveVehicleFilter,
  hasCaracteristicaNoTexto,
  matchesVehicleFilter,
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
});
