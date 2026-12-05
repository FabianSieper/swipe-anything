---
name: geschenke-tinder-suggestions
description: How an LLM should pack new gift suggestions into the Geschenke Tinder app. Use when the user wants to refill the suggestion file, generate new gift ideas for a person, or update a person's given/meta data.
---

# Geschenke Tinder — Fill the app with new suggestions

The Geschenke Tinder app shows gift ideas one at a time as suggestions. The suggestions come from a file: **`data/geschenke/suggestions.json`**. **An LLM agent fills this file** — the app reads it at startup.

## Data model (all files keyed by person slug)

```json
{
  "version": 1,
  "current": { "<person-slug>": [{ "name": "...", "description": "..." }] },
  "given": { "<person-slug>": [{ "name": "..." }] },
  "meta": { "<person-slug>": { "name": "Oma Erika", "occasion": "Geburtstag", "age": 63, "interests": ["Garten", "Lesen"], "budget": "60", "notes": "..." } }
}
```

- `current[personKey]`: **gift ideas** currently suggested (the file the LLM fills). A gift is `{ name, description?, tags?, image?, icon?, price? }` — everything besides `name` optional; plain strings are tolerated by the app, but always write objects.
- `given[personKey]`: gifts the person **already received** — the block-list for suggestions. The app never shows these.
- `meta[personKey]`: person metadata (name, occasion, age, interests, budget, notes) — the app shows the name/occasion/budget in the topbar.
- The block-list (already suggested + swiped) lives in `data/geschenke/suggested.json`: `{ version, suggested: { personKey: [gifts] } }`.
- The saved list (liked) lives in `data/geschenke/liked.json`: `{ version, liked: { personKey: [gifts] } }`.

The person slug is a kebab-case slug of the person's name (e.g. `oma-erika`). Create/update a person with `node scripts/add-person.mjs --name "Oma Erika" ...` — it writes `meta` and `given`.

## Process

1. **Create or update the person** (if not yet done): `node scripts/add-person.mjs --name "<name>" --occasion "<occasion>" --age <n> --budget <eur> --interests "<a, b>" --notes "<free text>" --given "<gift, gift>"`. This writes `meta` + `given` into `data/geschenke/suggestions.json`.
2. **Read the current state** for the person:
   - `data/geschenke/suggestions.json` → `meta[personKey]` (who is this? what occasion, budget, interests, notes?), `given[personKey]` (gifts already given — **excluded**), `current[personKey]` (what is already suggested).
   - `data/geschenke/suggested.json` → `suggested[personKey]` (block-list — already suggested/swiped; **excluded**).
   - `data/geschenke/liked.json` → `liked[personKey]` (**favorites** — see step 3).
3. **Orient on the already-liked ideas**: read `liked[personKey]` and extract the themes, topics and moods that the person liked (e.g. "Garten", "Lesen", "Kuscheliges", "Heimwerken"). Use these as the **basis** for new ideas — but **not exclusively**: also propose ideas from other angles (different price points, different formats, small surprises, practical vs. sentimental) that complement the liked themes rather than just repeating them. If there are no liked ideas yet, fall back to the person's interests/occasion/notes.
4. **Choose new suggestions** (see the criteria below). Write `{ name, description }` objects:
   - Fit the occasion (Geburtstag, Weihnachten, Jahrestag, …) and the budget.
   - Match the person's interests and age — but keep it plausible, not cynical.
   - Complement the liked ideas' themes (step 3) without copying them verbatim.
   - Vary the format: practical, sentimental, experience, DIY, experience, small surprise.
   - No duplicates of `given`, `suggested` or `liked`.
   - No gifts the person already has (use `given` and, if known, `notes`).
   - Keep `description` short (1–2 sentences): what it is and why it fits.
5. **Write the file**: either directly (filesystem — write the `current[personKey]` array) or via the server (`POST /geschenke/suggestions` — see below). The file is the single source of truth for the suggestions.
6. **Is the app running?** The app only reads the file at startup. If it is running, the user reloads it (or restarts it) to pick up the new suggestions. There is no restart button in the app.

## The planned way — an LLM agent fills the file

The intended flow is that **an LLM agent** chooses the new suggestions and writes them into the file. This is not just an optional shortcut — it is the planned way to refill the app.

## Direct write access via the server (if the app is running)

```bash
curl -X POST -H "Content-Type: application/json" \
  -d '{"key":"<person-slug>","cards":[{"name":"Herbststrauß","description":"…"},{"name":"…"}]}' \
  http://localhost:4173/geschenke/suggestions
```

The answer is `{ "ok": true, "cards": N }`.

## Rules

- **Gift names** — plain, concrete, in German if the person is German (e.g. "Herbststrauß", "Handgemachten Wolldecke").
- **No duplicates** — never suggest a gift that is in `given`, `suggested` or `liked` for the person.
- **Not an empty file** — aim for a sensible number of ideas (e.g. 20–40).
- **Orient on liked ideas** — never refill with a list that only repeats the liked ideas; complement them (step 3).
- **Undo behavior** — the app automatically transfers swiped gifts into the block-list (`suggested`) and, when liked, additionally into the saved list (`liked`). On undo, they are transferred back into the current suggestions.
- **No restart** — the app has no restart button; when all suggestions are swiped, the file must be re-collected by an agent.

## File sources

| File | Purpose |
| --- | --- |
| `data/geschenke/suggestions.json` | Gift suggestions (current) + given + meta — LLM-filled |
| `data/geschenke/suggested.json` | Block-list (already suggested) — managed by the app |
| `data/geschenke/liked.json` | Saved favorites — managed by the app |
| `scripts/add-person.mjs` | Creates/updates a person's meta + given list |
