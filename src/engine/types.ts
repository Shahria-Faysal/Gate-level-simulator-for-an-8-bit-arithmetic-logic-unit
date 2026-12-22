/**
 * Shared types for the digital logic engine.
 *
 * Everything the frontend needs to draw a gate-level circuit is plain,
 * serialisable data: names, types and 0/1 values. There are no functions or
 * class instances in any result object.
 */

/** A single binary digit: the only value a wire can carry. */
export type Bit = 0 | 1;

/** The four primitive gates. */
export type GateType = 'AND' | 'OR' | 'XOR' | 'NOT';

/**
 * A named wire (a "net") and the value it carries.
 * Two signals with the same `net` string are the same physical wire.
 */
export interface Signal {
  readonly net: string;
  readonly value: Bit;
}

/**
 * One gate evaluation: which gate it was, what went in, what came out.
 * This is the unit the frontend animates.
 */
export interface GateEvaluation {
  /** Unique gate identifier, e.g. "fa3.xor_sum". */
  readonly gateId: string;
  readonly type: GateType;
  /** Input pins in order (NOT has one, the others have two). */
  readonly inputs: readonly Signal[];
  readonly output: Signal;
}

/** Optional external wire names for a half adder's inputs. */
export interface HalfAdderNets {
  readonly a?: string;
  readonly b?: string;
}

/** Optional external wire names for a full adder's inputs. */
export interface FullAdderNets extends HalfAdderNets {
  readonly cin?: string;
}

export interface HalfAdderOptions {
  /** Prefix for every gate and net name. Defaults to "ha". */
  readonly id?: string;
  readonly nets?: HalfAdderNets;
}

export interface FullAdderOptions {
  /** Prefix for every gate and net name. Defaults to "fa". */
  readonly id?: string;
  readonly nets?: FullAdderNets;
}

export interface HalfAdderResult {
  readonly id: string;
  readonly inputs: { readonly a: Signal; readonly b: Signal };
  readonly sum: Signal;
  readonly carry: Signal;
  /** Every gate, in a valid evaluation (topological) order. */
  readonly gates: readonly GateEvaluation[];
}

export interface FullAdderResult {
  readonly id: string;
  readonly inputs: { readonly a: Signal; readonly b: Signal; readonly cin: Signal };
  /** Intermediate signals, named as in the circuit diagram. */
  readonly p: Signal;
  readonly g: Signal;
  readonly h: Signal;
  /** Final outputs. */
  readonly sum: Signal;
  readonly cout: Signal;
  /** Every gate, in a valid evaluation (topological) order. */
  readonly gates: readonly GateEvaluation[];
}

/* ------------------------------------------------------------------ */
/* Phase 3: 8-bit ripple-carry adder, add/subtract unit and flags      */
/* ------------------------------------------------------------------ */

/**
 * Every multi-bit value in the engine is an array of 8 bits, LSB FIRST:
 * index 0 is bit 0 (weight 1) and index 7 is the most significant bit.
 * Only the UI reverses this for display.
 */
export type BitVector = readonly Bit[];

/** Optional external wire names for a ripple-carry adder's inputs. */
export interface RippleAdderNets {
  /** 8 names, LSB first. Defaults to "A[0]" ... "A[7]". */
  readonly a?: readonly string[];
  /** 8 names, LSB first. Defaults to "B[0]" ... "B[7]". */
  readonly b?: readonly string[];
  /** Defaults to "cin". */
  readonly cin?: string;
}

export interface RippleAdderOptions {
  /** Prefix for every stage's gates and nets. Defaults to "rca". */
  readonly id?: string;
  readonly nets?: RippleAdderNets;
}

export interface RippleAdderResult {
  readonly id: string;
  readonly inputs: {
    readonly a: readonly Signal[];
    readonly b: readonly Signal[];
    readonly cin: Signal;
  };
  /** The eight full adders, stage i = bit i. Every intermediate (P, G, H, ...) is kept. */
  readonly stages: readonly FullAdderResult[];
  /** The 8 sum bits, LSB first. Each is the `sum` output of the stage with the same index. */
  readonly sum: readonly Signal[];
  /**
   * The 9 carry wires of the chain:
   *   carries[0]   = carry-in (c0)
   *   carries[i+1] = carry-out of stage i (the carry INTO stage i+1)
   *   carries[8]   = final carry-out (c8)
   */
  readonly carries: readonly Signal[];
  /** Final carry-out; the same signal as carries[8]. */
  readonly carryOut: Signal;
  /** All 40 gates, in evaluation order (stage 0 first, stage 7 last). */
  readonly gates: readonly GateEvaluation[];
}

export type AddSubOperation = 'ADD' | 'SUB';

/** Optional external wire names for the add/subtract unit's inputs. */
export interface AddSubNets {
  /** 8 names, LSB first. Defaults to "A[0]" ... "A[7]". */
  readonly a?: readonly string[];
  /** 8 names, LSB first. Defaults to "B[0]" ... "B[7]". */
  readonly b?: readonly string[];
  /** Control wire: 0 = ADD, 1 = SUB. Defaults to "SUB". */
  readonly sub?: string;
}

export interface AddSubOptions {
  /** Prefix for every gate and net the unit creates. Defaults to "addsub". */
  readonly id?: string;
  readonly nets?: AddSubNets;
}

/**
 * The four status flags, as wires.
 *
 * Carry convention (important):
 *   `carry` is the RAW carry-out of the adder's most significant stage.
 *     ADD: carry = 1 means the unsigned result did not fit in 8 bits.
 *     SUB: carry = 1 means NO borrow was needed (A >= B, unsigned).
 *          carry = 0 means a borrow occurred (A < B, unsigned).
 *   The explicit unsigned borrow is a separate signal on AddSubResult.
 */
export interface FlagSet {
  /** C: raw carry-out of bit 7. A tap on the carry-out wire, no extra gate. */
  readonly carry: Signal;
  /** Z: 1 when all eight result bits are 0. */
  readonly zero: Signal;
  /** S/N: the most significant result bit. A tap on the sum[7] wire, no extra gate. */
  readonly sign: Signal;
  /** V: signed (two's complement) overflow = carry into bit 7 XOR carry out of bit 7. */
  readonly overflow: Signal;
}

export interface AddSubResult {
  readonly id: string;
  readonly operation: AddSubOperation;
  readonly inputs: {
    readonly a: readonly Signal[];
    readonly b: readonly Signal[];
    readonly sub: Signal;
  };
  /** B after the XOR stage: B for ADD, NOT B for SUB. */
  readonly conditionedB: readonly Signal[];
  /** The eight B-conditioning XOR gates. */
  readonly conditioning: readonly GateEvaluation[];
  /** The ripple-carry adder fed with A, conditioned B and carry-in = SUB. */
  readonly adder: RippleAdderResult;
  /** The 8 result bits, LSB first (same signals as adder.sum). */
  readonly result: readonly Signal[];
  /** The 9 carry wires (same signals as adder.carries). */
  readonly carries: readonly Signal[];
  readonly flags: FlagSet;
  /**
   * Unsigned BORROW: 1 only when the operation is SUB and A < B (unsigned).
   * Always 0 for ADD. Built from gates: borrow = SUB AND NOT(carry-out).
   * Note borrow is the inverse of the carry flag during a subtraction.
   */
  readonly borrow: Signal;
  /** Every gate of the unit in evaluation order: conditioning, adder, flags, borrow. */
  readonly gates: readonly GateEvaluation[];
}

/* ------------------------------------------------------------------ */
/* Phase 4: the complete ALU                                           */
/* ------------------------------------------------------------------ */

export type AluOperation = 'ADD' | 'SUB' | 'AND' | 'OR' | 'XOR' | 'NOT' | 'SHL' | 'SHR';

export type FlagName = 'carry' | 'zero' | 'sign' | 'overflow';

export interface AluOptions {
  /** Prefix for every gate and net the ALU creates. Defaults to "alu". */
  readonly id?: string;
  readonly nets?: {
    /** 8 names, LSB first. Defaults to "A[0]" ... "A[7]". */
    readonly a?: readonly string[];
    /** 8 names, LSB first. Defaults to "B[0]" ... "B[7]". */
    readonly b?: readonly string[];
    /** 3 names, LSB first. Defaults to "OP[0]", "OP[1]", "OP[2]". */
    readonly opcode?: readonly string[];
    /** The constant-0 wire used by the shifter. Defaults to "GND". */
    readonly zero?: string;
  };
}

export type AluBlockKind =
  | 'decoder'
  | 'operand-conditioner'
  | 'ripple-adder'
  | 'logic-unit'
  | 'shifter'
  | 'result-select'
  | 'flags';

/** One functional block of the ALU and the gates inside it (for drill-down views). */
export interface AluBlock {
  readonly id: string;
  readonly kind: AluBlockKind;
  readonly name: string;
  /** Gates in evaluation order. Empty for the shifter, which is pure wiring. */
  readonly gates: readonly GateEvaluation[];
}

/**
 * The single result shape returned for EVERY operation.
 *
 * Like real hardware, all units compute in parallel on every operation; the
 * result-select multiplexer simply lets one of them through. So every field
 * is always present and fully populated, and the frontend can highlight the
 * active unit using `selects`.
 */
export interface AluResult {
  readonly id: string;
  /** Which operation ran. Read from the decoder's one-hot output wires, not from the caller's input. */
  readonly operation: AluOperation;
  readonly inputs: {
    readonly a: readonly Signal[];
    readonly b: readonly Signal[];
    /** 3 opcode wires, LSB first. */
    readonly opcode: readonly Signal[];
    /** The constant-0 wire. */
    readonly zero: Signal;
  };
  /** The decoder's eight one-hot select wires; exactly one is 1. */
  readonly selects: Readonly<Record<AluOperation, Signal>>;
  /** ADD OR SUB: steers the arithmetic result and the arithmetic flags. */
  readonly arithSelect: Signal;
  /** THE OUTPUT: 8 bits, LSB first, the output of the result-select multiplexer. */
  readonly result: readonly Signal[];
  /** Status flags, always all four. See ALU_OPERATION_INFO for which are meaningful per operation. */
  readonly flags: FlagSet;
  /** Intermediate results of every unit, whether or not it was selected. */
  readonly units: {
    readonly conditionedB: readonly Signal[];
    readonly adder: RippleAdderResult;
    readonly logic: {
      readonly and: readonly Signal[];
      readonly or: readonly Signal[];
      readonly xor: readonly Signal[];
      readonly not: readonly Signal[];
    };
    readonly shift: {
      readonly left: readonly Signal[];
      readonly right: readonly Signal[];
      /** The bit SHL pushes out of the top (A[7]). */
      readonly leftCarryOut: Signal;
      /** The bit SHR pushes out of the bottom (A[0]). */
      readonly rightCarryOut: Signal;
    };
  };
  /** The functional blocks, in evaluation order. */
  readonly blocks: readonly AluBlock[];
  /** Every gate of the ALU, in one valid evaluation (topological) order. */
  readonly gates: readonly GateEvaluation[];
}
