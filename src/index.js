/**
 * index.js — entry point. Orchestrates all three tiers.
 *
 * Run:  node src/index.js
 */

import { fetchData } from './fetcher.js';
import { loadInstructions, groupByExtension } from './parser.js';
import { scanAllAdocFiles } from './scanner.js';
import { normalize } from './normalizer.js';
import { printTier1, printTier2, printGraphSummary } from './reporter.js';
import { buildGraph, saveGraphHTML } from './graph.js';

async function main() {
  console.log('\n' + '═'.repeat(62));
  console.log('  RISC-V Instruction Set Explorer');
  console.log('═'.repeat(62));

  // step 1: clone/fetch the two repos (cached after first run)
  const { instrDictPath, adocFiles } = await fetchData();

  // step 2 — Tier 1: parse instructions and group by extension
  console.log('[2/4] Parsing instr_dict.json...');
  const instructions = loadInstructions(instrDictPath);
  const grouped = groupByExtension(instructions);
  console.log(`  Loaded ${instructions.length} instructions across ${grouped.size} extensions.\n`);

  printTier1(grouped, instructions);

  // step 3 — Tier 2: scan the ISA manual's .adoc files for extension references
  console.log('\n[3/4] Scanning ISA manual AsciiDoc files...');
  const manualExtensions = scanAllAdocFiles(adocFiles);

  // normalise JSON extension keys for comparison
  const jsonExtensions = new Set();
  for (const ext of grouped.keys()) {
    const normed = normalize(ext);
    if (normed && normed !== 'unknown') {
      jsonExtensions.add(normed);
    }
  }

  printTier2(jsonExtensions, manualExtensions);

  // step 4 — Tier 3: build the co-membership graph
  console.log('\n[4/4] Building extension co-membership graph...');
  const graph = buildGraph(instructions, grouped);
  saveGraphHTML(graph);
  printGraphSummary(graph);

  console.log('\n' + '═'.repeat(62));
  console.log('  Done! Output files saved to ./output/');
  console.log('  Open output/extension-graph.html in a browser for the interactive graph.');
  console.log('═'.repeat(62) + '\n');
}

main().catch((err) => {
  console.error('\n[ERROR]', err.message);
  console.error(err.stack);
  process.exit(1);
});