/**
 * normalizer.js
 *
 * Converts raw extension name strings into a canonical lowercase form
 * so we can compare entries from instr_dict.json against the ISA manual.
 *
 * The tricky part here is that the two sources use completely different
 * naming conventions:
 *   - riscv-opcodes / instr_dict.json uses filenames like "rv_zba", "rv32_m"
 *   - the ISA manual uses prose like "Zba Extension", "the M standard extension"
 *
 * This module bridges that gap with a normalize() function and a set of
 * heuristics to decide whether a given string actually looks like a real
 * RISC-V extension name (vs random English words that happen to start with
 * 's' or 'z').
 */

import fs from 'fs';
import path from 'path';

// Prose suffixes that appear around extension names in the manual
const TRAILING_WORDS = [
  ' standard extensions',
  ' standard extension',
  ' extensions',
  ' extension',
  ' standard',
  ' instructions',
  ' isa',
];

// Prefixes used in the JSON / toolchain convention
const LEADING_PREFIXES = [
  'rv32_', 'rv64_', 'rv128_',
  'rv32', 'rv64', 'rv128',
  'rv_',
  'the ',
];

// ─── Known RISC-V extension names ──────────────────────────────────────────
// Curated from the ISA spec, riscv-opcodes, and the profiles spec.
// This isn't exhaustive but covers the vast majority of ratified + draft exts.
// We use this as a *supplement* to the structural heuristics, not a replacement.
const KNOWN_EXTENSIONS = new Set([
  // base integer
  'i', 'm', 'a', 'f', 'd', 'g', 'c', 'v', 'h', 'b', 'p', 'q', 'e', 'n', 's',
  // Z sub-extensions: bit manip
  'zba', 'zbb', 'zbc', 'zbs', 'zbkb', 'zbkc', 'zbkx', 'zbp',
  // Z sub-extensions: crypto
  'zk', 'zkn', 'zknd', 'zkne', 'zknh', 'zkr', 'zks', 'zksed', 'zksh', 'zkt',
  // Z sub-extensions: misc integer
  'zicsr', 'zifencei', 'zicond', 'zicbo', 'zicbom', 'zicbop', 'zicboz',
  'zicntr', 'zihpm', 'zihintpause', 'zihintntl',
  'zimop', 'zcmop', 'zibi',
  'zicfilp', 'zicfiss',
  'zic64b', 'ziccamoa', 'ziccamoc', 'ziccif', 'zicclsm', 'ziccrse',
  'zilsd', 'zclsd',
  // Z sub-extensions: float
  'zfa', 'zfh', 'zfhmin', 'zfbfmin', 'zfinx', 'zdinx', 'zhinx', 'zhinxmin', 'zqinx',
  // Z sub-extensions: atomics
  'zaamo', 'zalrsc', 'zabha', 'zacas', 'zalasr', 'zawrs', 'zam', 'zama16b',
  'za64rs', 'za128rs',
  // Z sub-extensions: compressed
  'zca', 'zcb', 'zcd', 'zcf', 'zce', 'zcmp', 'zcmt',
  // Z sub-extensions: misc
  'zmmul', 'ztso',
  'zvzip', 'zpm',
  // Z sub-extensions: vector
  'zve32x', 'zve32f', 'zve64x', 'zve64f', 'zve64d',
  'zvl32b', 'zvl64b', 'zvl128b', 'zvl256b', 'zvl512b', 'zvl1024b',
  'zvfh', 'zvfhmin',
  'zvbb', 'zvbc', 'zvkb',
  'zvkg', 'zvkn', 'zvknc', 'zvkng', 'zvkned', 'zvknha', 'zvknhb',
  'zvks', 'zvksc', 'zvksg', 'zvksed', 'zvksh', 'zvkt',
  'zvfbfmin', 'zvfbfwma',
  'zvabd', 'zvqdotq', 'zvqbdot8i', 'zvqldot8i',
  'zvfbdot32f', 'zvfofp4min', 'zvfofp8min',
  'zvfqbdot8f', 'zvfqldot8f', 'zvfwbdot16bf', 'zvfwldot16bf',
  // S supervisor extensions
  'smaia', 'ssaia',
  'smstateen', 'ssstateen',
  'smrnmi', 'ssctr', 'smctr',
  'svinval', 'svnapot', 'svpbmt', 'svbare', 'svadu', 'svade', 'svvptc',
  'sscofpmf', 'smcntrpmf',
  'sstc', 'smepmp',
  'ssdbltrp', 'smdbltrp', 'ssdbltrap',
  'ssccfg', 'ssccptr', 'sscsrind', 'smcsrind',
  'smmpm', 'smnpm', 'ssnpm', 'sspm', 'supm',
  'smcdeleg', 'sscounterenw',
  'ssqosid', 'ssrdp', 'ssstrict', 'spelp',
  'sdext', 'sdtrig',
  // X non-standard (common ones)
  'xcrypto', 'xtheadba', 'xtheadbb', 'xtheadbs',
]);

/**
 * Normalise a raw extension name to a canonical lowercase string.
 *
 * @param {string} raw
 * @returns {string}
 */
export function normalize(raw) {
  if (typeof raw !== 'string') return '';

  let s = raw.trim().toLowerCase();

  // strip trailing prose words (try longest suffix first)
  for (const suffix of TRAILING_WORDS) {
    if (s.endsWith(suffix)) {
      s = s.slice(0, s.length - suffix.length).trim();
      break;
    }
  }

  // strip leading prefixes like rv_, rv32_, "the ", etc.
  for (const prefix of LEADING_PREFIXES) {
    if (s.startsWith(prefix)) {
      s = s.slice(prefix.length);
      break;
    }
  }

  // strip version suffixes: zba1p0, zbav1.0, zba_1p0
  s = s.replace(/_?\d+p\d+$/, '');
  s = s.replace(/_?v\d+\.\d+$/, '');

  return s.trim();
}

/**
 * Given the raw extension value from instr_dict.json (which may be a filename
 * like "rv_zba" or "rv32_m"), split it into individual extension tokens.
 *
 * riscv-opcodes uses filenames as the extension field. Some files cover
 * combined extensions: rv_zba_zbb → ["zba", "zbb"]
 *
 * @param {string|string[]} raw
 * @returns {string[]}  canonical lowercase extension names, deduplicated
 */
export function parseExtensionField(raw) {
  const list = Array.isArray(raw) ? raw : [raw];
  const result = new Set();

  for (const item of list) {
    if (typeof item !== 'string' || !item.trim()) continue;

    const stripped = normalize(item);
    if (!stripped) continue;

    // try splitting combined filenames like zicsr_zifencei → [zicsr, zifencei]
    // but don't split things like zvfbfmin (those are single extension names)
    const parts = stripped.split('_').filter(Boolean);
    if (parts.length >= 2 && parts.every(looksLikeExtension)) {
      parts.forEach((p) => result.add(p));
    } else {
      result.add(stripped);
    }
  }

  return [...result];
}

/**
 * Does this lowercase string look like a legitimate RISC-V extension name?
 *
 * This is deliberately conservative — it's better to miss an obscure extension
 * than to match half the English language. The old version was way too loose
 * and flagged words like "store", "shall", "zero" etc. as extensions.
 *
 * Rules:
 *   - Single-letter: must be in [a-z] (base ISA letters)
 *   - Z-prefix:  must match known sub-extension patterns (za, zb, zc, zd, zf, zh, zi, zk, zm, zp, zq, zt, zv)
 *   - S-prefix:  must match supervisor patterns (sm, ss, sv, sh, sd, sp, su) with min length 4
 *   - X-prefix:  must be 4+ chars (x + vendor ID + something)
 *   - Fallback:  check KNOWN_EXTENSIONS set
 *
 * @param {string} s  lowercase string
 * @returns {boolean}
 */
export function looksLikeExtension(s) {
  if (!s || s.length === 0) return false;

  // single-letter base extensions (I, M, A, F, D, C, G, V, H, ...)
  if (s.length === 1 && /^[a-z]$/.test(s)) return true;

  // always trust the curated list
  if (KNOWN_EXTENSIONS.has(s)) return true;

  // Z-prefix sub-extensions must start with z + one of the valid second letters
  // This covers za*, zb*, zc*, zd*, zf*, zh*, zi*, zk*, zm*, zp*, zq*, zt*, zv*
  // and rejects garbage like "zero", "zone", "zoom", "zinc"
  if (s.startsWith('z') && s.length >= 3) {
    const second = s[1];
    // valid second letters in the RISC-V naming convention
    // (no 'e' — there are no ratified ze* extensions, and it matches "zero")
    if ('abcdfhikmpqtv'.includes(second)) return true;
    return false; // z + anything else is probably not an extension
  }

  // S-prefix supervisor extensions: must start with sm, ss, sv, sh, sd, sp, su, or svinval
  // and be at least 4 chars to avoid matching "set", "see", "sum", etc.
  if (s.length >= 4) {
    const prefix2 = s.slice(0, 2);
    if (['sm', 'ss', 'sv', 'sd', 'su', 'sp'].includes(prefix2)) {
      // extra check: reject common words + CSR register names that slip through
      const reject = [
        'small', 'smart', 'smoke', 'smooth', 'snap', 'snip',
        'some', 'soon', 'sort', 'sound', 'south', 'space', 'span',
        'spec', 'speed', 'spin', 'spur', 'squad', 'square',
        'stability', 'stack', 'stage', 'standard', 'start', 'state',
        'static', 'status', 'step', 'still', 'stop', 'store',
        'strong', 'struct', 'style', 'submit', 'subnormal',
        'subset', 'subsequent', 'such',
        'suggest', 'suggested', 'suite', 'super', 'supervisor',
        'supplemental', 'supplementary',
        'support', 'supported', 'supporting', 'sure', 'swap',
        'switch', 'symbol', 'sync', 'syntax', 'system',
      ];
      if (reject.includes(s)) return false;
      return true;
    }
  }

  // X non-standard extensions: x + at least 3 more chars
  if (s.startsWith('x') && s.length >= 4) return true;

  return false;
}

export { KNOWN_EXTENSIONS };