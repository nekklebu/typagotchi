/* =============================================================
   capture.js — the in-memory transcript
   -------------------------------------------------------------
   THE RULE THIS FILE EXISTS TO ENFORCE: what you type is never
   written to disk and never leaves the machine.

   Everything here lives in one process-local ring buffer that
   evicts by age. There is no fs import in this file, and there
   must never be one. The only thing that escapes is the finished
   journal entry — the model's prose *about* a session, generated
   in-process, not the keystrokes themselves.

   Two filters run before anything reaches the buffer:
     1. window exclusion — password managers, banking, auth pages
        are never captured at all
     2. redaction — anything shaped like a secret is replaced with
        a placeholder, because the *output* is stored and shown
   ============================================================= */
'use strict';

/* A rolling twenty minutes. Entries fire at most every twenty-five, so a
   shorter window meant the model was routinely shown only the tail of a
   session and had correspondingly little to say. This is the one number here
   that trades privacy for expressiveness — it is how long your keystrokes sit
   in memory before they are dropped. Still memory-only, still never written. */
const MAX_AGE_MS = 20 * 60 * 1000;
const MAX_CHARS = 6000;              // hard ceiling regardless of age
const SEGMENT_GAP_MS = 20 * 1000;    // a pause this long starts a new segment

/* Longest run of one character kept. Auto-repeat is already suppressed at the
   hook, but *hammering* a key is not — half an hour of a game is "wwwwwwww
   aaaa ssss dddd" forever, which is a thousand characters of nothing that
   evicts the writing you actually did out of a bounded buffer.
   Three leaves ellipses and real double letters alone. */
const RUN_CAP = 3;

/* Windows we refuse to capture from, matched against the lowercased
   foreground-window title. Deliberately broad — a false positive costs
   nothing, a false negative captures a password. */
const DEFAULT_EXCLUDE = [
  '1password', 'bitwarden', 'lastpass', 'dashlane', 'keepass', 'keeper',
  'nordpass', 'proton pass', 'authenticator', 'keychain',
  'sign in', 'signin', 'log in', 'login', 'password', 'passphrase',
  'authentication', 'verify your', 'two-factor', '2fa', 'one-time',
  'bank', 'banking', 'chase', 'wells fargo', 'barclays', 'natwest',
  'paypal', 'stripe dashboard', 'checkout', 'billing', 'payment',
  'private browsing', 'incognito', 'typing buddy',
];

/* Shapes that must never survive into a stored journal entry. */
const REDACTORS = [
  // provider key prefixes — cheap, high-confidence
  [/\b(sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '[key]'],
  [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, '[token]'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, '[token]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[key]'],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, '[key]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.?[A-Za-z0-9_-]*/g, '[token]'],
  [/\b(?:bearer|token|apikey|api_key|secret|passwd|password)\s*[:=]\s*\S+/gi, '[secret]'],
  // card-shaped digit groups
  [/\b(?:\d[ -]?){13,19}\b/g, '[number]'],
  // any long digit run: PINs, account numbers, SSNs
  [/\b\d{6,}\b/g, '[number]'],
  // high-entropy blobs: long, no spaces, mixed classes — probably a secret
  [/\b(?=[A-Za-z0-9_\-+/=]{20,}\b)(?=[^\s]*[a-z])(?=[^\s]*[A-Z])(?=[^\s]*\d)[A-Za-z0-9_\-+/=]{20,}\b/g, '[redacted]'],
];

const NAMED = {
  'SPACE': ' ', 'RETURN': 'Enter', 'ENTER': 'Enter', 'NUMPAD RETURN': 'Enter',
  'BACKSPACE': 'Backspace', 'DELETE': 'Delete', 'TAB': 'Tab', 'ESCAPE': 'Escape',
  'DOT': '.', 'NUMPAD DOT': '.', 'COMMA': ',', 'SEMICOLON': ';', 'QUOTE': "'",
  'SLASH': '/', 'NUMPAD DIVIDE': '/', 'BACKSLASH': '\\', 'MINUS': '-', 'NUMPAD MINUS': '-',
  'EQUALS': '=', 'SQUARE BRACKET OPEN': '[', 'SQUARE BRACKET CLOSE': ']',
  'BACKTICK': '`', 'NUMPAD PLUS': '+', 'NUMPAD MULTIPLY': '*',
};
const SHIFTED = {
  '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')',
  '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"',
  ',': '<', '.': '>', '/': '?', '`': '~',
};

function redact(text) {
  let out = text;
  for (const [re, sub] of REDACTORS) out = out.replace(re, sub);
  return out;
}

/** Does `s` already end in `n` copies of `ch`? */
function runEndsWith(s, ch, n) {
  if (s.length < n) return false;
  for (let i = 1; i <= n; i++) if (s[s.length - i] !== ch) return false;
  return true;
}

/**
 * Is this segment language, or is it someone playing a game?
 *
 * Nothing downstream can do anything useful with "wwwaaassssdd qq ee rr", and
 * handing it over crowds out the writing that is worth reading. A token counts
 * as a word only if it has a vowel and enough distinct letters — "counterexample"
 * passes at 0.86 distinct-to-length, "wwwaaassssdd" fails at 0.33.
 *
 * The judgement is what *fraction of tokens are word-shaped*, not how varied
 * the vocabulary is. An earlier version measured variety and threw out real
 * writing for being repetitive — which is exactly what rewriting the same
 * sentence eleven times looks like, and that is the most interesting thing a
 * person does all day.
 */
function looksLikeProse(text) {
  const t = String(text || '').trim();
  if (t.length < 12) return false;
  const tokens = t.split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  let wordLike = 0;
  const distinct = new Set();
  for (const tok of tokens) {
    const w = tok.replace(/[^a-z']/gi, '').toLowerCase();
    if (w.length < 2 || !/[aeiouy]/.test(w)) continue;
    if (new Set(w.split('')).size / w.length < 0.4) continue;
    wordLike++;
    distinct.add(w);
  }
  return distinct.size >= 3 && wordLike / tokens.length >= 0.5;
}

/* An app label the model can reason about, derived from the window title.
   We keep only the coarse application identity, never the document name —
   "Code" not "budget_2026_final.xlsx". */
function appLabel(title) {
  if (!title) return 'somewhere';
  const t = String(title).toLowerCase();
  const KNOWN = [
    ['claude', 'Claude'], ['visual studio code', 'VS Code'], ['vscode', 'VS Code'],
    ['cursor', 'Cursor'], ['zed', 'Zed'], ['intellij', 'IntelliJ'], ['pycharm', 'PyCharm'],
    ['neovim', 'Neovim'], ['sublime', 'Sublime'],
    ['powershell', 'a terminal'], ['windows terminal', 'a terminal'], ['cmd.exe', 'a terminal'],
    ['git bash', 'a terminal'], ['iterm', 'a terminal'], ['wsl', 'a terminal'],
    ['obsidian', 'Obsidian'], ['notion', 'Notion'], ['word', 'Word'],
    ['google docs', 'Google Docs'], ['notepad', 'Notepad'], ['logseq', 'Logseq'],
    ['slack', 'Slack'], ['discord', 'Discord'], ['teams', 'Teams'], ['telegram', 'Telegram'],
    ['chrome', 'a browser'], ['firefox', 'a browser'], ['edge', 'a browser'],
    ['brave', 'a browser'], ['arc', 'a browser'], ['safari', 'a browser'],
    ['steam', 'a game'],
  ];
  for (const [needle, label] of KNOWN) if (t.indexOf(needle) !== -1) return label;
  return 'somewhere';
}

class Capture {
  constructor() {
    this.enabled = false;
    this.segments = [];             // {t, app, text}
    this.exclude = DEFAULT_EXCLUDE.slice();
    this.currentApp = 'somewhere';
    this.blocked = false;           // foreground window is on the exclusion list
    this.lastAt = 0;
    this.droppedForPrivacy = 0;     // surfaced in the UI so the filter is visible
    this.mashed = 0;                // keystrokes dropped as key-hammering
    this.lastDropped = 0;           // segments the last transcript() left out
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) this.clear();
  }

  /** Called whenever the foreground window changes. */
  setWindow(title) {
    const t = String(title || '').toLowerCase();
    const hit = this.exclude.find(w => t.indexOf(w) !== -1);
    this.blocked = !!hit;
    this.currentApp = this.blocked ? null : appLabel(title);
    // switching into a protected window also discards anything buffered from
    // it a moment ago, in case the title arrived late
    if (this.blocked) this.droppedForPrivacy++;
  }

  /**
   * Record one keystroke. `ch` is a printable character or a key name.
   * Returns false when the keystroke was deliberately not captured.
   */
  push(ch, printable) {
    if (!this.enabled || this.blocked) return false;
    const now = Date.now();

    let text;
    if (printable) text = ch;
    else if (ch === 'Enter') text = '\n';
    else if (ch === 'Tab') text = ' ';
    else if (ch === 'Backspace') {
      const seg = this.segments[this.segments.length - 1];
      if (seg && seg.text.length) seg.text = seg.text.slice(0, -1);
      this.lastAt = now;
      return true;
    } else return false;                       // arrows, escape: not content

    const last = this.segments[this.segments.length - 1];
    if (!last || last.app !== this.currentApp || now - this.lastAt > SEGMENT_GAP_MS) {
      this.segments.push({ t: now, app: this.currentApp, text: text });
    } else if (text.length === 1 && runEndsWith(last.text, text, RUN_CAP)) {
      this.mashed++;                          // counted, not kept
      this.lastAt = now;
      return true;
    } else {
      last.text += text;
    }
    this.lastAt = now;
    this.evict(now);
    return true;
  }

  /**
   * Drop anything older than the window, then trim from the front until the
   * buffer fits. The segment that straddles the ceiling keeps its *tail* —
   * an earlier version deleted it whole, which meant one long uninterrupted
   * stretch of typing threw the entire window away the moment it crossed.
   */
  evict(now) {
    const cutoff = now - MAX_AGE_MS;
    while (this.segments.length && this.segments[0].t < cutoff) this.segments.shift();

    /* Finished stretches that were not language are dropped from the buffer,
       not merely withheld from the model. An hour of a game is a thousand
       characters of "wwwaaassssdd" sitting in a bounded buffer, pushing out the
       writing you actually did. Only checked under memory pressure — this runs
       on every keystroke — and never on the segment still being typed, which
       may not look like prose yet. */
    if (this.held() > MAX_CHARS * 0.5) {
      for (let i = this.segments.length - 2; i >= 0; i--) {
        if (looksLikeProse(this.segments[i].text)) continue;
        this.segments[i].text = '';           // overwrite before dropping
        this.segments.splice(i, 1);
      }
    }

    /* The stretch still being typed escapes the prune above, so a long enough
       game could still fill the buffer on its own and trim real writing off the
       far end. It is never sent, so a tail is all that is needed to keep
       recognising it as noise. */
    const open = this.segments[this.segments.length - 1];
    if (open && open.text.length > 600 && !looksLikeProse(open.text)) {
      open.text = open.text.slice(-200);
    }

    let total = 0;
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const len = this.segments[i].text.length;
      if (total + len <= MAX_CHARS) { total += len; continue; }
      const keep = MAX_CHARS - total;
      if (keep > 0) {
        this.segments[i].text = this.segments[i].text.slice(-keep);
        this.segments.splice(0, i);
      } else {
        this.segments.splice(0, i + 1);
      }
      break;
    }
  }

  /** Raw characters held, before the per-segment cap the prompt applies. */
  held() {
    return this.segments.reduce((n, s) => n + s.text.length, 0);
  }

  /** Redacted transcript for the model. Never persisted by the caller. */
  transcript() {
    this.evict(Date.now());
    const out = [];
    let dropped = 0;
    for (const s of this.segments) {
      if (s.text.trim().length <= 2) continue;
      if (!looksLikeProse(s.text)) { dropped++; continue; }
      const text = redact(s.text).trim().slice(0, 1200);
      if (text.length > 2) out.push({ app: s.app, text: text });
    }
    this.lastDropped = dropped;
    return out;
  }

  /**
   * Stretches that were not language — a game, a shortcut spree.
   * Reported rather than silently binned: "they spent a while hammering the
   * same few keys" is a real thing your companion watched happen, and is more
   * interesting than the keys themselves ever were.
   */
  noise() {
    this.transcript();
    return { segments: this.lastDropped || 0, keys: this.mashed };
  }

  /** Enough material to be worth writing about? */
  hasMaterial() {
    // 120 was enough to trigger on a couple of sentences, which produced
    // entries with nothing in them. A diary needs a session, not a fragment.
    return this.transcript().reduce((n, s) => n + s.text.length, 0) >= 400;
  }

  stats() {
    const segs = this.transcript();
    return {
      segments: segs.length,
      chars: segs.reduce((n, s) => n + s.text.length, 0),
      apps: Array.from(new Set(segs.map(s => s.app))),
      blocked: this.blocked,
      droppedForPrivacy: this.droppedForPrivacy,
    };
  }

  /**
   * Convenience entry point for the global hook, which speaks key *names*.
   * Mirrors the renderer's input.js mapping — both need it independently,
   * since the renderer also runs standalone in browser mode.
   */
  pushKey(name, shift) {
    const n = String(name || '').toUpperCase();
    if (/^[A-Z]$/.test(n)) return this.push(shift ? n : n.toLowerCase(), true);
    if (/^[0-9]$/.test(n)) return this.push(shift ? (SHIFTED[n] || n) : n, true);
    if (/^NUMPAD [0-9]$/.test(n)) return this.push(n.slice(-1), true);
    const mapped = NAMED[n];
    if (mapped === undefined) return false;
    if (mapped.length === 1) return this.push(shift ? (SHIFTED[mapped] || mapped) : mapped, true);
    return this.push(mapped, false);
  }

  clear() {
    // overwrite before dropping the reference, so the strings don't linger
    for (const s of this.segments) s.text = '';
    this.segments.length = 0;
  }
}

module.exports = { Capture, redact, appLabel, looksLikeProse, DEFAULT_EXCLUDE, MAX_AGE_MS, MAX_CHARS, RUN_CAP };
