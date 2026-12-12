import { describe, expect, it } from 'vitest';
import { evaluate } from '../../public/js/calc.js';

describe('cost calculator', () => {
  it('adds, subtracts, multiplies and divides', () => {
    expect(evaluate('1500+2500')).toBe(4000);
    expect(evaluate('5000 − 1000')).toBe(4000);
    expect(evaluate('4×1000')).toBe(4000);
    expect(evaluate('12000÷3')).toBe(4000);
  });

  it('does × and ÷ before + and −', () => {
    expect(evaluate('500 + 2 × 1750')).toBe(4000);
    expect(evaluate('100 - 10 / 4')).toBe(97.5);
  });

  it('accepts keyboard symbols, commas and decimals', () => {
    expect(evaluate('1,500*2 + 0.1 + 0.2')).toBe(3000.3);
    expect(evaluate('3 x 333.333')).toBe(1000);
  });

  it('returns null for unfinished or bad sums', () => {
    for (const bad of ['', '5+', '+5', '5++5', '5÷0', '1.2.3', 'abc', '5 % 2']) expect(evaluate(bad)).toBeNull();
  });
});
