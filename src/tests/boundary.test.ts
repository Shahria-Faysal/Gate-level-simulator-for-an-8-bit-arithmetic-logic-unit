/**
 * Keeps the interface honest: the UI and state layers must not reimplement the
 * ALU. They may not import the test-only reference model, and they may not use
 * bitwise operators (the tools of a hand-written AND/OR/XOR/shift). Ordinary
 * arithmetic stays allowed there because layout code needs it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

interface AstNode {
  type: string;
  operator?: string;
  [key: string]: unknown;
}

const BITWISE_BINARY = new Set(['&', '|', '^', '<<', '>>', '>>>']);
const BITWISE_ASSIGNMENT = new Set(['&=', '|=', '^=', '<<=', '>>=', '>>>=']);

const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';

export function findBitwiseOperators(source: string): string[] {
  const program = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  const found: string[] = [];
  const visit = (node: AstNode): void => {
    if (
      (node.type === 'BinaryExpression' && BITWISE_BINARY.has(node.operator ?? '')) ||
      (node.type === 'AssignmentExpression' && BITWISE_ASSIGNMENT.has(node.operator ?? '')) ||
      (node.type === 'UnaryExpression' && node.operator === '~')
    ) {
      found.push(node.operator!);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach((child) => isNode(child) && visit(child));
      else if (isNode(value)) visit(value);
    }
  };
  visit(program.program as unknown as AstNode);
  return found;
}

const srcRoot = fileURLToPath(new URL('..', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

const frontendFiles = [
  ...sourceFiles(join(srcRoot, 'ui')),
  ...sourceFiles(join(srcRoot, 'state')),
  join(srcRoot, 'App.tsx'),
  join(srcRoot, 'main.tsx'),
];

describe('frontend boundary', () => {
  it('finds the files to check', () => {
    expect(frontendFiles.length).toBeGreaterThan(15);
  });

  it('the checker detects bitwise operators', () => {
    expect(findBitwiseOperators('const x = a & b;')).toEqual(['&']);
    expect(findBitwiseOperators('const x = a ^ b;')).toEqual(['^']);
    expect(findBitwiseOperators('const x = a << 1;')).toEqual(['<<']);
    expect(findBitwiseOperators('x |= 1;')).toEqual(['|=']);
    expect(findBitwiseOperators('const x = ~a;')).toEqual(['~']);
    expect(findBitwiseOperators('const ok = a && b || c; type U = 0 | 1; const j = <div>{a}</div>;')).toEqual([]);
  });

  it.each(frontendFiles.map((file) => [file.replace(srcRoot, 'src/'), file]))(
    '%s uses no bitwise operators',
    (_name, file) => {
      expect(findBitwiseOperators(readFileSync(file, 'utf8'))).toEqual([]);
    },
  );

  it.each(frontendFiles.map((file) => [file.replace(srcRoot, 'src/'), file]))(
    '%s does not import from the test folder',
    (_name, file) => {
      const source = readFileSync(file, 'utf8');
      expect(source).not.toMatch(/from\s+['"][^'"]*\/tests\//);
    },
  );

  it('every ALU value shown by the UI is read from the engine result (smoke check on imports)', () => {
    const result = readFileSync(join(srcRoot, 'ui/panels/ResultPanel.tsx'), 'utf8');
    expect(result).toContain("from '../../engine'");
    expect(result).toContain('sim.flags');
    expect(result).toContain('sim.result');
  });
});
