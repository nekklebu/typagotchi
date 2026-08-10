/* =============================================================
   input.js — keystroke source
   -------------------------------------------------------------
   Two modes:
     global — Electron main process feeds us every key system-wide
     local  — plain DOM keydown, for running as a bare HTML file
   Both normalise down to {key, printable} so nothing downstream
   has to care which one is live.

   Only key *identity* is ever handled, and only in memory: nothing
   typed is written to disk or sent anywhere.
   ============================================================= */
(function (TB) {
  'use strict';

  /* node-global-key-listener key names -> characters */
  const NAMED = {
    'SPACE': ' ', 'RETURN': 'Enter', 'ENTER': 'Enter', 'NUMPAD RETURN': 'Enter',
    'BACKSPACE': 'Backspace', 'DELETE': 'Delete', 'TAB': 'Tab', 'ESCAPE': 'Escape',
    'UP ARROW': 'ArrowUp', 'DOWN ARROW': 'ArrowDown', 'LEFT ARROW': 'ArrowLeft', 'RIGHT ARROW': 'ArrowRight',
    'DOT': '.', 'NUMPAD DOT': '.', 'COMMA': ',', 'SEMICOLON': ';', 'QUOTE': "'",
    'SLASH': '/', 'NUMPAD DIVIDE': '/', 'BACKSLASH': '\\', 'MINUS': '-', 'NUMPAD MINUS': '-',
    'EQUALS': '=', 'SQUARE BRACKET OPEN': '[', 'SQUARE BRACKET CLOSE': ']',
    'BACKTICK': '`', 'SECTION': '`', 'NUMPAD PLUS': '+', 'NUMPAD MULTIPLY': '*',
  };
  const SHIFTED = {
    '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')',
    '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"',
    ',': '<', '.': '>', '/': '?', '`': '~',
  };
  const IGNORE = /^(LEFT |RIGHT )?(SHIFT|CTRL|ALT|META|CAPS LOCK|NUM LOCK|SCROLL LOCK|FN|PRINT SCREEN|INS|HOME|END|PAGE (UP|DOWN)|F\d+)$/;

  /** Convert a global-hook event into {key, printable} or null to ignore. */
  function fromGlobal(e) {
    const name = String(e.name || '').toUpperCase();
    if (!name || IGNORE.test(name)) return null;
    const shift = !!e.shift;

    if (/^[A-Z]$/.test(name)) {
      const ch = shift !== !!e.caps ? name : name.toLowerCase();
      return { key: ch, printable: true };
    }
    if (/^[0-9]$/.test(name)) return { key: shift ? (SHIFTED[name] || name) : name, printable: true };
    if (/^NUMPAD [0-9]$/.test(name)) return { key: name.slice(-1), printable: true };

    const mapped = NAMED[name];
    if (mapped === undefined) return { key: name, printable: false };
    if (mapped.length === 1) {
      const ch = shift ? (SHIFTED[mapped] || mapped) : mapped;
      return { key: ch, printable: true };
    }
    return { key: mapped, printable: false };
  }

  /** Convert a DOM KeyboardEvent. */
  function fromDom(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    const k = e.key;
    if (!k) return null;
    if (k.length === 1) return { key: k, printable: true };
    if (['Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) {
      return { key: k, printable: false };
    }
    return null;
  }

  let mode = 'local', started = false;

  function start(onKey) {
    if (started) return mode;
    started = true;
    const bridge = window.buddy;

    if (bridge && bridge.onGlobalKey) {
      mode = 'global';
      bridge.onGlobalKey(ev => {
        const k = fromGlobal(ev);
        if (k) onKey(k.key, k.printable, 'global');
      });
      // still listen locally so typing *into* the app's own fields counts once
      window.addEventListener('keydown', e => {
        if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;   // avoid double-count
      });
    } else {
      mode = 'local';
      window.addEventListener('keydown', e => {
        if (e.repeat) return;              // held key: one press, one keystroke
        const k = fromDom(e);
        if (k) onKey(k.key, k.printable, 'local');
      });
    }
    return mode;
  }

  TB.input = {
    start: start, fromGlobal: fromGlobal, fromDom: fromDom,
    get mode() { return mode; },
  };
})(window.TB = window.TB || {});
