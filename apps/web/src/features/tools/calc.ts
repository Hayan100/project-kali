// A basic calculator's state machine: one pending operation, memory, and the usual one-number keys.

export type Calc = { display: string; acc: number | null; op: string | null; fresh: boolean; memory: number };
export const START: Calc = { display: '0', acc: null, op: null, fresh: true, memory: 0 };

const apply = (a: number, op: string, b: number) =>
  op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : op === '÷' ? a / b : b;

// 12 significant digits hides floating-point noise like 0.1 + 0.2.
const show = (n: number) => (Number.isFinite(n) ? String(Number.parseFloat(n.toPrecision(12))) : 'Error');

export function press(s: Calc, key: string): Calc {
  const x = Number.parseFloat(s.display) || 0;
  if (/^[0-9]$/.test(key)) return { ...s, display: s.fresh || s.display === '0' ? key : s.display + key, fresh: false };
  switch (key) {
    case '.':
      return s.fresh ? { ...s, display: '0.', fresh: false } : s.display.includes('.') ? s : { ...s, display: `${s.display}.` };
    case 'C':
      return { ...START, memory: s.memory };
    case '←':
      return s.fresh ? s : { ...s, display: s.display.length > 1 ? s.display.slice(0, -1) : '0' };
    case '±':
      return { ...s, display: show(-x) };
    case '√':
      return { ...s, display: show(Math.sqrt(x)), fresh: true };
    case '1/x':
      return { ...s, display: show(1 / x), fresh: true };
    case '%':
      return { ...s, display: show(s.acc !== null ? (s.acc * x) / 100 : x / 100), fresh: true };
    case 'MC':
      return { ...s, memory: 0 };
    case 'MR':
      return { ...s, display: show(s.memory), fresh: true };
    case 'M+':
      return { ...s, memory: s.memory + x, fresh: true };
    case 'M−':
      return { ...s, memory: s.memory - x, fresh: true };
    case '=':
      return s.op === null || s.acc === null
        ? { ...s, fresh: true }
        : { ...s, display: show(apply(s.acc, s.op, x)), acc: null, op: null, fresh: true };
    default: {
      // + − × ÷: finish the pending operation first, so 2 + 3 × 4 reads left to right like a desk calculator
      const acc =
        s.op !== null && s.acc !== null && !s.fresh ? apply(s.acc, s.op, x) : s.op !== null && s.fresh ? (s.acc ?? x) : x;
      return { ...s, acc, op: key, display: show(acc), fresh: true };
    }
  }
}
