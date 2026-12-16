/**
 * chat-prompt.ts — the "Ask ChatGPT" prompt composer (D98/D99, D101, D102).
 *
 * Pure composition, no DOM/clipboard: the prompt rules P1–P4 defined in
 * REQUIREMENTS.md (D98 record). The guide rides byte for byte (P1 — the
 * constant is the SSOT), only the active key's items ride along (P2), the
 * group note never does (P3 — brief-only), and the new-group variant
 * carries no item section (P4). The clipboard write + anchor navigation
 * live in the data service / UI; the e2e spec pins the real scoping and
 * the link shape.
 */
import { describe, expect, it } from 'vitest';
import { composeChatPrompt } from '../../src/app/data/chat-prompt';
import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import type { SwipeItem } from '../../src/app/core/model/item';

/** A minimal item — the composer only reads `name` (D91). */
function item(name: string): SwipeItem {
  return { name };
}

describe('composeChatPrompt — the guide is the SSOT (P1)', () => {
  it('the new-group prompt starts with the guide, byte for byte', () => {
    const prompt = composeChatPrompt('new-group', { key: '', items: [] });
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain(AGENT_INSTRUCTIONS);
  });

  it('the liked prompt starts with the guide, byte for byte', () => {
    const prompt = composeChatPrompt('liked', { key: 'k', items: [item('Wolldecke')] });
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
  });

  it('the suggested prompt starts with the guide, byte for byte', () => {
    const prompt = composeChatPrompt('suggested', { key: 'k', items: [item('Wolldecke')] });
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
  });

  it('the guide is never retyped — it is the same reference', () => {
    // The prompt embeds the constant itself; a hand-copied guide would break
    // byte-for-byte identity. Pin that the embedded slice IS the constant.
    const prompt = composeChatPrompt('new-group', { key: '', items: [] });
    expect(prompt.slice(0, AGENT_INSTRUCTIONS.length)).toBe(AGENT_INSTRUCTIONS);
  });
});

describe('composeChatPrompt — the new-group variant (D99, P4)', () => {
  it('carries the fresh-group ask', () => {
    const prompt = composeChatPrompt('new-group', { key: '', items: [] });
    expect(prompt).toContain('I want to create a new group');
    expect(prompt).toContain('propose a fresh set of items from scratch');
  });

  it('has NO item section — no context heading, no group key, no names', () => {
    // 'Garden Gnome' is deliberately NOT a name the guide itself uses, so
    // the not.toContain pin can't false-positive on the guide's examples.
    const prompt = composeChatPrompt('new-group', { key: 'somekey', items: [item('Garden Gnome')] });
    expect(prompt).not.toContain('## Context from the app');
    expect(prompt).not.toContain('Group key:');
    expect(prompt).not.toContain('Garden Gnome');
  });

  it('reads no state at all — the caller may omit it', () => {
    // D99: nothing exists yet, so the start-card jump hands no key/items.
    const prompt = composeChatPrompt('new-group');
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain('I want to create a new group');
  });
});

describe('composeChatPrompt — the panel variants (P2)', () => {
  it('names the active key under a context heading', () => {
    const prompt = composeChatPrompt('liked', { key: 'wanddeko', items: [item('Wolldecke')] });
    expect(prompt).toContain('## Context from the app');
    expect(prompt).toContain('Group key: wanddeko');
  });

  it('the liked heading names the liked panel', () => {
    const prompt = composeChatPrompt('liked', { key: 'k', items: [item('Wolldecke')] });
    expect(prompt).toContain("The user's liked items:");
    expect(prompt).not.toContain("The user's swiped items:");
  });

  it('the suggested heading names the swiped panel', () => {
    const prompt = composeChatPrompt('suggested', { key: 'k', items: [item('Wolldecke')] });
    expect(prompt).toContain("The user's swiped items:");
    expect(prompt).not.toContain("The user's liked items:");
  });

  it('lists the items in the D91 format — one bare name per line', () => {
    const prompt = composeChatPrompt('liked', {
      key: 'k',
      items: [item('Wolldecke'), item('Birds of Paradise')],
    });
    expect(prompt).toContain('Wolldecke\nBirds of Paradise');
  });
});

describe('composeChatPrompt — the group variant (D101)', () => {
  it('names the active key under a context heading and the group heading', () => {
    const prompt = composeChatPrompt('group', { key: 'movie-nights', items: [item('Dune')] });
    expect(prompt).toContain('## Context from the app');
    expect(prompt).toContain('Group key: movie-nights');
    expect(prompt).toContain("The group's items:");
    // The panel headings never bleed in.
    expect(prompt).not.toContain("The user's liked items:");
    expect(prompt).not.toContain("The user's swiped items:");
  });

  it('lists the group items in the D91 format', () => {
    const prompt = composeChatPrompt('group', {
      key: 'k',
      items: [item('Dune'), item('Arrival')],
    });
    expect(prompt).toContain("The group's items:\nDune\nArrival");
  });
});

describe('composeChatPrompt — scoping and the note (P2, P3)', () => {
  it('emits exactly the handed items — no other list bleeds in (P2)', () => {
    // The composer reads ONE state; other groups' items can never reach it.
    const prompt = composeChatPrompt('liked', {
      key: 'k',
      items: [item('Wolldecke')],
    });
    expect(prompt).toContain('Wolldecke');
    // Nothing else was handed in, so nothing else appears.
    expect(prompt).not.toContain('Birds of Paradise');
  });

  it('never carries the group note — the tail is exactly the composition (P3)', () => {
    // The composer has no note parameter; the brief's note field (the only
    // place a note lives) can never surface. Pin the tail byte-exact: any
    // extra section (a note, another list) would break the equality. A
    // substring pin on 'groupContext' is impossible — the guide's own JSON
    // example names that field, so the string is unconditionally present.
    const prompt = composeChatPrompt('liked', { key: 'k', items: [item('Wolldecke')] });
    expect(prompt.slice(AGENT_INSTRUCTIONS.length)).toBe(
      "\n\n## Context from the app\nGroup key: k\nThe user's liked items:\nWolldecke",
    );
  });
});

describe('composeChatPrompt — the drained variant (D102)', () => {
  it('the drained prompt starts with the guide, byte for byte', () => {
    const prompt = composeChatPrompt('drained', {
      key: 'k',
      items: [item('Dune')],
      liked: [item('Dune')],
    });
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
  });

  it('names the key, the exhaustion note and the swiped list (D91 format)', () => {
    const prompt = composeChatPrompt('drained', {
      key: 'movie-nights',
      items: [item('Dune'), item('Arrival')],
      liked: [item('Dune')],
    });
    expect(prompt).toContain('Group key: movie-nights');
    expect(prompt).toContain(
      'The group has been swiped through completely — its pool is empty.',
    );
    expect(prompt).toContain("The user's swiped items:\nDune\nArrival");
    // The group heading never rides in — drained names its own sections.
    expect(prompt).not.toContain("The group's items:");
  });

  it('carries the liked section and the orientation hint (liked non-empty)', () => {
    const prompt = composeChatPrompt('drained', {
      key: 'k',
      items: [item('Dune')],
      liked: [item('Dune')],
    });
    expect(prompt).toContain("The user's liked items:\nDune");
    expect(prompt).toContain('orient future suggestions toward them');
  });

  it('omits the liked section and the hint when the liked list is empty', () => {
    const prompt = composeChatPrompt('drained', {
      key: 'k',
      items: [item('Dune')],
      liked: [],
    });
    expect(prompt).not.toContain("The user's liked items:");
    expect(prompt).not.toContain('orient future suggestions');
  });

  it('never carries the group note — the drained tail is exactly the composition (P3)', () => {
    const prompt = composeChatPrompt('drained', {
      key: 'k',
      items: [item('Dune')],
      liked: [item('Dune')],
    });
    expect(prompt.slice(AGENT_INSTRUCTIONS.length)).toBe(
      '\n\n## Context from the app\nGroup key: k\n' +
        'The group has been swiped through completely — its pool is empty.\n' +
        "The user's swiped items:\nDune\n\nThe user's liked items:\nDune\n" +
        'The liked items are the strongest signal: orient future suggestions toward them.',
    );
  });
});