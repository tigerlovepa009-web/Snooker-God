export const APPEARANCE_STORAGE_KEY = 'snooker_appearance_v1';

export type ClothThemeId = 'tournament-green' | 'royal-blue' | 'wine-red';
export type CueStyleId =
  | 'classic-ash'
  | 'obsidian-maple'
  | 'golden-rosewood'
  | 'emerald-master';

export interface ClothThemeSpec {
  id: ClothThemeId;
  label: string;
  swatchHex: string;
  bedBaseRgb: readonly [number, number, number];
  bedGlowRgb: readonly [number, number, number];
  cushionRgb: readonly [number, number, number];
}

export interface CueStyleSpec {
  id: CueStyleId;
  label: string;
  swatchHex: string;
  accentHex: string;
  tipHex: number;
  ferruleHex: number;
  shaftBaseRgb: readonly [number, number, number];
  shaftGrainRgb: readonly [number, number, number];
  buttBaseRgb: readonly [number, number, number];
  buttSpliceRgb: readonly [number, number, number];
  buttRingHex: string;
  buttTrimMaterial: 'brass' | 'chrome';
}

export interface TableAppearanceConfig {
  clothTheme: ClothThemeId;
  cueStyle: CueStyleId;
}

export const CLOTH_THEMES: readonly ClothThemeSpec[] = [
  {
    id: 'tournament-green',
    label: 'เขียวทัวร์นาเมนต์',
    swatchHex: '#137a2b',
    bedBaseRgb: [10, 96, 14],
    bedGlowRgb: [8, 42, 8],
    cushionRgb: [10, 90, 15],
  },
  {
    id: 'royal-blue',
    label: 'น้ำเงินรอยัล',
    swatchHex: '#1d5bb8',
    bedBaseRgb: [14, 58, 128],
    bedGlowRgb: [14, 38, 48],
    cushionRgb: [12, 48, 110],
  },
  {
    id: 'wine-red',
    label: 'แดงไวน์เบอร์กันดี',
    swatchHex: '#8b1d2c',
    bedBaseRgb: [110, 16, 28],
    bedGlowRgb: [36, 12, 16],
    cushionRgb: [92, 13, 24],
  },
] as const;

export const CUE_STYLES: readonly CueStyleSpec[] = [
  {
    id: 'classic-ash',
    label: 'ไม้แอชคลาสสิก',
    swatchHex: '#d8be92',
    accentHex: '#4f1b0d',
    tipHex: 0x2b6b9e,
    ferruleHex: 0xc8a24b,
    shaftBaseRgb: [230, 209, 174],
    shaftGrainRgb: [194, 166, 126],
    buttBaseRgb: [46, 17, 9],
    buttSpliceRgb: [108, 32, 18],
    buttRingHex: '#d4a84f',
    buttTrimMaterial: 'brass',
  },
  {
    id: 'obsidian-maple',
    label: 'เมเปิลดำคาร์บอน',
    swatchHex: '#252c38',
    accentHex: '#dc2626',
    tipHex: 0x1e5c8a,
    ferruleHex: 0xd9e2ec,
    shaftBaseRgb: [56, 62, 74],
    shaftGrainRgb: [34, 38, 46],
    buttBaseRgb: [18, 21, 28],
    buttSpliceRgb: [158, 24, 34],
    buttRingHex: '#e2e8f0',
    buttTrimMaterial: 'chrome',
  },
  {
    id: 'golden-rosewood',
    label: 'โรสวูดมังกรทอง',
    swatchHex: '#8c3b18',
    accentHex: '#eab308',
    tipHex: 0x27688a,
    ferruleHex: 0xd9ad4c,
    shaftBaseRgb: [223, 192, 142],
    shaftGrainRgb: [184, 144, 92],
    buttBaseRgb: [77, 24, 10],
    buttSpliceRgb: [204, 152, 52],
    buttRingHex: '#f4c418',
    buttTrimMaterial: 'brass',
  },
  {
    id: 'emerald-master',
    label: 'เอเมอรัลด์มาสเตอร์',
    swatchHex: '#125a3c',
    accentHex: '#e5c158',
    tipHex: 0x257458,
    ferruleHex: 0xc8a24b,
    shaftBaseRgb: [235, 220, 192],
    shaftGrainRgb: [200, 178, 144],
    buttBaseRgb: [13, 60, 41],
    buttSpliceRgb: [62, 34, 18],
    buttRingHex: '#e8c468',
    buttTrimMaterial: 'brass',
  },
] as const;

export function createDefaultTableAppearance(): TableAppearanceConfig {
  return {
    clothTheme: 'tournament-green',
    cueStyle: 'classic-ash',
  };
}

export function normalizeClothThemeId(raw: unknown): ClothThemeId {
  return raw === 'royal-blue' || raw === 'wine-red' || raw === 'tournament-green'
    ? raw
    : 'tournament-green';
}

export function normalizeCueStyleId(raw: unknown): CueStyleId {
  return raw === 'obsidian-maple' ||
    raw === 'golden-rosewood' ||
    raw === 'emerald-master' ||
    raw === 'classic-ash'
    ? raw
    : 'classic-ash';
}

export function normalizeTableAppearance(raw: unknown): TableAppearanceConfig {
  const defaults = createDefaultTableAppearance();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  return {
    clothTheme: normalizeClothThemeId(obj.clothTheme),
    cueStyle: normalizeCueStyleId(obj.cueStyle),
  };
}

export function getClothThemeSpec(id: unknown): ClothThemeSpec {
  const normalized = normalizeClothThemeId(id);
  return CLOTH_THEMES.find((t) => t.id === normalized) ?? CLOTH_THEMES[0];
}

export function getCueStyleSpec(id: unknown): CueStyleSpec {
  const normalized = normalizeCueStyleId(id);
  return CUE_STYLES.find((c) => c.id === normalized) ?? CUE_STYLES[0];
}
