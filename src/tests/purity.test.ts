/**
 * Enforces the project rule: the gate layer and the adders contain NO
 * arithmetic or bitwise operators.
 *
 * The source is parsed into a syntax tree (not searched with regular
 * expressions), so comments, strings, TypeScript generics and union types, and
 * the logical operators (&&, ||, ??, !) can never cause false alarms. The
 * parser is @babel/parser, which is independent of whichever TypeScript
 * version the project uses.
 */
import { readFileSync } from 'node:fs';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

interface AstNode {
  type: string;
  operator?: string;
  [key: string]: unknown;
}

const FORBIDDEN_BINARY = new Set(['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>']);
const FORBIDDEN_ASSIGNMENT = new Set([
  '+=', '-=', '*=', '/=', '%=', '**=', '&=', '|=', '^=', '<<=', '>>=', '>>>=',
]);
const FORBIDDEN_UNARY = new Set(['+', '-', '~']);

function isNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';
}

export function findForbiddenOperators(source: string): string[] {
  const program = parse(source, { sourceType: 'module', plugins: ['typescript'] });
  const found: string[] = [];

  function visit(node: AstNode): void {
    switch (node.type) {
      case 'BinaryExpression':
        if (FORBIDDEN_BINARY.has(node.operator ?? '')) found.push(node.operator!);
        break;
      case 'AssignmentExpression':
        if (FORBIDDEN_ASSIGNMENT.has(node.operator ?? '')) found.push(node.operator!);
        break;
      case 'UnaryExpression':
        if (FORBIDDEN_UNARY.has(node.operator ?? '')) found.push(node.operator!);
        break;
      case 'UpdateExpression':
        found.push(node.operator ?? '++');
        break;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) visit(child);
      } else if (isNode(value)) {
        visit(value);
      }
    }
  }

  visit(program.program as unknown as AstNode);
  return found;
}

describe('purity guard (the checker itself)', () => {
  it.each([
    ['addition', 'const x = a + b;', ['+']],
    ['subtraction', 'const x = a - b;', ['-']],
    ['multiplication', 'const x = a * b;', ['*']],
    ['modulo', 'const x = a % 2;', ['%']],
    ['bitwise and', 'const x = a & b;', ['&']],
    ['bitwise or', 'const x = a | b;', ['|']],
    ['bitwise xor', 'const x = a ^ b;', ['^']],
    ['shift', 'const x = a << 1;', ['<<']],
    ['increment', 'let i = 0; i++;', ['++']],
    ['compound add', 'let i = 0; i += 1;', ['+=']],
    ['bitwise not', 'const x = ~a;', ['~']],
    ['negation', 'const x = -a;', ['-']],
  ])('detects %s', (_name, source, expected) => {
    expect(findForbiddenOperators(source)).toEqual(expected);
  });

  it('does not flag logical operators, comparisons, generics, unions, comments or strings', () => {
    const source = [
      '// a + b is only a comment',
      "const s = 'a + b';",
      'const t = `${s}.x`;',
      'type T = Readonly<Record<string, Array<number>>>;',
      'type U = 0 | 1;',
      'const ok = (x === 0 || x === 1) && !(x !== 1) && y >= 2 && (z ?? 0);',
    ].join('\n');
    expect(findForbiddenOperators(source)).toEqual([]);
  });
});

describe('purity guard (the engine source)', () => {
  it.each([
    'gates.ts',
    'adders.ts',
    'rippleAdder.ts',
    'flags.ts',
    'addSub.ts',
    'encoding.ts',
    'opcodes.ts',
    'decoder.ts',
    'logicUnit.ts',
    'shifter.ts',
    'resultSelect.ts',
    'alu.ts',
  ])('%s contains no arithmetic or bitwise operators', (name) => {
    const source = readFileSync(new URL(`../engine/${name}`, import.meta.url), 'utf8');
    expect(source.length).toBeGreaterThan(0);
    expect(findForbiddenOperators(source)).toEqual([]);
  });
});
