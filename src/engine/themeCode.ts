import type { ThemeSettings } from '../types/animation';
import { clampInt } from './projectState';

const BASE62_ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE62_RADIX = 62n;
const CODE_LENGTH = 27;
const MAX_PAYLOAD_VALUE = 1n << 160n;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

function writeHexRgb(hex: string, out: number[], offset: number): void {
  const normalized = HEX_COLOR_RE.test(hex) ? hex.slice(1) : '000000';
  out[offset] = parseInt(normalized.slice(0, 2), 16);
  out[offset + 1] = parseInt(normalized.slice(2, 4), 16);
  out[offset + 2] = parseInt(normalized.slice(4, 6), 16);
}

function readHexRgb(bytes: number[], offset: number): string {
  const r = bytes[offset].toString(16).padStart(2, '0');
  const g = bytes[offset + 1].toString(16).padStart(2, '0');
  const b = bytes[offset + 2].toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

function computeChecksum(bytes: number[]): number {
  let chk = 0x5a;
  for (let i = 0; i < 19; i++) {
    chk = ((chk * 33) ^ bytes[i]) & 0xff;
  }
  return chk;
}

export function encodeThemeCode(theme: ThemeSettings): string {
  const bytes = new Array<number>(20).fill(0);
  writeHexRgb(theme.bgLight, bytes, 0);
  writeHexRgb(theme.bgDark, bytes, 3);
  writeHexRgb(theme.outlineColor, bytes, 6);
  writeHexRgb(theme.textLight, bytes, 9);
  writeHexRgb(theme.textDark, bytes, 12);
  writeHexRgb(theme.bgDimColor, bytes, 15);

  const dim = clampInt(theme.bgDim, 0, 100, 70);
  bytes[18] = (dim & 0x7f) | (theme.solidBg ? 0x80 : 0);
  bytes[19] = computeChecksum(bytes);

  let value = 0n;
  for (let i = 0; i < 20; i++) {
    value = (value << 8n) | BigInt(bytes[i]);
  }

  let encoded = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    const rem = Number(value % BASE62_RADIX);
    encoded = BASE62_ALPHABET[rem] + encoded;
    value /= BASE62_RADIX;
  }
  return encoded;
}

export function decodeThemeCode(raw: string): ThemeSettings | null {
  const trimmed = raw.trim();
  if (trimmed.length !== CODE_LENGTH) {
    return null;
  }

  let value = 0n;
  for (let i = 0; i < CODE_LENGTH; i++) {
    const idx = BASE62_ALPHABET.indexOf(trimmed[i]);
    if (idx < 0) return null;
    value = value * BASE62_RADIX + BigInt(idx);
  }

  if (value >= MAX_PAYLOAD_VALUE) {
    return null;
  }

  const bytes = new Array<number>(20).fill(0);
  for (let i = 19; i >= 0; i--) {
    bytes[i] = Number(value & 0xffn);
    value >>= 8n;
  }

  if (bytes[19] !== computeChecksum(bytes)) {
    return null;
  }

  const bgDim = bytes[18] & 0x7f;
  if (bgDim > 100) {
    return null;
  }

  return {
    bgLight: readHexRgb(bytes, 0),
    bgDark: readHexRgb(bytes, 3),
    outlineColor: readHexRgb(bytes, 6),
    textLight: readHexRgb(bytes, 9),
    textDark: readHexRgb(bytes, 12),
    bgDimColor: readHexRgb(bytes, 15),
    bgDim,
    solidBg: (bytes[18] & 0x80) !== 0,
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function hexToHsl(hex: string): [number, number, number] {
  const clean = HEX_COLOR_RE.test(hex) ? hex.slice(1) : '000000';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) {
    return [0, 0, l * 100];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return [h * 60, s * 100, l * 100];
}

function lerpHexHsl(fromHex: string, toHex: string, t: number): string {
  const [h1, s1, l1] = hexToHsl(fromHex);
  const [h2, s2, l2] = hexToHsl(toHex);
  const diff = ((h2 - h1 + 540) % 360) - 180;
  const h = (h1 + diff * t + 360) % 360;
  const s = s1 + (s2 - s1) * t;
  const l = l1 + (l2 - l1) * t;
  return hslToHex(h, s, l);
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randInt(min: number, max: number): number {
  return Math.floor(randRange(min, max + 1));
}

function hexLuminance(hex: string): number {
  const clean = HEX_COLOR_RE.test(hex) ? hex.slice(1) : '000000';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function contrastTextForBg(bgHex: string, hueHint: number): string {
  const lum = hexLuminance(bgHex);
  if (lum > 148) {
    return hslToHex(hueHint, randRange(12, 65), randRange(10, 34));
  }
  return hslToHex(hueHint, randRange(18, 92), randRange(66, 94));
}

export function generateRandomTheme(current: ThemeSettings): ThemeSettings {
  const roll = Math.random();
  const h1 = randRange(0, 360);
  const bgDim = randInt(25, 100);

  // 1. Pastel Dream (~32%): lots of soft pastel shades & playful pairings
  if (roll < 0.32) {
    const h2 = (h1 + randRange(25, 165)) % 360;
    const h3 = (h1 + randRange(120, 280)) % 360;
    const hText = (h1 + randRange(40, 310)) % 360;
    const lightButtons = Math.random() < 0.42;
    const outlineColor = lightButtons
      ? hslToHex(h3, randRange(22, 65), randRange(74, 92))
      : hslToHex(h3, randRange(18, 52), randRange(16, 36));
    const textLight = contrastTextForBg(outlineColor, hText);
    const textDark =
      lightButtons && Math.random() < 0.4
        ? hslToHex(h3, randRange(18, 55), randRange(26, 46))
        : hslToHex((h3 + randRange(-25, 25)) % 360, randRange(14, 48), randRange(8, 26));

    return {
      bgLight: hslToHex(h1, randRange(36, 86), randRange(72, 90)),
      bgDark: hslToHex(h2, randRange(30, 78), randRange(54, 78)),
      outlineColor,
      textLight,
      textDark,
      bgDimColor: hslToHex((h1 + randRange(0, 360)) % 360, randRange(18, 62), randRange(24, 78)),
      bgDim,
      solidBg: current.solidBg,
    };
  }

  // 2. Near-White / Snowy Minimal (~16%)
  if (roll < 0.48) {
    const accentHue = randRange(0, 360);
    const lightOutline = Math.random() < 0.65;
    const outlineColor = lightOutline
      ? hslToHex(accentHue, randRange(0, 18), randRange(82, 97))
      : hslToHex(accentHue, randRange(0, 20), randRange(10, 24));
    const textLight = contrastTextForBg(outlineColor, accentHue);
    const textDark =
      lightOutline && Math.random() < 0.45
        ? hslToHex(accentHue, randRange(0, 22), randRange(42, 74))
        : hslToHex(accentHue, randRange(0, 24), randRange(8, 28));

    return {
      bgLight: hslToHex(h1, randRange(0, 20), randRange(89, 99)),
      bgDark: hslToHex((h1 + randRange(-30, 30)) % 360, randRange(2, 24), randRange(74, 91)),
      outlineColor,
      textLight,
      textDark,
      bgDimColor: hslToHex(accentHue, randRange(0, 25), randRange(60, 94)),
      bgDim,
      solidBg: current.solidBg,
    };
  }

  // 3. Obsidian / Near-Black Noir (~16%)
  if (roll < 0.64) {
    const accentHue = randRange(0, 360);
    const neonText = Math.random() < 0.65;
    const outlineColor = hslToHex(accentHue, randRange(0, 22), randRange(5, 16));
    return {
      bgLight: hslToHex(h1, randRange(0, 26), randRange(9, 23)),
      bgDark: hslToHex((h1 + randRange(-25, 25)) % 360, randRange(0, 22), randRange(2, 12)),
      outlineColor,
      textLight: neonText
        ? hslToHex(accentHue, randRange(45, 92), randRange(66, 88))
        : hslToHex(accentHue, randRange(0, 18), randRange(78, 96)),
      textDark: hslToHex(accentHue, randRange(0, 20), randRange(1, 10)),
      bgDimColor: hslToHex(accentHue, randRange(0, 24), randRange(2, 16)),
      bgDim,
      solidBg: current.solidBg,
    };
  }

  // 4. Monochrome / Warm & Cool Grayscale (~12%)
  if (roll < 0.76) {
    const isLight = Math.random() < 0.5;
    const outlineColor = isLight
      ? hslToHex(h1, randRange(0, 8), randRange(74, 92))
      : hslToHex(h1, randRange(0, 10), randRange(12, 28));
    const textLight =
      Math.random() < 0.45
        ? contrastTextForBg(outlineColor, randRange(0, 360))
        : isLight
          ? hslToHex(h1, randRange(0, 10), randRange(12, 32))
          : hslToHex(h1, randRange(0, 10), randRange(76, 95));

    return {
      bgLight: hslToHex(h1, randRange(0, 10), isLight ? randRange(70, 90) : randRange(28, 48)),
      bgDark: hslToHex(h1, randRange(0, 10), isLight ? randRange(50, 68) : randRange(14, 28)),
      outlineColor,
      textLight,
      textDark: hslToHex(h1, randRange(0, 10), randRange(6, 22)),
      bgDimColor: hslToHex(h1, randRange(0, 12), isLight ? randRange(35, 80) : randRange(6, 25)),
      bgDim,
      solidBg: current.solidBg,
    };
  }

  // 5. Bold / Complementary / Triadic / Rich Contrasting (~24%)
  const darkHue =
    Math.random() < 0.5
      ? (h1 + randRange(-35, 35)) % 360
      : (h1 + randRange(90, 250)) % 360;
  const outlineHue = randRange(0, 360);
  const textLightHue = randRange(0, 360);
  const textDarkHue = randRange(0, 360);
  const dimHue = randRange(0, 360);
  const brightButtons = Math.random() < 0.28;
  const outlineColor = brightButtons
    ? hslToHex(outlineHue, randRange(35, 82), randRange(68, 86))
    : hslToHex(outlineHue, randRange(16, 68), randRange(10, 30));

  return {
    bgLight: hslToHex(h1, randRange(28, 90), randRange(42, 78)),
    bgDark: hslToHex(darkHue, randRange(24, 85), randRange(18, 52)),
    outlineColor,
    textLight: contrastTextForBg(outlineColor, textLightHue),
    textDark: hslToHex(textDarkHue, randRange(16, 62), randRange(6, 22)),
    bgDimColor: hslToHex(dimHue, randRange(12, 65), randRange(10, 48)),
    bgDim,
    solidBg: current.solidBg,
  };
}

export function interpolateTheme(
  from: ThemeSettings,
  to: ThemeSettings,
  t: number
): ThemeSettings {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    bgLight: lerpHexHsl(from.bgLight, to.bgLight, clamped),
    bgDark: lerpHexHsl(from.bgDark, to.bgDark, clamped),
    outlineColor: lerpHexHsl(from.outlineColor, to.outlineColor, clamped),
    textLight: lerpHexHsl(from.textLight, to.textLight, clamped),
    textDark: lerpHexHsl(from.textDark, to.textDark, clamped),
    bgDimColor: lerpHexHsl(from.bgDimColor, to.bgDimColor, clamped),
    bgDim: Math.round(from.bgDim + (to.bgDim - from.bgDim) * clamped),
    solidBg: to.solidBg,
  };
}
