/**
 * How a sum is divided (Buterin, Hitzig, Weyl, "A Flexible Design for Funding
 * Public Goods", 2018). A project's weight is the square of the sum of the
 * square roots of what each person gave, less what they gave. One person alone
 * weighs nothing, whatever they give. Pure.
 */

/** What each person gave, one number per person. */
export function weightOf(given: number[]): number {
  const roots = given.reduce((sum, g) => sum + Math.sqrt(Math.max(0, g)), 0);
  const total = given.reduce((sum, g) => sum + Math.max(0, g), 0);
  const weight = roots * roots - total;
  // One person: the difference is rounding, not support.
  return weight > total * 1e-9 ? weight : 0;
}

const DECIMALS: Record<string, number> = { BTC: 8 };

/** The parts, in the same order. Rounded down, so they never add up to more than was promised. */
export function divide(amount: number, currency: string, givenByProject: number[][]): number[] {
  const weights = givenByProject.map(weightOf);
  const all = weights.reduce((sum, w) => sum + w, 0);
  const unit = 10 ** (DECIMALS[currency] ?? 2);
  return weights.map(w => (all > 0 ? Math.floor(((amount * w) / all) * unit + 1e-6) / unit : 0));
}
