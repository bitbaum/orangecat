created_date: 2025-12-04
last_modified_date: 2026-12-26
last_modified_summary: A loan starts when the money arrives; paying back uses the same payment request.

# OrangeCat Loans Flow (Refinance & Payoff)

## Borrower path

- Create a loan listing with remaining balance, current rate/term, lender mask, minimum acceptable offer, negotiable flag, visibility (public/private), and contact preference.
- Listing appears under `My Loans`; public listings appear in `Available Loans`.
- Borrower can view offers per loan, then accept or reject. Acceptance asks the lender for the money.

## Lender path

- Browse `Available Loans`, filter by category/amount/rate, open details to assess risk.
- Submit an offer:
  - Payoff: propose amount to clear the balance.
  - Refinance: propose payoff + new rate/term; monthly payment preview shown.
- Offers are validated (min offer, no self-offers, active/public loans).
- Borrower reviews offers and accepts or rejects.

## The money

A loan's money is a payment request, so it can be sent any way the receiver
takes, and nothing counts before the receiver has it.

1. The borrower accepts an offer. The offer is `accepted`, a `loan_payments` row
   is written as `pending`, and the lender gets a payment request
   (`src/domain/loans/money.ts`, `acceptLoanOffer`).
2. The lender pays it with Bitcoin, Twint or anything else the borrower takes.
3. The request is marked paid: by settlement for Bitcoin, by the borrower's "It
   arrived" for another app. In the same transaction the database trigger
   `loan_follows_its_payment_request` completes the payment, lowers the listing's
   balance, and for a `refinance` offer creates the private loan the borrower now
   owes (`loans.lender_id`). A `payoff` offer creates no debt.
4. Declined or withdrawn: the payment failed and the offer is `cancelled`.

Paying back is the same request the other way round (`startLoanRepayment`, `POST
/api/loans/:id/repay`). At zero the loan is `paid_off`.

Only the server writes `loan_payments` and requests that carry a
`loan_payment_id`. These payments are left out of income
(`src/domain/finances/service.ts`).

## Implementation notes

- Frontend now loads “My Offers” and borrower offer lists; borrower can accept/reject offers per loan.
- Service layer includes `getUserOffers` and typed offer mutations routed via `/api/loans/offers`; UI uses service calls with toasts for feedback.
- RLS and backend validations remain the source of truth; loan mutations use `/api/loans` and `/api/loans/offers` (no direct DB writes from UI).
- Currency source of truth lives in `src/config/currencies.ts` and is reused by UI, validation, services, and DB constraints (CHF included).
- Assets now use real Supabase CRUD APIs (`/api/assets` and `/api/assets/[id]`) with edit/delete support; entity form drives both create and edit flows.
