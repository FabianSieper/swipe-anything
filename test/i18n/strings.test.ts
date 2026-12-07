import { describe, it, expect } from 'vitest';
import {
  howToForLang,
  HOWTO,
  STRINGS,
  PASTE,
  pasteForLang,
  gateForLang,
  GATE,
  deleteForLang,
  DELETE,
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

describe('data-dialog (delete) strings', () => {
  it('picks German for de* tags, English otherwise (like the how-to)', () => {
    expect(deleteForLang('de')).toBe(DELETE.de);
    expect(deleteForLang('de-AT')).toBe(DELETE.de);
    expect(deleteForLang('en-US')).toBe(DELETE.en);
    expect(deleteForLang(undefined)).toBe(DELETE.en);
  });

  it('ships both tables with the same keys', () => {
    // The DeleteStrings interface (actions Record keyed by DeleteOp,
    // errors Record keyed by the error-code union) enforces shape +
    // exhaustiveness at compile time — this pins the en/de parity at
    // runtime too, nested records included (the how-to/paste pattern).
    expect(Object.keys(DELETE.en).sort()).toEqual(Object.keys(DELETE.de).sort());
    expect(Object.keys(DELETE.en.actions).sort()).toEqual(Object.keys(DELETE.de.actions).sort());
    for (const op of Object.keys(DELETE.en.actions) as Array<keyof typeof DELETE.en.actions>) {
      expect(Object.keys(DELETE.en.actions[op]).sort()).toEqual(
        Object.keys(DELETE.de.actions[op]).sort(),
      );
    }
    expect(Object.keys(DELETE.en.errors).sort()).toEqual(Object.keys(DELETE.de.errors).sort());
  });

  it('the MTG category-wipe note exists in both tables (family truth)', () => {
    // The dialog appends this note while the MTG family is active — a
    // table missing it would silently drop the "both views go together"
    // warning (the strings-only guard; the component wiring is e2e-pinned).
    expect(DELETE.en.categoryWipeMtgNote.length).toBeGreaterThan(0);
    expect(DELETE.de.categoryWipeMtgNote.length).toBeGreaterThan(0);
  });
});
