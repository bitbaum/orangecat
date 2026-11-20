/**
 * Arithmetic in code, never by the model.
 *
 * Dogfooded 2026-11-15: "What is 17.5% of 2,348.60?" — the Cat answered
 * 411.255; it is 411.005. A language model predicts digits, it does not
 * compute them. A message that holds a sum is worked out here and the
 * result is put in front of the model to say. Pure.
 */

export interface Calculation {
  /** The sum as it was read, e.g. "17.5% of 2348.60". */
  expression: string;
  /** The result, without float noise, e.g. "411.005". */
  value: string;
}

/** "2,348.60", "2'348.60", "2 348.60" → "2348.60". German "17,5" → "17.5" when it is not a thousands group. */
function plainNumbers(text: string): string {
  let t = text;
  // Thousands separators: a separator followed by exactly three digits.
  for (let i = 0; i < 3; i++) {
    t = t.replace(/(\d)[,'’  ](\d{3})(?!\d)/g, '$1$2');
  }
  // A remaining comma between digits is a decimal comma ("17,5").
  return t.replace(/(\d),(\d)/g, '$1.$2');
}

function normalise(message: string): string {
  return (
    plainNumbers(message.toLowerCase())
      .replace(/\b(percent|prozent|pct)\b/g, '%')
      .replace(/\b(times|mal|multiplied by)\b|[×x](?=\s*\d)/g, '*')
      .replace(/\b(divided by|geteilt durch)\b|÷/g, '/')
      .replace(/\b(plus|und)\b(?=\s*\d)/g, '+')
      .replace(/\b(minus)\b/g, '-')
      // "17.5% of 2348.6" / "17.5 % von 2348.6" → "(17.5/100*2348.6)"
      .replace(/(\d+(?:\.\d+)?)\s*%\s*(?:of|von)\s*(\d+(?:\.\d+)?)/g, '($1/100*$2)')
  );
}

/** A small recursive-descent evaluator over + - * / ^ and parentheses. */
function evaluate(src: string): number | null {
  let i = 0;
  const peek = () => src[i];
  const skip = () => {
    while (src[i] === ' ') {
      i++;
    }
  };
  const number = (): number | null => {
    skip();
    const m = /^\d+(?:\.\d+)?/.exec(src.slice(i));
    if (!m) {
      return null;
    }
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = (): number | null => {
    skip();
    if (peek() === '-') {
      i++;
      const f = factor();
      return f === null ? null : -f;
    }
    if (peek() === '(') {
      i++;
      const v = expr();
      skip();
      if (peek() !== ')') {
        return null;
      }
      i++;
      return v;
    }
    return number();
  };
  const power = (): number | null => {
    const base = factor();
    skip();
    if (base !== null && peek() === '^') {
      i++;
      const exp = power();
      return exp === null ? null : base ** exp;
    }
    return base;
  };
  const term = (): number | null => {
    let v = power();
    for (;;) {
      skip();
      const op = peek();
      if (v === null || (op !== '*' && op !== '/')) {
        return v;
      }
      i++;
      const r = power();
      if (r === null || (op === '/' && r === 0)) {
        return null;
      }
      v = op === '*' ? v * r : v / r;
    }
  };
  const expr = (): number | null => {
    let v = term();
    for (;;) {
      skip();
      const op = peek();
      if (v === null || (op !== '+' && op !== '-')) {
        return v;
      }
      i++;
      const r = term();
      if (r === null) {
        return null;
      }
      v = op === '+' ? v + r : v - r;
    }
  };
  const v = expr();
  skip();
  return v !== null && i === src.length && Number.isFinite(v) ? v : null;
}

/** 411.00499999999994 → "411.005"; 1e21 stays as written. */
function tidy(v: number): string {
  return Number(v.toPrecision(12)).toString();
}

/** The sum in a message, worked out, or null when there is none. Pure. */
export function calculate(message: string): Calculation | null {
  const text = normalise(message.slice(0, 300));
  // The longest stretch made only of numbers, operators and brackets that
  // holds an operator between two numbers.
  const runs = text.match(/[\d.+\-*/^()\s]{3,}/g) ?? [];
  const candidates = runs
    .map(r => r.trim())
    .filter(r => /\d\s*[+\-*/^]\s*[\d(]|\)\s*[+\-*/^]|[+\-*/^]\s*\(/.test(r))
    .sort((a, b) => b.length - a.length);
  for (const c of candidates) {
    // A date (2026-11-15) or a phone number is not a sum.
    if (/^\d{4}-\d{2}-\d{2}$/.test(c) || /^\d[\d\s-]{8,}$/.test(c)) {
      continue;
    }
    const v = evaluate(c);
    if (v !== null) {
      const original = c.replace(/\((\d+(?:\.\d+)?)\/100\*(\d+(?:\.\d+)?)\)/g, '$1% of $2');
      return { expression: original, value: tidy(v) };
    }
  }
  return null;
}
