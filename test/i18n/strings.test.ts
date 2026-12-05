import { describe, it, expect } from 'vitest';
import { howToForLang, HOWTO } from '../../src/app/i18n/strings';

describe('how-to language picking', () => {
  it('picks German for de* tags (any case)', () => {
    expect(howToForLang('de')).toBe(HOWTO.de);
    expect(howToForLang('de-AT')).toBe(HOWTO.de);
    expect(howToForLang('DE')).toBe(HOWTO.de);
  });

  it('falls back to English otherwise', () => {
    expect(howToForLang('en')).toBe(HOWTO.en);
    expect(howToForLang('en-US')).toBe(HOWTO.en);
    expect(howToForLang('fr')).toBe(HOWTO.en);
    expect(howToForLang(undefined)).toBe(HOWTO.en);
    expect(howToForLang(null)).toBe(HOWTO.en);
    expect(howToForLang('')).toBe(HOWTO.en);
  });

  it('ships both tables with the same keys', () => {
    expect(Object.keys(HOWTO.en).sort()).toEqual(Object.keys(HOWTO.de).sort());
  });
});
