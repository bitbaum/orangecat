/**
 * A connected wallet is asked to pay in exactly one place.
 *
 * `payOverNwc` (domain/payments/sendPaymentService.ts) reads the invoice and
 * refuses unless it asks for the agreed amount; only then does it call the
 * wallet. A second call to the wallet's pay function anywhere else would be a
 * path that can skip that check, so this walks the source and fails on one.
 * Paying from a new feature means calling `payOverNwc`, never the client.
 */

import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SOURCE_DIRS = ['src', 'workers', 'mcp-servers', 'packages'];
const SKIP = new Set(['node_modules', '.next', 'dist', 'build', '__tests__']);

/** The wallet client itself, and the one function that may call its pay method. */
const WALLET_CLIENT = 'src/lib/nostr/nwc.ts';
const PAYING_PATH = 'src/domain/payments/sendPaymentService.ts';

function sourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = SOURCE_DIRS.flatMap(dir => sourceFiles(path.join(ROOT, dir))).map(full => ({
  rel: path.relative(ROOT, full).split(path.sep).join('/'),
  // Comments name these words freely; only code counts.
  code: fs
    .readFileSync(full, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, ''),
}));

/** A call of the wallet client's pay method: `<something>.payInvoice(`. */
const PAY_CALL = /\.payInvoice\s*\(/;
/** A NIP-47 request that moves money, written out as a method name. */
const PAY_REQUEST = /['"`](pay_invoice|multi_pay_invoice|pay_keysend|multi_pay_keysend)['"`]/g;

describe('one paying path', () => {
  it('finds the source it is meant to walk', () => {
    expect(files.length).toBeGreaterThan(500);
    expect(files.some(f => f.rel === WALLET_CLIENT)).toBe(true);
    expect(files.some(f => f.rel === PAYING_PATH)).toBe(true);
  });

  it("calls the wallet's pay method only inside payOverNwc", () => {
    const callers = files
      .filter(f => f.rel !== WALLET_CLIENT && PAY_CALL.test(f.code))
      .map(f => f.rel);
    expect(callers).toEqual([PAYING_PATH]);

    const paying = files.find(f => f.rel === PAYING_PATH)!.code;
    expect(paying.split(PAY_CALL)).toHaveLength(2);

    // …and that one call sits in payOverNwc, after the check, and pays the
    // invoice the check returned.
    const start = paying.indexOf('export async function payOverNwc(');
    const end = paying.indexOf('\nexport ', start + 1);
    const body = paying.slice(start, end === -1 ? undefined : end);
    const check = body.indexOf('checkInvoiceForPayment(');
    const pay = body.search(PAY_CALL);
    expect(start).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(-1);
    expect(pay).toBeGreaterThan(check);
    expect(body).toMatch(/\.payInvoice\s*\(\s*checked\.invoice\s*\)/);
  });

  it('sends a paying request to a wallet only from the wallet client, and only pay_invoice', () => {
    const hits = files.flatMap(f =>
      [...f.code.matchAll(PAY_REQUEST)].map(match => `${f.rel}: ${match[1]}`)
    );
    // The client's request, and the type that names the method.
    const allowed = new Set([`${WALLET_CLIENT}: pay_invoice`, 'src/lib/nostr/types.ts: pay_invoice']);
    expect(hits.filter(hit => !allowed.has(hit))).toEqual([]);
  });
});
