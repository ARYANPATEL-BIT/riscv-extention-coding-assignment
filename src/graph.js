/**
 * graph.js
 *
 * Builds the extension co-membership graph:
 *   - Nodes  = RISC-V extensions
 *   - Edges  = two extensions share at least one instruction
 *   - Weight = number of shared instructions
 *
 * Saves an interactive D3-force HTML file to output/extension-graph.html
 * which can be opened in any browser.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.resolve(__dirname, '..', 'output');

// ─── Graph construction ───────────────────────────────────────────────────────

/**
 * Build graph data from the parsed instruction list.
 *
 * @param {{ name: string, extensions: string[] }[]} instructions
 * @param {Map<string, string[]>} grouped  extension → instruction names
 * @returns {{ nodes: object[], edges: object[] }}
 */
export function buildGraph(instructions, grouped) {
  // Nodes: one per extension
  const nodes = [];
  for (const [ext, instrs] of grouped.entries()) {
    if (ext === 'unknown') continue;
    nodes.push({
      id: ext,
      count: instrs.length,
      family: extensionFamily(ext),
    });
  }

  // Edges: for each instruction belonging to multiple extensions,
  // add an edge between every pair
  const edgeMap = new Map(); // "a|b" → { source, target, weight, shared[] }

  for (const instr of instructions) {
    const exts = instr.extensions.filter((e) => e !== 'unknown');
    if (exts.length < 2) continue;

    for (let i = 0; i < exts.length; i++) {
      for (let j = i + 1; j < exts.length; j++) {
        const [a, b] = [exts[i], exts[j]].sort();
        const key = `${a}|${b}`;
        if (!edgeMap.has(key)) {
          edgeMap.set(key, { source: a, target: b, weight: 0, shared: [] });
        }
        const edge = edgeMap.get(key);
        edge.weight++;
        edge.shared.push(instr.name);
      }
    }
  }

  const edges = [...edgeMap.values()];

  return { nodes, edges };
}

// ─── HTML / D3 visualisation ─────────────────────────────────────────────────

/**
 * Generate and save output/extension-graph.html — an interactive D3-force graph.
 *
 * @param {{ nodes: object[], edges: object[] }} graph
 */
export function saveGraphHTML(graph) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const outPath = path.join(OUTPUT_DIR, 'extension-graph.html');
  fs.writeFileSync(outPath, generateHTML(graph), 'utf8');
  console.log(`  [saved] ${outPath}`);
}

// ─── Private: HTML template ───────────────────────────────────────────────────

function generateHTML({ nodes, edges }) {
  const graphJSON = JSON.stringify({ nodes, edges }, null, 2);

  // Color per family
  const familyColors = {
    base:    '#E85D30',   // coral — single-letter base extensions
    z:       '#3A8BD4',   // blue   — Z sub-extensions
    s:       '#2EAF8C',   // teal   — S supervisor extensions
    x:       '#9B59B6',   // purple — X non-standard
    other:   '#888888',   // gray
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RISC-V Extension Co-membership Graph</title>
  <script src="https://d3js.org/d3.v7.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #0f1117;
      color: #e2e8f0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    header {
      padding: 14px 20px;
      background: #1a1d2e;
      border-bottom: 1px solid #2d3148;
      display: flex;
      align-items: center;
      gap: 16px;
      flex-shrink: 0;
    }

    header h1 {
      font-size: 16px;
      font-weight: 600;
      color: #e2e8f0;
    }

    header .stats {
      font-size: 13px;
      color: #8892a4;
    }

    .controls {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-left: auto;
    }

    .controls label {
      font-size: 12px;
      color: #8892a4;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .controls input[type=range] {
      width: 80px;
      accent-color: #3A8BD4;
    }

    svg#graph {
      flex: 1;
      width: 100%;
    }

    .node circle {
      cursor: pointer;
      transition: r 0.15s ease;
    }

    .node circle:hover {
      opacity: 0.85;
    }

    .node text {
      font-size: 11px;
      fill: #e2e8f0;
      pointer-events: none;
      text-shadow: 0 0 4px #0f1117, 0 0 8px #0f1117;
    }

    .link {
      stroke: #3d4460;
      stroke-opacity: 0.6;
    }

    .tooltip {
      position: fixed;
      background: #1a1d2e;
      border: 1px solid #2d3148;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 12px;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s;
      max-width: 260px;
      line-height: 1.6;
      z-index: 999;
    }

    .tooltip.visible { opacity: 1; }

    .tooltip .name {
      font-weight: 600;
      font-size: 13px;
      color: #e2e8f0;
      margin-bottom: 4px;
    }

    .tooltip .detail { color: #8892a4; }

    .legend {
      position: fixed;
      bottom: 20px;
      left: 20px;
      background: #1a1d2e;
      border: 1px solid #2d3148;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 12px;
      line-height: 2;
    }

    .legend-item {
      display: flex;
      align-items: center;
      gap: 8px;
      color: #8892a4;
    }

    .legend-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    #info-panel {
      position: fixed;
      top: 70px;
      right: 20px;
      width: 240px;
      background: #1a1d2e;
      border: 1px solid #2d3148;
      border-radius: 8px;
      padding: 14px;
      font-size: 12px;
      line-height: 1.7;
      display: none;
    }

    #info-panel .ip-name {
      font-weight: 600;
      font-size: 14px;
      margin-bottom: 6px;
      color: #e2e8f0;
    }

    #info-panel .ip-detail { color: #8892a4; }

    #info-panel .ip-list {
      margin-top: 6px;
      color: #c8d1de;
      max-height: 160px;
      overflow-y: auto;
    }

    #info-close {
      float: right;
      cursor: pointer;
      color: #8892a4;
      font-size: 16px;
      line-height: 1;
    }

    .isolated-note {
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #1a1d2e;
      border: 1px solid #2d3148;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 12px;
      color: #8892a4;
      max-width: 280px;
    }
  </style>
</head>
<body>

<header>
  <h1>RISC-V Extension Co-membership Graph</h1>
  <span class="stats" id="stats-label"></span>
  <div class="controls">
    <label>
      Charge
      <input type="range" id="charge-slider" min="-800" max="-10" value="-300" step="10">
    </label>
    <label>
      Link distance
      <input type="range" id="distance-slider" min="30" max="300" value="100" step="5">
    </label>
  </div>
</header>

<svg id="graph"></svg>

<div class="tooltip" id="tooltip"></div>

<div id="info-panel">
  <span id="info-close">×</span>
  <div class="ip-name" id="ip-name"></div>
  <div class="ip-detail" id="ip-detail"></div>
  <div class="ip-list" id="ip-list"></div>
</div>

<div class="legend">
  <div class="legend-item"><span class="legend-dot" style="background:#E85D30"></span>Base extension (I, M, A, F…)</div>
  <div class="legend-item"><span class="legend-dot" style="background:#3A8BD4"></span>Z sub-extension (Zba, Zicsr…)</div>
  <div class="legend-item"><span class="legend-dot" style="background:#2EAF8C"></span>S supervisor extension</div>
  <div class="legend-item"><span class="legend-dot" style="background:#9B59B6"></span>X non-standard extension</div>
  <div class="legend-item"><span class="legend-dot" style="background:#888"></span>Other</div>
</div>

<script>
const RAW = ${graphJSON};

const COLORS = {
  base:  '#E85D30',
  z:     '#3A8BD4',
  s:     '#2EAF8C',
  x:     '#9B59B6',
  other: '#888888',
};

// Build lookup maps
const nodeMap = new Map(RAW.nodes.map(n => [n.id, n]));

// Attach adjacency info to nodes for the info panel
RAW.nodes.forEach(n => { n.neighbours = []; n.sharedEdges = []; });
RAW.edges.forEach(e => {
  const a = nodeMap.get(e.source), b = nodeMap.get(e.target);
  if (a) { a.neighbours.push(e.target); a.sharedEdges.push(e); }
  if (b) { b.neighbours.push(e.source); b.sharedEdges.push(e); }
});

const svg = d3.select('#graph');
const tooltip = document.getElementById('tooltip');
const infoPanel = document.getElementById('info-panel');

function getSize() {
  return { w: svg.node().clientWidth, h: svg.node().clientHeight };
}

const g = svg.append('g');  // zoomable container

// Zoom
svg.call(d3.zoom().scaleExtent([0.2, 4]).on('zoom', (e) => {
  g.attr('transform', e.transform);
}));

// ── Simulation ────────────────────────────────────────────────────────────────
let simulation;

function buildSim(charge, distance) {
  const { w, h } = getSize();
  if (simulation) simulation.stop();

  simulation = d3.forceSimulation(RAW.nodes)
    .force('link', d3.forceLink(RAW.edges)
      .id(d => d.id)
      .distance(distance)
      .strength(0.7))
    .force('charge', d3.forceManyBody().strength(charge))
    .force('center', d3.forceCenter(w / 2, h / 2))
    .force('collision', d3.forceCollide().radius(d => nodeRadius(d) + 6))
    .on('tick', ticked);
}

function nodeRadius(d) {
  return Math.max(8, Math.min(28, 6 + Math.sqrt(d.count) * 2));
}

// ── Render elements ────────────────────────────────────────────────────────────
const linkSel = g.append('g')
  .selectAll('line')
  .data(RAW.edges)
  .join('line')
    .attr('class', 'link')
    .attr('stroke-width', d => Math.max(1, Math.min(5, d.weight)));

const nodeSel = g.append('g')
  .selectAll('g.node')
  .data(RAW.nodes)
  .join('g')
    .attr('class', 'node')
    .call(d3.drag()
      .on('start', (e, d) => { if (!e.active) simulation.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on('drag',  (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on('end',   (e, d) => { if (!e.active) simulation.alphaTarget(0); d.fx = null; d.fy = null; })
    )
    .on('click', (e, d) => showInfoPanel(d))
    .on('mouseenter', (e, d) => showTooltip(e, d))
    .on('mousemove',  (e)    => moveTooltip(e))
    .on('mouseleave', ()     => hideTooltip());

nodeSel.append('circle')
  .attr('r', d => nodeRadius(d))
  .attr('fill', d => COLORS[d.family] || COLORS.other)
  .attr('stroke', '#0f1117')
  .attr('stroke-width', 2);

nodeSel.append('text')
  .attr('text-anchor', 'middle')
  .attr('dy', d => nodeRadius(d) + 13)
  .text(d => d.id);

// Stats label
const isolated = RAW.nodes.filter(n => n.neighbours.length === 0).length;
document.getElementById('stats-label').textContent =
  \`\${RAW.nodes.length} extensions · \${RAW.edges.length} shared-instruction edges · \${isolated} isolated\`;

function ticked() {
  linkSel
    .attr('x1', d => d.source.x).attr('y1', d => d.source.y)
    .attr('x2', d => d.target.x).attr('y2', d => d.target.y);

  nodeSel.attr('transform', d => \`translate(\${d.x},\${d.y})\`);
}

// Initial build
buildSim(
  +document.getElementById('charge-slider').value,
  +document.getElementById('distance-slider').value
);

// Controls
document.getElementById('charge-slider').addEventListener('input', (e) => {
  buildSim(+e.target.value, +document.getElementById('distance-slider').value);
});
document.getElementById('distance-slider').addEventListener('input', (e) => {
  buildSim(+document.getElementById('charge-slider').value, +e.target.value);
});

// ── Tooltip ────────────────────────────────────────────────────────────────────
function showTooltip(event, d) {
  tooltip.innerHTML =
    \`<div class="name">\${d.id.toUpperCase()}</div>
     <div class="detail">\${d.count} instructions · \${d.neighbours.length} shared-edge neighbours</div>\`;
  tooltip.classList.add('visible');
  moveTooltip(event);
}

function moveTooltip(event) {
  tooltip.style.left = (event.clientX + 14) + 'px';
  tooltip.style.top  = (event.clientY + 14) + 'px';
}

function hideTooltip() {
  tooltip.classList.remove('visible');
}

// ── Info panel ─────────────────────────────────────────────────────────────────
function showInfoPanel(d) {
  document.getElementById('ip-name').textContent = d.id.toUpperCase();
  document.getElementById('ip-detail').textContent =
    \`\${d.count} instructions · family: \${d.family}\`;

  let html = '';
  if (d.sharedEdges.length === 0) {
    html = '<em style="color:#666">No shared instructions with other extensions.</em>';
  } else {
    for (const edge of d.sharedEdges) {
      const other = edge.source === d.id ? edge.target : edge.source;
      const instrs = edge.shared.slice(0, 5).join(', ') +
                     (edge.shared.length > 5 ? \` +\${edge.shared.length - 5} more\` : '');
      html += \`<div><strong>\${other}</strong>: \${instrs}</div>\`;
    }
  }
  document.getElementById('ip-list').innerHTML = html;
  infoPanel.style.display = 'block';
}

document.getElementById('info-close').addEventListener('click', () => {
  infoPanel.style.display = 'none';
});

// Highlight neighbours on hover
nodeSel.on('mouseenter', (e, d) => {
  showTooltip(e, d);
  const neighbourSet = new Set([d.id, ...d.neighbours]);
  nodeSel.selectAll('circle').attr('opacity', n => neighbourSet.has(n.id) ? 1 : 0.2);
  linkSel.attr('stroke-opacity', l => {
    return (l.source.id === d.id || l.target.id === d.id) ? 0.9 : 0.05;
  });
}).on('mouseleave', () => {
  hideTooltip();
  nodeSel.selectAll('circle').attr('opacity', 1);
  linkSel.attr('stroke-opacity', 0.6);
});
</script>
</body>
</html>`;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Classify an extension into a family for colour coding.
 *
 * @param {string} ext  normalised lowercase extension name
 * @returns {'base'|'z'|'s'|'x'|'other'}
 */
function extensionFamily(ext) {
  if (ext.length === 1) return 'base';
  if (ext.startsWith('z')) return 'z';
  if (ext.startsWith('s')) return 's';
  if (ext.startsWith('x')) return 'x';
  return 'other';
}