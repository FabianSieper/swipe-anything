import { describe, it, expect } from 'vitest';
import {
  howToForLang,
  HOWTO,
  STRINGS,
  PASTE,
  pasteForLang,
  gateForLang,
  GATE,
} from '../../src/app/i18n/strings';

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

describe('mode string tables', () => {
  it('ship both families with the same keys', () => {
    // The ModeStrings interface already enforces parity at compile time —
    // this pins it at runtime too (cheap insurance for a new key like
    // saveFailedQuota slipping into one table only).
    expect(Object.keys(STRINGS.mtg).sort()).toEqual(Object.keys(STRINGS.geschenke).sort());
  });
});

describe('paste-modal strings', () => {
  it('picks German for de* tags, English otherwise (like the how-to)', () => {
    expect(pasteForLang('de')).toBe(PASTE.de);
    expect(pasteForLang('de-AT')).toBe(PASTE.de);
    expect(pasteForLang('en-US')).toBe(PASTE.en);
    expect(pasteForLang(undefined)).toBe(PASTE.en);
  });

  it('ships both tables with the same keys', () => {
    // The PasteStrings interface (with its errors Record keyed by the code
    // union) enforces shape + exhaustiveness at compile time — this pins
    // the en/de parity at runtime too.
    expect(Object.keys(PASTE.en).sort()).toEqual(Object.keys(PASTE.de).sort());
    expect(Object.keys(PASTE.en.errors).sort()).toEqual(Object.keys(PASTE.de.errors).sort());
  });
});

describe('storage-gate strings', () => {
  it('picks German for de* tags, English otherwise (like the how-to)', () => {
    expect(gateForLang('de')).toBe(GATE.de);
    expect(gateForLang('de-CH')).toBe(GATE.de);
    expect(gateForLang('en-GB')).toBe(GATE.en);
    expect(gateForLang(null)).toBe(GATE.en);
  });

  it('ships both tables with the same keys', () => {
    expect(Object.keys(GATE.en).sort()).toEqual(Object.keys(GATE.de).sort());
  });
});
