import { describe, test, expect } from '@jest/globals';
import { normalize, parseExtensionField, looksLikeExtension } from '../src/normalizer.js';

describe('normalize()', () => {
  test('strips rv_ prefix', () => {
    expect(normalize('rv_zba')).toBe('zba');
    expect(normalize('rv_i')).toBe('i');
    expect(normalize('rv_m')).toBe('m');
  });

  test('strips rv32_ and rv64_ prefixes', () => {
    expect(normalize('rv32_m')).toBe('m');
    expect(normalize('rv64_a')).toBe('a');
    expect(normalize('rv128_i')).toBe('i');
  });

  test('strips rv32/rv64 without underscore', () => {
    expect(normalize('rv32i')).toBe('i');
    expect(normalize('rv64m')).toBe('m');
  });

  test('lowercases input', () => {
    expect(normalize('Zba')).toBe('zba');
    expect(normalize('M')).toBe('m');
    expect(normalize('Zicsr')).toBe('zicsr');
  });

  test('strips trailing prose words', () => {
    expect(normalize('Zba Extension')).toBe('zba');
    expect(normalize('M Standard Extension')).toBe('m');
    expect(normalize('Zicsr Instructions')).toBe('zicsr');
  });

  test('strips "the" prefix', () => {
    expect(normalize('the Zba')).toBe('zba');
  });

  test('strips version suffixes', () => {
    expect(normalize('zba1p0')).toBe('zba');
    expect(normalize('zbav1.0')).toBe('zba');
    expect(normalize('zba_1p0')).toBe('zba');
  });

  test('handles empty/null/undefined', () => {
    expect(normalize('')).toBe('');
    expect(normalize(null)).toBe('');
    expect(normalize(undefined)).toBe('');
    expect(normalize(42)).toBe('');
  });

  test('trims whitespace', () => {
    expect(normalize('  zba  ')).toBe('zba');
  });
});

describe('looksLikeExtension()', () => {
  test('accepts single-letter base extensions', () => {
    expect(looksLikeExtension('i')).toBe(true);
    expect(looksLikeExtension('m')).toBe(true);
    expect(looksLikeExtension('v')).toBe(true);
  });

  test('accepts z-prefix extensions', () => {
    expect(looksLikeExtension('zba')).toBe(true);
    expect(looksLikeExtension('zicsr')).toBe(true);
    expect(looksLikeExtension('zvbb')).toBe(true);
    expect(looksLikeExtension('zfh')).toBe(true);
  });

  test('rejects common words starting with z', () => {
    // these should NOT pass — "zero", "zone" etc. aren't extensions
    expect(looksLikeExtension('zero')).toBe(false);
    expect(looksLikeExtension('zone')).toBe(false);
    expect(looksLikeExtension('zoom')).toBe(false);
  });

  test('accepts known s-prefix supervisor extensions', () => {
    expect(looksLikeExtension('smrnmi')).toBe(true);
    expect(looksLikeExtension('svinval')).toBe(true);
    expect(looksLikeExtension('ssaia')).toBe(true);
  });

  test('rejects english words starting with s', () => {
    expect(looksLikeExtension('store')).toBe(false);
    expect(looksLikeExtension('start')).toBe(false);
    expect(looksLikeExtension('shall')).toBe(false);
    expect(looksLikeExtension('simple')).toBe(false);
    expect(looksLikeExtension('software')).toBe(false);
  });

  test('rejects short non-extension strings', () => {
    expect(looksLikeExtension('')).toBe(false);
    expect(looksLikeExtension('ab')).toBe(false);
    expect(looksLikeExtension('set')).toBe(false);
  });

  test('accepts x-prefix with 4+ chars', () => {
    expect(looksLikeExtension('xcrypto')).toBe(true);
  });

  test('rejects x-prefix with < 4 chars', () => {
    expect(looksLikeExtension('xor')).toBe(false);
  });
});

describe('parseExtensionField()', () => {
  test('handles string input with rv_ prefix', () => {
    expect(parseExtensionField('rv_zba')).toEqual(['zba']);
  });

  test('handles array input', () => {
    const result = parseExtensionField(['rv_zbb', 'rv_zbkb']);
    expect(result).toContain('zbb');
    expect(result).toContain('zbkb');
    expect(result).toHaveLength(2);
  });

  test('splits combined filenames', () => {
    // rv_zicsr_zifencei should become two separate extensions
    const result = parseExtensionField('rv_zicsr_zifencei');
    expect(result).toContain('zicsr');
    expect(result).toContain('zifencei');
  });

  test('does not split single extension names', () => {
    // zfhmin should stay as one token, not split into zfh + min
    expect(parseExtensionField('rv_zfhmin')).toEqual(['zfhmin']);
  });

  test('deduplicates', () => {
    const result = parseExtensionField(['rv_zba', 'rv_zba']);
    expect(result).toEqual(['zba']);
  });

  test('skips empty/null items', () => {
    expect(parseExtensionField([null, '', 'rv_m'])).toEqual(['m']);
  });
});
