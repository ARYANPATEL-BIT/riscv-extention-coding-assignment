/**
 * fetcher.js
 * Handles cloning the two external repos and locating the files we need.
 * Repos are cached in ./data/ — re-cloning only happens on first run.
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

const REPOS = {
  landscape: {
    url: 'https://github.com/rpsene/riscv-extensions-landscape.git',
    dir: path.join(DATA_DIR, 'riscv-extensions-landscape'),
  },
  manual: {
    url: 'https://github.com/riscv/riscv-isa-manual.git',
    dir: path.join(DATA_DIR, 'riscv-isa-manual'),
  },
};

/**
 * Clone a repo if it isn't already on disk.
 * Uses --depth=1 (shallow) for speed.
 */
function ensureRepo(name, url, localDir) {
  if (fs.existsSync(localDir)) {
    console.log(`  [cache] Using existing ${name} at ${localDir}`);
    return;
  }
  console.log(`  [clone] Cloning ${name}...`);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  execSync(`git clone --depth=1 "${url}" "${localDir}"`, { stdio: 'inherit' });
  console.log(`  [done]  ${name} cloned.`);
}

/**
 * Find instr_dict.json anywhere inside the landscape repo.
 * The file has moved around between commits so we search rather than hardcode.
 */
function findInstrDictJson(repoDir) {
  const candidates = findFilesRecursive(repoDir, 'instr_dict.json');
  if (candidates.length === 0) {
    throw new Error(
      `instr_dict.json not found inside ${repoDir}.\n` +
      `Run: ls ${repoDir} to inspect the repo structure.`
    );
  }
  // Prefer the one NOT inside node_modules or .git
  const best = candidates.find(
    (p) => !p.includes('node_modules') && !p.includes('.git')
  ) ?? candidates[0];
  return best;
}

/**
 * Collect all .adoc files under the manual's src/ directory.
 */
function findAdocFiles(repoDir) {
  const srcDir = path.join(repoDir, 'src');
  if (!fs.existsSync(srcDir)) {
    // Fallback: search whole repo
    return findFilesRecursive(repoDir, '.adoc');
  }
  return findFilesRecursive(srcDir, '.adoc');
}

/**
 * Recursively walk a directory and collect files matching a suffix.
 */
function findFilesRecursive(dir, suffix) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findFilesRecursive(full, suffix));
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Main entry point: ensure both repos exist and return paths to the key files.
 *
 * @returns {{ instrDictPath: string, adocFiles: string[] }}
 */
export async function fetchData() {
  console.log('\n[1/2] Fetching data sources...');

  ensureRepo('riscv-extensions-landscape', REPOS.landscape.url, REPOS.landscape.dir);
  ensureRepo('riscv-isa-manual', REPOS.manual.url, REPOS.manual.dir);

  const instrDictPath = findInstrDictJson(REPOS.landscape.dir);
  const adocFiles = findAdocFiles(REPOS.manual.dir);

  console.log(`  [found] instr_dict.json → ${instrDictPath}`);
  console.log(`  [found] ${adocFiles.length} AsciiDoc files in ISA manual\n`);

  return { instrDictPath, adocFiles };
}