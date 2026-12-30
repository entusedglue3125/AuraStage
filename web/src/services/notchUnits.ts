export type UnitCategoryId =
  | 'length'
  | 'weight'
  | 'temperature'
  | 'volume'
  | 'speed'
  | 'area'
  | 'data'
  | 'time'
  | 'angle';

export interface UnitDef {
  id: string;
  label: string;
  factor?: number; // multiplier to base unit
}

export interface UnitCategory {
  id: UnitCategoryId;
  label: string;
  units: UnitDef[];
  defaultPair: [string, string];
}

export const UNIT_CATEGORIES: UnitCategory[] = [
  {
    id: 'length',
    label: 'Length',
    defaultPair: ['km', 'mi'],
    units: [
      { id: 'mm', label: 'mm', factor: 0.001 },
      { id: 'cm', label: 'cm', factor: 0.01 },
      { id: 'm', label: 'm', factor: 1 },
      { id: 'km', label: 'km', factor: 1000 },
      { id: 'in', label: 'in', factor: 0.0254 },
      { id: 'ft', label: 'ft', factor: 0.3048 },
      { id: 'yd', label: 'yd', factor: 0.9144 },
      { id: 'mi', label: 'mi', factor: 1609.344 },
    ],
  },
  {
    id: 'weight',
    label: 'Weight',
    defaultPair: ['kg', 'lb'],
    units: [
      { id: 'mg', label: 'mg', factor: 0.000001 },
      { id: 'g', label: 'g', factor: 0.001 },
      { id: 'kg', label: 'kg', factor: 1 },
      { id: 'oz', label: 'oz', factor: 0.028349523125 },
      { id: 'lb', label: 'lb', factor: 0.45359237 },
      { id: 't', label: 't', factor: 1000 },
    ],
  },
  {
    id: 'temperature',
    label: 'Temp',
    defaultPair: ['c', 'f'],
    units: [
      { id: 'c', label: '°C' },
      { id: 'f', label: '°F' },
      { id: 'k', label: 'K' },
    ],
  },
  {
    id: 'volume',
    label: 'Volume',
    defaultPair: ['l', 'gal'],
    units: [
      { id: 'ml', label: 'ml', factor: 0.001 },
      { id: 'l', label: 'L', factor: 1 },
      { id: 'tsp', label: 'tsp', factor: 0.00492892 },
      { id: 'tbsp', label: 'tbsp', factor: 0.0147868 },
      { id: 'cup', label: 'cup', factor: 0.236588 },
      { id: 'floz', label: 'fl oz', factor: 0.0295735 },
      { id: 'gal', label: 'gal', factor: 3.78541 },
    ],
  },
  {
    id: 'speed',
    label: 'Speed',
    defaultPair: ['kmh', 'mph'],
    units: [
      { id: 'ms', label: 'm/s', factor: 1 },
      { id: 'kmh', label: 'km/h', factor: 1 / 3.6 },
      { id: 'mph', label: 'mph', factor: 0.44704 },
      { id: 'kn', label: 'kn', factor: 0.514444 },
    ],
  },
  {
    id: 'area',
    label: 'Area',
    defaultPair: ['m2', 'ft2'],
    units: [
      { id: 'cm2', label: 'cm²', factor: 0.0001 },
      { id: 'm2', label: 'm²', factor: 1 },
      { id: 'km2', label: 'km²', factor: 1_000_000 },
      { id: 'ft2', label: 'ft²', factor: 0.09290304 },
      { id: 'acre', label: 'acre', factor: 4046.8564224 },
      { id: 'ha', label: 'ha', factor: 10000 },
    ],
  },
  {
    id: 'data',
    label: 'Data',
    defaultPair: ['gb', 'gib'],
    units: [
      { id: 'b', label: 'B', factor: 1 },
      { id: 'kb', label: 'KB', factor: 1000 },
      { id: 'mb', label: 'MB', factor: 1_000_000 },
      { id: 'gb', label: 'GB', factor: 1_000_000_000 },
      { id: 'tb', label: 'TB', factor: 1_000_000_000_000 },
      { id: 'kib', label: 'KiB', factor: 1024 },
      { id: 'mib', label: 'MiB', factor: 1024 ** 2 },
      { id: 'gib', label: 'GiB', factor: 1024 ** 3 },
    ],
  },
  {
    id: 'time',
    label: 'Time',
    defaultPair: ['h', 'min'],
    units: [
      { id: 'ms', label: 'ms', factor: 0.001 },
      { id: 's', label: 's', factor: 1 },
      { id: 'min', label: 'min', factor: 60 },
      { id: 'h', label: 'h', factor: 3600 },
      { id: 'd', label: 'd', factor: 86400 },
      { id: 'wk', label: 'wk', factor: 604800 },
    ],
  },
  {
    id: 'angle',
    label: 'Angle',
    defaultPair: ['deg', 'rad'],
    units: [
      { id: 'deg', label: 'deg', factor: 1 },
      { id: 'rad', label: 'rad', factor: 180 / Math.PI },
      { id: 'grad', label: 'grad', factor: 0.9 },
    ],
  },
];

export function convertUnitValue(
  categoryId: UnitCategoryId,
  value: number,
  fromUnit: string,
  toUnit: string,
): number | null {
  if (!Number.isFinite(value)) return null;
  if (fromUnit === toUnit) return value;

  if (categoryId === 'temperature') {
    let c = value;
    if (fromUnit === 'f') c = ((value - 32) * 5) / 9;
    else if (fromUnit === 'k') c = value - 273.15;
    if (toUnit === 'c') return c;
    if (toUnit === 'f') return (c * 9) / 5 + 32;
    if (toUnit === 'k') return c + 273.15;
    return null;
  }

  const cat = UNIT_CATEGORIES.find(c => c.id === categoryId);
  const from = cat?.units.find(u => u.id === fromUnit);
  const to = cat?.units.find(u => u.id === toUnit);
  if (!from?.factor || !to?.factor) return null;
  return (value * from.factor) / to.factor;
}

export function formatConvertedNumber(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1e9 || abs < 1e-4) return val.toExponential(4);
  if (abs >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return Number(val.toFixed(6)).toString();
}
