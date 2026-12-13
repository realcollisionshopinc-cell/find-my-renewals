/* Find My Renewals - PIN checking and backup encryption, using the browser's built-in Web Crypto.
   Nothing here talks to the network.
   - PIN: only a salted PBKDF2-SHA256 hash is stored, never the PIN itself.
   - Backup password: the file is encrypted with AES-256-GCM, key from PBKDF2-SHA256 (600,000 rounds). */
(function (root) {
  'use strict';

  var PIN_ROUNDS = 150000;
  var BACKUP_ROUNDS = 600000;
  var enc = new TextEncoder(), dec = new TextDecoder();

  function subtle() {
    if (!root.crypto || !root.crypto.subtle) throw new Error('nocrypto');
    return root.crypto.subtle;
  }
  function randomBytes(n) { var a = new Uint8Array(n); root.crypto.getRandomValues(a); return a; }
  function b64(buf) {
    var bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf), s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function pbkdf2Bits(secret, salt, rounds) {
    return subtle().importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: rounds }, k, 256);
    });
  }
  function aesKey(password, salt, rounds, usage) {
    return subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']).then(function (k) {
      return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: rounds },
        k, { name: 'AES-GCM', length: 256 }, false, [usage]);
    });
  }

  function hashPin(pin) {
    var salt = randomBytes(16);
    return pbkdf2Bits(pin, salt, PIN_ROUNDS).then(function (bits) {
      return { salt: b64(salt), hash: b64(bits), rounds: PIN_ROUNDS };
    });
  }
  function verifyPin(pin, rec) {
    return pbkdf2Bits(pin, unb64(rec.salt), rec.rounds || PIN_ROUNDS).then(function (bits) {
      var a = new Uint8Array(bits), b = unb64(rec.hash);
      if (a.length !== b.length) return false;
      var diff = 0;
      for (var i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
      return diff === 0;
    });
  }

  function encryptText(text, password) {
    var salt = randomBytes(16), iv = randomBytes(12);
    return aesKey(password, salt, BACKUP_ROUNDS, 'encrypt').then(function (key) {
      return subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(text));
    }).then(function (ct) {
      return { cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', rounds: BACKUP_ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(ct) };
    });
  }
  // Rejects with Error('badpassword') when the password is wrong or the file was changed.
  function decryptText(env, password) {
    var rounds = env.rounds;
    if (!(rounds >= 100000 && rounds <= 5000000)) return Promise.reject(new Error('badfile'));
    return aesKey(password, unb64(env.salt), rounds, 'decrypt').then(function (key) {
      return subtle().decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data));
    }).then(function (pt) { return dec.decode(pt); }, function (e) {
      if (e && e.message === 'nocrypto') throw e;
      throw new Error('badpassword');
    });
  }

  root.FMRCrypto = { randomBytes: randomBytes, b64: b64, unb64: unb64, hashPin: hashPin, verifyPin: verifyPin,
    encryptText: encryptText, decryptText: decryptText, available: function () { return !!(root.crypto && root.crypto.subtle); } };
})(typeof window !== 'undefined' ? window : this);
