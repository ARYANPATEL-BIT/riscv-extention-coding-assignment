/**
 * reporter.js — all console + file output lives here.
 *
 * Keeping display logic separate from the business logic makes it way
 * easier to tweak the output format without touching parsing/scanning.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.resolve(__dirname, '..', 'output');

// ANSI escape helpers — no external dependency needed for simple colours
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  white: '\x1b[37m',
};

const b = (s) => `${C.bold}${s}${C.reset}`;
const cy = (s) => `${C.cyan}${s}${C.reset}`;
const gn = (s) => `${C.green}${s}${C.reset}`;
const yw = (s) => `${C.yellow}${s}${C.reset}`;
const rd = (s) => `${C.red}${s}${C.reset}`;
const dim = (s) => `${C.dim}${s}${C.reset}`;

// ─── Tier 1 ──────────────────────────────────────────────────────────────────

/**
 * Print the extension summary table (Tier 1) and save to file.
 */
export function printTier1(grouped, instructions) {
  const lines = [];
  const push = (line = '') => { console.log(line); lines.push(line); };

  const divider = '─'.repeat(62);

  push('');
  push(b('━'.repeat(62)));
  push(b('  TIER 1 — Extension Summary'));
  push(b('━'.repeat(62)));
  push('');

  // sort: single-letter first, then z-extensions, s-exts, then everything else
  const sorted = [...grouped.entries()].sort(([a], [b]) => {
    const ra = extensionRank(a), rb = extensionRank(b);
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });

  // header row
  const header = `  ${'Extension'.padEnd(22)} ${'Count'.padStart(6)}   Example`;
  push(cy(header));
  push(dim('  ' + divider));

  for (const [ext, instrs] of sorted) {
    if (ext === 'unknown') continue;
    const example = instrs[0]?.toUpperCase() ?? '—';
    push(`  ${ext.padEnd(22)} ${String(instrs.length).padStart(6)}   e.g. ${example}`);
  }

  push(dim('  ' + divider));

  const totalExts = [...grouped.keys()].filter((k) => k !== 'unknown').length;
  const totalInstrs = instructions.filter((i) => !i.extensions.includes('unknown')).length;
  push(`\n  ${b('Total extensions:')} ${gn(totalExts)}   ${b('Total instructions:')} ${gn(totalInstrs)}`);

  // multi-extension instructions
  const multi = instructions.filter((i) => i.extensions.length > 1);

  push('');
  push(b('  Multi-extension instructions') + dim(` (appear in more than one extension):`));
  push('');

  if (multi.length === 0) {
    push(dim('  None found.'));
  } else {
    for (const instr of multi.sort((a, b) => a.name.localeCompare(b.name))) {
      const extList = instr.extensions.join(', ');
      push(`  ${yw(instr.name.padEnd(22))} → ${extList}`);
    }
  }
  push(`\n  ${b('Multi-extension count:')} ${gn(multi.length)}`);

  saveOutput('tier1-summary.txt', lines.join('\n'));
}

// ─── Tier 2 ──────────────────────────────────────────────────────────────────

/**
 * Print the cross-reference report and save to file.
 */
export function printTier2(jsonExtensions, manualExtensions) {
  const lines = [];
  const push = (line = '') => { console.log(line); lines.push(line); };

  const matched = new Set([...jsonExtensions].filter((e) => manualExtensions.has(e)));
  const jsonOnly = new Set([...jsonExtensions].filter((e) => !manualExtensions.has(e)));
  const manualOnly = new Set([...manualExtensions].filter((e) => !jsonExtensions.has(e)));

  const divider = '─'.repeat(62);

  push('');
  push(b('━'.repeat(62)));
  push(b('  TIER 2 — Cross-Reference Report'));
  push(b('━'.repeat(62)));
  push('');

  // the summary line the assignment asks for
  push(
    `  ${b(String(matched.size))} matched   ` +
    `${yw(String(jsonOnly.size))} in JSON only   ` +
    `${rd(String(manualOnly.size))} in manual only`
  );
  push('');
  push(dim('  ' + divider));

  // matched
  push(b(`\n  ✓  Matched (${matched.size}):`));
  const matchedCols = columnise([...matched].sort(), 4, 18);
  matchedCols.forEach((row) => push(gn('    ' + row)));

  // JSON only
  push(b(`\n  ⚠  In JSON only (${jsonOnly.size}) — not mentioned in ISA manual:`));
  if (jsonOnly.size === 0) {
    push(dim('    None.'));
  } else {
    [...jsonOnly].sort().forEach((e) => push(yw(`    ${e}`)));
  }
  push(dim('\n  Likely reason: draft/experimental/vendor extensions not yet in ratified spec.'));

  // manual only
  push(b(`\n  ℹ  In manual only (${manualOnly.size}) — not in instr_dict.json:`));
  if (manualOnly.size === 0) {
    push(dim('    None.'));
  } else {
    [...manualOnly].sort().forEach((e) => push(rd(`    ${e}`)));
  }
  push(dim('\n  Likely reason: profile names, prose-only references, or naming variants.'));

  push('\n' + dim('  ' + divider));

  saveOutput('tier2-crossref.txt', lines.join('\n'));

  return { matched, jsonOnly, manualOnly };
}

// ─── Tier 3 graph summary ────────────────────────────────────────────────────

export function printGraphSummary(graph) {
  const lines = [];
  const push = (line = '') => { console.log(line); lines.push(line); };

  push('');
  push(b('━'.repeat(62)));
  push(b('  TIER 3 — Extension Co-membership Graph'));
  push(b('━'.repeat(62)));
  push('');
  push(`  Nodes (extensions): ${gn(graph.nodes.length)}`);
  push(`  Edges (shared-instruction links): ${gn(graph.edges.length)}`);

  if (graph.edges.length === 0) {
    push(yw('\n  No shared instructions found between extensions.'));
    push(dim('  (This is expected if every instruction belongs to exactly one extension.)'));
  } else {
    push(b('\n  Edges (sorted by shared instruction count):'));
    const sorted = [...graph.edges].sort((a, b) => b.weight - a.weight);
    for (const edge of sorted) {
      const preview = edge.shared.slice(0, 3).join(', ') +
        (edge.shared.length > 3 ? ` +${edge.shared.length - 3} more` : '');
      push(`  ${cy(edge.source.padEnd(16))} ── ${cy(edge.target.padEnd(16))}  ${gn(String(edge.weight).padStart(3))} shared  (${dim(preview)})`);
    }
  }

  push('');
  push(dim('  Graph saved to output/extension-graph.html (open in browser)'));

  saveOutput('tier3-graph-summary.txt', lines.join('\n'));
}

// ─── Utilities ───────────────────────────────────────────────────────────────

function columnise(items, cols, colWidth) {
  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols).map((s) => s.padEnd(colWidth)).join(' '));
  }
  return rows;
}

/**
 * Ordering for the extension table:
 *   0 = base letters (i, m, a, ...)
 *   1 = z-extensions
 *   2 = s-extensions
 *   3 = everything else
 */
function extensionRank(ext) {
  if (ext.length === 1) return 0;
  if (ext.startsWith('z')) return 1;
  if (ext.startsWith('s')) return 2;
  return 3;
}

function saveOutput(filename, content) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const dest = path.join(OUTPUT_DIR, filename);
  fs.writeFileSync(dest, content, 'utf8');
  console.log(dim(`  [saved] ${dest}`));
}