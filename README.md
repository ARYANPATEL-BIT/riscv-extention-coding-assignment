# RISC-V Instruction Set Explorer

A Node.js tool that parses RISC-V instruction metadata from the [riscv-extensions-landscape](https://github.com/rpsene/riscv-extensions-landscape) repository, cross-references it against the official [RISC-V ISA manual](https://github.com/riscv/riscv-isa-manual), and generates an interactive graph of extension relationships.

Built for the RISC-V Mentorship Coding Challenge.

## Quick Start

```bash
# prerequisites: Node.js >= 18, git

# install dependencies
npm install

# run the explorer (clones both repos on first run — takes a minute)
npm start

# run unit tests
npm test
```

Output files are saved to `output/`:
- `tier1-summary.txt` — extension summary table
- `tier2-crossref.txt` — cross-reference report
- `tier3-graph-summary.txt` — text summary of the co-membership graph
- `extension-graph.html` — interactive D3.js graph (open in any browser)

## Project Structure

```
riscv-instruction-set-explorer/
├── src/
│   ├── index.js         # entry point — orchestrates all three tiers
│   ├── fetcher.js       # clones/caches the two external repos
│   ├── parser.js        # loads instr_dict.json, groups by extension
│   ├── normalizer.js    # converts extension names to canonical form
│   ├── scanner.js       # scans ISA manual .adoc files for extension refs
│   ├── reporter.js      # all console + file output formatting
│   └── graph.js         # builds co-membership graph, generates HTML viz
├── tests/
│   ├── fixtures/
│   │   ├── small_instr.json   # minimal instruction data for tests
│   │   └── sample.adoc        # minimal AsciiDoc for scanner tests
│   ├── normalizer.test.js
│   ├── parser.test.js
│   ├── scanner.test.js
│   └── graph.test.js
├── output/                # generated output (gitignored)
├── data/                  # cloned repos cached here (gitignored)
├── package.json
└── README.md
```

## How It Works

### Tier 1: Instruction Set Parsing

1. Clones the `rpsene/riscv-extensions-landscape` repo (shallow, cached after first run)
2. Locates `instr_dict.json` and parses it — handles both flat-object and array formats
3. Normalises extension tags (e.g. `rv_zba` → `zba`, `rv32_m` → `m`)
4. Groups instructions by extension and prints a summary table
5. Identifies instructions that belong to multiple extensions

### Tier 2: Cross-Reference with ISA Manual

1. Clones `riscv/riscv-isa-manual` (shallow, cached)
2. Scans all `.adoc` files under `src/` using four signal types:
   - **AsciiDoc anchors**: `[[zba]]`, `[[chapter_zicsr]]`
   - **Section headers**: `== Zba Extension`, `=== The M Standard Extension`
   - **Filename inference**: `zba-st-ext.adoc` → `zba`
   - **Prose patterns**: `"the Zba extension"`, `"Zicsr instructions"`
3. Normalises all found names and cross-references against the JSON data
4. Reports matched extensions, JSON-only, and manual-only with counts

### Tier 3: Extension Co-membership Graph

1. For every instruction that belongs to 2+ extensions, creates an edge between each pair
2. Outputs a text summary of the graph
3. Generates an interactive HTML graph using D3.js force layout with:
   - Colour-coded nodes by extension family (base, Z, S, X)
   - Node size proportional to instruction count
   - Hover tooltips and a click-to-inspect info panel
   - Adjustable force simulation controls

## Design Decisions & Assumptions

### Extension name normalisation

The hardest part of this project is bridging the naming gap between `instr_dict.json` (which uses toolchain filenames like `rv_zba`) and the ISA manual (which uses prose like `"Zba Extension"`). The `normalizer.js` module handles this by:

- Stripping common prefixes (`rv_`, `rv32_`, `the `)
- Stripping trailing prose (`Extension`, `Standard Extension`, etc.)
- Removing version suffixes (`1p0`, `v1.0`)
- Lowercasing everything

### Avoiding false positives in the scanner

The ISA manual is ~1000 pages of prose. Tons of regular English words start with `s`, `z`, or `x` — the same prefixes RISC-V uses for extensions. The original approach of "anything 3+ chars starting with s/z/x is an extension" produced hundreds of false positives (words like `store`, `shall`, `zero`, `syntax`, etc.).

The current scanner uses several layers of filtering:
- **Structural heuristics**: Z-extensions must have a valid second letter (`za*`, `zb*`, `zc*`, `zi*`, `zk*`, `zv*`, etc.). S-extensions must start with `sm`, `ss`, `sv`, `sd` or similar supervisor prefixes.
- **Curated extension list**: A set of ~150 known RISC-V extension names used as a supplement to the heuristics
- **Blocklist**: Common English/technical words that would otherwise false-positive
- **Stricter prose matching**: Prose patterns only match when followed by "extension" or "instructions"

This is an inherently fuzzy problem — there's no clean regex that can distinguish `Zba` from `Zero` without domain knowledge. The current approach errs on the side of caution (might miss a few obscure extensions rather than flagging half the dictionary).

### Combined extension filenames

Some entries in `instr_dict.json` use combined filenames like `rv_zicsr_zifencei`. The parser splits these into individual extensions when both parts independently look like extension names. Single multi-part names like `zvfbfmin` are kept intact.

### Graph structure

The co-membership graph connects extensions that share at least one instruction. Edge weight = number of shared instructions. This reveals the crypto extension hierarchy (Zk ⊃ Zkn ⊃ Zknd/Zkne/Zknh, etc.) and the overlaps between scalar and vector crypto.

## Sample Output

### Tier 1 (excerpt)

```
  Extension               Count   Example
  ──────────────────────────────────────────────────────────────
  i                          52   e.g. ADD
  m                          13   e.g. DIV
  v                         627   e.g. VAADD_VV
  zba                         8   e.g. ADD_UW
  zbb                        26   e.g. ANDN
  ...

  Total extensions: 76   Total instructions: 1188

  Multi-extension instructions (appear in more than one extension):

  andn                   → zbb, zkn, zks, zk, zbkb
  clmul                  → zbc, zkn, zks, zk, zbkc
  ...

  Multi-extension count: 122
```

### Tier 2 (excerpt)

```
  56 matched   20 in JSON only   ~80 in manual only

  ✓  Matched (56):
    c     d     f     h     i     m     q     v
    zba   zbb   zbc   zbs   zfa   zfh   zicsr ...

  ⚠  In JSON only — not mentioned in ISA manual:
    zbp, zvfbdot32f, zvfofp4min, ...
    (draft/experimental extensions not yet in ratified spec)

  ℹ  In manual only — not in instr_dict.json:
    zca, zcd, zcf, zfinx, zdinx, zmmul, ztso, ...
    (extensions defined in manual but lacking opcode entries)
```

### Tier 3

The interactive graph (`output/extension-graph.html`) shows the crypto extension cluster with dense interconnections:

```
  Nodes (extensions): 76
  Edges (shared-instruction links): 48

  zk               ── zkn              41 shared
  zkn              ── zks              16 shared
  zvkn             ── zvkned           11 shared
  d                ── zfa              10 shared
  ...
```

## Tests

```bash
npm test
```

Tests cover:
- **normalizer**: `normalize()`, `looksLikeExtension()`, `parseExtensionField()` with edge cases
- **parser**: loading fixtures, grouping, multi-extension detection
- **scanner**: finding real extensions from `.adoc` files while rejecting English words
- **graph**: node/edge generation, weight calculation, family classification

## License

MIT
