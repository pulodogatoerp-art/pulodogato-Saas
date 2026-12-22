import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FiltroVeiculoPecas from '../FiltroVeiculoPecas';
import { EMPTY_VEHICLE_FILTER, type VehicleFilterState } from '@/lib/vehicle-catalog';

function ControlledWrapper() {
  const [filter, setFilter] = useState<VehicleFilterState>(EMPTY_VEHICLE_FILTER);
  return <FiltroVeiculoPecas value={filter} onChange={setFilter} />;
}

function getOptionValues(select: HTMLElement): string[] {
  return Array.from((select as HTMLSelectElement).options).map((o) => o.value).filter(Boolean);
}

describe('FiltroVeiculoPecas cascading flow', () => {
  it('enforces Marca -> Modelo -> Ano -> Motor -> Versão and clears invalid descendants', () => {
    render(<ControlledWrapper />);

    const marcaSelect = screen.getByLabelText('Marca') as HTMLSelectElement;
    const modeloSelect = screen.getByLabelText('Modelo') as HTMLSelectElement;
    const anoSelect = screen.getByLabelText('Ano') as HTMLSelectElement;
    const motorSelect = screen.getByLabelText('Motor') as HTMLSelectElement;
    const versaoSelect = screen.getByLabelText('Versão') as HTMLSelectElement;

    expect(marcaSelect.disabled).toBe(false);
    expect(modeloSelect.disabled).toBe(true);
    expect(anoSelect.disabled).toBe(true);
    expect(motorSelect.disabled).toBe(true);
    expect(versaoSelect.disabled).toBe(true);

    // 1. Marca: Chevrolet -> Modelo inclui Onix (sem Gol)
    fireEvent.change(marcaSelect, { target: { value: 'Chevrolet' } });
    expect(modeloSelect.disabled).toBe(false);
    expect(anoSelect.disabled).toBe(true);
    const modelos = getOptionValues(modeloSelect);
    expect(modelos).toContain('Onix');
    expect(modelos).not.toContain('Gol');

    // 2. Modelo: Onix -> Ano apenas produção do Onix (2013–2026)
    fireEvent.change(modeloSelect, { target: { value: 'Onix' } });
    expect(anoSelect.disabled).toBe(false);
    expect(motorSelect.disabled).toBe(true);
    const anos = getOptionValues(anoSelect);
    expect(anos).toContain('2013');
    expect(anos).toContain('2026');
    expect(anos).not.toContain('2012');

    // 3. Ano: 2022 -> Motor com 1.0 e 1.0 Turbo (sem 1.4)
    fireEvent.change(anoSelect, { target: { value: '2022' } });
    expect(motorSelect.disabled).toBe(false);
    expect(versaoSelect.disabled).toBe(true);
    const motores2022 = getOptionValues(motorSelect);
    expect(motores2022).toContain('1.0');
    expect(motores2022).toContain('1.0 Turbo');
    expect(motores2022).not.toContain('1.4');

    // 4. Motor: 1.0 Turbo -> Versão com Premier e RS (sem Joy)
    fireEvent.change(motorSelect, { target: { value: '1.0 Turbo' } });
    expect(versaoSelect.disabled).toBe(false);
    const versoes2022Turbo = getOptionValues(versaoSelect);
    expect(versoes2022Turbo).toContain('Premier');
    expect(versoes2022Turbo).toContain('RS');
    expect(versoes2022Turbo).not.toContain('Joy');

    fireEvent.change(versaoSelect, { target: { value: 'Premier' } });
    expect(versaoSelect.value).toBe('Premier');

    // 5. Mudar Ano para 2018 -> limpa 1.0 Turbo e Premier automaticamente
    fireEvent.change(anoSelect, { target: { value: '2018' } });
    expect(motorSelect.value).toBe('');
    expect(versaoSelect.value).toBe('');
    expect(versaoSelect.disabled).toBe(true);
    const motores2018 = getOptionValues(motorSelect);
    expect(motores2018).toContain('1.0');
    expect(motores2018).toContain('1.4');
    expect(motores2018).not.toContain('1.0 Turbo');
  });
});
