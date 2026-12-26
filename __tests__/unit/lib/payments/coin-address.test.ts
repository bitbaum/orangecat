/** A coin's address is taken by its checksum: one wrong character and the money is gone. */
import { normalizePaymentHandle } from '@/lib/payments/payment-handle';

/** The Monero project's own donation address, and an example of EIP-55. */
const XMR =
  '888tNkZrPN6JsEgekjMnABU4TBzc2Dt29EPAvkRxbANsAnjyPbb3iQ1YBRk1UXcdRsiKc9dhwMVgN5S9cQUiyoogDavup3H';
const ETH = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';

it('takes a real Monero address and refuses one wrong letter', () => {
  expect(normalizePaymentHandle('monero', ` monero:${XMR} `)).toBe(XMR);
  expect(normalizePaymentHandle('monero', XMR.replace('Rx', 'Ry'))).toBeNull();
  expect(normalizePaymentHandle('monero', XMR.slice(0, -1))).toBeNull();
});

it('takes a real USDC address, refuses one wrong letter, and writes the checksum in', () => {
  expect(normalizePaymentHandle('usdc', ETH)).toBe(ETH);
  expect(normalizePaymentHandle('usdc', ETH.toLowerCase())).toBe(ETH);
  expect(normalizePaymentHandle('usdc', ETH.replace('Ae', 'AE'))).toBeNull();
  expect(normalizePaymentHandle('usdc', ETH.slice(0, -1))).toBeNull();
});

it('takes a place in the owner\u2019s words', () => {
  expect(normalizePaymentHandle('cash', '  At the shop,\n Tuesday ')).toBe('At the shop, Tuesday');
  expect(normalizePaymentHandle('gold', 'x')).toBeNull();
});
