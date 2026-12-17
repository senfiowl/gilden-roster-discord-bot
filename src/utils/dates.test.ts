import { describe, it, expect } from 'vitest';
import { parseDuration } from './dates';

describe('parseDuration', () => {
  it('parst einzelne Einheiten', () => {
    expect(parseDuration('18h')).toBe(18 * 3_600_000);
    expect(parseDuration('90m')).toBe(90 * 60_000);
    expect(parseDuration('2d')).toBe(2 * 86_400_000);
  });
  it('parst Kombinationen mit und ohne Leerzeichen', () => {
    const expected = 86_400_000 + 2 * 3_600_000 + 30 * 60_000;
    expect(parseDuration('1d 2h 30m')).toBe(expected);
    expect(parseDuration('1D2H30M')).toBe(expected);
  });
  it('lehnt ungültige Eingaben ab', () => {
    for (const bad of ['', 'abc', '18', 'h', '1x', '1h abc', '-2h']) {
      expect(parseDuration(bad)).toBeNull();
    }
  });
});
