import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../state/timeline';
import { aluUnsigned } from '../engine';
import {
  formatDecimal,
  formatHex,
  formatSigned,
  groupNibbles,
  isHexIncomplete,
  parseDecimal,
  parseHex,
} from '../ui/format';
import { describeProgress, runStatus } from '../ui/progressText';

describe('parseDecimal', () => {
  it.each([
    ['0', 0], ['13', 13], ['255', 255], [' 42 ', 42], ['007', 7],
  ])('%j -> %i', (text, value) => expect(parseDecimal(text)).toBe(value));

  it.each(['', ' ', '256', '300', '1000', '-1', '1.5', 'abc', '0x10', '12a'])('rejects %j', (text) => {
    expect(parseDecimal(text)).toBeNull();
  });
});

describe('parseHex', () => {
  it.each([
    ['0', 0], ['d', 13], ['0D', 13], ['ff', 255], ['FF', 255], ['0xff', 255], ['0X0d', 13], [' 1f ', 31],
  ])('%j -> %i', (text, value) => expect(parseHex(text)).toBe(value));

  it.each(['', '0x', '100', 'g', '0xfff', '-1', '1.5'])('rejects %j', (text) => {
    expect(parseHex(text)).toBeNull();
  });

  it('treats an empty entry or a bare prefix as unfinished, not wrong', () => {
    expect(isHexIncomplete('')).toBe(true);
    expect(isHexIncomplete('0x')).toBe(true);
    expect(isHexIncomplete('0')).toBe(true);
    expect(isHexIncomplete('zz')).toBe(false);
  });
});

describe('formatting', () => {
  it('formats decimal and two-digit uppercase hex', () => {
    expect(formatDecimal(13)).toBe('13');
    expect(formatHex(13)).toBe('0D');
    expect(formatHex(255)).toBe('FF');
    expect(formatHex(0)).toBe('00');
  });

  it('groups a byte into nibbles', () => {
    expect(groupNibbles('00010010')).toBe('0001 0010');
  });

  it('writes negatives with a real minus sign', () => {
    expect(formatSigned(-128)).toBe('\u2212128');
    expect(formatSigned(127)).toBe('127');
    expect(formatSigned(0)).toBe('0');
  });

  it('parse and format round-trip for every byte', () => {
    for (let value = 0; value <= 255; value += 1) {
      expect(parseDecimal(formatDecimal(value))).toBe(value);
      expect(parseHex(formatHex(value))).toBe(value);
    }
  });
});

describe('progress text', () => {
  const timeline = buildTimeline(aluUnsigned(13, 5, 'ADD'));

  it('describes idle, stage boundaries, mid-stage and complete', () => {
    expect(describeProgress(timeline, 0)).toMatch(/^Ready/);
    expect(describeProgress(timeline, 16)).toBe('Opcode decoder complete. Next: Arithmetic unit.');
    expect(describeProgress(timeline, 20)).toBe('Evaluating Arithmetic unit: gate 20 of 215.');
    expect(describeProgress(timeline, 215)).toBe('Status flags complete. Next: Output register.');
    expect(describeProgress(timeline, 216)).toMatch(/^Complete/);
  });

  it('reports the run status word', () => {
    expect(runStatus(timeline, 0, false)).toBe('Ready');
    expect(runStatus(timeline, 30, false)).toBe('Paused');
    expect(runStatus(timeline, 30, true)).toBe('Running');
    expect(runStatus(timeline, 216, false)).toBe('Complete');
  });
});
