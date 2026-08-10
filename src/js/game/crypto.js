/* =============================================================
   crypto.js — at-rest save obfuscation
   -------------------------------------------------------------
   HONEST ABOUT WHAT THIS IS: the key is derived from a constant
   that ships inside the app, so anyone willing to read this file
   can decrypt a save. That is unavoidable for offline software
   with portable saves — there is nowhere to hide a secret.

   What it *does* buy you: you cannot open the save in a text
   editor and nudge a number. Tampering is also detected rather
   than silently accepted, because the plaintext carries a digest.

   ChaCha20 + SHA-256, both implemented synchronously here on
   purpose: saves have to survive `beforeunload`, and WebCrypto is
   promise-based, so an async cipher would lose the final write.
   ============================================================= */
(function (TB) {
  'use strict';

  const MAGIC = 'TB1';
  const SECRET = 'typing-buddy/v1/no-peeking-at-your-own-numbers';

  // ---- SHA-256 ------------------------------------------------------
  const Kt = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(data) {
    const len = data.length;
    const bitLen = len * 8;
    // 0x80 + zero padding + 8-byte length, rounded up to whole 64-byte blocks
    const padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
    padded.set(data);
    padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 4, bitLen >>> 0, false);
    dv.setUint32(padded.length - 8, Math.floor(bitLen / 4294967296), false);

    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);

    for (let off = 0; off < padded.length; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], hh = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + Kt[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + hh) >>> 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i], false);
    return out;
  }
  function sha256hex(data) {
    return Array.from(sha256(data)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- ChaCha20 -----------------------------------------------------
  function chachaBlock(key32, nonce12, counter, out) {
    const s = new Uint32Array(16);
    s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
    const kv = new DataView(key32.buffer, key32.byteOffset, 32);
    for (let i = 0; i < 8; i++) s[4 + i] = kv.getUint32(i * 4, true);
    s[12] = counter >>> 0;
    const nv = new DataView(nonce12.buffer, nonce12.byteOffset, 12);
    s[13] = nv.getUint32(0, true); s[14] = nv.getUint32(4, true); s[15] = nv.getUint32(8, true);

    const x = s.slice();
    const QR = (a, b, c, d) => {
      x[a] = (x[a] + x[b]) >>> 0; x[d] ^= x[a]; x[d] = ((x[d] << 16) | (x[d] >>> 16)) >>> 0;
      x[c] = (x[c] + x[d]) >>> 0; x[b] ^= x[c]; x[b] = ((x[b] << 12) | (x[b] >>> 20)) >>> 0;
      x[a] = (x[a] + x[b]) >>> 0; x[d] ^= x[a]; x[d] = ((x[d] << 8) | (x[d] >>> 24)) >>> 0;
      x[c] = (x[c] + x[d]) >>> 0; x[b] ^= x[c]; x[b] = ((x[b] << 7) | (x[b] >>> 25)) >>> 0;
    };
    for (let i = 0; i < 10; i++) {
      QR(0, 4, 8, 12); QR(1, 5, 9, 13); QR(2, 6, 10, 14); QR(3, 7, 11, 15);
      QR(0, 5, 10, 15); QR(1, 6, 11, 12); QR(2, 7, 8, 13); QR(3, 4, 9, 14);
    }
    const ov = new DataView(out.buffer, out.byteOffset, 64);
    for (let i = 0; i < 16; i++) ov.setUint32(i * 4, (x[i] + s[i]) >>> 0, true);
  }

  function chacha20(key32, nonce12, data) {
    const out = new Uint8Array(data.length);
    const block = new Uint8Array(64);
    for (let off = 0; off < data.length; off += 64) {
      chachaBlock(key32, nonce12, (off / 64) + 1, block);
      const n = Math.min(64, data.length - off);
      for (let i = 0; i < n; i++) out[off + i] = data[off + i] ^ block[i];
    }
    return out;
  }

  // ---- helpers ------------------------------------------------------
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function randomBytes(n) {
    const b = new Uint8Array(n);
    const c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
    if (c) c.getRandomValues(b);
    else for (let i = 0; i < n; i++) b[i] = (Math.random() * 256) | 0;
    return b;
  }
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  /** key = SHA-256(secret || salt) */
  function deriveKey(salt) {
    const base = enc.encode(SECRET);
    const buf = new Uint8Array(base.length + salt.length);
    buf.set(base); buf.set(salt, base.length);
    return sha256(buf);
  }

  // ---- public -------------------------------------------------------
  /** plaintext JSON string -> "TB1:salt:nonce:ciphertext" */
  function seal(json) {
    const salt = randomBytes(16), nonce = randomBytes(12);
    const body = enc.encode(json);
    const digest = sha256hex(body).slice(0, 16);
    const payload = enc.encode(digest + '|' + json);
    const ct = chacha20(deriveKey(salt), nonce, payload);
    return MAGIC + ':' + b64(salt) + ':' + b64(nonce) + ':' + b64(ct);
  }

  /**
   * "TB1:..." -> plaintext JSON string.
   * Throws {code:'tampered'} if the digest doesn't match, and
   * {code:'format'} if it isn't a sealed blob at all.
   */
  function unseal(blob) {
    if (typeof blob !== 'string') throw Object.assign(new Error('not a save'), { code: 'format' });
    const parts = blob.trim().split(':');
    if (parts.length !== 4 || parts[0] !== MAGIC) {
      throw Object.assign(new Error('unrecognised save format'), { code: 'format' });
    }
    let out;
    try {
      const salt = unb64(parts[1]), nonce = unb64(parts[2]), ct = unb64(parts[3]);
      out = dec.decode(chacha20(deriveKey(salt), nonce, ct));
    } catch (e) {
      throw Object.assign(new Error('save could not be read'), { code: 'tampered' });
    }
    const bar = out.indexOf('|');
    if (bar !== 16) throw Object.assign(new Error('save is damaged'), { code: 'tampered' });
    const claimed = out.slice(0, 16);
    const json = out.slice(bar + 1);
    if (sha256hex(enc.encode(json)).slice(0, 16) !== claimed) {
      throw Object.assign(new Error('save has been modified'), { code: 'tampered' });
    }
    return json;
  }

  function isSealed(s) { return typeof s === 'string' && s.startsWith(MAGIC + ':'); }

  TB.crypt = {
    seal: seal, unseal: unseal, isSealed: isSealed,
    sha256: sha256, sha256hex: sha256hex, chacha20: chacha20,
    b64: b64, unb64: unb64, randomBytes: randomBytes,
  };
})(window.TB = window.TB || {});
