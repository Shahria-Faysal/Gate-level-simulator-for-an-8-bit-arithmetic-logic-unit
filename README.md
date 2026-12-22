# ALU-8: gate-level simulator for an 8-bit ALU

An interactive digital-logic simulator for a Computer Architecture lab. Every result bit and flag
is produced by a simulated circuit of 215 AND, OR, XOR and NOT gates, including eight chained full
adders. The interface does not calculate results; it only decides how much of the engine's finished
result to reveal.

## Run it

Needs Node.js 22.22.2 or later in the 22 series, or 24.15 or later. Tested with Node 22.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 728 tests, about 2 minutes
npm run build      # type-check, then production build into dist/
```

Stack: React 19, TypeScript, Vite, Tailwind CSS 4, Vitest, SVG for the diagrams. Fonts are bundled,
so the app works offline.

## Using it

| Area | What it does |
|---|---|
| Register A / B | Eight switches (bit 7 on the left), plus decimal (0 to 255) and hexadecimal (00 to FF) entry |
| Operation | ADD, SUB, AND, OR, XOR, NOT, SHL, SHR |
| Simulation control | **Run** evaluates everything. **Step** advances one stage or one gate. **Auto Run** steps by itself. **Reset** keeps the inputs. |
| ALU architecture | Decoder, arithmetic, logic and shift units, multiplexer, flags, output register |
| Gate-level circuit | The adder gate by gate, with its own playback (48 steps) and a gate inspector |
| Output register | Binary, decimal, signed reading, hexadecimal and the flags |
| Gate trace | The most recent gate evaluations |

## Operations and flags

C = carry, Z = zero, S = sign (bit 7 of the result), V = signed overflow.

| Opcode | Operation | Result | C | V |
|---|---|---|---|---|
| 000 | ADD | A + B | carry out of bit 7 | c7 XOR c8 |
| 001 | SUB | A + NOT B + 1 | 1 = no borrow | c7 XOR c8 |
| 010 | AND | A AND B | 0 | 0 |
| 011 | OR | A OR B | 0 | 0 |
| 100 | XOR | A XOR B | 0 | 0 |
| 101 | NOT | NOT A | 0 | 0 |
| 110 | SHL | A shifted left by 1 | old A bit 7 | 0 |
| 111 | SHR | A shifted right by 1, logical | old A bit 0 | 0 |

Z and S are taken from the final result for every operation. NOT, SHL and SHR ignore B.

## Architecture

```
A, B ──┬──> B XOR SUB ──> ripple-carry adder ──┐
       ├──> logic unit (AND OR XOR NOT) ───────┼──> multiplexer ──> result ──> flags
       └──> shifter (A only, wiring) ──────────┘         ^
OP[2:0] ──> decoder ──> one-hot select lines ────────────┘
```

| Block | Gates |
|---|---|
| Opcode decoder | 16 |
| B conditioning | 8 |
| Ripple-carry adder | 40 |
| Logic unit | 32 |
| Shifter | 0 |
| Multiplexer | 104 |
| Flags | 15 |
| **Total** | **215** |

```
src/engine/      the gate-level ALU (no React); alu(a, b, opcode) returns every wire
src/state/       playback: simulator.ts and timeline.ts (overview), circuit.ts (adder view)
src/ui/          panels, components, the overview diagram and the adder circuit
src/tests/       engine, state and UI tests, plus a reference model used only by tests
src/tests/review/  independent review tests
```

1. Every input change calls the engine once.
2. The engine returns the result and all 215 gate records in a valid evaluation order.
3. A wire is shown only after the gate that drives it is within the first `tick` gates.

## Testing

- All 8 operations on all 65,536 operand pairs, with all flags, against ordinary arithmetic.
- The ripple-carry adder on all 131,072 combinations of A, B and carry-in.
- Every tick of the overview diagram for all operations on three input pairs.
- Guards that reject arithmetic and bitwise operators in the engine, and bitwise operators in the UI.

`src/tests/review/regressions.test.tsx` holds a test for each defect found in review, so none of them can
come back unnoticed.

## Known limitations

- No propagation delay: stepping shows a valid evaluation order, not timing.
- The circuit is written as TypeScript code, not loaded from a netlist.
- C = 1 after SUB means no borrow (the ARM and 6502 convention; x86 is the opposite).
- SHL always clears V.
- Shifts are by one bit, and SHR is logical.
- The overview and the adder view play back independently.
- A number field applies each valid keystroke at once. An entry rejected part-way is undone when you leave the field.
