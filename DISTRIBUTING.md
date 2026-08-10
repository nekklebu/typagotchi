# Sending Typing Buddy to someone

It's just a zip. There's no installer and no build step — the launcher scripts
install dependencies on first run.

## Make the zip

From the folder *above* `typing-buddy`:

```bash
cd /c/Users/kjkjk && zip -r typing-buddy.zip typing-buddy -x "typing-buddy/node_modules/*" "typing-buddy/.models/*" "typing-buddy/*.log" "typing-buddy/*.err" "typing-buddy/.git/*"
```

That lands around **1 MB**. The four exclusions matter:

- **`node_modules/`** — this is the important one. Two dependencies are native
  binaries compiled per platform (`uiohook-napi` for the key hook,
  `node-llama-cpp` for the journal writer). Windows binaries will not run on a
  Mac. Ship the source and let her `npm install` pull the right ones.
- **`.models/`** — ~3 GB of model weights from my benchmarking. She downloads
  her own from inside the app, and only if she wants that feature.
- **`*.log` / `*.err`** — scratch output from testing.

## What Kay does

1. **Install Node.js** if she doesn't have it — <https://nodejs.org>, the LTS
   button. This is the only prerequisite.
2. Unzip anywhere.
3. **Windows:** double-click `run.bat`. **macOS:** `chmod +x run.sh` once, then
   `./run.sh` from Terminal.

First launch spends a couple of minutes on `npm install` (it pulls Electron,
~100 MB, so she needs to be online). Every launch after that is instant and
needs no Node at all.

## Tell her about these three things first

**It reads your keyboard globally.** That's the whole point — the companion
types along with you wherever you are. It's worth saying out loud before she
runs it rather than after. Nothing typed is written to disk or sent anywhere;
the Privacy section of `README.md` is specific about what's kept and for how
long, and it's short.

**Windows will probably warn.** SmartScreen flags zips from the internet —
"More info" then "Run anyway". Defender has also been known to quarantine
standalone key-server executables; this app deliberately doesn't ship one (see
the antivirus note in `README.md`), but a first-run warning wouldn't be strange.

**macOS needs one permission and one unquarantine.** Gatekeeper tags anything
downloaded, so if the app refuses to start:

```bash
xattr -dr com.apple.quarantine /path/to/typing-buddy
```

Then the key hook needs **System Settings → Privacy & Security → Accessibility**,
with *Terminal* ticked (that's what's launching it, not the app itself). Without
it the pet appears but never reacts to typing. macOS usually prompts on first
launch; if it doesn't, add it by hand.

## Two things that are per-machine, not in the zip

**Her save.** Progress lives in Electron's `userData`, not the project folder,
so unzipping a fresh copy doesn't wipe anything. To compare collections, use
**Settings → Save file → Export** and send each other the `.buddysave`.
Importing replaces the whole save, so export yours first.

**The journal model.** Off by default and not bundled — the zip stays 1 MB.
If she wants her companion writing its own entries, that's **Settings → Who
writes the journal**, which downloads ~2 GB the first time. The hand-written
entries work fine without it, so it's not needed to test anything else.

## If something breaks

`npm run check` runs the full self-test — 189 checks, no window required. It's
the fastest way for her to tell you whether the install is broken or the app is.

`run.bat --buddy-debug` (or `npm start -- --buddy-debug`) turns on verbose
logging in the console.

## When you want to send an updated copy

Same zip, same exclusions. She unzips over the top and runs it again — `npm
install` is skipped when `node_modules` is already there, so it starts straight
away. If you've changed dependencies, tell her to delete `node_modules` first.
