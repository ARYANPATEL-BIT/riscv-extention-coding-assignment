import { describe, test, expect } from '@jest/globals';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadInstructions, groupByExtension, findMultiExtension } from '../src/parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'small_instr.json');

describe('loadInstructions()', () => {
  const instructions = loadInstructions(FIXTURE);

  test('loads all entries from fixture', () => {
    expect(instructions.length).toBe(8);
  });

  test('each instruction has name and extensions', () => {
    for (const instr of instructions) {
      expect(typeof instr.name).toBe('string');
      expect(instr.name.length).toBeGreaterThan(0);
      expect(Array.isArray(instr.extensions)).toBe(true);
      expect(instr.extensions.length).toBeGreaterThan(0);
    }
  });

  test('normalises extension names (strips rv_ prefix)', () => {
    const add = instructions.find((i) => i.name === 'add');
    expect(add.extensions).toContain('i');
  });

  test('handles multi-extension entries', () => {
    const andn = instructions.find((i) => i.name === 'andn');
    expect(andn.extensions).toContain('zbb');
    expect(andn.extensions).toContain('zbkb');
  });
});

describe('groupByExtension()', () => {
  const instructions = loadInstructions(FIXTURE);
  const grouped = groupByExtension(instructions);

  test('returns a Map', () => {
    expect(grouped instanceof Map).toBe(true);
  });

  test('groups i-extension instructions correctly', () => {
    const iInstrs = grouped.get('i');
    expect(iInstrs).toBeDefined();
    expect(iInstrs).toContain('add');
    expect(iInstrs).toContain('sub');
  });

  test('multi-extension instruction appears in all its groups', () => {
    // "andn" belongs to both zbb and zbkb
    expect(grouped.get('zbb')).toContain('andn');
    expect(grouped.get('zbkb')).toContain('andn');
  });

  test('zba group has the right count', () => {
    expect(grouped.get('zba')).toHaveLength(2); // sh1add, sh2add
  });
});

describe('findMultiExtension()', () => {
  const instructions = loadInstructions(FIXTURE);
  const multi = findMultiExtension(instructions);

  test('finds instructions with >1 extension', () => {
    expect(multi.length).toBeGreaterThan(0);
  });

  test('andn and clmul are multi-extension', () => {
    const names = multi.map((i) => i.name);
    expect(names).toContain('andn');
    expect(names).toContain('clmul');
  });

  test('single-extension instructions are excluded', () => {
    const names = multi.map((i) => i.name);
    expect(names).not.toContain('add');
    expect(names).not.toContain('mul');
  });
});
