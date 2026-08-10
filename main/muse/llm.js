/* =============================================================
   llm.js — the embedded model
   -------------------------------------------------------------
   llama.cpp runs *in this process* via node-llama-cpp. There is
   no server, no socket, no localhost port — inference happens on
   a thread inside Electron's main process and the transcript
   never leaves the address space it was captured in.

   The one thing that touches the network is a one-time weights
   download, which the user triggers explicitly and which sends
   none of their data. Point `modelPath` at a .gguf you already
   have and the app never opens a socket at all.

   The model is loaded lazily and unloaded again after a few idle
   minutes, so a desktop pet that writes four diary entries a day
   isn't holding a gigabyte of weights hostage in between.
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

/* Small instruction-tuned models, Apache-2.0 or equivalent, single-file GGUF.
   Anything much under a billion parameters loses the persona halfway through
   a sentence, which is the whole point of the feature. */
const MODELS = {
  tiny: {
    id: 'tiny', label: 'Qwen2.5 0.5B',
    uri: 'hf:bartowski/Qwen2.5-0.5B-Instruct-GGUF:Q4_K_M',
    approxMB: 400, ram: '0.7 GB',
    blurb: 'Smallest. Loses the voice halfway through a sentence — take it only if disk is tight.',
  },
  small: {
    id: 'small', label: 'Qwen2.5 1.5B',
    uri: 'hf:bartowski/Qwen2.5-1.5B-Instruct-GGUF:Q4_K_M',
    approxMB: 1100, ram: '1.3 GB',
    blurb: 'Holds a persona, but pads and flatters. Half the disk of the 3B for noticeably worse writing.',
  },
  large: {
    id: 'large', label: 'Qwen2.5 3B',
    uri: 'hf:bartowski/Qwen2.5-3B-Instruct-GGUF:Q4_K_M',
    approxMB: 2000, ram: '2.2 GB',
    blurb: 'The one worth having. Shorter, sharper, and it actually sounds like the animal. Same speed as the 1.5B.',
  },
};

const DEFAULT_MODEL = 'large';

/*
   How long the weights stay resident after writing. Measured in Electron with
   the 3B: idle 63 MB, loaded 2.2 GB, and unloading gives back all but ~280 MB
   of allocator and Vulkan backend that never returns to the OS.

   This was four minutes, which bought nothing — entries are gated to one per
   twenty minutes, so the model could never still be warm when the next one came
   due. It was holding two gigabytes to save a reload that cannot happen. Ninety
   seconds still covers a burst of journal events firing together, and the 6-8s
   reload is invisible: generation is async and the entry queues for the writing
   animation regardless.
*/
const IDLE_UNLOAD_MS = 90 * 1000;
const IDLE_CHECK_MS = 30 * 1000;

/* Room to actually say something. This was 72 tokens and "under 180 characters",
   both tuned against the 1.5B, which rambled the moment it was given slack. The
   3B does not, and those limits stayed put long after it became the default —
   which is most of why entries read clipped. */
const MAX_TOKENS = 200;
const MAX_ENTRY = 600;

class Muse {
  constructor(opts) {
    this.dir = opts.modelDir;
    this.personaDir = opts.personaDir;
    this.modelPath = null;        // explicit .gguf path, if the user set one
    this.modelId = DEFAULT_MODEL;
    this.llama = null;
    this.model = null;
    this.context = null;
    this.loading = null;
    this.lastUsed = 0;
    this.busy = false;
    this.lastError = null;
    this.personaCache = {};
    this.idleTimer = setInterval(() => this.unloadIfIdle(), IDLE_CHECK_MS);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  /* node-llama-cpp is ESM; this file is CJS. Dynamic import bridges it. */
  async lib() {
    if (!this._lib) this._lib = await import('node-llama-cpp');
    return this._lib;
  }

  // ---- persona files ------------------------------------------------
  persona(id) {
    if (this.personaCache[id]) return this.personaCache[id];
    const read = f => {
      try { return fs.readFileSync(path.join(this.personaDir, f), 'utf8'); }
      catch (e) { return ''; }
    };
    const text = read(id + '.md');
    if (!text) return null;
    const sec = sections(text);
    const anti = sections(read('ANTI-AI.md'));
    this.personaCache[id] = {
      name: (text.match(/^#\s*([^—\-\n]+)/) || [, 'you'])[1].trim(),
      who: (sec.who || '').replace(/\s+/g, ' ').trim(),
      voice: sec.voice || '',
      never: (sec.never || '').replace(/\s+/g, ' ').trim(),
      examples: quoted(sec.examples || ''),
      // the long form is documentation; the compact block is what ships
      antiAI: quoted(anti.compact || '').join('\n') || anti.compact || '',
      persona: text,
    };
    return this.personaCache[id];
  }
  reloadPersonas() { this.personaCache = {}; }

  // ---- model file ---------------------------------------------------
  resolvedPath() {
    if (this.modelPath && fs.existsSync(this.modelPath)) return this.modelPath;
    const dir = this.dir;
    if (!fs.existsSync(dir)) return null;
    // any .gguf in the model dir — resolveModelFile names them by repo+quant
    const files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.gguf'));
    if (!files.length) return null;
    const exact = this.exactFile(files);
    return path.join(dir, exact || files[0]);
  }

  /** The file matching the currently selected size, if it is actually here. */
  exactFile(files) {
    const size = ((MODELS[this.modelId] || {}).label || '').match(/([\d.]+B)/i);
    if (!size) return null;
    return files.find(f => f.toLowerCase().includes(size[1].toLowerCase())) || null;
  }

  /**
   * True when we are about to run a different model than the one selected.
   * Worth surfacing: picking "3B" while only the 1.5B is downloaded used to
   * silently run the 1.5B, so the setting appeared to take effect and did not.
   */
  mismatched() {
    if (this.modelPath) return false;                 // an explicit file is the choice
    const file = this.resolvedPath();
    if (!file) return false;
    return path.basename(file) !== this.exactFile([path.basename(file)]);
  }

  hasModel() { return !!this.resolvedPath(); }

  /** One-time weights fetch. Sends nothing but the request for the file. */
  async download(modelId, onProgress) {
    const spec = MODELS[modelId] || MODELS[DEFAULT_MODEL];
    const { resolveModelFile } = await this.lib();
    fs.mkdirSync(this.dir, { recursive: true });
    const file = await resolveModelFile(spec.uri, {
      directory: this.dir,
      onProgress: p => {
        if (!onProgress || !p || !p.totalSize) return;
        onProgress({
          downloaded: p.downloadedSize, total: p.totalSize,
          pct: Math.round((p.downloadedSize / p.totalSize) * 100),
        });
      },
    });
    this.modelId = modelId;
    this.modelPath = file;
    return file;
  }

  // ---- lifecycle ----------------------------------------------------
  async ensure() {
    if (this.model) { this.lastUsed = Date.now(); return true; }
    if (this.loading) return this.loading;
    const file = this.resolvedPath();
    if (!file) { this.lastError = 'no model file'; return false; }

    this.loading = (async () => {
      try {
        const { getLlama } = await this.lib();
        this.llama = this.llama || await getLlama();
        this.model = await this.llama.loadModel({ modelPath: file });
        this.lastUsed = Date.now();
        this.lastError = null;
        console.log('[buddy] muse: loaded ' + path.basename(file) +
          ' (gpu=' + (this.llama.gpu || 'cpu') + ')');
        return true;
      } catch (e) {
        this.lastError = String(e && e.message || e);
        console.warn('[buddy] muse: load failed —', this.lastError);
        await this.unload();
        return false;
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  async unload() {
    try { if (this.model) await this.model.dispose(); } catch (e) { }
    this.model = null;
  }
  async unloadIfIdle() {
    if (!this.model || this.busy) return;
    if (Date.now() - this.lastUsed > IDLE_UNLOAD_MS) {
      await this.unload();
      console.log('[buddy] muse: unloaded model after idle');
    }
  }
  async dispose() {
    clearInterval(this.idleTimer);
    await this.unload();
    try { if (this.llama) await this.llama.dispose(); } catch (e) { }
  }

  // ---- generation ---------------------------------------------------
  /**
   * Write one journal entry. `ctx` carries the redacted transcript and a few
   * session numbers; nothing here is written to disk by this module.
   */
  async write(speciesId, ctx) {
    if (this.busy) return null;
    const p = this.persona(speciesId);
    if (!p) return null;
    if (!(await this.ensure())) return null;

    this.busy = true;
    this.lastUsed = Date.now();
    let context = null;
    try {
      const { LlamaChatSession } = await this.lib();
      /* A fresh context per entry. Reusing one across species leaked the
         previous animal's KV cache into the next: the first entry read
         beautifully and every one after it decayed into a status report,
         with one that just echoed the prompt header back. Contexts are
         cheap once the weights are resident; correctness is not. */
      context = await this.model.createContext({ contextSize: 3072 });
      const session = new LlamaChatSession({
        contextSequence: context.getSequence(),
        systemPrompt: buildSystem(p),
      });
      const shots = fewShot(p);
      if (shots.length) {
        session.setChatHistory([{ type: 'system', text: buildSystem(p) }].concat(shots));
      }
      const ask = buildUser(ctx);
      /* clean() is deliberately strict — it throws away anything that reads
         like a report, invents a figure, or gets coarse. At this model size a
         fair share of drafts fail one of those, so ask a few times rather than
         giving up on the first miss. Each attempt is well under a second once
         the weights are resident. */
      let text = null;
      for (let attempt = 0; attempt < 3 && !text; attempt++) {
        const draft = await session.prompt(ask, {
          temperature: 0.9,
          topP: 0.9,
          maxTokens: MAX_TOKENS,
          repeatPenalty: { penalty: 1.15, frequencyPenalty: 0.3 },
          customStopTriggers: ['\n\n', '\nUser:', '\n#'],
        });
        text = clean(draft, ask);
        if (!text) session.setChatHistory(
          [{ type: 'system', text: buildSystem(p) }].concat(fewShot(p)));
      }
      try { session.dispose(); } catch (e) { }
      if (!text) this.lastError = 'nothing usable after 3 attempts';
      return text;
    } catch (e) {
      this.lastError = String(e && e.message || e);
      console.warn('[buddy] muse: generation failed —', this.lastError);
      return null;
    } finally {
      try { if (context) await context.dispose(); } catch (e) { }
      this.busy = false;
    }
  }

  status() {
    return {
      available: true,
      hasModel: this.hasModel(),
      modelId: this.modelId,
      modelPath: this.resolvedPath(),
      mismatched: this.mismatched(),
      loaded: !!this.model,
      busy: this.busy,
      gpu: this.llama ? (this.llama.gpu || 'cpu') : null,
      error: this.lastError,
      models: MODELS,
    };
  }
}

// ---- prompt assembly -------------------------------------------------
/*
   The first version of this handed the model a bulleted stat sheet in the
   third person and asked for a diary entry. It dutifully wrote back a stat
   sheet in the third person: "They were here for 78 minutes, maintaining a
   typing speed of approximately 64 words per minute." Small models mirror
   the register they are given, so the fix is not more rules — it is to stop
   giving it numbers at all. An animal on a desk does not have a clock or a
   word counter. It has a sense of how long that felt.
*/
function buildSystem(p) {
  return [
    'You are ' + p.name + '. ' + p.who,
    'You live on this person\'s desk and watch them work. You keep a private notebook',
    'about them. Write today\'s entry.',
    '',
    'How you write:',
    p.voice,
    '',
    p.never ? 'Never: ' + p.never : '',
    '',
    p.antiAI,
    '',
    'Two to four sentences. Fasten on one or two things you actually saw and have a',
    'reaction to them — the specific over the general every time. Do not inventory',
    'the session; a list of everything that happened is not a diary entry.',
    'You may count things you watched happen — how many times they deleted a line,',
    'how often they typed the same word. You cannot read a clock face or a',
    'speedometer, so never give a time of day or a typing speed.',
    'Write the entry and nothing else.',
  ].filter(l => l !== '').join('\n');
}

/* Three worked examples in the animal's own voice, shown as real turns rather
   than quoted inside the system prompt. At this size, few-shot beats
   instruction by a mile: the entries below are hand-written and none of them
   parrots its prompt back, which is the single habit we are trying to break. */
/* Last thing the model reads before it answers, which at this size is the
   instruction it actually obeys. Without it every persona tried to cram every
   fact into one sentence and came out sounding like a status report. It closes
   the worked examples too, so the real turn looks like the ones it learned from. */
const CLOSER = 'Write your entry. Pick the things worth writing down — not all of them.';

const SHOTS = [
  ['It is late. Properly late.',
    'They were here a good long stretch.',
    'The tapping was quick and did not let up much.',
    'They went back and rubbed out what they had written 14 times.',
    '',
    'Scraps of what they wrote:',
    '· ok that should do it, one more pass then bed',
    '· why is this still coming back empty',
    '', CLOSER].join('\n'),
  ['It is morning.',
    'They only sat down for a moment.',
    'The tapping was slow, with long gaps where nothing happened.',
    'One of the words was "reschedule". You have not seen that one before.',
    '',
    'Scraps of what they wrote:',
    '· hi, sorry for the late reply',
    '· sounds good, thanks',
    '', CLOSER].join('\n'),
  ['It is the middle of the day.',
    'They did not get up for hours.',
    'They typed the word "paragraph" 6 times.',
    '',
    'Scraps of what they wrote:',
    '· the first paragraph still is not right',
    '· the first paragraph still is not right either',
    '· fine. starting over',
    '', CLOSER].join('\n'),
];

function fewShot(p) {
  const history = [];
  for (let i = 0; i < Math.min(3, p.examples.length); i++) {
    history.push({ type: 'user', text: SHOTS[i] });
    history.push({ type: 'model', response: [p.examples[i]] });
  }
  return history;
}

/** Split a markdown file into its `## Section` bodies, keyed lowercase. */
function sections(md) {
  const out = {};
  const parts = String(md || '').split(/^##\s+/m);
  for (const part of parts.slice(1)) {
    const nl = part.indexOf('\n');
    if (nl === -1) continue;
    out[part.slice(0, nl).trim().toLowerCase()] = part.slice(nl + 1).trim();
  }
  return out;
}

/** Pull blockquote entries, rejoining ones that wrapped across lines. */
function quoted(block) {
  const entries = [];
  let buf = '';
  for (const raw of String(block || '').split('\n')) {
    const m = raw.match(/^\s*>\s?(.*)$/);
    if (!m) { if (buf) { entries.push(buf); buf = ''; } continue; }
    const line = m[1].trim();
    if (!line) { if (buf) { entries.push(buf); buf = ''; } continue; }
    buf = buf ? buf + ' ' + line : line;
    if (/[.!?…]$/.test(buf)) { entries.push(buf); buf = ''; }
  }
  if (buf) entries.push(buf);
  return entries;
}

/* Everything the model is told about the session, in terms an animal could
   plausibly have perceived. No figures survive this function. */
function buildUser(ctx) {
  const lines = [];
  if (ctx.hour !== undefined) lines.push(describeHour(ctx.hour));
  if (ctx.minutes) lines.push(describeSpan(ctx.minutes));
  const speed = describeSpeed(ctx.wpm);
  if (speed) lines.push(speed);
  if (ctx.apps && ctx.apps.length > 1) {
    lines.push('They kept moving between ' + joinList(ctx.apps) + '.');
  }
  const seen = facts(ctx);
  if (seen.length) {
    lines.push('');
    lines.push('Things you noticed. Each is separate from the others:');
    for (const f of seen) lines.push(f);
  }

  lines.push('');
  lines.push('Scraps of what they wrote:');
  for (const seg of ctx.segments || []) {
    lines.push('· ' + seg.text.replace(/\s+/g, ' ').slice(0, 220));
  }

  /* What it already said. Without this every entry is written as though it were
     the first one it had ever kept — the same observations arrive again a day
     later in slightly different words, which is exactly how a diary stops
     reading like a diary. */
  const recent = (ctx.recent || []).filter(Boolean).slice(-4);
  if (recent.length) {
    lines.push('');
    lines.push('Your last entries, oldest first. Do not repeat them — if something has');
    lines.push('carried on or changed since, say so; otherwise write about something else:');
    for (const r of recent) lines.push('· ' + String(r).replace(/\s+/g, ' ').slice(0, 240));
  }

  lines.push('');
  lines.push(CLOSER);
  return lines.join('\n');
}

const STOP = new Set(('the and that this with have from they what your then just been will '
  + 'would could should about there here them thing when where because into more than some '
  + 'like know think want need make made does done back over only also very much still even '
  + 'okay yeah sure right well going gonna '
  // long but unremarkable — the curio is supposed to be a word worth collecting
  + 'everything something anything nothing everyone someone anyone actually probably '
  + 'basically obviously definitely different important interesting together remember '
  + 'question sometimes another yourself myself without already anymore whatever however '
  + 'therefore honestly seriously everywhere somewhere').split(' '));

/**
 * Things the animal could genuinely have watched happen, and counted.
 *
 * This exists because the personas count things — "you deleted that line four
 * times", "you said it nine times" — and a rule forbidding numbers put the
 * model in contradiction with its own examples, which it resolved by making
 * numbers up. The honest line is not "no numbers", it is that a pet can count
 * events it witnessed but cannot read an instrument.
 */
function facts(ctx) {
  const out = [];
  const text = (ctx.segments || []).map(s => s.text).join(' ').toLowerCase();
  const words = text.match(/[a-z][a-z'-]{3,}/g) || [];

  const freq = {};
  for (const w of words) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
  const ranked = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);

  if (ranked.length && freq[ranked[0]] >= 4) {
    out.push('· a word they kept typing: "' + ranked[0] + '" (' + freq[ranked[0]] + ' times)');
  }
  // Something long and strange — several personas collect words. A word said
  // once is a better find than a word said often, so rarity outranks length.
  const curio = words
    .filter(w => w.length >= 8 && !STOP.has(w))
    .sort((a, b) => (freq[a] - freq[b]) || (b.length - a.length))[0];
  if (curio && curio !== ranked[0]) {
    out.push('· a word you have never seen before: "' + curio + '"');
  }
  /* Labelled, not phrased as prose. Two similar-sounding sentences got welded
     together — the model reported a word being "crossed out 96 times" when 96
     was the number of corrections and had nothing to do with the word. */
  if (ctx.corrections >= 3) {
    out.push('· times they rubbed something out: ' + ctx.corrections);
  }
  /* Gaming, or a shortcut spree. The keys themselves were binned as unreadable,
     but the fact of it is a real thing your companion sat through, and more
     interesting than "wwwaaassssdd" was ever going to be. */
  if (ctx.noise && ctx.noise.keys >= 60) {
    out.push('· a stretch where they just hammered the same few keys, not writing anything');
  }
  return out;
}

function describeHour(h) {
  if (h < 5) return 'It is the middle of the night. Everything else is asleep.';
  if (h < 8) return 'It is very early. The light is still thin.';
  if (h < 12) return 'It is morning.';
  if (h < 17) return 'It is the middle of the day.';
  if (h < 21) return 'It is evening. The light has gone orange.';
  return 'It is late. Properly late.';
}
function describeSpan(m) {
  if (m < 12) return 'They only sat down for a moment.';
  if (m < 35) return 'They were here a little while.';
  if (m < 90) return 'They were here a good long stretch.';
  if (m < 180) return 'They did not get up for hours.';
  return 'They have been here nearly all day.';
}
function describeSpeed(w) {
  if (!w) return null;
  if (w < 30) return 'The tapping was slow, with long gaps where nothing happened.';
  if (w < 55) return 'The tapping was steady.';
  if (w < 80) return 'The tapping was quick and did not let up much.';
  return 'The tapping was very fast. Almost a rattle.';
}
function joinList(a) {
  if (a.length === 2) return a[0] + ' and ' + a[1];
  return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}

/* Register failures. A small model that produces one of these has stopped
   being the animal and started being an assistant, and the hand-written
   template is straightforwardly better than that — so we throw it away and
   let the caller fall back. */
const NOT_A_DIARY = [
  /you watched (them|me)|this is what it was like|scraps? of (what|their)|now write/i,
  /outlines? of (their|the) words|shapes of the words/i,
  /words? per minute|wpm\b/i,
  // "the user" is report voice. "the session" was here too and caught ordinary
  // prose — "the ever-evolving narrative of the session" is florid, not a report.
  /\bthe user\b/i,
  /\bhere is (what|the)\b/i,
  /\bas an? (ai|animal|assistant)\b/i,
  // the labels the facts are given — parroting one back is not an observation
  /a word (they kept typing|you have never seen)|times they rubbed something out/i,
  /things you noticed/i,
  // it cannot read a speedometer, so it cannot comment on the reading either
  /typing speed/i,
  /* The animal does not know it keeps a diary, and does not know it is software.
     'entry' and 'prompt' used to be in here and were far too broad — they binned
     "a singular entry in the writer's lexicon", which is an ordinary word in an
     unrelated sense. */
  /\b(journal|diary|this system|the model|language model)\b/i,
  // emoji: banned outright in ANTI-AI.md, and they leak through anyway
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u,
  // sycophancy. a companion can be pleased; it does not hand out appraisals.
  /\b(you'?re doing (great|well|amazing)|great (job|work)|well done|so proud of you|keep it up|i am (very )?proud of that)\b/i,
];

/* No 'one': in prose it is nearly always a pronoun — "every one", "no one",
   "the one they kept" — and counting it as the figure 1 rejected perfectly
   good entries for using an ordinary English word. */
const NUM_WORDS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** Every figure in the text, digits and words alike, as numbers. */
function figures(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/\d+/g)) out.add(+m[0]);
  for (const m of String(text).toLowerCase().matchAll(/[a-z]+/g)) {
    if (NUM_WORDS[m[0]] !== undefined) out.add(NUM_WORDS[m[0]]);
  }
  return out;
}

/**
 * A count is only charming if it is true. Given a free hand the model invents
 * them — "167 minutes", "174 lines erased" — which is worse than saying nothing,
 * because the whole appeal is that your friend actually watched.
 */
function grounded(text, prompt) {
  const known = figures(prompt);
  for (const n of figures(text)) if (!known.has(n)) return false;

  /* Quotes, but only the ones that make a claim about the person.
     There are two different things here and an earlier version binned both.

       "Today's word: 'frugality'."          — asserts they typed it. They did
                                               not. That is a false statement
                                               about the person, and the whole
                                               appeal is that your friend was
                                               actually watching.

       "A new phrase formed in the hoard:    — Ember naming something. It is a
        'euphoric stagnation'."                dragon that collects words; making
                                               one up is the character working,
                                               not the model failing.

     So a quote is only held to the transcript when something nearby attributes
     it to them. Left unattributed, the animal may coin whatever it likes. */
  const hay = String(prompt).toLowerCase();
  const CLAIMS = /\b(word|words|typed|type|wrote|writes|written|writing|said|says|saying|muttering|spelled|vocabulary)\b[^"“”']{0,24}$/i;
  for (const m of String(text).matchAll(/["“”']([^"“”']{2,40})["“”']/g)) {
    if (!CLAIMS.test(String(text).slice(0, m.index))) continue;
    const q = m[1].trim().toLowerCase();
    if (!q) continue;
    const words = q.split(/\s+/).filter(w => w.length > 2);
    if (!words.length) continue;
    /* A quoted phrase passes if it is mostly words they really typed — "start
       with the example" is a fair quotation of a real line. Ember inventing
       "euphoric stagnation" out of nothing is not, and exempting every
       multi-word quote let exactly that through. */
    const hits = words.filter(w => hay.indexOf(w) !== -1).length;
    if (hits * 2 <= words.length) return false;
  }
  return true;
}

/* A 1.5B model left to free-associate will occasionally produce something
   crude, and this text lands in a speech bubble over a cartoon animal. Cheap
   floor; the caller falls back to a hand-written entry. */
const INDECENT = /\b(fuck|shit|cunt|bitch|nuts|dick|cock|tits|piss|bastard|whore|slut|rape|kill yourself)\b/i;

/**
 * Strip the wrappers small models reflexively add, then decide whether what
 * is left is worth keeping. Returns null to mean "fall back to the template",
 * which is always an acceptable outcome and frequently the right one.
 */
function clean(text, prompt) {
  let t = String(text || '').trim();
  t = t.replace(/^```[\s\S]*?\n|```$/g, '').trim();
  t = t.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  t = t.replace(/^(diary entry|entry|journal)\s*[:\-–]\s*/i, '');
  t = t.replace(/^\*+|\*+$/g, '').trim();
  // shown a bulleted list of facts, it sometimes answers in one
  t = t.replace(/^[·•\-*]\s*/gm, '').replace(/\s*[·•]\s*/g, ' ').trim();
  t = t.split(/\n{2,}/)[0].trim();
  t = t.replace(/\s*\n\s*/g, ' ');
  // shown a bulleted list of facts, it sometimes answers in one
  t = t.replace(/^[·•\-*]\s*/gm, '').replace(/\s*[·•]\s*/g, ' ').trim();
  if (t.length > MAX_ENTRY) {
    const cut = t.slice(0, MAX_ENTRY);
    const stop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
    t = stop > MAX_ENTRY * 0.4 ? cut.slice(0, stop + 1) : cut.trim() + '…';
  }
  if (t.length < 12) return null;
  for (const re of NOT_A_DIARY) if (re.test(t)) return null;
  if (INDECENT.test(t)) return null;
  if (prompt && !grounded(t, prompt)) return null;
  return t;
}

module.exports = { Muse, MODELS, DEFAULT_MODEL, MAX_ENTRY, CLOSER, buildSystem, buildUser, clean, facts, NOT_A_DIARY, grounded };
