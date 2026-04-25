import { describe, test, expect } from '@jest/globals';
import path from 'path';
import { fileURLToPath } from 'url';
import { scanAdocFile } from '../src/scanner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'sample.adoc');

describe('scanAdocFile()', () => {
  const found = scanAdocFile(FIXTURE);

  test('returns a Set', () => {
    expect(found instanceof Set).toBe(true);
  });

  test('finds extension from anchor: zba', () => {
    expect(found.has('zba')).toBe(true);
  });

  test('finds extension from anchor: zicsr', () => {
    expect(found.has('zicsr')).toBe(true);
  });

  test('finds extension from prose: svnapot', () => {
    expect(found.has('svnapot')).toBe(true);
  });

  test('finds extension from prose: zfinx', () => {
    expect(found.has('zfinx')).toBe(true);
  });

  test('finds M extension from prose ("M extension")', () => {
    expect(found.has('m')).toBe(true);
  });

  // these are the important negative tests — the old scanner
  // matched all of these as "extensions" and that was the main bug
  test('does NOT match "stores" as extension', () => {
    expect(found.has('stores')).toBe(false);
    expect(found.has('store')).toBe(false);
  });

  test('does NOT match "simple" as extension', () => {
    expect(found.has('simple')).toBe(false);
  });

  test('does NOT match "scalar" as extension', () => {
    expect(found.has('scalar')).toBe(false);
  });

  test('does NOT match "zero" as extension', () => {
    expect(found.has('zero')).toBe(false);
  });

  test('does NOT match "some" as extension', () => {
    expect(found.has('some')).toBe(false);
  });
});
