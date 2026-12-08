import { Hct, SchemeExpressive, argbFromHex, hexFromArgb } from '@material/material-color-utilities';

/** M3 Expressive のカラーロール（2025 spec）を CSS 変数として注入する */
const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'background', 'onBackground', 'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant',
  'surfaceDim', 'surfaceBright', 'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest', 'outline', 'outlineVariant',
  'inverseSurface', 'inverseOnSurface', 'inversePrimary', 'scrim', 'shadow',
  'primaryFixed', 'primaryFixedDim', 'tertiaryFixed', 'secondaryFixed',
] as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

function css(seed: string, dark: boolean): string {
  const scheme = new SchemeExpressive(Hct.fromInt(argbFromHex(seed)), dark, 0, '2025');
  return ROLES.map((r) => `--md-sys-color-${kebab(r)}:${hexFromArgb((scheme as any)[r])};`).join('');
}

export const SEED = '#e5b800'; // レモンイエロー

export function applyTheme(seed = SEED) {
  let el = document.getElementById('m3-theme') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'm3-theme';
    document.head.appendChild(el);
  }
  el.textContent = `:root{${css(seed, false)}}@media (prefers-color-scheme: dark){:root{${css(seed, true)}}}`;
}
