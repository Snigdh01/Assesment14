import { describe, expect, it } from 'vitest';
import { formatClock, formatDate, formatDuration, formatMoney, initials, percent } from './format';

describe('presentation helpers', () => {
  it('formats durations for films and episodes', () => {
    expect(formatDuration(0)).toBe('—');
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(59)).toBe('0m');
    expect(formatDuration(65 * 60)).toBe('1h 05m');
    expect(formatDuration(42 * 60)).toBe('42m');
  });

  it('formats clocks with and without hours', () => {
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3661)).toBe('1:01:01');
    expect(formatClock(-10)).toBe('0:00');
  });

  it('formats money from integer cents', () => {
    expect(formatMoney(1499)).toMatch(/\$14\.99/);
    expect(formatMoney(0)).toMatch(/\$0\.00/);
  });

  it('clamps percentages and derives initials', () => {
    expect(percent(0.245)).toBe(25);
    expect(percent(-1)).toBe(0);
    expect(percent(4)).toBe(100);
    expect(initials('Ada Lovelace Byron')).toBe('AL');
    expect(initials('')).toBe('');
  });

  it('formats dates defensively', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('2026-01-15T00:00:00.000Z')).toMatch(/2026/);
  });
});
