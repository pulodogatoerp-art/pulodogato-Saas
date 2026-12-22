export type SegmentoVeiculo = 'Carro' | 'Moto' | 'Pesado' | 'Agrícola';

export interface VehicleConfigSpec {
  anoInicio: number;
  anoFim: number;
  motor: string;
  versoes: string[];
}

export interface VehicleModelSpec {
  marca: string;
  modelo: string;
  segmento: SegmentoVeiculo;
  aliases?: string[];
  configs: VehicleConfigSpec[];
}

export const BRAND_ALIASES: Record<string, string[]> = {
  volkswagen: ['volkswagen', 'vw'],
  chevrolet: ['chevrolet', 'gm'],
  'mercedes-benz': ['mercedes-benz', 'mercedes', 'mb'],
  citroen: ['citroen'],
  'caoa chery': ['caoa chery', 'chery'],
  'massey ferguson': ['massey ferguson', 'massey', 'mf'],
  'john deere': ['john deere', 'jd'],
  'new holland': ['new holland', 'nh'],
  'case ih': ['case ih', 'case'],
};

const C = (anoInicio: number, anoFim: number, motor: string, versoes: string[]): VehicleConfigSpec => ({
  anoInicio,
  anoFim,
  motor,
  versoes,
});

export const VEHICLE_CATALOG: VehicleModelSpec[] = [
  // =========================================================================
  // CARROS / LINHA LEVE & UTILITÁRIOS
  // =========================================================================
  // Chevrolet
  {
    marca: 'Chevrolet',
    modelo: 'Onix',
    segmento: 'Carro',
    configs: [
      C(2013, 2016, '1.0', ['LS', 'LT', 'Effect', 'Seleção']),
      C(2013, 2016, '1.4', ['LT', 'LTZ', 'Effect', 'Lollapalooza', 'Seleção']),
      C(2017, 2019, '1.0', ['Joy', 'LT']),
      C(2017, 2019, '1.4', ['LT', 'LTZ', 'Activ', 'Advantage', 'Effect']),
      C(2020, 2026, '1.0', ['1.0', 'LT', 'Joy']),
      C(2020, 2026, '1.0 Turbo', ['LT', 'LTZ', 'Premier', 'RS', 'Midnight']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Onix Plus',
    segmento: 'Carro',
    configs: [
      C(2020, 2026, '1.0', ['LT', 'Joy Plus']),
      C(2020, 2026, '1.0 Turbo', ['LT', 'LTZ', 'Premier', 'Midnight']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Prisma',
    segmento: 'Carro',
    configs: [
      C(2007, 2012, '1.0', ['Joy', 'Maxx']),
      C(2007, 2012, '1.4', ['Joy', 'Maxx', 'LT']),
      C(2013, 2016, '1.0', ['LT']),
      C(2013, 2016, '1.4', ['LT', 'LTZ', 'Advantage']),
      C(2017, 2019, '1.0', ['Joy']),
      C(2017, 2019, '1.4', ['LT', 'LTZ', 'Advantage']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Celta',
    segmento: 'Carro',
    configs: [
      C(2001, 2005, '1.0', ['Base', 'Super', 'Energy', 'Life', 'Spirit']),
      C(2003, 2008, '1.4', ['Super', 'Energy', 'Life', 'Spirit']),
      C(2006, 2015, '1.0', ['Life', 'Spirit', 'Super', 'LS', 'LT', 'Advantage']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Corsa',
    segmento: 'Carro',
    configs: [
      C(1994, 2002, '1.0', ['Wind', 'Super', 'GL', 'Millenium']),
      C(1994, 2002, '1.4', ['GL']),
      C(1996, 2002, '1.6', ['GL', 'GLS', 'GSi']),
      C(2002, 2009, '1.0', ['Joy', 'Maxx', 'Premium']),
      C(2007, 2012, '1.4', ['Maxx', 'Premium']),
      C(2002, 2009, '1.8', ['Joy', 'Maxx', 'Premium', 'SS']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Classic',
    segmento: 'Carro',
    configs: [
      C(2003, 2016, '1.0', ['Base', 'Life', 'Spirit', 'Super', 'LS', 'Advantage']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Cruze',
    segmento: 'Carro',
    configs: [
      C(2012, 2016, '1.8', ['LT', 'LTZ', 'Sport6']),
      C(2017, 2023, '1.4 Turbo', ['LT', 'LTZ', 'Premier', 'RS', 'Sport6']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Tracker',
    segmento: 'Carro',
    configs: [
      C(2001, 2009, '2.0', ['Base', '4x4']),
      C(2014, 2016, '1.8', ['LT', 'LTZ']),
      C(2017, 2019, '1.4 Turbo', ['LT', 'LTZ', 'Premier', 'Midnight']),
      C(2020, 2026, '1.0 Turbo', ['1.0 Turbo', 'LT', 'LTZ']),
      C(2020, 2026, '1.2 Turbo', ['Premier', 'RS', 'Midnight']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Spin',
    segmento: 'Carro',
    configs: [
      C(2013, 2024, '1.8', ['LS', 'LT', 'LTZ', 'Advantage', 'Activ', 'Premier']),
      C(2025, 2026, '1.8', ['LT', 'LTZ', 'Premier']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Montana',
    segmento: 'Carro',
    configs: [
      C(2004, 2010, '1.4', ['Conquest', 'Arena', 'Sport']),
      C(2004, 2010, '1.8', ['Conquest', 'Off-Road', 'Sport']),
      C(2011, 2021, '1.4', ['LS', 'Sport']),
      C(2023, 2026, '1.2 Turbo', ['1.2 Turbo', 'LT', 'LTZ', 'Premier', 'RS']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'S10',
    segmento: 'Carro',
    configs: [
      C(1995, 2000, '2.2', ['Base', 'Deluxe', 'Executive']),
      C(1995, 2011, '2.5 Diesel', ['Base', 'Deluxe', 'Colina']),
      C(2000, 2011, '2.8 Diesel', ['Colina', 'Tornado', 'Executive', 'Sertões']),
      C(2001, 2011, '2.4 Flex', ['Advantage', 'Colina', 'Rodeio']),
      C(2012, 2016, '2.4 Flex', ['LS', 'LT', 'LTZ']),
      C(2012, 2026, '2.8 Diesel', ['LS', 'LT', 'LTZ', 'High Country', 'Z71', 'WT']),
      C(2015, 2024, '2.5 Flex', ['LS', 'LT', 'LTZ', 'Advantage']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Cobalt',
    segmento: 'Carro',
    configs: [
      C(2012, 2016, '1.4', ['LS', 'LT', 'LTZ']),
      C(2013, 2020, '1.8', ['LT', 'LTZ', 'Graphite', 'Elite']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Astra',
    segmento: 'Carro',
    configs: [
      C(1999, 2004, '1.8', ['GL']),
      C(1999, 2011, '2.0', ['GLS', 'CD', 'Comfort', 'Elegance', 'Advantage', 'SS', 'GSi']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Vectra',
    segmento: 'Carro',
    configs: [
      C(1994, 2005, '2.0', ['GL', 'GLS', 'CD', 'Expression', 'Elegance']),
      C(1997, 2005, '2.2', ['GLS', 'CD', 'Elite']),
      C(2006, 2011, '2.0', ['Expression', 'Elegance', 'GT', 'GT-X']),
      C(2006, 2011, '2.4 16V', ['Elite']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Meriva',
    segmento: 'Carro',
    configs: [
      C(2003, 2012, '1.4', ['Joy', 'Maxx']),
      C(2003, 2012, '1.8', ['Joy', 'Maxx', 'Premium', 'Expression', 'SS']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Zafira',
    segmento: 'Carro',
    configs: [
      C(2001, 2012, '2.0', ['Comfort', 'Elegance', 'Elite', 'Expression', 'Collection']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Trailblazer',
    segmento: 'Carro',
    configs: [
      C(2013, 2020, '3.6 V6', ['LTZ']),
      C(2013, 2026, '2.8 Diesel', ['LTZ', 'Premier', 'High Country']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Equinox',
    segmento: 'Carro',
    configs: [
      C(2018, 2020, '2.0 Turbo', ['LT', 'Premier']),
      C(2020, 2026, '1.5 Turbo', ['LT', 'RS', 'Premier', 'Activ']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Captiva',
    segmento: 'Carro',
    configs: [
      C(2008, 2017, '2.4', ['Ecotec']),
      C(2008, 2014, '3.6 V6', ['Sport AWD', 'Sport FWD']),
      C(2011, 2013, '3.0 V6', ['Sport AWD', 'Sport FWD']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Blazer',
    segmento: 'Carro',
    configs: [
      C(1996, 2000, '2.2', ['Base', 'DLX']),
      C(2001, 2011, '2.4 Flex', ['Advantage', 'Colina', 'Executive']),
      C(1996, 2005, '4.3 V6', ['DLX', 'Executive']),
      C(2000, 2009, '2.8 Diesel', ['DLX', 'Colina', 'Executive']),
    ],
  },
  {
    marca: 'Chevrolet',
    modelo: 'Agile',
    segmento: 'Carro',
    configs: [
      C(2010, 2014, '1.4', ['LT', 'LTZ', 'Effect']),
    ],
  },

  // Fiat
  {
    marca: 'Fiat',
    modelo: 'Uno',
    segmento: 'Carro',
    configs: [
      C(1984, 2001, '1.0', ['Mille', 'Electronic', 'EP', 'SX', 'Smart']),
      C(2002, 2013, '1.0 Fire', ['Mille Fire', 'Economy', 'Way']),
      C(2011, 2016, '1.0 Fire', ['Vivace', 'Way', 'Attractive']),
      C(2011, 2016, '1.4 Fire', ['Attractive', 'Way', 'Sporting', 'Evolution']),
      C(2017, 2021, '1.0 Firefly', ['Attractive', 'Drive', 'Way', 'Ciao']),
      C(2017, 2020, '1.3 Firefly', ['Way', 'Sporting']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Palio',
    segmento: 'Carro',
    configs: [
      C(1996, 2000, '1.0', ['ED', 'EDX', 'EX', 'ELX', 'Young']),
      C(1996, 2000, '1.5', ['EL', 'ELX']),
      C(1996, 2000, '1.6', ['ELX', '16V', 'Weekend']),
      C(2001, 2016, '1.0 Fire', ['Fire', 'EX', 'ELX', 'Economy', 'Attractive']),
      C(2004, 2017, '1.4 Fire', ['ELX', 'Attractive']),
      C(2004, 2010, '1.8', ['HLX', 'R']),
      C(2011, 2017, '1.6 16V', ['Essence', 'Sporting']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Palio Weekend',
    segmento: 'Carro',
    aliases: ['Weekend'],
    configs: [
      C(1997, 2003, '1.5', ['Base', 'ELX']),
      C(1997, 2003, '1.6', ['ELX', 'Stile', 'Sport']),
      C(2004, 2010, '1.4 Fire', ['ELX', 'Trekking', 'Attractive']),
      C(2004, 2010, '1.8', ['HLX', 'Adventure', 'Locker']),
      C(2011, 2020, '1.4 Fire', ['Attractive', 'Trekking']),
      C(2011, 2020, '1.6 16V', ['Trekking']),
      C(2011, 2020, '1.8 16V', ['Adventure', 'Locker']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Siena',
    segmento: 'Carro',
    configs: [
      C(1998, 2003, '1.0', ['6 Marchas', 'EX', 'ELX']),
      C(1998, 2003, '1.6', ['EL', 'ELX', 'HL', 'Stile']),
      C(2004, 2016, '1.0 Fire', ['Fire', 'EL', 'ELX', 'Celebration']),
      C(2004, 2016, '1.4 Fire', ['EL', 'ELX', 'Tetrafuel', 'Attractive']),
      C(2005, 2010, '1.8', ['HLX']),
      C(2011, 2012, '1.6 16V', ['Essence', 'Sporting']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Grand Siena',
    segmento: 'Carro',
    configs: [
      C(2013, 2021, '1.0 Fire', ['Attractive']),
      C(2013, 2021, '1.4 Fire', ['Attractive', 'Tetrafuel']),
      C(2013, 2018, '1.6 16V', ['Essence', 'Sublime']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Strada',
    segmento: 'Carro',
    configs: [
      C(1999, 2004, '1.5', ['Working']),
      C(1999, 2004, '1.6', ['LX', 'Trekking']),
      C(2005, 2012, '1.4 Fire', ['Fire', 'Working', 'Trekking']),
      C(2005, 2010, '1.8', ['Adventure', 'Trekking', 'Locker']),
      C(2013, 2020, '1.4 Fire', ['Working', 'Hard Working', 'Freedom']),
      C(2013, 2016, '1.6 16V', ['Trekking']),
      C(2013, 2020, '1.8 16V', ['Adventure', 'Locker']),
      C(2021, 2023, '1.4 Fire', ['Endurance']),
      C(2021, 2026, '1.3 Firefly', ['Endurance', 'Freedom', 'Volcano', 'Ranch']),
      C(2024, 2026, '1.0 Turbo', ['Ranch', 'Ultra']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Toro',
    segmento: 'Carro',
    configs: [
      C(2016, 2021, '1.8 Flex', ['Freedom', 'Opening Edition', 'Endurance']),
      C(2016, 2026, '2.0 Diesel', ['Freedom', 'Volcano', 'Ranch', 'Ultra', 'Endurance']),
      C(2017, 2021, '2.4 Flex', ['Freedom', 'Blackjack']),
      C(2022, 2026, '1.3 Turbo', ['Endurance', 'Freedom', 'Volcano']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Mobi',
    segmento: 'Carro',
    configs: [
      C(2017, 2024, '1.0 Fire', ['Easy', 'Like', 'Way', 'Trekking']),
      C(2017, 2020, '1.0 Firefly', ['Drive']),
      C(2025, 2026, '1.0 Firefly', ['Like', 'Trekking']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Argo',
    segmento: 'Carro',
    configs: [
      C(2018, 2026, '1.0 Firefly', ['1.0', 'Drive', 'Seleção']),
      C(2018, 2026, '1.3 Firefly', ['Drive', 'Trekking']),
      C(2018, 2021, '1.8 16V', ['Precision', 'HGT']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Cronos',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, '1.0 Firefly', ['1.0', 'Drive']),
      C(2018, 2026, '1.3 Firefly', ['1.3', 'Drive', 'Precision']),
      C(2018, 2021, '1.8 16V', ['Precision', 'HGT']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Pulse',
    segmento: 'Carro',
    configs: [
      C(2022, 2026, '1.3 Firefly', ['Drive', 'S-Design']),
      C(2022, 2026, '1.0 Turbo', ['Drive', 'Audace', 'Impetus', 'T200']),
      C(2023, 2026, '1.3 Turbo', ['Abarth']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Fastback',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, '1.0 Turbo', ['Turbo 200', 'Audace', 'Impetus']),
      C(2023, 2026, '1.3 Turbo', ['Limited Edition', 'Abarth']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Fiorino',
    segmento: 'Carro',
    configs: [
      C(1994, 2003, '1.5', ['Furgão', 'Pick-up']),
      C(2004, 2013, '1.3 Fire', ['Furgão']),
      C(2014, 2025, '1.4 Fire', ['Furgão', 'Hard Working', 'Endurance']),
      C(2025, 2026, '1.3 Firefly', ['Endurance']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Ducato',
    segmento: 'Carro',
    configs: [
      C(1998, 2009, '2.8 Diesel', ['Cargo', 'Multi', 'Minibus', 'Combinato']),
      C(2010, 2022, '2.3 Diesel', ['Cargo', 'Multi', 'MaxiCargo', 'Minibus']),
      C(2023, 2026, '2.2 Diesel', ['Cargo', 'MaxiCargo', 'Multi', 'Minibus', 'Executiva']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Punto',
    segmento: 'Carro',
    configs: [
      C(2008, 2017, '1.4 Fire', ['Base', 'ELX', 'Attractive']),
      C(2008, 2010, '1.8', ['HLX', 'Sporting']),
      C(2010, 2016, '1.4 Turbo', ['T-Jet']),
      C(2011, 2017, '1.6 16V', ['Essence']),
      C(2011, 2017, '1.8 16V', ['Essence', 'Sporting', 'Blackmotion']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Linea',
    segmento: 'Carro',
    configs: [
      C(2009, 2012, '1.4 Turbo', ['T-Jet']),
      C(2009, 2010, '1.9', ['LX', 'HLX', 'Absolute']),
      C(2011, 2016, '1.8 16V', ['LX', 'Essence', 'Absolute', 'Blackmotion']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Idea',
    segmento: 'Carro',
    configs: [
      C(2006, 2016, '1.4 Fire', ['ELX', 'Attractive']),
      C(2006, 2010, '1.8', ['HLX', 'Adventure', 'Locker']),
      C(2011, 2016, '1.6 16V', ['Essence', 'Sublime']),
      C(2011, 2016, '1.8 16V', ['Sporting', 'Adventure', 'Locker']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Doblo',
    segmento: 'Carro',
    configs: [
      C(2002, 2006, '1.3 16V', ['EX']),
      C(2002, 2005, '1.6 16V', ['ELX']),
      C(2004, 2016, '1.4 Fire', ['Base', 'Cargo', 'Attractive']),
      C(2004, 2010, '1.8', ['ELX', 'HLX', 'Cargo', 'Adventure']),
      C(2011, 2021, '1.8 16V', ['Essence', 'Cargo', 'Adventure']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Bravo',
    segmento: 'Carro',
    configs: [
      C(2011, 2016, '1.8 16V', ['Essence', 'Absolute', 'Sporting', 'Blackmotion']),
      C(2011, 2016, '1.4 Turbo', ['T-Jet']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Stilo',
    segmento: 'Carro',
    configs: [
      C(2003, 2011, '1.8', ['Base', 'Flex', 'Attractive', 'Sporting', 'Blackmotion']),
      C(2003, 2009, '2.4 20V', ['Abarth']),
    ],
  },
  {
    marca: 'Fiat',
    modelo: 'Titano',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, '2.2 Diesel', ['Endurance', 'Volcano', 'Ranch']),
    ],
  },

  // Volkswagen
  {
    marca: 'Volkswagen',
    modelo: 'Gol',
    segmento: 'Carro',
    configs: [
      C(1980, 1994, '1.6', ['G1', 'CL', 'GL']),
      C(1987, 1994, '1.8', ['G1', 'GL', 'GTS']),
      C(1989, 1994, '2.0', ['G1', 'GTi']),
      C(1995, 1999, '1.0', ['G2', 'Bola', '1000', 'Plus', 'Mi', 'Special']),
      C(1995, 1999, '1.6', ['G2', 'Bola', 'CLi', 'GLi', 'Mi']),
      C(1995, 1999, '1.8', ['G2', 'Bola', 'GLi', 'TSi', 'Mi']),
      C(1995, 1999, '2.0', ['G2', 'Bola', 'GTi']),
      C(2000, 2005, '1.0', ['G3', 'Base', 'Plus', 'City', 'Power', 'Turbo']),
      C(2000, 2005, '1.6', ['G3', 'Plus', 'Power', 'City', 'Rallye']),
      C(2000, 2005, '1.8', ['G3', 'Power', 'GTi']),
      C(2006, 2014, '1.0', ['G4', 'City', 'Trend', 'Ecomotion', 'Copa']),
      C(2006, 2009, '1.6', ['G4', 'Power', 'Rallye']),
      C(2009, 2012, '1.0', ['G5', 'Base', 'Trend', 'Black']),
      C(2009, 2012, '1.6', ['G5', 'Power', 'Rallye', 'Vintage']),
      C(2013, 2016, '1.0', ['G6', 'Base', 'Trend', 'Trendline', 'Track', 'Seleção']),
      C(2013, 2016, '1.6', ['G6', 'Power', 'Highline', 'Rallye', 'Comfortline', 'Trendline']),
      C(2017, 2018, '1.0', ['G7', 'Trendline', 'Comfortline', 'Track']),
      C(2017, 2018, '1.6', ['G7', 'Trendline', 'Comfortline']),
      C(2019, 2023, '1.0', ['G8', '1.0', 'Last Edition']),
      C(2019, 2022, '1.6', ['G8', '1.6', 'Automático']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Voyage',
    segmento: 'Carro',
    configs: [
      C(1982, 1995, '1.6', ['CL', 'GL', 'LS']),
      C(1986, 1995, '1.8', ['GL', 'GLS', 'Sport']),
      C(2009, 2012, '1.0', ['G5', 'Base', 'Trend']),
      C(2009, 2012, '1.6', ['G5', 'Comfortline', 'Trend']),
      C(2013, 2016, '1.0', ['G6', 'Trendline', 'Comfortline', 'Seleção']),
      C(2013, 2016, '1.6', ['G6', 'Trendline', 'Comfortline', 'Highline', 'Evidence']),
      C(2017, 2023, '1.0', ['G7', 'G8', 'Trendline', '1.0']),
      C(2017, 2022, '1.6', ['G7', 'G8', 'Comfortline', '1.6']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Saveiro',
    segmento: 'Carro',
    configs: [
      C(1982, 2009, '1.6', ['CL', 'GL', 'City', 'Surf', 'Titan']),
      C(1989, 2009, '1.8', ['GL', 'Summer', 'Supersurf', 'Crossover']),
      C(2010, 2026, '1.6', ['Trend', 'Trooper', 'Cross', 'Robust', 'Trendline', 'Pepper', 'Extreme']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Polo',
    segmento: 'Carro',
    configs: [
      C(2002, 2015, '1.6', ['Base', 'Sportline', 'I-Motion', 'Bluemotion']),
      C(2002, 2011, '2.0', ['Comfortline', 'GT']),
      C(2018, 2026, '1.0', ['MPI', 'Track', 'Robust']),
      C(2018, 2026, '1.0 TSI', ['TSI', 'Comfortline', 'Highline', 'Beats']),
      C(2018, 2022, '1.6', ['MSI']),
      C(2020, 2025, '1.4 TSI', ['GTS']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Virtus',
    segmento: 'Carro',
    configs: [
      C(2018, 2022, '1.6', ['MSI']),
      C(2018, 2026, '1.0 TSI', ['TSI', 'Comfortline', 'Highline']),
      C(2020, 2026, '1.4 TSI', ['GTS', 'Exclusive']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Fox',
    segmento: 'Carro',
    configs: [
      C(2004, 2018, '1.0', ['City', 'Plus', 'Trend', 'Bluemotion', 'Trendline', 'Track']),
      C(2004, 2021, '1.6', ['Plus', 'Route', 'Prime', 'Comfortline', 'Highline', 'Connect', 'Xtreme', 'Pepper']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'CrossFox',
    segmento: 'Carro',
    configs: [
      C(2005, 2018, '1.6', ['Base', 'I-Motion', 'Urban']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'SpaceFox',
    segmento: 'Carro',
    configs: [
      C(2006, 2019, '1.6', ['Plus', 'Comfortline', 'Sportline', 'Trend', 'Highline', 'SpaceCross']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Up!',
    segmento: 'Carro',
    aliases: ['Up'],
    configs: [
      C(2014, 2021, '1.0', ['Take', 'Move', 'High', 'Black', 'White', 'Red', 'MPI']),
      C(2016, 2021, '1.0 TSI', ['Move', 'High', 'Cross', 'Speed', 'Pepper', 'Xtreme', 'Connect']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'T-Cross',
    segmento: 'Carro',
    aliases: ['TCross'],
    configs: [
      C(2019, 2026, '1.0 TSI', ['Sense', '200 TSI', 'Comfortline']),
      C(2019, 2026, '1.4 TSI', ['Highline', '250 TSI']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Nivus',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '1.0 TSI', ['Sense', 'Comfortline', 'Highline', '200 TSI']),
      C(2025, 2026, '1.4 TSI', ['GTS']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Taos',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '1.4 TSI', ['Comfortline', 'Highline', 'Launching Edition']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Amarok',
    segmento: 'Carro',
    configs: [
      C(2010, 2022, '2.0 TDI', ['S', 'SE', 'Trendline', 'Highline', 'Dark Label', 'Comfortline']),
      C(2018, 2026, '3.0 V6 Diesel', ['Highline', 'Extreme', 'Comfortline']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Jetta',
    segmento: 'Carro',
    configs: [
      C(2006, 2010, '2.5', ['Base', 'Variant']),
      C(2011, 2017, '2.0', ['Comfortline', 'Trendline']),
      C(2011, 2018, '2.0 TSI', ['Highline', 'R-Line']),
      C(2016, 2021, '1.4 TSI', ['Trendline', 'Comfortline', 'R-Line']),
      C(2019, 2026, '2.0 TSI', ['GLI']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Golf',
    segmento: 'Carro',
    configs: [
      C(1995, 2013, '1.6', ['GL', 'Sportline', 'Flash', 'Tech']),
      C(1995, 2013, '2.0', ['GLX', 'GT', 'GTi', 'Comfortline', 'Black Edition']),
      C(1999, 2009, '1.8 Turbo', ['GTi']),
      C(2014, 2019, '1.4 TSI', ['Comfortline', 'Highline', 'Variant']),
      C(2014, 2019, '2.0 TSI', ['GTi']),
      C(2017, 2018, '1.0 TSI', ['Comfortline']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Parati',
    segmento: 'Carro',
    configs: [
      C(1983, 1995, '1.6', ['CL', 'GL', 'LS']),
      C(1989, 1995, '1.8', ['GL', 'GLS']),
      C(1996, 2003, '1.0 16V', ['Mi', 'Turbo']),
      C(1996, 2012, '1.6', ['CLi', 'Mi', 'Track & Field', 'Titan', 'Surf']),
      C(1996, 2009, '1.8', ['GLi', 'Crossover', 'Plus', 'Surf']),
      C(1996, 2005, '2.0', ['GTi', 'Tour']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Santana',
    segmento: 'Carro',
    configs: [
      C(1984, 2006, '1.8', ['CL', 'CS', 'Mi', 'Comfortline']),
      C(1988, 2006, '2.0', ['GL', 'GLS', 'CD', 'Exclusiv', 'Evidence', 'Comfortline']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Kombi',
    segmento: 'Carro',
    configs: [
      C(1980, 2005, '1.6', ['Standard', 'Furgão', 'Lotação', 'Pick-up']),
      C(2006, 2013, '1.4 Flex', ['Standard', 'Furgão', 'Last Edition']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Tiguan',
    segmento: 'Carro',
    configs: [
      C(2009, 2017, '2.0 TSI', ['Base', '4Motion']),
      C(2016, 2017, '1.4 TSI', ['Base']),
      C(2018, 2021, '1.4 TSI', ['Allspace', 'Comfortline', '250 TSI']),
      C(2018, 2026, '2.0 TSI', ['Allspace', 'R-Line', '350 TSI', '300 TSI']),
    ],
  },

  // Ford
  {
    marca: 'Ford',
    modelo: 'Ka',
    segmento: 'Carro',
    configs: [
      C(1997, 2013, '1.0', ['Base', 'GL', 'Action', 'Flex', 'Class', 'Pulse']),
      C(2001, 2007, '1.6', ['XR', 'Action']),
      C(2008, 2013, '1.6', ['Flex', 'Sport']),
      C(2015, 2021, '1.0', ['SE', 'SE Plus', 'SEL', 'S', 'Freestyle']),
      C(2015, 2021, '1.5', ['SE', 'SE Plus', 'SEL', 'Freestyle', 'Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Ka Sedan',
    segmento: 'Carro',
    configs: [
      C(2015, 2021, '1.0', ['SE', 'SE Plus', 'SEL']),
      C(2015, 2021, '1.5', ['SE', 'SE Plus', 'SEL', 'Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Fiesta',
    segmento: 'Carro',
    configs: [
      C(1996, 2002, '1.0', ['Base', 'CLX', 'Street']),
      C(1996, 2002, '1.4 16V', ['CLX']),
      C(2003, 2014, '1.0', ['Personnalité', 'Supercharger', 'RoCam', 'Class', 'Pulse']),
      C(2003, 2014, '1.6', ['Class', 'RoCam', 'Trail', 'Pulse']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'New Fiesta',
    segmento: 'Carro',
    configs: [
      C(2013, 2017, '1.5', ['S', 'SE']),
      C(2011, 2019, '1.6', ['SE', 'SEL', 'Titanium', 'Sport']),
      C(2016, 2019, '1.0 EcoBoost', ['Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'EcoSport',
    segmento: 'Carro',
    configs: [
      C(2003, 2006, '1.0', ['Supercharger']),
      C(2003, 2012, '1.6', ['XL', 'XLS', 'XLT', 'Freestyle']),
      C(2003, 2012, '2.0', ['XLT', '4WD', 'Titanium']),
      C(2013, 2017, '1.6', ['S', 'SE', 'Freestyle', 'Titanium']),
      C(2013, 2021, '2.0', ['Freestyle', 'Titanium', 'Storm', '4WD']),
      C(2018, 2021, '1.5', ['SE', 'Freestyle', 'Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Focus',
    segmento: 'Carro',
    configs: [
      C(2001, 2013, '1.6', ['GL', 'GLX']),
      C(2001, 2009, '1.8', ['GLX']),
      C(2001, 2019, '2.0', ['GLX', 'Ghia', 'Titanium', 'SE', 'SE Plus', 'Fastback']),
      C(2014, 2019, '1.6', ['S', 'SE', 'SE Plus']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Ranger',
    segmento: 'Carro',
    configs: [
      C(1995, 2012, '2.5 Diesel', ['XL', 'XLT']),
      C(2001, 2012, '2.8 Diesel', ['XL', 'XLS', 'XLT', 'Limited']),
      C(2005, 2012, '3.0 Diesel', ['XL', 'XLS', 'XLT', 'Limited']),
      C(2013, 2023, '2.2 Diesel', ['XL', 'XLS', 'Black']),
      C(2013, 2023, '2.5 Flex', ['XL', 'XLS', 'XLT', 'Limited']),
      C(2013, 2023, '3.2 Diesel', ['XLS', 'XLT', 'Limited', 'Storm']),
      C(2024, 2026, '2.0 Diesel', ['XL', 'XLS']),
      C(2024, 2026, '3.0 V6 Diesel', ['XLT', 'Limited', 'Raptor']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Fusion',
    segmento: 'Carro',
    configs: [
      C(2006, 2009, '2.3', ['SEL']),
      C(2010, 2012, '2.5', ['SEL']),
      C(2010, 2012, '3.0 V6', ['SEL AWD']),
      C(2013, 2019, '2.5 Flex', ['SE']),
      C(2013, 2019, '2.0 EcoBoost', ['Titanium', 'AWD']),
      C(2013, 2019, '2.0 Hybrid', ['Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Territory',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '1.5 Turbo', ['SEL', 'Titanium']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Maverick',
    segmento: 'Carro',
    configs: [
      C(2022, 2026, '2.0 EcoBoost', ['Lariat FX4']),
      C(2023, 2026, '2.5 Hybrid', ['Lariat Hybrid']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Bronco Sport',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '2.0 EcoBoost', ['Wildtrak', 'Badlands']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Transit',
    segmento: 'Carro',
    configs: [
      C(2009, 2014, '2.4 Diesel', ['Furgão', 'Chassi', 'Minibus']),
      C(2022, 2026, '2.0 Diesel', ['Furgão', 'Minibus', 'Chassi']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Courier',
    segmento: 'Carro',
    configs: [
      C(1998, 2013, '1.6', ['L', 'XL', 'Van']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'Edge',
    segmento: 'Carro',
    configs: [
      C(2009, 2018, '3.5 V6', ['SEL', 'Limited', 'Titanium']),
      C(2019, 2020, '2.7 V6 Turbo', ['ST']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'F-250',
    segmento: 'Carro',
    aliases: ['F250'],
    configs: [
      C(1999, 2006, '4.2 Diesel', ['XL', 'XLT']),
      C(1999, 2011, '3.9 Diesel', ['XL', 'XLT', 'Tropivan']),
    ],
  },
  {
    marca: 'Ford',
    modelo: 'F-1000',
    segmento: 'Carro',
    aliases: ['F1000'],
    configs: [
      C(1980, 1998, '3.9 Diesel', ['Base', 'XL', 'XLT', 'Super Série']),
      C(1993, 1998, '4.9', ['XL', 'XLT']),
    ],
  },

  // Toyota
  {
    marca: 'Toyota',
    modelo: 'Corolla',
    segmento: 'Carro',
    configs: [
      C(1998, 2002, '1.8', ['XLi', 'XEi', 'SE-G']),
      C(2003, 2008, '1.6', ['XLi']),
      C(2003, 2019, '1.8', ['XLi', 'XEi', 'SE-G', 'GLi']),
      C(2010, 2019, '2.0', ['XEi', 'Altis', 'XRS', 'Dynamic']),
      C(2020, 2026, '2.0', ['GLi', 'XEi', 'Altis Premium', 'GR-S']),
      C(2020, 2026, '1.8 Hybrid', ['Altis', 'Altis Premium']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'Corolla Cross',
    segmento: 'Carro',
    configs: [
      C(2022, 2026, '2.0', ['XR', 'XRE', 'GR-S']),
      C(2022, 2026, '1.8 Hybrid', ['XRV', 'XRX']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'Hilux',
    segmento: 'Carro',
    configs: [
      C(1993, 2004, '2.8 Diesel', ['Base', 'SR5', 'DX']),
      C(1997, 2004, '3.0 Diesel', ['SR', 'SRV']),
      C(2005, 2015, '2.5 Diesel', ['Standard', 'DX']),
      C(2005, 2015, '3.0 Diesel', ['SR', 'SRV', 'Limited']),
      C(2012, 2024, '2.7 Flex', ['SR', 'SRV']),
      C(2016, 2026, '2.8 Diesel', ['Chassi', 'STD Power Pack', 'SR', 'SRV', 'SRX', 'SRX Plus', 'GR-S', 'Conquest']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'SW4',
    segmento: 'Carro',
    configs: [
      C(1996, 2004, '3.0 Diesel', ['Base', 'SR5']),
      C(2005, 2015, '3.0 Diesel', ['SR', 'SRV']),
      C(2010, 2021, '2.7 Flex', ['SR', 'SRV']),
      C(2016, 2026, '2.8 Diesel', ['SRX', 'SRX Platinum', 'Diamond', 'GR-S']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'Yaris',
    segmento: 'Carro',
    configs: [
      C(2019, 2021, '1.3', ['XL', 'XL Plus Tech']),
      C(2019, 2026, '1.5', ['XL', 'XS', 'XLS', 'X-Way', 'S']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'Etios',
    segmento: 'Carro',
    configs: [
      C(2013, 2021, '1.3', ['X', 'X Plus']),
      C(2013, 2021, '1.5', ['XS', 'XLS', 'Cross', 'Platinum', 'Ready']),
    ],
  },
  {
    marca: 'Toyota',
    modelo: 'RAV4',
    segmento: 'Carro',
    configs: [
      C(2006, 2012, '2.4', ['4x4']),
      C(2013, 2018, '2.0', ['4x2', '4x4']),
      C(2013, 2015, '2.5', ['4x4']),
      C(2019, 2026, '2.5 Hybrid', ['S', 'SX', 'SX Connect', 'XSE']),
    ],
  },

  // Honda (Carros)
  {
    marca: 'Honda',
    modelo: 'Civic',
    segmento: 'Carro',
    configs: [
      C(1996, 2000, '1.6', ['LX', 'EX', 'VTi']),
      C(2001, 2006, '1.7', ['LX', 'LXL', 'EX']),
      C(2007, 2016, '1.8', ['LXS', 'LXL', 'EXS', 'LXR']),
      C(2012, 2021, '2.0', ['EXR', 'LXR', 'LX', 'Sport', 'EX', 'EXL']),
      C(2017, 2021, '1.5 Turbo', ['Touring', 'Si']),
      C(2023, 2026, '2.0 Hybrid', ['e:HEV']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'City',
    segmento: 'Carro',
    configs: [
      C(2010, 2021, '1.5', ['DX', 'LX', 'EX', 'EXL', 'Sport', 'Personal']),
      C(2022, 2026, '1.5', ['LX', 'EX', 'EXL', 'Touring']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Fit',
    segmento: 'Carro',
    configs: [
      C(2004, 2014, '1.4', ['LX', 'LXL', 'DX', 'CX']),
      C(2005, 2021, '1.5', ['EX', 'EXL', 'Twist', 'DX', 'LX', 'Personal']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'HR-V',
    segmento: 'Carro',
    aliases: ['HRV'],
    configs: [
      C(2016, 2021, '1.8', ['LX', 'EX', 'EXL', 'Touring']),
      C(2020, 2021, '1.5 Turbo', ['Touring']),
      C(2023, 2026, '1.5', ['EX', 'EXL']),
      C(2023, 2026, '1.5 Turbo', ['Advance', 'Touring']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'WR-V',
    segmento: 'Carro',
    aliases: ['WRV'],
    configs: [
      C(2018, 2021, '1.5', ['LX', 'EX', 'EXL']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CR-V',
    segmento: 'Carro',
    aliases: ['CRV'],
    configs: [
      C(2007, 2017, '2.0', ['LX', 'EXL']),
      C(2018, 2021, '1.5 Turbo', ['Touring']),
      C(2024, 2026, '2.0 Hybrid', ['Advanced Hybrid']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'ZR-V',
    segmento: 'Carro',
    aliases: ['ZRV'],
    configs: [
      C(2024, 2026, '2.0', ['Touring']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Accord',
    segmento: 'Carro',
    configs: [
      C(2006, 2012, '2.0', ['LX']),
      C(2006, 2018, '3.5 V6', ['EX']),
      C(2019, 2021, '2.0 Turbo', ['Touring']),
      C(2022, 2026, '2.0 Hybrid', ['e:HEV']),
    ],
  },

  // Hyundai
  {
    marca: 'Hyundai',
    modelo: 'HB20',
    segmento: 'Carro',
    configs: [
      C(2013, 2019, '1.0', ['Comfort', 'Comfort Plus', 'Comfort Style', 'Unique']),
      C(2016, 2019, '1.0 Turbo', ['Comfort Plus', 'Comfort Style']),
      C(2013, 2019, '1.6', ['Comfort Plus', 'Comfort Style', 'Premium', 'R Spec']),
      C(2020, 2026, '1.0', ['Sense', 'Vision', 'Evolution', 'Comfort', 'Limited']),
      C(2020, 2026, '1.0 Turbo', ['Evolution', 'Diamond', 'Platinum', 'Platinum Plus', 'Comfort Plus']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'HB20S',
    segmento: 'Carro',
    configs: [
      C(2013, 2019, '1.0', ['Comfort', 'Comfort Plus', 'Comfort Style']),
      C(2013, 2019, '1.6', ['Comfort Plus', 'Comfort Style', 'Premium']),
      C(2020, 2026, '1.0', ['Vision', 'Evolution', 'Comfort', 'Limited']),
      C(2020, 2026, '1.0 Turbo', ['Evolution', 'Diamond', 'Platinum', 'Platinum Plus']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'HB20X',
    segmento: 'Carro',
    configs: [
      C(2013, 2022, '1.6', ['Style', 'Premium', 'Vision', 'Evolution', 'Diamond']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'Creta',
    segmento: 'Carro',
    configs: [
      C(2017, 2024, '1.6', ['Action', 'Attitude', 'Pulse', 'Smart', 'Pulse Plus']),
      C(2017, 2024, '2.0', ['Prestige', 'Sport', 'Ultimate']),
      C(2022, 2026, '1.0 Turbo', ['Comfort', 'Limited', 'Platinum', 'N Line']),
      C(2025, 2026, '1.6 Turbo', ['Ultimate']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'Tucson',
    segmento: 'Carro',
    configs: [
      C(2005, 2018, '2.0 16V', ['GL', 'GLS', 'Flex']),
      C(2005, 2010, '2.7 V6', ['GLS']),
      C(2017, 2024, '1.6 Turbo', ['GL', 'GLS', 'Limited']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'ix35',
    segmento: 'Carro',
    configs: [
      C(2011, 2022, '2.0 16V', ['GL', 'GLS', 'Launching Edition', 'Flex']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'Santa Fe',
    segmento: 'Carro',
    configs: [
      C(2007, 2012, '2.7 V6', ['GLS']),
      C(2011, 2020, '3.5 V6', ['GLS', '5 Lugares', '7 Lugares']),
      C(2013, 2018, '3.3 V6', ['5 Lugares', '7 Lugares']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'Azera',
    segmento: 'Carro',
    configs: [
      C(2008, 2011, '3.3 V6', ['GLS']),
      C(2012, 2020, '3.0 V6', ['GLS']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'Elantra',
    segmento: 'Carro',
    configs: [
      C(2012, 2019, '2.0', ['GLS', 'Special Edition']),
      C(2012, 2013, '1.8', ['GLS']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'i30',
    segmento: 'Carro',
    configs: [
      C(2009, 2012, '2.0', ['GLS', 'CW']),
      C(2013, 2014, '1.6', ['GLS']),
      C(2014, 2016, '1.8', ['GLS']),
    ],
  },
  {
    marca: 'Hyundai',
    modelo: 'HR',
    segmento: 'Carro',
    configs: [
      C(2007, 2026, '2.5 Diesel', ['Chassi', 'Baú', 'Carroceria']),
    ],
  },

  // Renault
  {
    marca: 'Renault',
    modelo: 'Kwid',
    segmento: 'Carro',
    configs: [
      C(2018, 2026, '1.0', ['Life', 'Zen', 'Intense', 'Outsider']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Sandero',
    segmento: 'Carro',
    configs: [
      C(2008, 2016, '1.0 16V', ['Authentique', 'Expression']),
      C(2008, 2016, '1.6', ['Expression', 'Privilège', 'Stepway', 'Dynamique']),
      C(2015, 2022, '2.0', ['R.S.']),
      C(2017, 2023, '1.0', ['Authentique', 'Expression', 'Vibe', 'Life', 'Zen', 'S Edition']),
      C(2017, 2023, '1.6', ['Expression', 'Dynamique', 'GT Line', 'Stepway', 'Zen', 'Intense']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Logan',
    segmento: 'Carro',
    configs: [
      C(2008, 2016, '1.0 16V', ['Authentique', 'Expression']),
      C(2008, 2016, '1.6', ['Expression', 'Privilège', 'Dynamique']),
      C(2017, 2025, '1.0', ['Authentique', 'Expression', 'Life', 'Zen']),
      C(2017, 2023, '1.6', ['Expression', 'Dynamique', 'Zen', 'Intense', 'Iconic']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Duster',
    segmento: 'Carro',
    configs: [
      C(2012, 2020, '1.6', ['Base', 'Expression', 'Dynamique', 'Tech Road', 'Authentique']),
      C(2012, 2020, '2.0', ['Dynamique', 'Tech Road', '4x4']),
      C(2021, 2026, '1.6', ['Zen', 'Intense', 'Intense Plus', 'Iconic']),
      C(2022, 2026, '1.3 Turbo', ['Iconic', 'TCe']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Oroch',
    segmento: 'Carro',
    configs: [
      C(2016, 2022, '1.6', ['Expression', 'Dynamique', 'Express']),
      C(2016, 2022, '2.0', ['Dynamique']),
      C(2023, 2026, '1.6', ['Pro', 'Intense']),
      C(2023, 2026, '1.3 Turbo', ['Outsider', 'Iconic']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Captur',
    segmento: 'Carro',
    configs: [
      C(2017, 2021, '1.6', ['Zen', 'Intense', 'Life', 'Bose']),
      C(2017, 2021, '2.0', ['Intense', 'Bose']),
      C(2022, 2023, '1.3 Turbo', ['Zen', 'Intense', 'Iconic']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Kardian',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, '1.0 Turbo', ['Evolution', 'Techno', 'Première Edition']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Master',
    segmento: 'Carro',
    configs: [
      C(2003, 2012, '2.5 Diesel', ['Furgão', 'Minibus', 'Chassi', 'Vitré']),
      C(2013, 2026, '2.3 Diesel', ['Furgão', 'Grand Furgão', 'Minibus', 'Chassi', 'Vitré']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Kangoo',
    segmento: 'Carro',
    configs: [
      C(2000, 2018, '1.6', ['Express', 'Authentique', 'Sportway']),
      C(2024, 2026, '1.6', ['Advanced']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Clio',
    segmento: 'Carro',
    configs: [
      C(1999, 2016, '1.0', ['RN', 'RT', 'Authentique', 'Expression', 'Campus']),
      C(1999, 2009, '1.6', ['RN', 'RT', 'Si', 'Privilège', 'Expression']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Megane',
    segmento: 'Carro',
    configs: [
      C(2006, 2013, '1.6', ['Expression', 'Dynamique', 'Grand Tour']),
      C(2006, 2011, '2.0', ['Dynamique', 'Privilège', 'Grand Tour']),
    ],
  },
  {
    marca: 'Renault',
    modelo: 'Fluence',
    segmento: 'Carro',
    configs: [
      C(2011, 2018, '2.0', ['Dynamique', 'Privilège', 'GT']),
    ],
  },

  // Nissan
  {
    marca: 'Nissan',
    modelo: 'Kicks',
    segmento: 'Carro',
    configs: [
      C(2017, 2025, '1.6 16V', ['S', 'SV', 'SL', 'Sense', 'Advance', 'Exclusive', 'Active']),
      C(2025, 2026, '1.0 Turbo', ['Sense', 'Advance', 'Exclusive', 'Platinum']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'Versa',
    segmento: 'Carro',
    configs: [
      C(2016, 2020, '1.0', ['Conforto', 'S']),
      C(2012, 2026, '1.6 16V', ['S', 'SV', 'SL', 'Unique', 'Sense', 'Advance', 'Exclusive', 'V-Drive']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'March',
    segmento: 'Carro',
    configs: [
      C(2012, 2020, '1.0', ['Conforto', 'S', 'SV']),
      C(2012, 2020, '1.6 16V', ['S', 'SR', 'SV', 'SL']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'Sentra',
    segmento: 'Carro',
    configs: [
      C(2007, 2020, '2.0', ['S', 'SL', 'SV', 'SR', 'Unique']),
      C(2023, 2026, '2.0', ['Advance', 'Exclusive']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'Frontier',
    segmento: 'Carro',
    configs: [
      C(2002, 2007, '2.8 Diesel', ['XE', 'SE']),
      C(2008, 2016, '2.5 Diesel', ['XE', 'SE', 'LE', 'Attack', 'SL']),
      C(2017, 2026, '2.3 Diesel', ['S', 'Attack', 'XE', 'LE', 'SE', 'Platinum', 'PRO-4X']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'Tiida',
    segmento: 'Carro',
    configs: [
      C(2008, 2013, '1.8', ['S', 'SL', 'Sedan']),
    ],
  },
  {
    marca: 'Nissan',
    modelo: 'Livina',
    segmento: 'Carro',
    configs: [
      C(2010, 2014, '1.6', ['Base', 'S', 'SL', 'X-Gear']),
      C(2010, 2014, '1.8', ['S', 'SL', 'Grand Livina', 'X-Gear']),
    ],
  },

  // Jeep
  {
    marca: 'Jeep',
    modelo: 'Renegade',
    segmento: 'Carro',
    configs: [
      C(2015, 2021, '1.8 Flex', ['Sport', 'Longitude', 'Limited', 'PCD', 'Night Eagle']),
      C(2015, 2021, '2.0 Diesel', ['Sport', 'Longitude', 'Trailhawk', 'Limited', 'Moab']),
      C(2022, 2026, '1.3 Turbo', ['Sport', 'Longitude', 'Serie S', 'Trailhawk', 'Sahara', 'Willys']),
    ],
  },
  {
    marca: 'Jeep',
    modelo: 'Compass',
    segmento: 'Carro',
    configs: [
      C(2017, 2021, '2.0 Flex', ['Sport', 'Longitude', 'Limited', 'Night Eagle']),
      C(2017, 2025, '2.0 Diesel', ['Longitude', 'Limited', 'Trailhawk', 'Serie S']),
      C(2022, 2026, '1.3 Turbo', ['Sport', 'Longitude', 'Limited', 'Serie S']),
      C(2025, 2026, '2.0 Turbo', ['Overland', 'Blackhawk']),
    ],
  },
  {
    marca: 'Jeep',
    modelo: 'Commander',
    segmento: 'Carro',
    configs: [
      C(2022, 2026, '1.3 Turbo', ['Limited', 'Overland', 'Longitude']),
      C(2022, 2026, '2.0 Diesel', ['Limited', 'Overland']),
      C(2025, 2026, '2.0 Turbo', ['Overland', 'Blackhawk']),
    ],
  },
  {
    marca: 'Jeep',
    modelo: 'Wrangler',
    segmento: 'Carro',
    configs: [
      C(2007, 2018, '3.6 V6', ['Sport', 'Unlimited']),
      C(2019, 2026, '2.0 Turbo', ['Sahara', 'Rubicon']),
    ],
  },
  {
    marca: 'Jeep',
    modelo: 'Grand Cherokee',
    segmento: 'Carro',
    configs: [
      C(2006, 2015, '3.6 V6', ['Laredo', 'Limited']),
      C(2012, 2021, '3.0 Diesel', ['Limited']),
      C(2024, 2026, '2.0 Hybrid', ['4xe']),
    ],
  },

  // Peugeot
  {
    marca: 'Peugeot',
    modelo: '208',
    segmento: 'Carro',
    configs: [
      C(2013, 2020, '1.5', ['Active', 'Active Pack', 'Allure']),
      C(2013, 2025, '1.6', ['Active', 'Allure', 'Griffe', 'Like', 'Style']),
      C(2016, 2020, '1.2', ['Active', 'Active Pack', 'Allure']),
      C(2017, 2020, '1.6 Turbo', ['GT']),
      C(2023, 2026, '1.0', ['Like', 'Style', 'Active']),
      C(2024, 2026, '1.0 Turbo', ['Allure', 'Style', 'Griffe', 'GT']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '2008',
    segmento: 'Carro',
    configs: [
      C(2015, 2024, '1.6', ['Allure', 'Griffe', 'Style']),
      C(2015, 2024, '1.6 Turbo', ['Griffe THP', 'Crossway']),
      C(2025, 2026, '1.0 Turbo', ['Active', 'Allure', 'GT']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '3008',
    segmento: 'Carro',
    configs: [
      C(2011, 2023, '1.6 Turbo', ['Allure', 'Griffe', 'GT Pack']),
      C(2024, 2026, '1.6 Turbo', ['GT']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '206',
    segmento: 'Carro',
    configs: [
      C(1999, 2008, '1.0', ['Selection', 'Sensation']),
      C(2004, 2010, '1.4', ['Presence', 'Feline', 'Moonlight', 'SW']),
      C(1999, 2008, '1.6', ['Rallye', 'Quiksilver', 'Feline', 'SW']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '207',
    segmento: 'Carro',
    configs: [
      C(2009, 2015, '1.4', ['XR', 'XR Sport', 'Passion', 'Escapade']),
      C(2009, 2013, '1.6', ['XS', 'Escapade', 'Quiksilver']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '307',
    segmento: 'Carro',
    configs: [
      C(2002, 2012, '1.6', ['Presence', 'Presence Pack']),
      C(2002, 2012, '2.0', ['Feline', 'Griffe', 'SW', 'CC']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '308',
    segmento: 'Carro',
    configs: [
      C(2012, 2015, '1.6', ['Active', 'Allure']),
      C(2012, 2016, '2.0', ['Allure', 'Feline']),
      C(2012, 2019, '1.6 Turbo', ['Griffe THP', 'Roland Garros']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: '408',
    segmento: 'Carro',
    configs: [
      C(2011, 2015, '2.0', ['Allure', 'Feline']),
      C(2012, 2019, '1.6 Turbo', ['Griffe THP', 'Business']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: 'Partner',
    segmento: 'Carro',
    configs: [
      C(1999, 2021, '1.6', ['Furgão', 'Escapade']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: 'Partner Rapid',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, '1.4 8V', ['Business', 'Business Pack']),
    ],
  },
  {
    marca: 'Peugeot',
    modelo: 'Boxer',
    segmento: 'Carro',
    configs: [
      C(1999, 2009, '2.8 Diesel', ['Furgão', 'Minibus']),
      C(2010, 2017, '2.3 Diesel', ['Furgão', 'Minibus']),
      C(2018, 2026, '2.0 Diesel', ['Cargo', 'Minibus']),
      C(2023, 2026, '2.2 Diesel', ['Cargo', 'Furgão']),
    ],
  },

  // Citroën
  {
    marca: 'Citroën',
    modelo: 'C3',
    segmento: 'Carro',
    configs: [
      C(2003, 2012, '1.4', ['GLX', 'Exclusive', 'XTR']),
      C(2003, 2020, '1.6', ['Exclusive', 'Tendance', 'Attraction', 'Urban Trail', 'XTR']),
      C(2013, 2016, '1.5', ['Origine', 'Tendance']),
      C(2017, 2020, '1.2', ['Origine', 'Attraction', 'Tendance']),
      C(2023, 2026, '1.0', ['Live', 'Live Pack', 'Feel']),
      C(2023, 2024, '1.6', ['Feel', 'Feel Pack']),
      C(2025, 2026, '1.0 Turbo', ['You!']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'C3 Aircross',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, '1.0 Turbo', ['Feel', 'Feel Pack', 'Shine', '5L', '7L']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'C4 Cactus',
    segmento: 'Carro',
    configs: [
      C(2019, 2024, '1.6', ['Live', 'Feel', 'Feel Pack']),
      C(2019, 2024, '1.6 Turbo', ['Shine', 'Shine Pack']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'C4 Lounge',
    segmento: 'Carro',
    configs: [
      C(2014, 2016, '2.0', ['Origine', 'Tendance']),
      C(2014, 2020, '1.6 Turbo', ['Tendance', 'Exclusive', 'Live', 'Feel', 'Shine']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'Basalt',
    segmento: 'Carro',
    configs: [
      C(2025, 2026, '1.0', ['Feel']),
      C(2025, 2026, '1.0 Turbo', ['Feel', 'Shine', 'First Edition']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'Aircross',
    segmento: 'Carro',
    configs: [
      C(2011, 2020, '1.6', ['GLX', 'Exclusive', 'Attraction', 'Feel', 'Shine', 'Start', 'Live']),
      C(2016, 2018, '1.5', ['Start', 'Live']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'Berlingo',
    segmento: 'Carro',
    configs: [
      C(1999, 2007, '1.6', ['Multispace', 'Furgão']),
      C(2019, 2021, '1.6', ['Furgão']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'Jumpy',
    segmento: 'Carro',
    configs: [
      C(2018, 2021, '1.6 Diesel', ['Cargo', 'Pack', 'Minibus']),
      C(2022, 2026, '1.5 Diesel', ['Cargo', 'Vitré']),
    ],
  },
  {
    marca: 'Citroën',
    modelo: 'Jumper',
    segmento: 'Carro',
    configs: [
      C(1999, 2009, '2.8 Diesel', ['Furgão', 'Minibus']),
      C(2010, 2017, '2.3 Diesel', ['Furgão', 'Minibus']),
      C(2018, 2026, '2.0 Diesel', ['Cargo', 'Minibus']),
      C(2023, 2026, '2.2 Diesel', ['Cargo', 'Furgão']),
    ],
  },

  // Mitsubishi
  {
    marca: 'Mitsubishi',
    modelo: 'L200 Triton',
    segmento: 'Carro',
    aliases: ['Triton', 'L200'],
    configs: [
      C(2008, 2017, '3.2 Diesel', ['GL', 'GLX', 'HPE', 'Outdoor', 'Savana']),
      C(2008, 2017, '3.5 V6', ['HPE']),
      C(2013, 2017, '2.4 Flex', ['HLS']),
      C(2017, 2026, '2.4 Diesel', ['GL', 'GLX', 'GLS', 'HPE', 'HPE-S', 'Savana', 'Sport', 'Katana']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'L200',
    segmento: 'Carro',
    configs: [
      C(1996, 2012, '2.5 Diesel', ['GL', 'GLS', 'HPE', 'Outdoor', 'Savana']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'Pajero',
    segmento: 'Carro',
    configs: [
      C(1998, 2021, '3.2 Diesel', ['Full', 'Dakar', 'GLS', 'HPE']),
      C(1998, 2015, '3.5 V6', ['Full', 'TR4', 'Dakar']),
      C(2003, 2015, '2.0 Flex', ['TR4']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'Pajero Sport',
    segmento: 'Carro',
    configs: [
      C(1999, 2011, '2.5 Diesel', ['HPE']),
      C(2006, 2011, '3.5 V6', ['HPE']),
      C(2019, 2026, '2.4 Diesel', ['HPE', 'HPE-S', 'Legend']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'Outlander',
    segmento: 'Carro',
    configs: [
      C(2008, 2022, '2.0', ['GLS', 'HPE']),
      C(2008, 2019, '3.0 V6', ['GT']),
      C(2016, 2022, '2.2 Diesel', ['GT', 'HPE-S']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'ASX',
    segmento: 'Carro',
    configs: [
      C(2011, 2021, '2.0', ['4x2', '4x4', 'GLS', 'HPE', 'Outdoor']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'Eclipse Cross',
    segmento: 'Carro',
    configs: [
      C(2019, 2026, '1.5 Turbo', ['GLS', 'HPE', 'HPE-S', 'Rush', 'Sport']),
    ],
  },
  {
    marca: 'Mitsubishi',
    modelo: 'Lancer',
    segmento: 'Carro',
    configs: [
      C(2012, 2019, '2.0', ['MT', 'CVT', 'GT', 'HL', 'HLE', 'Ralliart']),
    ],
  },

  // Kia
  {
    marca: 'Kia',
    modelo: 'Sportage',
    segmento: 'Carro',
    configs: [
      C(2005, 2010, '2.0 16V', ['LX', 'EX']),
      C(2005, 2010, '2.7 V6', ['EX']),
      C(2011, 2021, '2.0', ['LX', 'EX']),
      C(2022, 2026, '1.6 Turbo', ['EX', 'EX Prestige', 'MHEV']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Cerato',
    segmento: 'Carro',
    configs: [
      C(2006, 2019, '1.6', ['SX', 'EX', 'Koup']),
      C(2019, 2023, '2.0', ['EX', 'SX']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Soul',
    segmento: 'Carro',
    configs: [
      C(2010, 2019, '1.6', ['Base', 'EX', 'SX']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Picanto',
    segmento: 'Carro',
    configs: [
      C(2007, 2018, '1.0', ['EX', 'GT']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Sorento',
    segmento: 'Carro',
    configs: [
      C(2005, 2010, '2.5 Diesel', ['EX']),
      C(2010, 2020, '2.4', ['EX']),
      C(2010, 2020, '3.5 V6', ['EX']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Bongo',
    segmento: 'Carro',
    configs: [
      C(2005, 2026, '2.5 Diesel', ['K2500', 'Chassi', 'Baú', '4x4']),
    ],
  },
  {
    marca: 'Kia',
    modelo: 'Carens',
    segmento: 'Carro',
    configs: [
      C(2008, 2013, '2.0', ['EX']),
    ],
  },

  // CAOA Chery
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo',
    segmento: 'Carro',
    configs: [
      C(2009, 2015, '2.0 16V', ['Base']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo 2',
    segmento: 'Carro',
    configs: [
      C(2018, 2022, '1.5', ['Look', 'ACT', 'Smile']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo 3x',
    segmento: 'Carro',
    configs: [
      C(2022, 2022, '1.0 Turbo', ['Plus', 'Pro']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo 5x',
    segmento: 'Carro',
    configs: [
      C(2019, 2026, '1.5 Turbo', ['T', 'TXS', 'Sport', 'Pro', 'Pro Hybrid']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo 7',
    segmento: 'Carro',
    configs: [
      C(2019, 2026, '1.5 Turbo', ['T', 'TXS', 'Sport', 'Pro Hybrid']),
      C(2022, 2026, '1.6 Turbo', ['Pro', 'Max Drive']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Tiggo 8',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '1.6 Turbo', ['TXS', 'Max Drive', 'Pro']),
      C(2023, 2026, '1.5 Turbo Hybrid', ['Pro Plug-in Hybrid']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Arrizo 6',
    segmento: 'Carro',
    configs: [
      C(2021, 2026, '1.5 Turbo', ['GSX', 'Pro', 'Pro Hybrid']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'QQ',
    segmento: 'Carro',
    configs: [
      C(2011, 2015, '1.1', ['Base']),
      C(2015, 2019, '1.0', ['Smile', 'Look', 'ACT']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Celer',
    segmento: 'Carro',
    configs: [
      C(2013, 2018, '1.5', ['Hatch', 'Sedan', 'ACT']),
    ],
  },
  {
    marca: 'CAOA Chery',
    modelo: 'Cielo',
    segmento: 'Carro',
    configs: [
      C(2010, 2012, '1.6 16V', ['Hatch', 'Sedan']),
    ],
  },

  // Lifan
  {
    marca: 'Lifan',
    modelo: 'X60',
    segmento: 'Carro',
    configs: [
      C(2013, 2021, '1.8 16V', ['Talent', 'VIP']),
    ],
  },
  {
    marca: 'Lifan',
    modelo: '530',
    segmento: 'Carro',
    configs: [
      C(2015, 2019, '1.5', ['Talent']),
    ],
  },
  {
    marca: 'Lifan',
    modelo: '320',
    segmento: 'Carro',
    configs: [
      C(2010, 2013, '1.3', ['Base']),
    ],
  },
  {
    marca: 'Lifan',
    modelo: 'Foison',
    segmento: 'Carro',
    configs: [
      C(2014, 2019, '1.3', ['Picape']),
    ],
  },

  // Suzuki (Carros)
  {
    marca: 'Suzuki',
    modelo: 'Vitara',
    segmento: 'Carro',
    configs: [
      C(2017, 2022, '1.6', ['4All', '4You']),
      C(2017, 2022, '1.4 Turbo', ['4Sport', '4Style']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'Grand Vitara',
    segmento: 'Carro',
    configs: [
      C(1999, 2016, '2.0', ['4x2', '4x4', 'Limited']),
      C(2009, 2011, '3.2 V6', ['4x4']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'Jimny',
    segmento: 'Carro',
    configs: [
      C(2009, 2023, '1.3', ['4All', '4Sun', '4Sport', '4Work', 'Forest']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'Jimny Sierra',
    segmento: 'Carro',
    configs: [
      C(2020, 2026, '1.5', ['4You', '4Style', '4Expedition']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'SX4',
    segmento: 'Carro',
    configs: [
      C(2010, 2015, '2.0', ['4x4']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'S-Cross',
    segmento: 'Carro',
    aliases: ['SCross'],
    configs: [
      C(2016, 2017, '1.6', ['GL', 'GLX', 'GLS']),
      C(2017, 2022, '1.4 Turbo', ['4Style', '4Style S']),
    ],
  },

  // RAM
  {
    marca: 'RAM',
    modelo: 'Rampage',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, '2.0 Turbo', ['Rebel', 'Laramie', 'R/T']),
      C(2024, 2024, '2.0 Diesel', ['Rebel', 'Laramie']),
      C(2025, 2026, '2.2 Diesel', ['Big Horn', 'Rebel', 'Laramie']),
    ],
  },
  {
    marca: 'RAM',
    modelo: '1500',
    segmento: 'Carro',
    configs: [
      C(2021, 2024, '5.7 V8', ['Rebel', 'Limited']),
      C(2025, 2026, '3.0 Turbo', ['Laramie', 'Night Edition']),
    ],
  },
  {
    marca: 'RAM',
    modelo: '2500',
    segmento: 'Carro',
    configs: [
      C(2006, 2011, '5.9 Diesel', ['Laramie']),
      C(2012, 2026, '6.7 Diesel', ['Laramie', 'Rodeo', 'Night Edition']),
    ],
  },
  {
    marca: 'RAM',
    modelo: '3500',
    segmento: 'Carro',
    configs: [
      C(2022, 2026, '6.7 Diesel', ['Laramie', 'Limited Longhorn']),
    ],
  },

  // Mercedes-Benz (Carros / Vans)
  {
    marca: 'Mercedes-Benz',
    modelo: 'Sprinter',
    segmento: 'Carro',
    configs: [
      C(1997, 2012, '2.2 Diesel', ['311', '313', '413', 'Furgão', 'Van', 'Chassi']),
      C(2013, 2026, '2.2 Diesel', ['313', '314', '315', '415', '416', '417', '515', '516', '517']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'Classe A',
    segmento: 'Carro',
    configs: [
      C(1999, 2005, '1.6', ['A160']),
      C(1999, 2005, '1.9', ['A190']),
      C(2013, 2026, '1.6 Turbo', ['A200']),
      C(2019, 2026, '1.3 Turbo', ['A200']),
      C(2015, 2026, '2.0 Turbo', ['A250', 'A35 AMG', 'A45 AMG']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'Classe C',
    segmento: 'Carro',
    configs: [
      C(2008, 2021, '1.6 Turbo', ['C180']),
      C(2008, 2026, '2.0 Turbo', ['C200', 'C250', 'C300']),
      C(2022, 2026, '1.5 Turbo', ['C200']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'GLA',
    segmento: 'Carro',
    configs: [
      C(2015, 2020, '1.6 Turbo', ['GLA 200']),
      C(2021, 2026, '1.3 Turbo', ['GLA 200']),
      C(2015, 2026, '2.0 Turbo', ['GLA 250', 'GLA 35 AMG']),
    ],
  },

  // Volvo (Carros)
  {
    marca: 'Volvo',
    modelo: 'XC40',
    segmento: 'Carro',
    configs: [
      C(2018, 2022, '2.0 Turbo', ['T4', 'T5']),
      C(2021, 2023, '1.5 Turbo Hybrid', ['T5 Recharge']),
      C(2022, 2026, 'Elétrico', ['Recharge', 'Plus', 'Ultimate']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'XC60',
    segmento: 'Carro',
    configs: [
      C(2009, 2017, '2.0 Turbo', ['T5']),
      C(2009, 2017, '3.0 Turbo', ['T6']),
      C(2018, 2021, '2.0 Diesel', ['D5']),
      C(2018, 2026, '2.0 Turbo Hybrid', ['T8', 'Plus', 'Ultimate', 'Polestar']),
    ],
  },

  // BYD
  {
    marca: 'BYD',
    modelo: 'Dolphin',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, 'Elétrico', ['GS', 'Plus']),
    ],
  },
  {
    marca: 'BYD',
    modelo: 'Dolphin Mini',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, 'Elétrico', ['4 Lugares', '5 Lugares']),
    ],
  },
  {
    marca: 'BYD',
    modelo: 'Song Plus',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, '1.5 Hybrid', ['DM-i', 'Premium']),
    ],
  },
  {
    marca: 'BYD',
    modelo: 'Yuan Plus',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, 'Elétrico', ['EV']),
    ],
  },

  // GWM
  {
    marca: 'GWM',
    modelo: 'Haval H6',
    segmento: 'Carro',
    configs: [
      C(2023, 2026, '1.5 Turbo Hybrid', ['HEV', 'HEV2', 'PHEV19', 'PHEV34', 'GT']),
    ],
  },
  {
    marca: 'GWM',
    modelo: 'Ora 03',
    segmento: 'Carro',
    configs: [
      C(2024, 2026, 'Elétrico', ['Skin', 'GT']),
    ],
  },

  // =========================================================================
  // MOTOS
  // =========================================================================
  // Honda Motos
  {
    marca: 'Honda',
    modelo: 'CG 125',
    segmento: 'Moto',
    configs: [
      C(1990, 2018, '125', ['Today', 'Titan', 'Fan', 'Cargo', 'KS', 'ES', 'ESD']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CG 150',
    segmento: 'Moto',
    configs: [
      C(2004, 2015, '150', ['Titan', 'Fan', 'Job', 'Start', 'Mix', 'Flex', 'KS', 'ES', 'ESD', 'EX']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CG 160',
    segmento: 'Moto',
    configs: [
      C(2016, 2026, '160', ['Start', 'Fan', 'Titan', 'Cargo']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Biz 100',
    segmento: 'Moto',
    configs: [
      C(1998, 2015, '100', ['KS', 'ES', 'C100']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Biz 110i',
    segmento: 'Moto',
    configs: [
      C(2016, 2024, '110', ['Base']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Biz 125',
    segmento: 'Moto',
    configs: [
      C(2006, 2026, '125', ['KS', 'ES', 'EX', 'Flex', 'ES+']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Pop 100',
    segmento: 'Moto',
    configs: [
      C(2007, 2015, '100', ['Base']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Pop 110i',
    segmento: 'Moto',
    configs: [
      C(2016, 2026, '110', ['Base', 'ES']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'NXR 150 Bros',
    segmento: 'Moto',
    aliases: ['Bros 150'],
    configs: [
      C(2003, 2014, '150', ['KS', 'ES', 'ESD', 'Mix', 'Flex']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'NXR 160 Bros',
    segmento: 'Moto',
    aliases: ['Bros 160'],
    configs: [
      C(2015, 2026, '160', ['ESD', 'ESDD', 'CBS', 'ABS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CB 250F Twister',
    segmento: 'Moto',
    aliases: ['Twister 250'],
    configs: [
      C(2016, 2022, '250', ['STD', 'CBS', 'ABS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CB 300R',
    segmento: 'Moto',
    configs: [
      C(2010, 2015, '300', ['STD', 'ABS', 'Flex']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CB 300F Twister',
    segmento: 'Moto',
    aliases: ['Twister 300'],
    configs: [
      C(2023, 2026, '300', ['CBS', 'ABS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'XRE 190',
    segmento: 'Moto',
    configs: [
      C(2016, 2026, '190', ['ABS', 'Special Edition']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'XRE 300',
    segmento: 'Moto',
    configs: [
      C(2010, 2023, '300', ['STD', 'ABS', 'Rally', 'Adventure']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Sahara 300',
    segmento: 'Moto',
    configs: [
      C(2024, 2026, '300', ['Standard', 'Rally', 'Adventure']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'PCX 150',
    segmento: 'Moto',
    configs: [
      C(2013, 2022, '150', ['STD', 'DLX', 'CBS', 'ABS', 'Sport']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'PCX 160',
    segmento: 'Moto',
    configs: [
      C(2023, 2026, '160', ['CBS', 'ABS', 'DLX']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'Elite 125',
    segmento: 'Moto',
    configs: [
      C(2019, 2026, '125', ['CBS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CB 500F',
    segmento: 'Moto',
    configs: [
      C(2014, 2026, '500', ['STD', 'ABS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'CB 500X',
    segmento: 'Moto',
    configs: [
      C(2014, 2026, '500', ['STD', 'ABS']),
    ],
  },
  {
    marca: 'Honda',
    modelo: 'NC 750X',
    segmento: 'Moto',
    configs: [
      C(2015, 2026, '750', ['ABS', 'DCT']),
    ],
  },

  // Yamaha Motos
  {
    marca: 'Yamaha',
    modelo: 'YBR 125',
    segmento: 'Moto',
    configs: [
      C(2000, 2008, '125', ['K', 'E', 'ED']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'Factor 125',
    segmento: 'Moto',
    configs: [
      C(2009, 2024, '125', ['K', 'E', 'ED', 'i UBS']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'Factor 150',
    segmento: 'Moto',
    configs: [
      C(2016, 2026, '150', ['E', 'ED', 'UBS', 'DX']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'Fazer 150',
    segmento: 'Moto',
    configs: [
      C(2014, 2026, '150', ['ED', 'SED', 'UBS']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'Fazer 250',
    segmento: 'Moto',
    configs: [
      C(2006, 2021, '250', ['YS250', 'BlueFlex', 'ABS', 'FZ25']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'FZ15',
    segmento: 'Moto',
    configs: [
      C(2023, 2026, '150', ['ABS', 'Connected']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'FZ25',
    segmento: 'Moto',
    configs: [
      C(2018, 2026, '250', ['ABS', 'Connected']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'XTZ 150 Crosser',
    segmento: 'Moto',
    aliases: ['Crosser 150'],
    configs: [
      C(2015, 2026, '150', ['E', 'ED', 'S', 'Z', 'ABS']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'XTZ 250 Lander',
    segmento: 'Moto',
    aliases: ['Lander 250'],
    configs: [
      C(2007, 2026, '250', ['STD', 'BlueFlex', 'ABS', 'Connected']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'Neo 125',
    segmento: 'Moto',
    configs: [
      C(2017, 2025, '125', ['UBS']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'NMax 160',
    segmento: 'Moto',
    configs: [
      C(2017, 2026, '160', ['ABS', 'Connected']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'MT-03',
    segmento: 'Moto',
    aliases: ['MT03'],
    configs: [
      C(2017, 2026, '321', ['ABS']),
    ],
  },
  {
    marca: 'Yamaha',
    modelo: 'R3',
    segmento: 'Moto',
    configs: [
      C(2016, 2026, '321', ['STD', 'ABS']),
    ],
  },

  // Suzuki Motos
  {
    marca: 'Suzuki',
    modelo: 'Intruder 125',
    segmento: 'Moto',
    configs: [
      C(2002, 2016, '125', ['ED', 'Cargo']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'Yes 125',
    segmento: 'Moto',
    configs: [
      C(2005, 2016, '125', ['EN125', 'SE', 'Cargo']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'Burgman 125',
    segmento: 'Moto',
    configs: [
      C(2006, 2019, '125', ['AN125', 'i']),
    ],
  },
  {
    marca: 'Suzuki',
    modelo: 'V-Strom 650',
    segmento: 'Moto',
    configs: [
      C(2009, 2026, '650', ['ABS', 'XT']),
    ],
  },

  // Haojue Motos
  {
    marca: 'Haojue',
    modelo: 'DK 150',
    segmento: 'Moto',
    configs: [
      C(2018, 2025, '150', ['CBS', 'FI']),
    ],
  },
  {
    marca: 'Haojue',
    modelo: 'DK 160',
    segmento: 'Moto',
    configs: [
      C(2023, 2026, '160', ['FI']),
    ],
  },
  {
    marca: 'Haojue',
    modelo: 'Chopper Road 150',
    segmento: 'Moto',
    configs: [
      C(2018, 2026, '150', ['CBS']),
    ],
  },
  {
    marca: 'Haojue',
    modelo: 'Master Ride 150',
    segmento: 'Moto',
    configs: [
      C(2022, 2026, '150', ['FI']),
    ],
  },

  // =========================================================================
  // LINHA PESADA / CAMINHÕES
  // =========================================================================
  {
    marca: 'Mercedes-Benz',
    modelo: 'Accelo',
    segmento: 'Pesado',
    configs: [
      C(2003, 2011, 'OM 904 LA', ['715C', '915C', 'Euro 3']),
      C(2012, 2022, 'OM 924 LA', ['815', '1016', '1316', 'Euro 5']),
      C(2023, 2026, 'OM 924 LA', ['817', '1017', '1317', 'Euro 6']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'Atego',
    segmento: 'Pesado',
    configs: [
      C(2005, 2011, 'OM 904/906 LA', ['1315', '1418', '1518', '1718', '2425', 'Euro 3']),
      C(2012, 2022, 'OM 924/926 LA', ['1419', '1719', '1726', '2426', '2430', 'Euro 5']),
      C(2023, 2026, 'OM 924/926 LA', ['1419', '1719', '1726', '2429', '2730', 'Euro 6']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'Axor',
    segmento: 'Pesado',
    configs: [
      C(2005, 2011, 'OM 457 LA', ['1933', '2035', '2040', '2540', '2544', '2644', 'Euro 3']),
      C(2012, 2023, 'OM 457 LA', ['1933', '2036', '2544', '2644', '3344', 'Euro 5']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: 'Actros',
    segmento: 'Pesado',
    configs: [
      C(2010, 2022, 'OM 460 LA', ['2546', '2646', '2651', '2653', 'Euro 5']),
      C(2023, 2026, 'OM 460/471 LA', ['2045', '2548', '2553', '2651', '2653', 'Euro 6']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: '1113',
    segmento: 'Pesado',
    configs: [
      C(1970, 1988, 'OM 352', ['L', 'LA', 'LK', 'LS']),
    ],
  },
  {
    marca: 'Mercedes-Benz',
    modelo: '1620',
    segmento: 'Pesado',
    configs: [
      C(1996, 2005, 'OM 366 LA', ['L', 'LK']),
      C(2006, 2011, 'OM 906 LA', ['L', 'Eletrônico']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Delivery',
    segmento: 'Pesado',
    configs: [
      C(2005, 2017, 'MWM / Cummins', ['5-140', '8-150', '9-150', '8-160', '9-160', '10-160']),
      C(2018, 2026, 'Cummins ISF', ['Express', '6-160', '9-170', '11-180', '13-180']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Constellation',
    segmento: 'Pesado',
    configs: [
      C(2006, 2011, 'MWM / Cummins', ['13-180', '15-180', '17-250', '24-250', '19-320', '25-370']),
      C(2012, 2022, 'MAN D08', ['13-190', '17-190', '17-280', '24-280', 'Euro 5']),
      C(2012, 2026, 'Cummins ISL', ['19-330', '25-390', '25-420', '26-280', '31-330']),
      C(2023, 2026, 'MAN D08', ['14-210', '17-210', '18-260', '26-260', 'Euro 6']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Meteor',
    segmento: 'Pesado',
    configs: [
      C(2021, 2026, 'MAN D26', ['28-460', '29-520', '28-480', '29-530']),
    ],
  },
  {
    marca: 'Volkswagen',
    modelo: 'Worker',
    segmento: 'Pesado',
    configs: [
      C(2000, 2019, 'MWM / Cummins', ['8-150', '9-150', '13-180', '15-180', '17-220', '24-220']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'FH 460',
    segmento: 'Pesado',
    configs: [
      C(2012, 2022, 'D13C', ['4x2', '6x2', '6x4', 'Globetrotter', 'Euro 5']),
      C(2023, 2026, 'D13K', ['4x2', '6x2', '6x4', 'Globetrotter', 'Euro 6']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'FH 540',
    segmento: 'Pesado',
    configs: [
      C(2012, 2022, 'D13C', ['6x4', 'Globetrotter', 'Euro 5']),
      C(2023, 2026, 'D13K', ['6x4', 'Globetrotter', 'Euro 6']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'VM 270',
    segmento: 'Pesado',
    configs: [
      C(2012, 2022, 'MWM 7B', ['4x2', '6x2', '6x4', 'Euro 5']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'VM 290',
    segmento: 'Pesado',
    configs: [
      C(2023, 2026, 'D8K', ['4x2', '6x2', '6x4', 'Euro 6']),
    ],
  },
  {
    marca: 'Volvo',
    modelo: 'FMX',
    segmento: 'Pesado',
    configs: [
      C(2011, 2026, 'D13', ['380', '420', '460', '500', '540', '6x4', '8x4']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'P310',
    segmento: 'Pesado',
    configs: [
      C(2012, 2018, 'DC09', ['4x2', '6x2', '8x2', 'Euro 5']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'P320',
    segmento: 'Pesado',
    configs: [
      C(2019, 2026, 'DC09', ['4x2', '6x2', '8x2', 'NTG']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'G420',
    segmento: 'Pesado',
    configs: [
      C(2008, 2011, 'DC12', ['4x2', '6x2', '6x4', 'Highline', 'Euro 3']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'R440',
    segmento: 'Pesado',
    configs: [
      C(2012, 2018, 'DC13', ['4x2', '6x2', '6x4', 'Highline', 'Streamline', 'Euro 5']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'R450',
    segmento: 'Pesado',
    configs: [
      C(2019, 2026, 'DC13', ['4x2', '6x2', '6x4', 'Highline', 'NTG', 'Plus']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'R500',
    segmento: 'Pesado',
    configs: [
      C(2019, 2026, 'DC13', ['6x2', '6x4', 'Highline', 'NTG', 'Super']),
    ],
  },
  {
    marca: 'Scania',
    modelo: 'S500',
    segmento: 'Pesado',
    configs: [
      C(2019, 2026, 'DC13', ['6x2', '6x4', 'Highline', 'NTG']),
    ],
  },
  {
    marca: 'Iveco',
    modelo: 'Daily',
    segmento: 'Pesado',
    configs: [
      C(1998, 2011, '2.8 / 3.0 Diesel', ['35S14', '45S14', '55C16', '70C16']),
      C(2012, 2026, 'F1C 3.0 Diesel', ['30-130', '35-150', '45-170', '55-170', '70-170', 'Hi-Matic']),
    ],
  },
  {
    marca: 'Iveco',
    modelo: 'Tector',
    segmento: 'Pesado',
    configs: [
      C(2009, 2022, 'FPT NEF', ['170E22', '170E28', '240E28', '260E28', '9-190', '11-190']),
      C(2023, 2026, 'FPT N67', ['17-280', '24-280', '27-320', 'Euro 6']),
    ],
  },
  {
    marca: 'Iveco',
    modelo: 'Stralis',
    segmento: 'Pesado',
    configs: [
      C(2004, 2019, 'Cursor 13', ['380', '410', '420', '440', '460', '480', 'NR']),
    ],
  },
  {
    marca: 'Iveco',
    modelo: 'Hi-Way',
    segmento: 'Pesado',
    configs: [
      C(2013, 2022, 'Cursor 13', ['440', '480', '560']),
    ],
  },
  {
    marca: 'Iveco',
    modelo: 'S-Way',
    segmento: 'Pesado',
    configs: [
      C(2023, 2026, 'Cursor 13', ['480', '540', 'Euro 6']),
    ],
  },
  {
    marca: 'DAF',
    modelo: 'XF',
    segmento: 'Pesado',
    configs: [
      C(2014, 2026, 'PACCAR MX-13', ['460', '480', '510', '530', 'FT', 'FTS', 'FTT']),
    ],
  },
  {
    marca: 'DAF',
    modelo: 'CF',
    segmento: 'Pesado',
    configs: [
      C(2016, 2026, 'PACCAR MX-11', ['310', '410', '450', 'FT', 'FTS']),
    ],
  },

  // =========================================================================
  // AGRÍCOLA / TRATORES & COLHEITADEIRAS
  // =========================================================================
  {
    marca: 'John Deere',
    modelo: '5075E',
    segmento: 'Agrícola',
    configs: [
      C(2010, 2026, 'PowerTech 2.9', ['Plataformado', 'Cabinado', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '5078E',
    segmento: 'Agrícola',
    configs: [
      C(2010, 2022, 'PowerTech 4.5', ['Plataformado', 'Cabinado', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '5090E',
    segmento: 'Agrícola',
    configs: [
      C(2012, 2026, 'PowerTech 4.5', ['Plataformado', 'Cabinado', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '6110J',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2026, 'PowerTech 4.5', ['Cabinado', 'PowrQuad', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '6125J',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2026, 'PowerTech 4.5', ['Cabinado', 'PowrQuad', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '6150J',
    segmento: 'Agrícola',
    configs: [
      C(2012, 2026, 'PowerTech 6.8', ['Cabinado', 'PowrQuad', 'AutoQuad']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: '7200J',
    segmento: 'Agrícola',
    configs: [
      C(2012, 2026, 'PowerTech 6.8', ['Cabinado', 'AutoQuad', '4x4']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: 'S660',
    segmento: 'Agrícola',
    configs: [
      C(2012, 2018, 'PowerTech 9.0', ['Colheitadeira', 'ProDrive']),
    ],
  },
  {
    marca: 'John Deere',
    modelo: 'S770',
    segmento: 'Agrícola',
    configs: [
      C(2019, 2026, 'PowerTech 9.0', ['Colheitadeira', 'ProDrive']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 275',
    segmento: 'Agrícola',
    configs: [
      C(1980, 2008, 'Perkins 4.236 / 4.248', ['4x2', '4x4', 'Advanced']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 290',
    segmento: 'Agrícola',
    configs: [
      C(1980, 2008, 'Perkins 4.248 / 1004', ['4x2', '4x4', 'Advanced']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 4275',
    segmento: 'Agrícola',
    configs: [
      C(2008, 2022, 'Perkins 1104', ['4x2', '4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 4292',
    segmento: 'Agrícola',
    configs: [
      C(2008, 2022, 'Perkins 1104', ['4x4', 'Plataformado', 'Cabinado', 'Compacto']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 4707',
    segmento: 'Agrícola',
    configs: [
      C(2018, 2026, 'AGCO Power 3.3', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 6713',
    segmento: 'Agrícola',
    configs: [
      C(2016, 2026, 'AGCO Power 4.4', ['4x4', 'Cabinado', 'Dyna-4']),
    ],
  },
  {
    marca: 'Massey Ferguson',
    modelo: 'MF 7215',
    segmento: 'Agrícola',
    configs: [
      C(2016, 2026, 'AGCO Power 6.6', ['4x4', 'Cabinado', 'Dyna-4']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'TL75',
    segmento: 'Agrícola',
    configs: [
      C(1999, 2018, 'MWM / FPT 3.9', ['4x2', '4x4', 'Exitus', 'Plataformado']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'TL85',
    segmento: 'Agrícola',
    configs: [
      C(1999, 2018, 'MWM / FPT 3.9', ['4x2', '4x4', 'Exitus', 'Cabinado']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'TL5.80',
    segmento: 'Agrícola',
    configs: [
      C(2019, 2026, 'FPT S8000', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'TM7020',
    segmento: 'Agrícola',
    configs: [
      C(2009, 2018, 'FPT NEF 6.7', ['4x4', 'Cabinado']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'T6.130',
    segmento: 'Agrícola',
    configs: [
      C(2014, 2026, 'FPT NEF 4.5', ['4x4', 'Cabinado']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'T7.205',
    segmento: 'Agrícola',
    configs: [
      C(2014, 2026, 'FPT NEF 6.7', ['4x4', 'Cabinado', 'Power Command']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'TC5070',
    segmento: 'Agrícola',
    configs: [
      C(2008, 2017, 'FPT NEF 6.7', ['Colheitadeira']),
    ],
  },
  {
    marca: 'New Holland',
    modelo: 'CR5.85',
    segmento: 'Agrícola',
    configs: [
      C(2016, 2026, 'FPT Cursor 9', ['Colheitadeira']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'BM110',
    segmento: 'Agrícola',
    configs: [
      C(2002, 2020, 'AGCO Power 4.4', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'BM125i',
    segmento: 'Agrícola',
    configs: [
      C(2006, 2020, 'AGCO Power 4.4', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'BH180',
    segmento: 'Agrícola',
    configs: [
      C(2003, 2017, 'AGCO Power 6.6', ['4x4', 'Cabinado', 'HiTech']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'BH194',
    segmento: 'Agrícola',
    configs: [
      C(2017, 2026, 'AGCO Power 6.6', ['4x4', 'Cabinado', 'HiTech']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'A950',
    segmento: 'Agrícola',
    configs: [
      C(2008, 2017, 'AGCO Power 4.4', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'A990',
    segmento: 'Agrícola',
    configs: [
      C(2010, 2017, 'AGCO Power 4.4', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Valtra',
    modelo: 'BT210',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2022, 'AGCO Power 6.6', ['4x4', 'Cabinado', 'HiSix']),
    ],
  },
  {
    marca: 'Case IH',
    modelo: 'Farmall 80',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2026, 'FPT S8000', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Case IH',
    modelo: 'Farmall 95',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2026, 'FPT S8000', ['4x4', 'Plataformado', 'Cabinado']),
    ],
  },
  {
    marca: 'Case IH',
    modelo: 'Puma 185',
    segmento: 'Agrícola',
    configs: [
      C(2011, 2026, 'FPT NEF 6.7', ['4x4', 'Cabinado', 'SPS']),
    ],
  },
  {
    marca: 'Case IH',
    modelo: 'Magnum 340',
    segmento: 'Agrícola',
    configs: [
      C(2012, 2026, 'FPT Cursor 9', ['4x4', 'Cabinado', 'AFS Connect']),
    ],
  },
  {
    marca: 'Case IH',
    modelo: 'Axial-Flow 5130',
    segmento: 'Agrícola',
    configs: [
      C(2014, 2026, 'FPT NEF 6.7', ['Colheitadeira', 'Extreme']),
    ],
  },
];
