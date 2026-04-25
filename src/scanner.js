/**
 * scanner.js
 *
 * Scans the RISC-V ISA manual's AsciiDoc source files and pulls out
 * extension names. This is harder than it sounds — the manual is ~1000
 * pages of dense technical prose, and tons of normal words happen to
 * start with 's', 'z', or 'x' (the same prefixes RISC-V uses for
 * extension naming).
 *
 * We use four signal types and then aggressively filter the results:
 *
 *   1. AsciiDoc anchors:   [[zba]], [[chapter_zicsr]]
 *   2. Section headers:    == Zba Extension, === The M Standard Extension
 *   3. Filename inference: zba-st-ext.adoc → "zba"
 *   4. Prose patterns:     "the Zba extension", "Zicsr instructions"
 *
 * After normalization, we run every candidate through looksLikeExtension()
 * AND a hefty blocklist of words that would otherwise false-positive.
 */

import fs from 'fs';
import path from 'path';
import { normalize, looksLikeExtension, KNOWN_EXTENSIONS } from './normalizer.js';

// ─── Regex patterns ──────────────────────────────────────────────────────────

const RE_ANCHOR = /\[\[([a-zA-Z][a-zA-Z0-9_.-]*)\]\]/g;

// section headers: == Zba Extension  or  === The M Standard Extension
const RE_SECTION = /^={1,6}\s+(?:The\s+)?([A-Z][a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)*)/gm;

// prose: "Zba", "Zicsr", "M extension" etc.
const RE_PROSE = /\b([A-Z][a-zA-Z0-9]{0,15})(?:\s+(?:standard\s+)?(?:extension|extensions|instructions))\b/g;
// NOTE: changed this from the original — only match when "extension"/"instructions"
// actually follows the word. Without that anchor we get way too many false hits.

// Words to reject outright. Built by running the old code and looking at what
// false-positived. This is ugly but necessary — there's no clean regex that
// can distinguish "Zba" from "Zero" without domain knowledge.
const PROSE_BLOCKLIST = new Set([
  // common english/technical terms
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'when', 'where',
  'which', 'while', 'with', 'will', 'would', 'what', 'who', 'why', 'how',
  'risc', 'riscv', 'isa', 'api', 'cpu', 'mmu', 'abi', 'soc', 'hart',
  'table', 'figure', 'section', 'chapter', 'appendix', 'note',
  'todo', 'fixme', 'tlb', 'pmp', 'csr', 'pc', 'ram', 'rom',
  'rv32', 'rv64', 'rv128', 'rv32i', 'rv64i',
  'type', 'mode', 'bit', 'byte', 'word', 'xlen', 'vlen', 'elen',
  'sret', 'mret', 'uret', 'wfi', 'nop',  // instructions, not extensions

  // stuff starting with s/z/x that isn't an extension
  'set', 'see', 'size', 'sign', 'side', 'some', 'same', 'such',
  'store', 'state', 'stack', 'stage', 'start', 'step', 'stop',
  'shift', 'shall', 'share', 'short', 'should', 'show', 'since',
  'simple', 'single', 'slide', 'small', 'software', 'source',
  'space', 'spec', 'special', 'specialist', 'specific', 'specifically',
  'specification', 'specifying', 'spike', 'splat', 'split', 'spill',
  'standard', 'static', 'status', 'string', 'strong', 'struct',
  'style', 'sub', 'subnormal', 'subsequent', 'subset', 'subtract',
  'suggested', 'sum', 'super', 'supervisor', 'supplemental', 'supplementary',
  'support', 'supported', 'supporting', 'suppose', 'sure',
  'swap', 'switch', 'symbol',
  'sync', 'syntax', 'system', 'systems',
  'zero', 'zone', 'zoom',
  'xor', 'xlen',
  // ISA manual specific — words from the prose that slip through heuristics
  'sail', 'scalar', 'scatter', 'scenario', 'schedule', 'scope',
  'scratch', 'search', 'second', 'secret', 'secure', 'security',
  'seed', 'segment', 'select', 'self', 'semantics', 'sensitive',
  'separate', 'sequences', 'service', 'setting', 'setup', 'several',
  'shadow', 'similar', 'simd', 'spinlock', 'spfloat',
  'square', 'stride', 'success', 'successor', 'suite',
  'summary',
]);

// Anchor prefixes that indicate non-extension sections (table of contents etc.)
const ANCHOR_REJECT_PREFIXES = [
  'sec-', 'tab-', 'fig-', 'app-', 'source-', 'table-',
  'single-', 'double-', 'supv-',
];

const KNOWN_BASE_EXTENSIONS = new Set([
  'i', 'm', 'a', 'f', 'd', 'g', 'c', 'v', 'h', 'b', 'p', 'j', 'n', 's', 'q', 'e',
]);

// ─── Public ──────────────────────────────────────────────────────────────────

/**
 * Scan one AsciiDoc file and return the set of extension names found in it.
 *
 * @param {string} filePath
 * @returns {Set<string>}
 */
export function scanAdocFile(filePath) {
  const found = new Set();

  // Signal 3: infer from filename (e.g. zba-st-ext.adoc → "zba")
  const fromFilename = extensionFromFilename(filePath);
  if (fromFilename) found.add(fromFilename);

  let content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch {
    // some files may have encoding issues, try latin1 as fallback
    try {
      content = fs.readFileSync(filePath, 'latin1');
    } catch (err) {
      console.warn(`  [warn] Could not read ${filePath}: ${err.message}`);
      return found;
    }
  }

  // Signal 1: AsciiDoc anchors like [[zba]] or [[chapter_zicsr]]
  for (const match of content.matchAll(RE_ANCHOR)) {
    const raw = match[1].toLowerCase();

    // skip section/figure/table anchors
    if (ANCHOR_REJECT_PREFIXES.some((p) => raw.startsWith(p))) continue;

    // anchors with hyphens are almost always section IDs like "sp-ldst",
    // "spfloat-classify", "single-float-compute" — not extensions
    if (raw.includes('-')) continue;

    const stripped = raw.replace(/^(chapter_|cha_|ext_)/, '');
    const normed = normalize(stripped);

    // skip anchors with underscores that produce multi-word results
    // (e.g. spinlock_atomics, ss_push) unless it's a known extension
    if (normed && normed.includes('_') && !KNOWN_EXTENSIONS.has(normed)) continue;

    if (normed && isValidExtensionCandidate(normed)) {
      found.add(normed);
    }
  }

  // Signal 2: section headers
  for (const match of content.matchAll(RE_SECTION)) {
    const normed = normalize(match[1]);
    if (normed && isValidExtensionCandidate(normed)) {
      found.add(normed);
    }
  }

  // Signal 4: prose references — but ONLY when followed by "extension(s)" or "instructions"
  // This is way more restrictive than the old version which matched bare words
  for (const match of content.matchAll(RE_PROSE)) {
    const raw = match[1];
    if (PROSE_BLOCKLIST.has(raw.toLowerCase())) continue;

    const normed = normalize(raw);
    if (!normed) continue;

    // single-letter: only accept if it's a known base extension
    if (normed.length === 1) {
      if (KNOWN_BASE_EXTENSIONS.has(normed)) {
        found.add(normed);
      }
      continue;
    }

    if (isValidExtensionCandidate(normed)) {
      found.add(normed);
    }
  }

  return found;
}

/**
 * Scan all .adoc files and merge results.
 *
 * @param {string[]} adocFiles
 * @returns {Set<string>}
 */
export function scanAllAdocFiles(adocFiles) {
  const merged = new Set();
  let done = 0;

  for (const fp of adocFiles) {
    const hits = scanAdocFile(fp);
    hits.forEach((e) => merged.add(e));
    done++;
    if (done % 20 === 0) {
      process.stdout.write(`\r  [scan] ${done}/${adocFiles.length} files...`);
    }
  }
  process.stdout.write(`\r  [scan] ${done}/${adocFiles.length} files... done\n`);

  return merged;
}

// ─── Internal helpers ────────────────────────────────────────────────────────

/**
 * Check if a normalized string is a plausible extension name.
 * Combines looksLikeExtension() with the blocklist for an extra safety net.
 */
function isValidExtensionCandidate(normed) {
  if (PROSE_BLOCKLIST.has(normed)) return false;
  return looksLikeExtension(normed);
}

/**
 * Try to extract an extension name from the .adoc filename itself.
 * Many files in the ISA manual are named after extensions:
 *   zba-st-ext.adoc  →  "zba"
 *   m-st-ext.adoc    →  "m"
 *
 * @param {string} filePath
 * @returns {string|null}
 */
function extensionFromFilename(filePath) {
  const base = path.basename(filePath, '.adoc').toLowerCase();

  // patterns used in the manual repo
  const patterns = [
    /^([a-z][a-z0-9]*)-st-ext$/,       // zba-st-ext
    /^([a-z][a-z0-9]*)-ext$/,           // zba-ext
    /^([a-z][a-z0-9]*)-extension$/,     // zba-extension
    /^chapter[_-]([a-z][a-z0-9]*)$/,    // chapter_zba
    /^([a-z][a-z0-9]*)$/,               // bare name like "zba"
  ];

  for (const pat of patterns) {
    const m = base.match(pat);
    if (m) {
      const candidate = normalize(m[1]);
      if (candidate && looksLikeExtension(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}