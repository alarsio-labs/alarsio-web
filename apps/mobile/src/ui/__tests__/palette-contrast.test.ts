import { palettes, tones, type Palette, type Scheme, type Tone } from '../../theme';
import { contrast } from '../test-support/contrast';

const schemes: Scheme[] = ['light', 'dark'];

// [text colour, background]: every pair the kit draws text on. AA is 4.5 for text.
const TEXT_PAIRS: [keyof Palette, keyof Palette][] = [
  ['text', 'ground'],
  ['text', 'card'],
  ['text', 'raised'],
  ['muted', 'ground'],
  ['muted', 'card'],
  ['muted', 'raised'],
  ['onHeader', 'header'],
  ['headerMuted', 'header'],
  ['onAction', 'action'],
  ['actionText', 'ground'],
  ['actionText', 'card'],
  ['onStrong', 'strong'],
  ['onDisabled', 'disabled'],
];

describe('palette contrast (WCAG AA)', () => {
  it.each(schemes.flatMap((scheme) => TEXT_PAIRS.map(([fg, bg]) => [scheme, fg, bg] as const)))(
    '%s: %s on %s is at least 4.5:1',
    (scheme, fg, bg) => {
      expect(contrast(palettes[scheme][fg], palettes[scheme][bg])).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(schemes.flatMap((scheme) => (['ok', 'wait', 'attention', 'neutral'] as Tone[]).map((tone) => [scheme, tone] as const)))(
    '%s: the %s tone text is at least 4.5:1 on its tint, the ground and the card',
    (scheme, tone) => {
      const { text, tint } = tones[scheme][tone];
      for (const background of [tint, palettes[scheme].ground, palettes[scheme].card]) {
        expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  // The search box placeholder is drawn in the field colour on the card.
  it.each(schemes)('%s: the placeholder text is at least 4.5:1 on the card', (scheme) => {
    expect(contrast(palettes[scheme].field, palettes[scheme].card)).toBeGreaterThanOrEqual(4.5);
  });

  // A selected quick-mark button is filled with the tone text colour and labelled in onStrong.
  it.each(schemes.flatMap((scheme) => (['ok', 'wait', 'attention', 'neutral'] as Tone[]).map((tone) => [scheme, tone] as const)))(
    '%s: the onStrong label is at least 4.5:1 on the filled %s quick-mark button',
    (scheme, tone) => {
      expect(contrast(palettes[scheme].onStrong, tones[scheme][tone].text)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(schemes)('%s: the input border and focus ring are at least 3:1 on the card', (scheme) => {
    expect(contrast(palettes[scheme].field, palettes[scheme].card)).toBeGreaterThanOrEqual(3);
    expect(contrast(palettes[scheme].focus, palettes[scheme].card)).toBeGreaterThanOrEqual(3);
  });
});
