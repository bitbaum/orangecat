/**
 * Last step on a loan edit, given the row as it stands. A loan nobody has
 * repaid yet owes all of it, and the form does not ask for that number again.
 * So a changed amount left the old one behind: a smaller loan was refused by
 * the database (owed more than was lent), a larger one was shown as part paid.
 */
export function refineLoanUpdate(
  payload: Record<string, unknown>,
  existing: Record<string, unknown>
): Record<string, unknown> {
  const { original_amount: amount, remaining_balance: owed } = payload;
  const owedBefore = Number(existing.remaining_balance);
  const owesAll = owedBefore === Number(existing.original_amount);
  const owedIsUntouched = owed === undefined || Number(owed) === owedBefore;
  return amount !== undefined && owesAll && owedIsUntouched
    ? { ...payload, remaining_balance: amount }
    : payload;
}
