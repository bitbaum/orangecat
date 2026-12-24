/**
 * WALLET FORM COMPONENT
 * Add or edit a way to get paid. Optimized for a non-technical person: the ONLY
 * thing required is one payment handle, and the approachable option (a Lightning
 * address — works like an email) leads. On-chain / xpub and Nostr Wallet Connect
 * are demoted behind an "advanced" disclosure, and naming/categorizing is
 * optional (collapsed), so the happy path is "paste your Lightning address → Save".
 */

import { useId, useState } from 'react';
import { ChevronDown, ChevronRight, Check, Wallet, ExternalLink, Camera } from 'lucide-react';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { COMPONENT_STYLES } from '@/config/design-system';
import { PAY_DESTINATION_COPY } from '@/config/pay-destination';
import { LIGHTNING_ADDRESS_PROVIDERS } from '@/config/wallet-providers';
import {
  WalletFormData,
  WALLET_CATEGORIES,
  WalletCategory,
  validateAddressOrXpub,
  classifyWalletInput,
  type WalletInputKind,
} from '@/types/wallet';
import type { WalletFormProps } from '../types';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { normalizePastedHandle } from '@/lib/wallets/pastedHandle';
import { cn } from '@/lib/utils';

/** Loaded on tap, never at page load — the decoder is the heavy part. */
const WalletQrScanner = dynamic(() => import('@/components/wallets/WalletQrScanner'), {
  ssr: false,
});
import { ReceiveVerdict } from './ReceiveVerdict';

/** Friendly label + hint for whatever the user pasted. */
/**
 * The form's words. "Wallet connection" is the one term for an NWC link, the
 * same one Send uses when it sends someone here.
 */
const WALLET_FORM_COPY = {
  receiveHeading: 'Get paid in Bitcoin',
  receiveBody: 'Add where you want the money to land. You can change this anytime.',
  editBody: 'Change its name, or where its money lands.',
  /** Said when an edit replaces the address: what moves and what does not. */
  addressChanged:
    'From now on payments land at the new address. Balance and history start again from it; what the old address holds stays in your old wallet.',
  sendHeading: 'Connect a wallet to send',
  sendBody:
    "Paste the wallet connection link from your Lightning wallet's Connect screen. Your keys stay in your wallet.",
  advancedToggle: 'Add an on-chain address or a wallet connection',
  detailsToggle: 'Name and details',
} as const;

const DETECTED: Record<Exclude<WalletInputKind, 'unknown'>, string> = {
  lightning: 'Lightning address',
  onchain: 'Bitcoin address',
  xpub: 'Bitcoin extended key',
  nwc: 'Wallet connection',
};

export function WalletForm({
  initialData,
  onSubmit,
  onCancel,
  cancelLabel = 'Cancel',
  submitLabel = 'Save',
  submitVariant = 'primary',
  title = WALLET_FORM_COPY.receiveHeading,
  defaultLabel = 'My wallet',
  hideIntro = false,
  onFieldFocus,
  hasSavedConnection = false,
  bare = false,
  purpose = 'receive',
}: WalletFormProps) {
  const forSend = purpose === 'send';
  const [formData, setFormData] = useState<WalletFormData>({
    label: initialData?.label || '',
    description: initialData?.description || '',
    address_or_xpub: initialData?.address_or_xpub || '',
    lightning_address: initialData?.lightning_address || '',
    nwc_connection_uri: initialData?.nwc_connection_uri || '',
    category: initialData?.category || 'general',
    category_icon: initialData?.category_icon,
    behavior_type: initialData?.behavior_type || 'general',
    goal_amount: initialData?.goal_amount,
    goal_currency: initialData?.goal_currency || 'USD',
    is_primary: initialData?.is_primary || false,
    // Undefined until the owner touches the switch (or when editing, what is
    // saved): a new wallet then takes the starting value for its kind.
    open_accounting: initialData?.open_accounting,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The advanced (technical) rails — reveal only if the user already has one
  // saved (editing) or explicitly asks for them.
  const [showAdvanced, setShowAdvanced] = useState(
    forSend ||
      !!initialData?.address_or_xpub ||
      !!initialData?.nwc_connection_uri ||
      hasSavedConnection
  );
  // Editing shows the name straight away: renaming is the commonest edit, and
  // it was folded under "Name and details" (review 2026-12-07, O4).
  const [showDetails, setShowDetails] = useState(!!initialData);
  // Open for someone adding a first destination to be paid at: the person
  // most likely to have no wallet is the one who would never unfold a link to
  // find out how to get one. Closed when sending, where a wallet is a given.
  const [showGetWallet, setShowGetWallet] = useState(!initialData && !forSend);
  const [scanning, setScanning] = useState(false);
  // Each label names its control, so a screen reader reads "Your wallet", not
  // the placeholder.
  const fieldId = useId();
  const walletInputId = `${fieldId}-wallet`;
  const goalAmountId = `${fieldId}-goal`;
  const categoryLabelId = `${fieldId}-category`;

  // The whole point: paste ANYTHING your wallet gives you — a Lightning address,
  // a Bitcoin address, an xpub, or a wallet-connect link — and we route it to
  // the right field for you. No need to know which is which.
  const [walletInput, setWalletInput] = useState(
    initialData?.lightning_address ||
      initialData?.address_or_xpub ||
      initialData?.nwc_connection_uri ||
      ''
  );
  const detected = classifyWalletInput(walletInput);

  const handleWalletInput = (value: string) => {
    setWalletInput(value);
    const kind = classifyWalletInput(value);
    // What gets SAVED is the normalised handle, while the box keeps showing what
    // the person actually pasted — correcting the field under someone's cursor
    // mid-paste reads like a bug, and the detected-type line already confirms
    // we understood it.
    const handle = normalizePastedHandle(value);
    // Route to the matching receive field; clear the others so exactly one is set.
    // 'unknown' (still typing / unrecognized) clears all — submit then guides them.
    setFormData(fd => ({
      ...fd,
      lightning_address: kind === 'lightning' ? handle : '',
      address_or_xpub: kind === 'onchain' || kind === 'xpub' ? handle : '',
      nwc_connection_uri: kind === 'nwc' ? handle : '',
    }));
  };

  const handleSubmit = async () => {
    setError(null);

    // Editing a wallet whose only handle is a saved connection: the secret is
    // never sent to the browser, so an empty input means "keep what's stored",
    // not "clear it". Omit the handle fields entirely so the server leaves them
    // untouched instead of nulling a working connection.
    const keepsSavedConnection = hasSavedConnection && !walletInput.trim();

    // The one hard requirement: a way to actually get paid.
    if (
      !keepsSavedConnection &&
      !formData.address_or_xpub?.trim() &&
      !formData.lightning_address?.trim() &&
      !formData.nwc_connection_uri?.trim()
    ) {
      setError(
        walletInput.trim()
          ? "Hmm, we couldn't recognize that. Paste the receive address from your Bitcoin app — or tap “Don't have a wallet?” below."
          : 'Paste the receive address from your Bitcoin app so people can pay you.'
      );
      return;
    }

    if (
      formData.nwc_connection_uri?.trim() &&
      !formData.nwc_connection_uri.trim().startsWith('nostr+walletconnect://')
    ) {
      setError(
        'That doesn’t look like a wallet connection link — copy it again from your wallet’s “Connect” screen.'
      );
      return;
    }

    if (formData.address_or_xpub?.trim()) {
      const validation = validateAddressOrXpub(formData.address_or_xpub);
      if (!validation.valid) {
        setError(apiErrorMessage(validation, 'Invalid address or xpub'));
        return;
      }
    }

    // Name and category are optional — default them so nothing blocks saving.
    const payload: WalletFormData = {
      ...formData,
      label: formData.label?.trim() || defaultLabel,
      category: formData.category || 'general',
      behavior_type: formData.behavior_type || 'general',
    };
    if (payload.open_accounting === undefined) {
      delete payload.open_accounting;
    }
    if (keepsSavedConnection) {
      delete payload.address_or_xpub;
      delete payload.lightning_address;
      delete payload.nwc_connection_uri;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save wallet');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedCategory = WALLET_CATEGORIES[formData.category];

  return (
    <div className={bare ? undefined : 'rounded-lg border border-default bg-surface-raised p-4'}>
      {!hideIntro && (
        <>
          <h4 className="mb-1 font-semibold text-fg-primary">
            {forSend ? WALLET_FORM_COPY.sendHeading : title}
          </h4>
          <p className="mb-4 text-sm text-fg-secondary">
            {forSend
              ? WALLET_FORM_COPY.sendBody
              : initialData
                ? WALLET_FORM_COPY.editBody
                : WALLET_FORM_COPY.receiveBody}
          </p>
        </>
      )}

      {error && <div className="oc-error-surface mb-4 px-4 py-2">{error}</div>}

      {/* Smart "paste anything" input — auto-routes Lightning / on-chain / NWC. */}
      <div className="mb-4">
        <label
          htmlFor={walletInputId}
          className="mb-2 flex items-center gap-1.5 text-sm font-medium text-fg-primary"
        >
          <Wallet className="h-4 w-4 text-fg-secondary" />
          Your wallet
        </label>
        {/* Paste or scan. The scanner is lazy — its decoder is only fetched if
            someone actually taps it, so the button costs nothing to offer. */}
        <div className="flex items-start gap-2">
          {/* Input renders its own wrapper div, so `flex-1` must go on a wrapper
              here — passed to Input it lands on the inner <input> and the
              wrapper collapses to content width, squeezing the field to half
              the card and clipping its placeholder. `min-w-0` lets it shrink
              inside the flex row instead of overflowing on a phone. */}
          <div className="min-w-0 flex-1">
            <Input
              id={walletInputId}
              value={walletInput}
              onChange={e => handleWalletInput(e.target.value)}
              onFocus={() => onFieldFocus?.('lightningAddress')}
              placeholder="you@wallet.com or bc1…"
              autoComplete="off"
              className="h-11"
            />
          </div>
          {/* h-11 on both, so the button matches the field rather than standing
              4px taller — and 44px is the touch-target floor these rules set. */}
          <button
            type="button"
            onClick={() => setScanning(true)}
            aria-label="Scan your wallet's QR code"
            title="Scan a QR code"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-default text-fg-secondary transition-colors hover:border-strong hover:text-fg-primary"
          >
            <Camera className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {detected !== 'unknown' ? (
          <>
            <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-status-positive">
              <Check className="h-3.5 w-3.5" />
              {DETECTED[detected]} detected
            </p>
            {detected === 'onchain' && (
              <p className="mt-1 text-xs text-fg-secondary">{PAY_DESTINATION_COPY.onchainHint}</p>
            )}
          </>
        ) : (
          <p className="mt-1.5 text-xs text-fg-secondary">
            Paste whatever your wallet gives you — a Lightning address (like an email for Bitcoin),
            a Bitcoin address, or a connection link. We&apos;ll sort out the rest.
          </p>
        )}

        <ReceiveVerdict detected={detected} value={walletInput} />

        {scanning && (
          <WalletQrScanner
            onClose={() => setScanning(false)}
            onScanned={handle => {
              setScanning(false);
              handleWalletInput(handle);
            }}
          />
        )}

        {/* Someone editing a wallet already has one. */}
        {!initialData && (
          <>
            <button
              type="button"
              onClick={() => setShowGetWallet(v => !v)}
              aria-expanded={showGetWallet}
              className={cn('min-h-11 text-xs font-medium', COMPONENT_STYLES.link.text)}
            >
              Don&apos;t have a wallet? Get one free {showGetWallet ? '↓' : '→'}
            </button>
            {showGetWallet && (
              <div className="mt-2 space-y-2 rounded-md border border-subtle bg-surface-base p-3 text-xs">
                <p className="text-fg-secondary">
                  Pick one, create a free account, then copy your <strong>Lightning address</strong>{' '}
                  back into the box above:
                </p>
                {/* Same list the Cat reads, so chat and form never recommend
                different wallets — see @/config/wallet-providers. */}
                {LIGHTNING_ADDRESS_PROVIDERS.map(provider => (
                  <a
                    key={provider.id}
                    href={provider.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded border border-subtle px-2.5 py-1.5 text-fg-primary hover:border-strong"
                  >
                    <span>
                      <strong>{provider.name}</strong> — {provider.oneLiner}
                      {provider.custody === 'custodial' && ' (the app holds the funds for you)'}
                    </span>
                    <ExternalLink className="h-3 w-3 flex-shrink-0 text-fg-tertiary" />
                  </a>
                ))}
              </div>
            )}
          </>
        )}
        {initialData &&
          (initialData.address_or_xpub || initialData.lightning_address || '') !==
            walletInput.trim() &&
          walletInput.trim() !== '' && (
            <p className="mt-2 text-xs text-fg-secondary">{WALLET_FORM_COPY.addressChanged}</p>
          )}
      </div>

      {/* Advanced rails: on-chain address / xpub + Nostr Wallet Connect */}
      <button
        type="button"
        onClick={() => setShowAdvanced(v => !v)}
        aria-expanded={showAdvanced}
        className="mb-2 flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg-primary pointer-coarse:min-h-11"
      >
        {showAdvanced ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        {WALLET_FORM_COPY.advancedToggle}
      </button>
      {showAdvanced && (
        <div className="mb-4 space-y-4 border-l-2 border-subtle pl-3">
          <div>
            <Input
              label="On-chain Bitcoin address or extended key"
              value={formData.address_or_xpub ?? ''}
              onChange={e => setFormData({ ...formData, address_or_xpub: e.target.value })}
              onFocus={() => onFieldFocus?.('addressOrXpub')}
              placeholder="bc1q…"
            />
            <p className="mt-1.5 text-xs text-fg-secondary">
              Slower (~10 min to confirm), better for larger amounts. An extended key from your
              wallet&apos;s settings gives each payer a fresh address; a single address also works.
            </p>
          </div>

          <div>
            <Input
              label="Wallet connection link"
              type="password"
              value={formData.nwc_connection_uri || ''}
              onChange={e => setFormData({ ...formData, nwc_connection_uri: e.target.value })}
              onFocus={() => onFieldFocus?.('addressOrXpub')}
              placeholder="nostr+walletconnect://…"
              autoComplete="off"
              autoFocus={forSend}
            />
            <p className="mt-1.5 text-xs text-fg-secondary">
              Connect a wallet (Alby, Coinos, …) so payments settle automatically — the best
              experience if you have it. The connection secret is stored securely and never shown
              again.
            </p>
          </div>
        </div>
      )}

      {/* Optional: name, description, category, goal */}
      <button
        type="button"
        onClick={() => setShowDetails(v => !v)}
        aria-expanded={showDetails}
        className="mb-2 flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg-primary pointer-coarse:min-h-11"
      >
        {showDetails ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        {WALLET_FORM_COPY.detailsToggle}
      </button>
      {showDetails && (
        <div className="mb-4 space-y-4 border-l-2 border-subtle pl-3">
          <div>
            <Input
              label="Wallet name"
              value={formData.label}
              onChange={e => setFormData({ ...formData, label: e.target.value })}
              onFocus={() => onFieldFocus?.('label')}
              placeholder="e.g., Tips, Main wallet"
            />
          </div>

          <div>
            <Textarea
              label="Description"
              value={formData.description ?? ''}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              onFocus={() => onFieldFocus?.('description')}
              placeholder="What this wallet is for…"
              rows={2}
            />
          </div>

          <div role="group" aria-labelledby={categoryLabelId}>
            <p id={categoryLabelId} className="mb-2 text-sm font-medium text-fg-primary">
              Category
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(Object.keys(WALLET_CATEGORIES) as WalletCategory[]).map(cat => {
                const catInfo = WALLET_CATEGORIES[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setFormData({ ...formData, category: cat, category_icon: catInfo.icon });
                      onFieldFocus?.('category');
                    }}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      formData.category === cat
                        ? 'border-interactive bg-surface-raised'
                        : 'border-strong hover:border-strong'
                    }`}
                  >
                    <div className="mb-1 text-2xl">{catInfo.icon}</div>
                    <div className="text-sm font-medium text-fg-primary">{catInfo.label}</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-fg-secondary">{selectedCategory.description}</p>
          </div>

          <div>
            <label
              htmlFor={goalAmountId}
              className="mb-2 block text-sm font-medium text-fg-primary"
            >
              Funding goal
            </label>
            <div className="flex gap-2">
              <Input
                id={goalAmountId}
                type="number"
                step="0.01"
                value={formData.goal_amount || ''}
                onChange={e =>
                  setFormData({ ...formData, goal_amount: parseFloat(e.target.value) || undefined })
                }
                onFocus={() => onFieldFocus?.('goalAmount')}
                placeholder="1000"
                className="flex-1"
              />
              <select
                aria-label="Goal currency"
                value={formData.goal_currency ?? ''}
                onChange={e => setFormData({ ...formData, goal_currency: e.target.value })}
                onFocus={() => onFieldFocus?.('goalCurrency')}
                className="rounded border px-3 py-2"
              >
                <option value="CHF">CHF</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="BTC">BTC</option>
              </select>
            </div>
          </div>

          {/* Primary wallet toggle (only meaningful when more than one exists) */}
          {initialData && (
            <div>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.is_primary || false}
                  onChange={e => setFormData({ ...formData, is_primary: e.target.checked })}
                  className="h-4 w-4 rounded border-strong text-fg-primary focus:ring-ring"
                />
                <span className="text-sm font-medium">Make this my primary wallet</span>
              </label>
              <p className="ml-6 mt-1 text-xs text-fg-secondary">
                The primary wallet is the one shown prominently on your profile.
              </p>
            </div>
          )}

          {/* Only where there is a chain to read: a Lightning wallet has no
              balance or history OrangeCat can look up. */}
          {(detected === 'onchain' || detected === 'xpub') && (
            <div>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.open_accounting ?? detected === 'onchain'}
                  onChange={e => setFormData({ ...formData, open_accounting: e.target.checked })}
                  className="h-4 w-4 rounded border-strong text-fg-primary focus:ring-ring"
                />
                <span className="text-sm font-medium">
                  Show balance and transactions on this wallet&apos;s page
                </span>
              </label>
              <p className="ml-6 mt-1 text-xs text-fg-secondary">
                {detected === 'xpub'
                  ? 'Anyone opening this wallet’s page would see what it holds, its recent transactions and your note on each. Off to begin with for an extended key: its history cannot be found from outside unless you show it here. The key itself is never shown.'
                  : 'Anyone opening this wallet’s page sees what it holds, its recent transactions and your note on each, without leaving OrangeCat. All of it is already public on the blockchain for anyone who has the address. Untick to keep it off this page.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      {/* Two actions together are two equal cells; one action is full width. */}
      <div className={cn('grid gap-2', onCancel ? 'grid-cols-2' : 'grid-cols-1')}>
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting}
          variant={submitVariant}
          className="min-h-11 w-full"
        >
          {isSubmitting ? 'Saving…' : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" onClick={onCancel} variant="outline" className="min-h-11 w-full">
            {cancelLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
