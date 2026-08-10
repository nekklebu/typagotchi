# Typing Buddy

A tiny pixel companion that sits on your desktop and types along with you — in *every*
app, not just its own window. It earns points while you work, levels up, and unlocks
new friends, outfits and sounds out of crates.

```
        ∩___∩
       (  ᵕ‿ᵕ )     Momo · Lv 7
    ▂▂▂[▂▂▂▂▂]▂▂▂   combo ×2.4 · flow 91% · CLAUDE ×3
```

---

## Running it

**Windows** — double-click `run.bat`
**macOS / Linux** — `./run.sh` (first: `chmod +x run.sh`)

First launch installs dependencies (~250 MB of Electron) and takes a couple of minutes.
After that it starts in a few seconds.

Requires Node.js 18+ for the first install. After that, `run.bat` launches the app
directly and doesn't need Node on your PATH at all.

### If you're in PowerShell

`npm start` fails with *"npm.ps1 cannot be loaded because running scripts is disabled"*.
That's Windows' default **Restricted** execution policy blocking npm's PowerShell shim —
nothing to do with this app. Any of these work instead:

```bash
.\run.bat
```

or `npm.cmd start` (the `.cmd` shim isn't affected), or `.\node_modules\.bin\electron.cmd .`

If you'd rather fix it globally — your call, it's a system security setting — that's
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### Rendering

Hardware acceleration is deliberately **off** (`app.disableHardwareAcceleration()`).
Transparent frameless windows crash the GPU process on a lot of Windows driver
combinations, which takes WebAudio down with it. All this app ever draws is a 100×92
buffer scaled up with nearest-neighbour, so there is nothing to gain from the GPU and a
stable window to lose.

### macOS permission

macOS will not let *any* app read your keystrokes without permission. On first launch,
grant **Accessibility** access under **System Settings → Privacy & Security →
Accessibility** (add your terminal, or the packaged app). The same permission enables
context multipliers. Without it the app still runs — it just only counts keys typed
into its own window.

---

## What it does

### The companion

Ten animals, each with its own silhouette, idle animations, reaction words and a
mechanical perk:

| Friend | Animal | Perk |
| --- | --- | --- |
| Momo | Cat | **Nine Lives** — first typo each minute doesn't break the combo |
| Pip | Tree Frog | **Leapfrog** — combo milestones pay 2× instead of 1.5× |
| Otto | Scops Owl | **Night Owl** — +25% points between 10pm and 4am |
| Nori | Axolotl | **Regeneration** — idle earnings at double rate |
| Biscuit | Shiba Inu | **Such Speed** — +1% per WPM above 60 |
| Tofu | Lop Bunny | **Skitter** — combo builds 50% faster, decays 50% faster |
| Ember | Desk Dragon | **Hoard** — +10% points, +10% shop prices |
| Waffles | Capybara | **Unbothered** — combo floors at 25% instead of zero |
| Pengu | Rockhopper | **Precision** — sustained 97%+ accuracy grants a flat ×1.5 |
| Kiko | Red Panda | **Sticky Paws** — 3% chance any keystroke pays double |

They blink, look around, doze off if you stop, and each has their own idle routines —
Momo grooms, Biscuit wags, Waffles just dozes. Type certain words and they react:
`lol`, `<3`, `?`, `wtf`, `coffee`, `shipped`, plus species-specific ones (`meow` for
Momo, `bork` for Biscuit, `gold` for Ember).

Each animal also has a **synthesised voice** — a meow, a bork, a ribbit, a hoot. They
speak up on level-ups, big combos and strong reactions, and chirp to themselves every
minute or two. Volume and idle chatter are both adjustable.

### The journal

Your companion writes things down, in their own voice, about things that actually
happened — a personal best, a 2am session, a week away, a new friend arriving. Ten
animals, ten completely different diarists:

> **2am, still working**
>
> *Otto:* 3am. Finally, a civilised hour. Welcome to my shift.
> *Tofu:* it's 3am. should you be up? i'm not saying you shouldn't. only asking.
> *Waffles:* 3am. it's fine.
> *Ember:* You burn the midnight oil. Ember approves of burning things.
> *Kiko:* it's late! best time for... typing. i was going to say typing.

> **Back after a week away**
>
> *Momo:* you left. i knocked three things off the desk. no regrets.
> *Pengu:* Absence: 6 days. Log maintained throughout. No irregularities.
> *Pip:* 6 DAYS!!! i thought about you EVERY ONE OF THEM.

Entries aren't shown as notifications. They're **queued, and written during your next
break in typing** — your friend settles down, a notebook appears over the keys, they
start scribbling, and the entry types itself out on a page above them. Going back to
work finishes the thought rather than cutting it off mid-word. At most one reading a
minute, never while a menu is open, and skipped entirely under *Reduce motion*.

A green dot on the Journal tab marks anything you missed.

**This never records what you type.** Entries are built from counters the game already
keeps — keystrokes, WPM, combo, accuracy, session length, days away — and from *named
trigger words* the animation system already watches for in memory, like `coffee` or
`shipped`. A tally of how often a known trigger fired is not a log of your text, and
nothing else is ever looked at. There's a test asserting arbitrary input can't reach the
journal.

### Time of day

The room knows what time it is. Backdrops take a subtle wash that shifts through the
day — deep blue in the small hours, violet at first light, gold at dusk. It's tinted
before the companion is drawn, so your friend stays readable while the light around
them changes.

### Scoring

The design rewards *sustained, rhythmic, accurate* typing rather than raw speed:

```
points = base × combo × flow × context × accuracy × perk × level
```

- **Combo** — builds as you type, decays gently after ~1.2s idle. Caps at ×4.
- **Flow** — measures how *steady* your rhythm is (variance between keystrokes).
  Consistency beats speed; erratic bursts score badly. Up to ×1.8.
- **Context** — what app you're in. **Claude ×3**, code editors ×2, terminals ×1.8,
  writing apps ×1.5, browsers ×1, games ×0.4. Fully editable, and you can add your own.
- **Accuracy** — rolling backspace ratio over the last 200 keys. Up to ×1.3.
- **Word bonus** — completing a word pays `len² / 2`, so long words pay disproportionately.
- **Milestones** — combo 25/50/100/150/200/250/300 each pay a one-time burst.

Holding a key down is explicitly worthless: after 6 identical keystrokes in a row the
value drops to 15% *and the combo stops building*.

Nothing is ever lost. The combo decays, it never punishes. Your friend also earns a
trickle while you're idle, and keeps practising while the app is closed (capped at 8h).

### Crates

Cosmetics only come out of crates, but the system is built to never feel bad:

| Crate | Cost | Contents |
| --- | --- | --- |
| Scrap Crate | 28,000 | 1 pull, mostly common |
| Cozy Crate | 140,000 | 2 pulls, better odds |
| Starlight Crate | 450,000 | 3 pulls, guaranteed rare or better |
| Mystery Egg | 600,000 | 1 pull, always a new species |

Prices climb as your collection fills (up to ~2.4×), so the last stretch is the
expensive one. Once everything attainable is owned the surcharge lifts entirely —
at that point you're only buying uber pulls, and taxing a pure luck chase just
makes it feel stuck.

- **Pity counters** — a rare is guaranteed every 10 pulls, an epic every 40.
- **Duplicates become Shinies**, which buy any item you've *seen* drop, outright, in the
  Exchange. No luck required for anything you've already glimpsed.
- Crates also drop free from level-ups, achievements, day streaks and secrets.

**132 collectibles**: 30 colourways, 20 hats, 10 neckwear, 9 eyewear, 12 desk items,
20 keyboards, 9 backdrops, 12 soundpacks, 10 species.

### How long it all takes

Progression is tuned against a simulation (`npm run economy`) rather than guesswork.
For someone typing ~10,000 keystrokes a day, median across seven simulated players:

| | |
| --- | --- |
| a quarter of the collection | 6 days |
| half | 2.6 weeks |
| three quarters | 7 weeks |
| all 10 companions | 2.3 months |
| your first uber | 9 weeks |
| everything except uber | 5.1 months |
| three ubers | 4.4 months |
| companion level 50 | 6.3 months |
| all 18 ubers | 11.4 months |

How you spend barely changes this: a player who never buys a Mystery Egg and hunts
ubers from day one sees their first only ~1 month sooner. Nothing is ever forced —
`tools/economy.js` can model any spending policy (`mixed`, `eggs`, `star`).

The level curve is the real pacing lever — every level grants a crate, so it, not the
shop prices, sets the tempo of the whole game.

### Uber

One tier sits outside all of that. Per pull, **uber** drops at roughly **1 in 26** from a
Starlight Crate, 1 in 200 from a Cozy, and 1 in 2,000 even from a Scrap — so every crate
is at least a lottery ticket.

They are deliberately outside the economy: **no pity counter can conjure one**, pity can
never *demote* a natural uber roll down to epic, and **they cannot be bought in the
Exchange at any price**. Rolling is the only way. A duplicate pays 500 Shinies.

There are thirteen:

**Tamago** — shared by every animal. The original: one ink at four densities, exactly
like a monochrome segment LCD. Everything else is species-locked, and only ever appears
on the friend it belongs to:

| Friend | Uber | |
| --- | --- | --- |
| Momo | **Nekomata** | midnight fur, spirit-fire eyes — the two-tailed yokai |
| Pip | **Golden Dart** | poison-dart warning colours turned all the way up |
| Otto | **Constellation** | night sky caught in feathers, moon-gold beak |
| Nori | **Abyssal Bloom** | deep-sea translucence, gills that glow magenta |
| Biscuit | **Inari** | shrine-fox white, vermilion and gold |
| Tofu | **Moonmochi** | pearlescent, like the moon rabbit's rice cake |
| Ember | **Molten Core** | obsidian scales with the fire showing through the cracks |
| Waffles | **Yuzu Onsen** | sunset over a hot spring, steam and all |
| Pengu | **Borealis** | polar night with the lights out over the ice |
| Kiko | **Kitsunebi** | foxfire — the flame that follows the trickster |

An equipped uber trails tinted motes on the desktop, gets an animated shimmer in the
menus, and lands with an eight-note chord you will not mistake for anything else.

Seven more uber items are **shared** rather than species-locked — a hat isn't an animal,
so locking one made no sense. These are the only accessories in the game that draw live
each frame instead of from a baked sprite, because a hat that doesn't move can't justify
the tier:

| | | |
| --- | --- | --- |
| **Tamago Shell** | backdrop | Not a picture behind your friend — a shell *around* them. The LCD panel is drawn under the scene and the plastic body over the top, so the companion is genuinely inside the screen. Pairs with the Tamago palette. |
| **Orrery** | hat | Three bodies on tilted orbits above the head. The one passing behind dims. |
| **Starcloak** | neck | A cape of night sky, with stars that drift across it. |
| **Prism Visor** | eyewear | A refracted spectrum that shifts faster the harder you type. |
| **Wisp** | desk | A small familiar that hovers by the keyboard, trails motes, perks up when you type, and blinks when your companion does. |
| **Grand** | keyboard | A miniature piano. Full-length ivories with the sharps between them, a brass sustain rail for the long key, and a note that drifts up off every stroke. |
| **Null** | keyboard | There is no keyboard. It is *projected* onto the desk — every key an empty outline until you put a finger through it, and the whole thing brighter the faster you go. |

### Keyboards

The thing they're actually typing on is a cosmetic in its own right — twenty boards,
equipped per companion like any other item, so Momo and Ember don't have to share a desk
setup.

The **long key sits at the back of the deck**, under the paws. It used to be a two-pixel
lip along the front, where a press was hidden behind the desk edge: the one key you hit
hundreds of times an hour was the only one you couldn't see light up. It now runs on its
own channel — its whole length lights at once, in a colour of its own, with a halo no
letter key gets, and it fades slower than the letters so a space still reads as the beat
between words at speed.

Most boards also **throw something off with every stroke**, fired from the exact cap you
hit and drawn over the paws so nothing happens behind a wrist:

| | | |
| --- | --- | --- |
| **Stock Board** | starter | The one you start on. Letter keys still take their colour from whichever window you're typing in. |
| **Cream Dome** · **Slate Compact** | common | Beige office rubber-dome; graphite low-profile with an orange long key. |
| **Cardboard Prototype** | common | Corrugated, taped together, sheds crumbs. No status lights, because it's cardboard. |
| **Mint Chip** | common | Mint deck, chocolate long key, flecks in the caps. |
| **Bubblegum** | uncommon | Pastel pink and mint. Blows bubbles that wobble up and pop. |
| **Blue Clacker** | uncommon | Mechanical: caps travel a pixel when struck, and puff air out of the housing. |
| **Tidepool** | uncommon | Water that never quite settles, and a ring that spreads from every keystroke. |
| **Hanami** | uncommon | Dark wood and blossom. Petals don't rise — they get knocked loose and drift down. |
| **Arcade Cab** | uncommon | Round buttons, marquee lights chasing faster the harder you go, chunky pixels popping out. |
| **Underwood** | rare | Typewriter: round keys on stalks, an inked ribbon across the frame, a brass return bar. |
| **Forge** | rare | Idle it's a black brick; at speed the cracks light from underneath and it throws embers. |
| **Frostbite** | rare | Rime creeps in from the corners while you're idle and melts back as you type. |
| **Green Screen** | rare | Phosphor, scanlines, and a beam sweeping the deck. Strokes tear sideways as they climb. |
| **Neon Runner** | rare | An underglow strip along the front lip, cycling hue, brighter under your hands. |
| **Glass Deck** | epic | Frosted acrylic — the desk shows through it — with light rippling out from each key. |
| **Nebula** | epic | A piece of sky under the plate. Every stroke is a four-point starburst. |
| **Clockwork** | epic | Brass gears under a smoked pane, geared to each other and to how fast you're typing. |
| **Grand** · **Null** | uber | See below. |

### Sound

Twelve soundpacks, all synthesised live with WebAudio — no sample files. Soft Membrane,
Blue Switches, Deep Thock, Typewriter (with a carriage bell on Enter), Bubbles, Music Box
(every key is a note in a pentatonic scale), 8-Bit, Tiny Paws, Crystal, Deep Space,
Rainfall, and Silence.

### Secrets

Twelve hidden input sequences with real payouts. The Konami code works. So does typing
your companion's name. `sudo`, `rm -rf`, `hello world`, `qwertyuiop`, and some others
you'll have to find.

---

## Desktop behaviour

- **Always on top** — pinned above every window, on every desktop, over fullscreen apps,
  and re-asserted every 3 seconds so nothing can bury it.
- **Fully transparent** — the window composites straight onto your wallpaper. The status
  bars float over the pet and fade out when your mouse goes still.
- **Click-through** (`Alt+Shift+C`) — let clicks pass to whatever's behind.
- **Alt+Shift+B** — toggle the menu from anywhere.
- Tray icon for all of the above.

Drag the pet itself to move it. Pixel scale is adjustable from 2× to 8×.

---

## Save files

**Settings → Save file → Export** writes a `.buddysave` you can carry between machines.
Import it anywhere.

Saves are **encrypted at rest**, so you can't open one in a text editor and nudge a
number — a modified file is detected and refused rather than silently loaded.

> **Be clear on what this is.** The key is derived from a constant that ships inside
> `src/js/game/crypto.js`. Anyone willing to read that file can decrypt a save. This is
> unavoidable for offline software with portable saves — there is nowhere to hide a
> secret. It's tamper-proofing against idle temptation, not security against an attacker.

---

## Privacy

The app needs a system-wide keyboard hook to do its one job. Here is exactly what it
does with it:

- Key **identities** are forwarded to the UI, counted, matched against trigger words in
  a 40-character rolling buffer, and dropped.
- **Nothing typed is written to disk.** The save file contains counts and totals — keys,
  words, points — never content.
- **Nothing leaves your machine.** The window has a Content Security Policy of
  `connect-src 'none'`, cannot navigate, and cannot open windows.
- Context multipliers read **only the foreground window's title**, held in a single
  variable that's overwritten every poll. Turn it off in Settings and nothing is read
  at all.

That is the whole story as shipped. One optional feature changes part of it, and only
if you switch it on.

### The journal writer (off by default)

By default your companion's journal entries come from lines written by hand, filled in
from counters the game already keeps. Turn on **Settings → Who writes the journal** and
a small language model — running *inside this process*, via `node-llama-cpp` — writes
each entry itself, in that animal's voice, from what you actually typed.

What that changes, exactly:

- Your keystrokes are held in **memory only**, in a rolling 20-minute buffer capped at
  6000 characters. `main/muse/capture.js` has no `fs` import, and a test fails the build
  if one ever appears.
- **They still never leave the machine.** Inference happens on a thread in this process.
  There is no server, no socket, no localhost port, no account, no telemetry.
- Password managers, sign-in and 2FA pages, banking sites, private-browsing windows and
  Typing Buddy itself are **never captured at all** — the buffer switches off while any
  of them is in front, matched on the foreground window title.
- Anything shaped like a secret — provider API keys, bearer tokens, JWTs, card numbers,
  long digit runs, high-entropy blobs — is stripped before the model is shown anything.
- Only the **finished entry** is saved: your friend's prose about the session, not the
  session. Entries it wrote are marked `✒` in the journal.
- "Forget everything right now" empties the buffer on the spot, and so does switching
  the feature off.

The one thing that touches the network is a **one-time weights download**, which you
trigger by hand and which sends nothing but the request for the file. Point it at a
`.gguf` you already have and the app never opens a socket at all.

**The model is not resident while you work.** It is loaded when an entry is due —
about once every twenty-five minutes, for a second or two — and unloaded ninety seconds
later. Measured in Electron with the 3B:

| | resident |
|---|---|
| idling, writer switched on | 63 MB |
| while writing an entry | 2.2 GB |
| ninety seconds after | 341 MB |

That last figure is the honest one: unloading gives back the weights but about
280 MB of allocator and GPU backend never returns to the OS until you quit. If you
want the pet to stay at 63 MB flat, use the 1.5B (1.3 GB peak) or leave the feature
off — the hand-written entries cost nothing.

Each animal's voice lives in `main/muse/personas/<species>.md`, alongside a shared
`ANTI-AI.md` of tells to avoid. Both are plain Markdown — edit them and hit reload.

### A note on antivirus

Windows Defender will quarantine standalone key-server executables on sight — which is
correct behaviour on its part. This app therefore uses `uiohook-napi`, a native `.node`
addon that can only run inside this process, rather than a free-floating binary. If
you'd previously installed something that shipped a `WinKeyServer.exe`, that's why it
vanished.

---

## Development

```bash
npm run check      # 248-check headless suite: art, render, scoring, crates, crypto, UI
npm run art        # dump every species as ASCII, for reviewing the pixel work
npm run economy    # simulate progression and print days-to-milestone

node tools/dump.js cat                     # one species
node tools/dump.js acc                     # accessories
node tools/boards.js                       # contact sheet of the keyboard line
node tools/economy.js 10000 900 1 25 mixed # keys/day, days, uber-odds ×, trials, policy
powershell -ExecutionPolicy Bypass -File tools\clicktest.ps1   # drive the real UI with real clicks
```

`economy.js` exists because progression is impossible to eyeball. It runs simulated
players through the real Scorer, the real level curve and the real crate tables. It has
already caught three things intuition got wrong: income is ~40–67 points per keystroke
(word bonuses dominate), the level curve — not shop prices — sets the pace of the entire
game, and an early scarcity-pricing design produced *zero* ubers in 400 days by taxing
the exact phase where you're only hunting them.

### Layout

```
main/          Electron main process
  main.js        window, global key hook, foreground-title watcher, tray
  preload.js     the entire main<->renderer bridge (small on purpose)
  foreground.ps1 Windows title watcher
src/
  index.html
  css/app.css
  js/art/
    pixbuf.js       indexed pixel framebuffer, shape DSL, auto outline + shading
    palettes.js     slot -> hex, 19 colourways
    species.js      the ten animals
    faces.js        hand-drawn eyes / brows / mouths
    accessories.js  hats, neckwear, eyewear, desk clutter
    renderer.js     scene compositor, backdrops, keyboards, FX, 3x5 pixel font
    anim.js         moods, idle routines, word triggers, secret sequences
  js/game/
    crypto.js       ChaCha20 + SHA-256, both synchronous
    state.js        save data
    scoring.js      points, combo, flow, context, levels
    lootbox.js      crates, rarity, pity, dupes
    achievements.js
    audio.js        soundpacks + species voices
    input.js        keystroke normalisation
  js/ui.js        menus, wardrobe, crate ceremony
  js/app.js       bootstrap + main loop
tools/
  dump.js         render sprites as ASCII
  selftest.js     headless test suite
```

### How the art works

Creatures aren't drawn as sprite sheets. Each species places a handful of shapes
(ellipses, triangles, tapers) into an 80×88 indexed buffer, and then two automatic
passes — `outline()` traces the silhouette, `shade()` applies rim-light and core shadow
from the upper-left — turn that flat shape into finished pixel art. That's what keeps
ten very different animals reading as one coherent set, and it means a new species is
about twenty lines.

Faces are the exception: eyes, brows and mouths are hand-authored pixel-by-pixel, because
that's where readability lives and a generated eye never looks alive. Each carries an
anchor point, so any expression composes onto any species.

Colours are never baked in. Everything is drawn in *palette slots* (`BASE`, `SHADE`,
`BELLY`, `INNER`…) which resolve to hex at blit time — which is why 19 colourways cost
nothing extra.
