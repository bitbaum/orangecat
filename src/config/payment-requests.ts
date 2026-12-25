/**
 * Payment requests — SSOT for asking a specific person for money.
 *
 * Who first, then amount once that person checks out. The note stays closed
 * until opened. Bounds are shared with pay links, so anything you can request
 * is something the payer can actually pay.
 */

export const REQUEST_NOTE_MAX_LENGTH = 80;

export const REQUEST_COPY = {
  tab: 'Request',
  title: 'Request',
  subtitle: 'Ask someone on OrangeCat. They can pay or decline.',

  payerLabel: 'From',
  payerPlaceholder: 'Name or username',

  /** Live payer resolution — see PayerStatus for why these differ from /send. */
  payerChecking: 'Looking them up…',
  payerReady: (name: string) => `Asking ${name}.`,
  payerNotFound: (handle: string) => `Nobody on OrangeCat goes by @${handle}.`,
  payerSelf: "That's you. A request goes to someone else.",
  payerExternal:
    'A request goes to an OrangeCat account. A Lightning address can be paid, but not asked.',
  noteLabel: 'Note',
  noteAdd: 'Add a note',
  notePlaceholder: 'Dinner, rent, tickets…',

  /** Asking with no way to be paid would leave the payer nowhere to pay into. */
  noWalletTitle: 'How should they pay you?',
  noWalletBody: 'Add Twint, PayPal, a bank account or a Bitcoin wallet. One is enough. Then ask.',
  noWalletCta: 'Add a way to be paid',
  /** Said above the button: sending a request shares the details kept on request. */
  shares:
    'They choose how to pay, and see the details of every way you take, your Twint number included if you added it.',

  submit: 'Send request',
  submitting: 'Sending…',
  sent: 'Request sent',
  sentBody: (name: string) => `${name} has been notified and can pay in one tap.`,

  incomingTitle: 'Waiting on you',
  outgoingTitle: 'You asked for',
  incomingEmpty: 'Nobody has asked you for anything.',
  outgoingEmpty: "You haven't asked anyone yet.",

  /** A payment made where OrangeCat cannot look: the payer says so, the asker confirms. */
  claimHint: (name: string) => `Tap this after you paid. ${name} checks and confirms.`,
  claimSent: (name: string) =>
    `${name} was told and confirms once it has arrived. You do not need to pay again.`,
  claimedOutgoing: (name: string, method: string) => `${name} says they paid with ${method}`,
  claimedIncoming: 'You said you paid. Waiting for them to confirm.',
  arrived: 'It arrived',
  notArrived: 'Not yet',
  arrivedDone: 'Marked paid.',
  notArrivedDone: 'We told them. The request is open again.',
  claimsTitle: 'Did this arrive?',
  /** "Ben says they paid with Twint · Test pizza" */
  claimLine: (name: string, app: string, what: string | null) =>
    `${name} says they paid with ${app}${what ? ` · ${what}` : ''}`,
  claimDenied: 'We told them. They can report it again.',

  pay: 'Pay',
  decline: 'Decline',
  cancel: 'Cancel',

  /** Confirmations for actions that finish quietly, in the background. */
  declined: 'Request declined.',
  cancelled: 'Request withdrawn.',
  /** Neither side is named on a row until we know who they are. */
  unknownParty: 'Someone',
  unknownMethod: 'another app',
  from: (name: string) => `From ${name}`,
  to: (name: string) => `To ${name}`,

  statusLabels: {
    pending: 'Pending',
    paid: 'Paid',
    declined: 'Declined',
    cancelled: 'Cancelled',
  },

  /** Honesty: a request is an ask, not a charge. Nothing moves without them. */
  disclaimer: 'A request is just an ask — nothing moves until they choose to pay.',
} as const;
