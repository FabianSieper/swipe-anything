import { describe, it, expect } from 'vitest';
import { EXPORT_LISTS, buildExportUrl, exportFileName } from '../../src/app/data/export';

describe('export helpers', () => {
  it('lists the four export lists in a stable order', () => {
    expect(EXPORT_LISTS).toEqual(['unswiped', 'swiped', 'liked', 'disliked']);
  });

  it('builds an export URL with every parameter encoded', () => {
    const url = buildExportUrl('geschenke', 'Oma Erika', 'liked', 'csv');
    expect(url).toBe('/__agent/export?category=geschenke&key=Oma%20Erika&list=liked&format=csv');
  });

  it('URL-encodes an Archidekt link used as key', () => {
    const url = buildExportUrl('mtg-cards', 'https://archidekt.com/decks/1', 'unswiped', 'json');
    expect(url).toContain('category=mtg-cards');
    expect(url).toContain('key=https%3A%2F%2Farchidekt.com%2Fdecks%2F1');
    expect(url).toContain('list=unswiped');
    expect(url).toContain('format=json');
  });

  it('sanitizes the download filename from category/key/list', () => {
    expect(exportFileName('geschenke', 'Oma Erika', 'liked', 'json')).toBe(
      'swipe-geschenke-oma-erika-liked.json'
    );
  });

  it('keeps German umlauts readable (combining marks stripped, no holes)', () => {
    expect(exportFileName('geschenke', 'Müller', 'liked', 'json')).toBe('swipe-geschenke-muller-liked.json');
  });

  it('keeps non-Latin keys readable instead of collapsing to "list"', () => {
    expect(exportFileName('geschenke', 'Иван', 'swiped', 'csv')).toBe('swipe-geschenke-иван-swiped.csv');
  });

  it('truncates long keys so the filename stays sane', () => {
    const name = exportFileName('mtg-cards', 'x'.repeat(200), 'swiped', 'csv');
    expect(name.endsWith('-swiped.csv')).toBe(true);
    expect(name.length).toBeLessThanOrEqual(90);
  });
});
