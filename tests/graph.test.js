import { describe, test, expect } from '@jest/globals';
import { buildGraph } from '../src/graph.js';

describe('buildGraph()', () => {
  // set up some fake instruction data
  const instructions = [
    { name: 'add',   extensions: ['i'] },
    { name: 'sub',   extensions: ['i'] },
    { name: 'mul',   extensions: ['m'] },
    { name: 'andn',  extensions: ['zbb', 'zbkb'] },       // shared
    { name: 'clmul', extensions: ['zbc', 'zbkc'] },       // shared
    { name: 'orn',   extensions: ['zbb', 'zbkb', 'zk'] }, // shared across 3
  ];

  const grouped = new Map();
  for (const instr of instructions) {
    for (const ext of instr.extensions) {
      if (!grouped.has(ext)) grouped.set(ext, []);
      grouped.get(ext).push(instr.name);
    }
  }

  const graph = buildGraph(instructions, grouped);

  test('creates correct number of nodes', () => {
    // i, m, zbb, zbkb, zbc, zbkc, zk = 7
    expect(graph.nodes.length).toBe(7);
  });

  test('node IDs match extension names', () => {
    const ids = graph.nodes.map((n) => n.id).sort();
    expect(ids).toEqual(['i', 'm', 'zbb', 'zbc', 'zbkb', 'zbkc', 'zk']);
  });

  test('creates edges for shared instructions', () => {
    expect(graph.edges.length).toBeGreaterThan(0);
  });

  test('zbb and zbkb share andn + orn', () => {
    const edge = graph.edges.find(
      (e) => (e.source === 'zbb' && e.target === 'zbkb') ||
             (e.source === 'zbkb' && e.target === 'zbb')
    );
    expect(edge).toBeDefined();
    expect(edge.weight).toBe(2); // andn and orn
    expect(edge.shared).toContain('andn');
    expect(edge.shared).toContain('orn');
  });

  test('no edge between unrelated extensions', () => {
    const edge = graph.edges.find(
      (e) => (e.source === 'i' && e.target === 'm') ||
             (e.source === 'm' && e.target === 'i')
    );
    expect(edge).toBeUndefined();
  });

  test('three-way sharing creates all pairwise edges', () => {
    // orn is in zbb, zbkb, zk — so we need edges: zbb-zbkb, zbb-zk, zbkb-zk
    const zbkbZk = graph.edges.find(
      (e) => (e.source === 'zbkb' && e.target === 'zk') ||
             (e.source === 'zk' && e.target === 'zbkb')
    );
    expect(zbkbZk).toBeDefined();
    expect(zbkbZk.shared).toContain('orn');
  });

  test('nodes have instruction count', () => {
    const iNode = graph.nodes.find((n) => n.id === 'i');
    expect(iNode.count).toBe(2); // add, sub
  });

  test('nodes have family classification', () => {
    const iNode = graph.nodes.find((n) => n.id === 'i');
    expect(iNode.family).toBe('base');

    const zbbNode = graph.nodes.find((n) => n.id === 'zbb');
    expect(zbbNode.family).toBe('z');
  });
});
