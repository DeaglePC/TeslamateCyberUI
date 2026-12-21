// TeslaMate stores the vehicle_config name verbatim. Older installations and
// imports may give the factory paint code. Colors here are sRGB approximations
// calibrated for the studio lighting, not refinishing specifications.
function finish(
  zh: string,
  en: string,
  swatch: string,
  base: string,
  metal: number,
  roughness: number,
  ...aliases: string[]
) {
  return { zh, en, swatch, base, metal, roughness, aliases };
}

export const paints = {
  red: finish(
    '烈焰红',
    'Ultra Red',
    '#ad303b',
    '#9c0410',
    0.78,
    0.221,
    'PR01',
    'UltraRedMultiCoat',
    'FlameRed'
  ),
  classicRed: finish(
    '中国红',
    'Red Multi-Coat',
    '#d32c35',
    '#ac0d18',
    0.4,
    0.23,
    'PPMR',
    'Red',
    'BaseRed',
    'SolidRed'
  ),
  cherry: finish(
    '午夜樱桃红',
    'Midnight Cherry Red',
    '#651e2a',
    '#4e0918',
    0.66,
    0.225,
    'PR00',
    'MidnightCherry',
    'DeepCrimsonMultiCoat',
    'CrimsonRed'
  ),
  signature: finish(
    '签名红',
    'Signature Red',
    '#781524',
    '#6d0b1d',
    0.59,
    0.24,
    'PPSR',
    'SignatureRedMultiCoat',
    'SignatureRedMetallic'
  ),
  silver: finish(
    '快银',
    'Quicksilver',
    '#a8abad',
    '#838387',
    0.79,
    0.235,
    'PN00',
    'QuicksilverMetallic',
    'MercurySilverMetallic',
    'MercurySilver'
  ),
  cosmic: finish(
    '星光金',
    'Cosmic Silver',
    '#bfb5a4',
    '#a3937c',
    0.67,
    0.245,
    'PN03',
    'CosmicSilverMetallic',
    'CosmicGold',
    '星光银'
  ),
  metallic: finish('金属银', 'Silver Metallic', '#c5c9ce', '#abb0b5', 0.68, 0.25, 'PMSS', 'Silver'),
  midnight: finish(
    '午夜银',
    'Midnight Silver Metallic',
    '#666976',
    '#474b55',
    0.65,
    0.24,
    'PMNG',
    'PMTG',
    'MidnightSilver',
    'SteelGrey',
    'SteelGray',
    'Grey',
    'Gray',
    'DolphinGrey',
    'DolphinGray',
    '冷光银'
  ),
  graphite: finish(
    '星空灰',
    'Stealth Grey',
    '#535661',
    '#42424a',
    0.65,
    0.25,
    'PN01',
    'StealthGray',
    'StealthGreyMetallic',
    'StealthGrayMetallic',
    '石墨灰'
  ),
  white: finish(
    '珍珠白',
    'Pearl White',
    '#f4f5f6',
    '#e2e8e9',
    0.48,
    0.24,
    'PPSW',
    'PearlWhiteMultiCoat',
    'PearlWhiteMultilayer',
    'White',
    '冷光白'
  ),
  pearlPro: finish(
    '珍珠白 Pro',
    'Pearl White Pro',
    '#f9f7f4',
    '#faf4ee',
    0.34,
    0.225,
    'PM00',
    'PearlWhiteProMultiCoat'
  ),
  solidWhite: finish(
    '纯白色',
    'Solid White',
    '#f6f9fc',
    '#f4f8ff',
    0.12,
    0.26,
    'PBCW',
    'BaseWhite',
    'UltraWhite',
    '白色'
  ),
  blue: finish(
    '深海蓝',
    'Deep Blue',
    '#225584',
    '#102b58',
    0.66,
    0.23,
    'PPSB',
    'DeepBlueMetallic',
    'Blue',
    'OceanBlue',
    'OceanBlueMetallic'
  ),
  metallicBlue: finish('金属蓝', 'Blue Metallic', '#234574', '#102443', 0.6, 0.23, 'PMMB'),
  glacier: finish(
    '冰河蓝',
    'Glacier Blue',
    '#809aad',
    '#546f85',
    0.64,
    0.236,
    'PB01',
    'GlacierBlueMetallic',
    '冰川蓝'
  ),
  frost: finish(
    '冰霜蓝',
    'Frost Blue',
    '#a9c0c9',
    '#819cac',
    0.63,
    0.25,
    'PB00',
    'FrostBlueMetallic',
    'IceBlue'
  ),
  marine: finish(
    '海洋蓝',
    'Marine Blue',
    '#2355a5',
    '#113881',
    0.55,
    0.223,
    'PB02',
    'MarineBlueMetallic',
    '海沫蓝'
  ),
  coastal: finish('海岸蓝', 'Coastal Blue', '#6389a7', '#345e80', 0.63, 0.25, 'PB03', 'CoastalBlueMetallic'),
  black: finish(
    '纯黑色',
    'Solid Black',
    '#131416',
    '#15161a',
    0.4,
    0.235,
    'PBSB',
    'BaseBlack',
    'Black',
    '纯黑',
    '黑色'
  ),
  diamond: finish(
    '星钻黑',
    'Diamond Black',
    '#26282c',
    '#14161b',
    0.72,
    0.225,
    'PX02',
    'BlackDiamond',
    'DiamondBlackMetallic',
    'BlackDiamondMetallic',
    '钻石黑',
    '曜石黑'
  ),
  obsidian: finish(
    '黑曜石金属漆',
    'Obsidian Black',
    '#23242a',
    '#16181e',
    0.6,
    0.26,
    'PMBL',
    'ObsidianBlackMetallic'
  ),
  green: finish(
    '深绿金属漆',
    'Green Metallic',
    '#234f44',
    '#0a342b',
    0.55,
    0.24,
    'PMSG',
    'Green',
    'RacingGreen',
    'RacingGreenMetallic',
    'DarkGreen'
  ),
  brown: finish(
    '棕色金属漆',
    'Brown Metallic',
    '#61483c',
    '#452d22',
    0.57,
    0.245,
    'PMAB',
    'Brown',
    'SierraBrown'
  ),
  titanium: finish(
    '钛金色',
    'Titanium Metallic',
    '#968979',
    '#786b5e',
    0.66,
    0.245,
    'PPTI',
    'Titanium',
    'TitaniumSilver'
  ),
  garnet: finish('石榴红', 'Garnet Red', '#842235', '#680d21', 0.62, 0.22, 'PR02', 'GarnetRedMultiCoat'),
  lunar: finish(
    '月光银',
    'Lunar Silver',
    '#c1c4c5',
    '#999e9d',
    0.74,
    0.21,
    'PN02',
    'LunarSilverMetallic',
    '月白银'
  ),
  steel: finish(
    '不锈钢',
    'Stainless Steel',
    '#adafac',
    '#919493',
    0.88,
    0.37,
    'Unpainted',
    'RawSteel',
    'Stainless',
    'BareMetal',
    'Steel',
    'PS00'
  ),
  neutral: finish('未识别车漆', 'Unknown paint', '#8c9399', '#6e757b', 0.5, 0.26),
};
export type Paint = keyof typeof paints;
export function paintName(id: Paint, language: string): string {
  return language === 'zh' || language === 'zh-TW' ? paints[id].zh : paints[id].en;
}
const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s._$-]+/g, '');
const options = new Map<string, Paint>();
for (const key of Object.keys(paints) as Paint[]) {
  const { zh, en, aliases } = paints[key];
  for (const name of [zh, en, ...aliases]) options.set(normalize(name), key);
}

export function manufacturerPaint(color?: string, stainless = false): Paint {
  const value = normalize(color || '');
  if (stainless && (!value || ['none', 'default', 'unknown', 'noexteriorcolor'].includes(value)))
    return 'steel';
  return options.get(value) ?? 'neutral';
}

// Each local WebP strip holds up to seven fully rendered finishes. The fallback
// and small thumbnails use the same camera, materials and colors as the mesh.
export const posterGroups: Paint[][] = [
  ['red', 'silver', 'graphite', 'white', 'blue', 'black', 'steel'],
  ['classicRed', 'midnight', 'metallic', 'diamond', 'glacier', 'cosmic', 'neutral'],
  ['signature', 'cherry', 'pearlPro', 'solidWhite', 'metallicBlue', 'marine', 'frost'],
  ['coastal', 'obsidian', 'green', 'brown', 'titanium', 'garnet', 'lunar'],
];
export function posterFrame(paint: Paint) {
  const group = posterGroups.findIndex((rows) => rows.includes(paint));
  return { group, row: posterGroups[group].indexOf(paint), count: posterGroups[group].length };
}
