import { brand, palettes, tones, toneOnDark, type Scheme } from '../theme';

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const schemes = Object.keys(palettes) as Scheme[];

describe.each(schemes)('%s theme contrast (WCAG AA, 4.5:1 for normal text)', (scheme) => {
  const c = palettes[scheme];
  const t = tones[scheme];

  it.each(['text', 'muted', 'actionText', 'field'] as const)('%s reads on the card, the ground and menus', (name) => {
    for (const surface of [c.card, c.ground, c.raised]) {
      expect(contrast(c[name], surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the focus ring and the card border are visible on the card (3:1 for non-text)', () => {
    expect(contrast(c.focus, c.card)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.field, c.card)).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.entries(t))('%s chip text reads on its tint', (_name, tc) => {
    expect(contrast(tc.text, tc.tint)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(Object.entries(t))('the label reads on the solid %s button', (_name, tc) => {
    expect(contrast(tc.onSolid, tc.text)).toBeGreaterThanOrEqual(4.5);
  });

  it('the label reads on the orange action button', () => {
    expect(contrast(c.onAction, c.action)).toBeGreaterThanOrEqual(4.5);
  });

  it('header text reads on the header', () => {
    expect(contrast(c.onHeader, c.header)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.headerMuted, c.header)).toBeGreaterThanOrEqual(4.5);
  });

  it('the label reads on a disabled button and on the strong fill', () => {
    expect(contrast(c.onDisabled, c.disabled)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onStrong, c.strong)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('theme contrast on the header', () => {
  it.each(Object.entries(toneOnDark))('%s status text reads on the header', (_name, hex) => {
    expect(contrast(hex, palettes.light.header)).toBeGreaterThanOrEqual(4.5);
  });

  it('brand text reads on the splash and sign-in grounds', () => {
    expect(contrast(brand.ink, brand.cream)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(brand.cream, brand.loam)).toBeGreaterThanOrEqual(4.5);
  });
});
