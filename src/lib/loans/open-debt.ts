/**
 * A loan somebody here gave and is still owed. Its terms and balance move with
 * payments only, so its page offers no editing and no deleting. The database
 * refuses both as well (trigger a_debt_stays).
 */
export function isOpenDebt(row: Record<string, unknown>): boolean {
  return !!row.lender_id && Number(row.remaining_balance) > 0;
}

/** Thrown before a write; the API answers with the sentence. */
export function refuseOpenDebt(row: Record<string, unknown>): void {
  if (isOpenDebt(row)) {
    throw Object.assign(
      new Error('This loan is not paid back yet. It changes when a payment arrives.'),
      { status: 409 }
    );
  }
}
