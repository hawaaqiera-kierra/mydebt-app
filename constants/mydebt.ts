/**
 * MyDebt design tokens.
 * Keep colours, fonts and corner radii here so every screen stays consistent.
 */
export const colors = {
  ink: '#304E21',
  inkSoft: '#5B6A4D',
  paper: '#FFFFFF',
  paperDim: '#F3F4EE',
  line: '#E5E7DC',
  forest: '#304E21',
  forestLight: '#456A31',
  forestPale: '#EEF4D9',
  lime: '#D4E451',
  limeDeep: '#C6D843',
  lavender: '#E2C2E6',
  lavenderPale: '#F2E6F4',
  amber: '#E8A33D',
  amberPale: '#FBEDD6',
  amberText: '#8A5A17',
  rust: '#C92F25',
  rustPale: '#F7DED9',
  sage: '#8A9680',
  muted: '#B8C0B2',
  white: '#FFFFFF',
};

export const fonts = {
  serifRegular: 'Fraunces_400Regular',
  serifSemiBold: 'Fraunces_600SemiBold',
  serifBold: 'Fraunces_700Bold',
  sansRegular: 'Manrope_400Regular',
  sansMedium: 'Manrope_500Medium',
  sansSemiBold: 'Manrope_600SemiBold',
  sansBold: 'Manrope_700Bold',
  sansExtraBold: 'Manrope_800ExtraBold',
};

export const radius = { base: 24, card: 24, button: 24 };

export type Tone = 'forest' | 'amber' | 'rust';

export const toneColors: Record<Tone, { bg: string; fg: string }> = {
  forest: { bg: colors.forestPale, fg: colors.forest },
  amber: { bg: colors.amberPale, fg: colors.amberText },
  rust: { bg: colors.rustPale, fg: colors.rust },
};

export type DtiLevel = 'Healthy' | 'Caution' | 'High Risk';

/**
 * Converts a DTI percentage into the three user-facing bands.
 * Boundaries: <= 35 Healthy, 36-49 Caution, >= 50 High Risk.
 */
export function dtiLevelFromValue(value: number): DtiLevel {
  if (value >= 50) return 'High Risk';
  if (value > 35) return 'Caution';
  return 'Healthy';
}

export function dtiTone(level: string): Tone {
  if (level === 'High Risk') return 'rust';
  if (level === 'Caution') return 'amber';
  return 'forest';
}

export function dtiColor(level: string): string {
  return toneColors[dtiTone(level)].fg;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  MYR: 'RM',
  USD: '$',
  SGD: 'S$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  IDR: 'Rp',
  THB: '฿',
  AUD: 'A$',
  CNY: '¥',
};

let activeCurrency = 'MYR';

// Called whenever the logged-in user's currency preference is known/changed.
export function setActiveCurrency(currency: string) {
  activeCurrency = CURRENCY_SYMBOLS[currency] ? currency : 'MYR';
}

/**
 * Formats money in the active currency with two decimal places by default,
 * e.g. "RM 1,234.00" or "RM 1,234.50".
 * Intentionally avoids `Intl` so every device renders the same string.
 */
export function formatRM(value: number, decimals = 2) {
  const [whole, dec] = value.toFixed(decimals).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const symbol = CURRENCY_SYMBOLS[activeCurrency] ?? activeCurrency;
  return `${symbol} ${withCommas}${dec ? '.' + dec : ''}`;
}
