# Friend Studio

A tool for drawing new Typagotchi companions. **It is not part of the game.** The
game doesn't know it exists and doesn't load anything from it — this is a
workbench that happens to sit in the same repository.

Open `studio/index.html` in a browser. There's nothing to install and no server
to run.

```bash
start studio/index.html
```

It does borrow the game's art modules from `../src/js/art/`. That's deliberate:
a friend drawn here goes through the *same* outline pass, the same shading, the
same palettes and the same accessory fitting as a built-in one, so the preview
is the real thing rather than an impression of it. The cost is that the studio
sits next to the game rather than being fully portable — move it and take
`src/js/art/` with it.

---

## The one idea you need

**You paint roles, not colours.**

Every pixel stores a palette *slot* — "fur", "belly", "ear inside", "beak" —
and the colour is decided at draw time. That's what lets one drawing wear all
thirty colourways, and it's why the paint list on the left says `Fur / skin`
rather than `orange`.

**Draw flat.** The outline and the light/shadow are added automatically by the
pipeline. Art that already has an outline drawn on it gets outlined a second
time and comes out muddy. The grid shows your flat silhouette; the preview on
the right shows what it becomes.

---

## Layers

| Layer | What it is |
|---|---|
| **back** | Tail, wings. Drawn behind the body and swayed automatically. |
| **body** | The seated torso. |
| **body ink** | Marks on top of the *finished* body — applied after shading. |
| **head** | The head. Sockets and accessory placement are measured off this. |
| **head ink** | Whiskers, nostrils, stripes. Also after shading. |
| **front** | Ears, horns, tufts. Painted *again* over headwear, so hats sit under them. |

The two `ink` layers exist because the pipeline runs them after the shading
pass — that's what keeps a whisker crisp instead of getting a rim-light.

**`Front layer is the top of the head`** (in the Face panel) is off by default
and should usually stay off. Ears and horns are things a hat goes *over*, so
they're excluded when working out where a hat sits. Turn it on only when the
front layer genuinely *is* the highest part of the head — a frog's eye bulges —
so hats rest on it instead of being placed at skull level, which on a frog is
eye level.

---

## The face is not drawn

Eyes, mouth and brows are printed on top from the numbers in the Face panel and
from the eye/mouth *styles*. You position them with the sliders; the pink boxes
on the grid show where the eyes will land. Draw the head around them.

---

## Accessories

The Try-things-on panel equips real hats, neckwear and eyewear. These place
themselves from the head you drew — crown, eye line, neck and width are measured
off the sprite. **If a hat sits wrong, that's the head telling you something**,
usually that the crown or the eye line isn't where you think it is. The readout
under the preview shows the measured sockets.

---

## Files

- **Save .friend.json** — your friend, layers stored as charmaps. Diffable,
  and editable in a text editor if you'd rather.
- **Open…** — load one back.
- **Start from a friend** — open a *copy* of one of the ten built-ins. Saving
  never touches the game.
- **Copy source** — a species entry to paste into `src/js/art/species.js`, which
  is how a friend actually joins the game.
- **PNG** — a portrait of the current preview.

### Regenerating the built-in library

```bash
node tools/export-friends.js
```

Writes `studio/friends/*.friend.json` plus `library.js` (the picker loads that
one via a `<script>` tag, because `fetch()` of a local file is blocked on
`file://`).

Re-run it after changing any species art. `npm run check` asserts that every
exported friend rebuilds **pixel-for-pixel**, sockets included — so if you add a
drawing step and forget to export it, the suite says so rather than the friends
quietly losing a detail.

---

## Keys

| | |
|---|---|
| `B` `E` `G` `L` `R` `O` `I` | pencil, eraser, fill, line, rect, ellipse, picker |
| `.` `2` `b` `i` `a` `e` `w` `c` | pick a paint role |
| `M` | mirror |
| `[` `]` | previous / next layer |
| `Ctrl+Z` / `Ctrl+Shift+Z` | undo / redo |
| `Ctrl+S` | save |
| right-click | erase |

Mirror is on by default — most of these creatures are symmetric about the head
centre, and it roughly halves the work.
