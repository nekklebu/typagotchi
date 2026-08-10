# src/js/art — how the art pipeline works now

Nothing in this folder is loaded directly any more. `index.html`, the studio,
`selftest.js` and `economy.js` all load two **generated** files:

```
_engine.js    the rendering mechanism, built from friend-engine
_content.js   our creatures, gear and colourways, injected into it
```

Rebuild both with:

```bash
npm run engine
```

The engine comes from **`vendor/pixel-packages`**, a git submodule pinned to an
exact commit. A fresh clone needs `git clone --recursive`, or `git submodule
update --init` after the fact.

Both generated files carry the commit they were built from:

```
built from pixel-packages @ 7b78cc70da9ae7d0677e7919317c40632b6a0b4a
```

`npm run engine:check` compares that stamp against the submodule and **exits 1
if the committed output is stale**. That check exists because two copies of this
renderer already drifted apart once with nothing to announce it.

## Why

The renderer was originally extracted *out of this project* to give pixelfriend
a pixel engine. That left two copies of the same code, and they drifted —
typagotchi grew a missing-colour fix that the package never received, and
nobody noticed for weeks because nothing compares them.

Now there is one source of truth for mechanism (the package) and one for
content (this folder), instead of two copies of both.

## What each file is for

| file | role |
|---|---|
| `_engine.js` | **generated.** Mechanism from friend-engine, unwrapped from CommonJS back into `window.TB` script form, because the renderer process runs with `contextIsolation` and cannot `require()`. |
| `_content.js` | **generated.** The creature table, accessory tables and colourway list, lifted out of the three source files below and injected into the tables the engine ships empty. |
| `species.js` | **source, for content.** The creature table is read from here. Still the file the studio's "Copy source" button targets. |
| `accessories.js` | **source, for content.** Hats, neckwear, eyewear and desk clutter. |
| `palettes.js` | **source, for content.** The colourway list. |
| `pixbuf.js`, `faces.js`, `anim.js`, `renderer.js` | **not loaded by typagotchi at all.** |

## Do not delete the four unloaded files

`pixbuf.js`, `faces.js`, `anim.js` and `renderer.js` look dead from inside this
project, and from typagotchi's point of view they are. They are still the
**upstream that `pixel-packages/friend-engine/tools/extract.js` reads from** to
build the package. Deleting them breaks that extraction.

That is a leftover of the original direction, and it means mechanism still
round-trips: these files → friend-engine → `_engine.js` → back here. The clean
end state is to make friend-engine's `src/` the hand-edited source, retire
`extract.js`, and delete these four. Now that the packages have their own repo
that is a smaller change than it was, but it has not been done.

## Both generated files are committed on purpose

`DISTRIBUTING.md` promises there is no build step — Kay unzips and runs
`run.bat`. That stays true because the build happens here, not on her machine.
The cost is that `npm run engine` has to be re-run whenever the engine or the
content changes, and the result committed.

`npm run engine:check` verifies every cut marker resolves without writing
anything, which is the fast way to find out that an upstream section moved.
