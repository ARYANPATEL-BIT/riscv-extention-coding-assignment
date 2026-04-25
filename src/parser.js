/**
 * parser.js  —  loads instr_dict.json and groups instructions by extension.
 *
 * The riscv-opcodes instr_dict.json has two known structures:
 *
 *   Structure A (flat object, most common):
 *     {
 *       "add":  { "extension": ["rv_i"], "encoding": ..., "mask": ..., ... },
 *       "mul":  { "extension": ["rv_m"], ... },
 *     }
 *
 *   Structure B (array):
 *     [
 *       { "name": "add", "extension": ["rv_i"], ... },
 *     ]
 *
 * The rpsene landscape repo sometimes wraps the above inside a top-level key,
 * so we try all known patterns before giving up.
 */

import fs from 'fs';
import { parseExtensionField } from './normalizer.js';

/**
 * Load and parse instr_dict.json into a normalised list.
 *
 * Returns objects shaped like:
 *   { name: string, extensions: string[], raw: object }
 */
export function loadInstructions(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const entries = extractEntries(raw);

  const instructions = [];
  let skipped = 0;

  for (const entry of entries) {
    const name = extractName(entry);
    if (!name) {
      skipped++;
      continue;
    }

    // the extension field goes by different names in different versions
    const rawExt = entry.extension ?? entry.extensions ?? entry.ext ?? null;
    const extensions = rawExt != null ? parseExtensionField(rawExt) : [];

    if (extensions.length === 0) {
      extensions.push('unknown');  // keep it but flag as unclassified
    }

    instructions.push({ name, extensions, raw: entry });
  }

  if (skipped > 0) {
    console.warn(`  [warn] Skipped ${skipped} entries with no identifiable name field.`);
  }

  return instructions;
}

/**
 * Group instructions by extension.
 * Returns a Map where each key is an extension name and the value
 * is an array of instruction names belonging to that extension.
 *
 * Instructions with multiple extensions appear in multiple groups —
 * that's intentional and is what Tier 1 reports on.
 */
export function groupByExtension(instructions) {
  const map = new Map();

  for (const instr of instructions) {
    for (const ext of instr.extensions) {
      if (!map.has(ext)) map.set(ext, []);
      map.get(ext).push(instr.name);
    }
  }

  return map;
}

/**
 * Filter to just the instructions that belong to >1 extension.
 * Used for the multi-extension report in Tier 1.
 */
export function findMultiExtension(instructions) {
  return instructions.filter((i) => i.extensions.length > 1);
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function extractEntries(data) {
  // Case 1: flat object keyed by instruction name
  if (isPlainObject(data) && !Array.isArray(data)) {
    const firstVal = Object.values(data)[0];
    if (isPlainObject(firstVal) && (firstVal.extension || firstVal.encoding || firstVal.mask)) {
      return Object.entries(data).map(([key, val]) => ({ ...val, _key: key }));
    }

    // Case 2: wrapped — look for a key whose value is an array or object of instructions
    for (const key of Object.keys(data)) {
      const val = data[key];
      if (Array.isArray(val) && val.length > 0 && isPlainObject(val[0])) {
        return val;
      }
      if (isPlainObject(val) && Object.keys(val).length > 10) {
        const sample = Object.values(val)[0];
        if (isPlainObject(sample) && (sample.extension || sample.encoding)) {
          return Object.entries(val).map(([k, v]) => ({ ...v, _key: k }));
        }
      }
    }
  }

  // Case 3: top-level array
  if (Array.isArray(data)) {
    return data;
  }

  throw new Error(
    'Unknown instr_dict.json structure.\n' +
    `Top-level type: ${typeof data}, ` +
    `keys: ${isPlainObject(data) ? Object.keys(data).slice(0, 10).join(', ') : 'N/A'}`
  );
}

// try a bunch of common field names for the mnemonic
function extractName(entry) {
  return (
    entry.name ??
    entry.mnemonic ??
    entry.inst_name ??
    entry.instruction ??
    entry._key ??     // injected by extractEntries for flat-object format
    null
  );
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}