---
name: geschenke-tinder-suggestions
description: How an LLM should pack new gift suggestions into the swipe-anything app (a generic swipe app). Use when the user wants new gift ideas for a person or wants to refill a group's ideas.
---

# Geschenke — Fill the app with new gift ideas

swipe-anything shows suggestions one at a time — any topic, gifts included.
**You fill the app**: it runs entirely in the user's browser (IndexedDB) —
there is no server to talk to and nothing to reload. You produce ONE JSON
payload (contract 4), show it to the user, and the user pastes it into the
app — the ideas land live.

The payload contract is documented in full in the repo's **`agent.md`**
(served at `/agent.md`; every brief embeds it verbatim). Read it before your
first payload of a session — it is the source of truth.

## Payload shape (contract 4, geschenke)

```json
{
  "contract": 4,
  "key": "oma-erika",
  "groupContext": "Oma Erika, Geburtstag, mag Puzzle und Wolliges",
  "items": [
    { "id": "wolldecke", "name": "Wolldecke", "description": "Handgemacht, warm" }
  ]
}
```

- `key`: the person's stable slug (e.g. `oma-erika`). A new key registers
  with the first import that lands items.
- `groupContext` (optional): one line about the person or occasion. Absent
  keeps the stored note — it never overwrites accidentally.
- Items are objects: `name` (required — the display text), optional `id`
  (dedup key; dedup runs on id-else-name, trim-and-lowercase),
  `description`, `image` (http(s) URL, ≤ 2 KB), `tags` (max 5), `price`
  (free string). The whitelist is exhaustive — unknown fields are stripped.
  `family`, `feature`, `deck`, `given`, `meta` are **forbidden** — a
  payload carrying any of them is rejected outright.
- Limits: up to 500 items and ~1 MB per payload; the app reports added and
  skipped counts.

## Process

1. **Collect the person**: ask the user who it is — name, occasion,
   interests, budget, age, notes — and **what the person already
   received**. The app never receives the given list (payloads carrying
   `given` are rejected — human-protected data); you carry that exclusion
   yourself. Distill the person into one `groupContext` line.
2. **Know the state**: when the current state matters (a refill, or
   "what did the person like?"), ask the user for the **brief**: the
   topbar brief button copies a self-contained JSON document — the four
   swipe lists + groupContext + the full guide — and the user hands it to
   you in chat. See agent.md «Reading the state back — the brief».
3. **Orient on the liked ideas**: read `liked` from the brief and extract
   the themes, topics and moods the person liked (e.g. "Garten",
   "Lesen", "Kuscheliges"). Use them as the **basis** for new ideas — but
   **not exclusively**: also propose other angles (different price points,
   formats, small surprises, practical vs. sentimental) that complement
   the liked themes. With no liked ideas yet, fall back to the person's
   interests/occasion from step 1.
4. **Choose new suggestions**:
   - Fit the occasion (Geburtstag, Weihnachten, Jahrestag, …) and the
     budget.
   - Match the person's interests and age — plausible, not cynical.
   - Complement the liked themes without copying them verbatim.
   - Vary the format: practical, sentimental, experience, DIY, small
     surprise.
   - No duplicates of the given list, the brief's lists, or each other.
   - Keep `description` short (1–2 sentences): what it is, why it fits.
5. **Show the user the payload** and let them paste it — topbar paste
   button (or the start card's field when the app is still empty). The
   import lands live, no reload. **Repeat** whenever the pool runs dry.

## Rules

- **Concrete names** — plain and concrete; in German when the person is
  German (e.g. "Herbststrauß", "Handgemachte Wolldecke"). Item content is
  free-form — the app's UI is English, but the ideas themselves can be in
  any language the person reads.
- **No duplicates** — never suggest a gift that is in the given list or in
  the brief's swiped/liked/disliked lists.
- **Not too few** — aim for a sensible number of ideas (e.g. 20–40).
- **No deletes** — an import cannot remove anything; deletions belong to
  the user's own UI inside the app.
- **No reload** — pasting lands live; never ask the user to reload.