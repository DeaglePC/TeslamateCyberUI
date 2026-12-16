import type { Car } from '@/types';
import catalog from './catalog.json' with { type: 'json' };
import posters from './posters.json' with { type: 'json' };
import { manufacturerPaint, type Paint } from './paint';

export { catalog, posters };
export type Body = keyof typeof catalog;

// The revision also separates upgraded PWAs from unversioned CacheFirst URLs.
export function vehicleAsset(body: Body, group?: number) {
  if (group != null) return `/vehicle/${body}-${group}.webp?v=${posters[body].revision}`;
  const entry = catalog[body];
  const revision = 'revision' in entry ? `?v=${entry.revision}` : '';
  return `/vehicle/${body}.glb${revision}`;
}
type VehicleSpec = Partial<
  Pick<Car, 'model' | 'vin' | 'wheelType' | 'marketingName' | 'trimBadging' | 'exteriorColor'>
>;
const token = (s?: string) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[\s_.()/-]/g, '')
    .replace(/^(tesla|特斯拉)/, '');

// Only inspect the VIN locally. Tesla uses position 4 for the vehicle line and
// position 10 for the year. Shanghai's six-seat Y has restraint code B.
function decodeVIN(vin?: string) {
  const value = vin?.trim().toUpperCase();
  if (!value || !/^(5YJ|7SA|7G2|LRW|XP7)[A-HJ-NPR-Z0-9]{14}$/.test(value)) return;
  const code = 'ABCDEFGHJKLMNPRSTVWXY123456789'.indexOf(value[9]);
  return {
    line: value[3].toLowerCase(),
    year: code === -1 ? 0 : 2010 + code,
    sixSeatY: value.startsWith('LRWY') && value[5] === 'B' && code >= 15,
  };
}

function family(raw: string) {
  const id = raw.replace(/^(?:20\d\d|new|焕新款?|全新)/, '');
  if (/^(cybertruck|cyberbeast|ct$|c$|truck$|赛博越野旅行车|赛博皮卡)/.test(id)) return 'cybertruck';
  if (/^(semi|t$)/.test(id)) return 'semi';
  if (/^(roadster|r$)/.test(id)) return 'roadster';
  if (id === 'lychee') return 's';
  if (id === 'tamarind') return 'x';
  if (id === 'highland') return '3';
  if (id === 'juniper') return 'y';
  const short = id.replace(/^(?:model|m)(?=[3syx])/, '');
  return short.match(
    /^([3syx])(?:$|\d|p\d|lr|longrange|rwd|awd|sr|plaid|performance|standard|raven|refresh|plus|highland|juniper|legacy|classic|pre|l$|lwb|l6|lawd|l20|llongrange|l六座|焕新|老款|长续航|后轮驱动|高性能)/
  )?.[1];
}

// TeslaMate collapses generations into S, 3, X, Y and Cybertruck. Explicit
// names take precedence. A car's user-assigned nickname is never a model hint.
export function vehicleBody(car: VehicleSpec): Body | undefined {
  const vin = decodeVIN(car.vin);
  const model = token(car.model);
  const marketing = token(car.marketingName);
  const wheel = token(car.wheelType);
  const hint = [model, marketing, token(car.trimBadging)].join(' ');
  const line = family(model) ?? family(marketing) ?? family(vin?.line || '');
  const year = vin?.line === line ? vin?.year : undefined;
  switch (line) {
    case 's':
      return 'models';
    case 'x':
      return 'modelx';
    case 'cybertruck':
    case 'semi':
    case 'roadster':
      return line;
    case '3':
      if (/legacy|classic|prehighland|老款/.test(hint)) return 'model3';
      if (/highland|焕新|refresh|newmodel3/.test(hint)) return 'highland';
      if (year && year >= 2024) return 'highland';
      if (year && year < 2023) return 'model3';
      if (/^(glider18|photon18|nova1[89]|helix19|warp20)/.test(wheel)) return 'highland';
      if (year === 2023 || /^(pinwheel18|aero18|stiletto19|uberturbine20)/.test(wheel)) return 'model3';
      return 'highland';
    case 'y': {
      // "Y Long Range" must never become "Y L".
      const color = manufacturerPaint(car.exteriorColor);
      if (
        /(?:^| )(?:(?:model|m)?yl(?:awd|6|20\d\d|longrange|六座)?|lwb|6seat|六座|加长版)(?: |$)/.test(hint) ||
        vin?.sixSeatY ||
        wheel.startsWith('machina19') ||
        color === 'cosmic'
      )
        return 'modelyl';
      if (/legacy|classic|prejuniper|老款/.test(hint)) return 'modely';
      if (/juniper|焕新|refresh|newmodely/.test(hint)) return 'juniper';
      if (year && year < 2025) return 'modely';
      if (year && year >= 2026) return 'juniper';
      if (/^(crossflow19|helix20|aperture18|arachnid21|photon18)/.test(wheel)) return 'juniper';
      if (['glacier', 'marine', 'coastal', 'frost', 'diamond'].includes(color)) return 'juniper';
      if (/^(gemini19|induction20|uberturbine21)/.test(wheel)) return 'modely';
      return year === 2025 ? 'juniper' : 'modely';
    }
  }
}

// Keep each of the six finish families in a consistent position while
// including the exact factory option, even for discontinued paint codes.
const shades: Paint[][] = [
  ['red', 'classicRed', 'garnet', 'cherry', 'signature'],
  ['silver', 'lunar', 'metallic', 'steel', 'titanium', 'cosmic'],
  ['graphite', 'midnight', 'green', 'brown', 'neutral'],
  ['white', 'solidWhite', 'pearlPro'],
  ['blue', 'metallicBlue', 'marine', 'coastal', 'frost', 'glacier'],
  ['black', 'diamond', 'obsidian'],
];

const palettes: Partial<Record<Body, Paint[]>> = {
  juniper: ['red', 'silver', 'graphite', 'white', 'glacier', 'diamond'],
  modelyl: ['red', 'cosmic', 'graphite', 'white', 'glacier', 'diamond'],
  model3: ['classicRed', 'metallic', 'midnight', 'white', 'blue', 'black'],
  modely: ['classicRed', 'silver', 'midnight', 'white', 'blue', 'black'],
  models: ['red', 'lunar', 'graphite', 'white', 'blue', 'black'],
  modelx: ['red', 'lunar', 'graphite', 'white', 'blue', 'black'],
  cybertruck: ['red', 'steel', 'graphite', 'white', 'blue', 'black'],
};

export function previewPaints(body: Body, factory: Paint): Paint[] {
  return shades.map((group, i) => (group.includes(factory) ? factory : (palettes[body]?.[i] ?? group[0])));
}

export function factoryPaint(car: VehicleSpec): Paint {
  return manufacturerPaint(car.exteriorColor, vehicleBody(car) === 'cybertruck');
}
