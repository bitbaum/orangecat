/**
 * MODEL SELECTOR
 *
 * Shows ONLY models the signed-in user can actually use, from the access SSOT
 * (`useAvailableModels` → `/api/user/available-models`): the free pool always,
 * plus frontier models served by their Cat Credits or their own key. Real models
 * they can't reach yet are listed as disabled "unlock" rows — never fake-enabled.
 * The custom-model input appears only when a verified OpenRouter key makes any
 * model id reachable. While loading / signed out, it falls back to the free pool
 * so it is never empty.
 *
 * On a phone this is a sheet, not a dropdown. As an unscrimmed `absolute` panel
 * with `shadow-sm` it opened upward over the reply you were reading and read as
 * transparent — two layers of text in the same visual plane. It also could not
 * be dismissed except by tapping outside, had no ARIA state at all, and listed
 * five locked models as inert `<div>`s above an unlock link that sat below the
 * scroll fold. Most of the menu was untappable and the one tappable thing in it
 * was out of sight.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import Link from '@/components/ui/Link';
import { cn } from '@/lib/utils';
import { getFreeModels, getModelDisplayName } from '@/config/ai-models';
import { getAIProvider } from '@/data/aiProviders';
import { ROUTES } from '@/config/routes';
import { CAT_CREDITS_ON_SALE } from '@/config/cat-plans';
import { useAvailableModels } from '@/hooks/useAvailableModels';
import type { ModelAccessSource, UsableModel } from '@/services/cat/model-access';
import { Sparkles, ChevronDown, Check, ArrowRight, Lock, Laptop } from 'lucide-react';
import { makeLocalModelId, parseLocalModelId } from '@/config/local-ai';
import { probeAllLocalRuntimesCached, type LocalRuntimeStatus } from '@/services/ai/local-runtime';

interface ModelSelectorProps {
  selectedModel: string;
  onSelect: (model: string) => void;
  disabled?: boolean;
  /** Open the menu upward — for use at the bottom-anchored composer. */
  openUp?: boolean;
  /** Ghost trigger (no border/fill) so it reads as part of the composer bar. */
  subtle?: boolean;
  /** Who answered the last reply, after any fallback. */
  answeredOn?: { provider?: string; model?: string } | null;
}

/**
 * The word for "Auto" on the composer. With a key kept on Loki it names that
 * key — until the last reply was answered by someone else (the key's provider
 * rate-limited and the free pool took over): then it names who actually
 * answered, never the configured key. The footer under the reply says the same.
 */
export function autoTriggerLabel(
  autoOn: { provider: string; providerName: string } | undefined,
  answeredOn?: { provider?: string; model?: string } | null
): string {
  if (!autoOn) {
    return 'Auto (Best Free)';
  }
  if (answeredOn?.provider && answeredOn.provider !== autoOn.provider) {
    const who = getAIProvider(answeredOn.provider)?.name ?? answeredOn.provider;
    const model = answeredOn.model ? ` · ${getModelDisplayName(answeredOn.model)}` : '';
    return `Auto · answered on ${who}${model}`;
  }
  return `Auto · your ${autoOn.providerName} key`;
}

const SOURCE_LABEL: Record<ModelAccessSource, string> = {
  free: 'Free',
  credits: 'Frontier · your credits',
  byok: 'Frontier · your key',
};
const SOURCE_ORDER: ModelAccessSource[] = ['free', 'byok', 'credits'];

// Credits are offered only while they can be bought; until then a locked model
// opens with the person's own key alone.
export const UNLOCK_LINK_TEXT = CAT_CREDITS_ON_SALE
  ? 'Add credits or connect a key to unlock →'
  : 'Connect your own key to unlock →';

export function lockedModelTitle(name: string): string {
  return CAT_CREDITS_ON_SALE
    ? `${name} needs Cat Credits or your own key — open AI settings`
    : `${name} needs your own API key — open AI settings`;
}

export function ModelSelector({
  selectedModel,
  onSelect,
  disabled,
  openUp,
  subtle,
  answeredOn,
}: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [customModel, setCustomModel] = useState('');
  const [localStatuses, setLocalStatuses] = useState<LocalRuntimeStatus[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // On a phone the menu is a sheet in <body>: anchored to the trigger it ran
  // 27px off a 390px screen, and inside the composer (backdrop-filter) its
  // "fixed" scrim could only grey the composer.
  const isPhone = useMediaQuery('(max-width: 639px)');
  const { access, loading } = useAvailableModels();

  // Fallback to the free pool until access resolves, so the menu is never empty.
  const usable: UsableModel[] =
    access?.models ??
    getFreeModels().map(m => ({
      id: m.id,
      name: m.name,
      provider: m.provider,
      tier: m.tier,
      contextWindow: m.contextWindow,
      capabilities: m.capabilities,
      source: 'free' as const,
    }));
  const locked = access?.locked ?? [];
  // Someone already answering on their own key is not shown a wall of other
  // vendors' models under "Connect your own key to unlock": they did.
  const showLocked = locked.length > 0 && !access?.autoOn;
  const allowsCustom = access?.allowsCustomModel ?? false;

  const grouped = SOURCE_ORDER.map(source => ({
    source,
    models: usable.filter(m => m.source === source),
  })).filter(g => g.models.length > 0);

  // "Auto" is the free pool unless the person's own key answers (a key kept
  // on Loki, switched on for OrangeCat): then the word names that key.
  const autoLabel = autoTriggerLabel(access?.autoOn, answeredOn);
  const selectedLocal = parseLocalModelId(selectedModel);
  const selectedName =
    selectedModel === 'auto'
      ? autoLabel
      : selectedLocal
        ? selectedLocal.model
        : (usable.find(m => m.id === selectedModel)?.name ?? selectedModel);

  const applyCustom = () => {
    const id = customModel.trim();
    if (!id) {
      return;
    }
    onSelect(id);
    setCustomModel('');
    setIsOpen(false);
  };

  // Detect models on THIS machine when the menu opens (probe is cached, so
  // reopening doesn't hammer localhost). No runtime → the group just absent.
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    let cancelled = false;
    void probeAllLocalRuntimesCached().then(statuses => {
      if (!cancelled) {
        setLocalStatuses(statuses.filter(s => s.reachable && s.models.length > 0));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const close = useCallback(() => {
    setIsOpen(false);
    // Send focus back where it came from; a menu that closes into nowhere
    // strands keyboard users at the top of the document.
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handlePointerOutside(event: Event) {
      const target = event.target as Node;
      if (!dropdownRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setIsOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    }
    // pointerdown covers mouse, touch and pen in one listener — `mousedown`
    // alone is not guaranteed on a touch device.
    document.addEventListener('pointerdown', handlePointerOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, close]);

  const menu = (
    <>
      {/* Scrim — phones only. Without it the panel floats over the
              transcript in the same visual plane and reads as transparent. */}
      <div
        className="fixed inset-0 z-[60] bg-black/40 sm:hidden"
        onClick={() => setIsOpen(false)}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="menu"
        aria-label="Choose a model"
        className={cn(
          'z-[61] flex flex-col rounded-md border border-subtle bg-surface-modal shadow-lg',
          isPhone
            ? 'fixed inset-x-3 bottom-3 max-h-[70vh]'
            : cn(
                // Up from the composer, the trigger sits right of centre in the
                // side panel: hang the menu from its right edge so it opens
                // into the panel instead of off the screen.
                'absolute max-h-80 w-72 max-w-[calc(100vw-1.5rem)]',
                openUp ? 'bottom-full right-0 mb-2' : 'left-0 top-full mt-2'
              )
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto py-2">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onSelect('auto');
              setIsOpen(false);
            }}
            className={cn(
              'flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-raised',
              selectedModel === 'auto' && 'bg-surface-raised'
            )}
          >
            <div className="flex-1">
              <div className="font-medium text-fg-primary flex items-center gap-2">
                {autoLabel}
                {selectedModel === 'auto' && <Check className="h-4 w-4 text-fg-primary" />}
              </div>
              {/* Names the pool, because the reply footer names the model
                      that actually ran — and those two disagreed on screen. A
                      reply stamped "Qwen3.8 27B" sat above a menu listing
                      "Qwen3 32B" as locked behind credits, which reads as the
                      paid model answering for free. "Automatically selects the
                      best model" gave the user nothing to reconcile them with. */}
              <div className="text-xs text-fg-secondary">
                {access?.autoOn
                  ? `Answers on the ${access.autoOn.providerName} key you keep on Loki${
                      access.autoOn.model ? ` (${access.autoOn.model})` : ''
                    } — the free pool only backs it up`
                  : 'Picks from OrangeCat’s free pool — each reply names the model that answered it'}
              </div>
            </div>
          </button>

          {grouped.map(group => (
            <div key={group.source}>
              <div className="h-px bg-border-subtle my-1" />
              <div className="px-3 py-1.5 text-xs font-medium text-fg-secondary uppercase">
                {SOURCE_LABEL[group.source]}
              </div>
              {group.models.map(model => (
                <button
                  key={model.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelect(model.id);
                    setIsOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-raised',
                    selectedModel === model.id && 'bg-surface-raised'
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-fg-primary flex items-center gap-2 truncate">
                      {model.name}
                      {selectedModel === model.id && (
                        <Check className="h-4 w-4 flex-shrink-0 text-fg-primary" />
                      )}
                    </div>
                    <div className="text-xs text-fg-secondary truncate">{model.provider}</div>
                  </div>
                </button>
              ))}
            </div>
          ))}

          {localStatuses.length > 0 && (
            <>
              <div className="h-px bg-border-subtle my-1" />
              <div className="px-3 py-1.5 text-xs font-medium text-fg-secondary uppercase">
                On this computer · private
              </div>
              {localStatuses.flatMap(status =>
                status.models.map(model => {
                  const id = makeLocalModelId(status.runtime.id, model);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelect(id);
                        setIsOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-raised',
                        selectedModel === id && 'bg-surface-raised'
                      )}
                    >
                      <Laptop className="h-3.5 w-3.5 flex-shrink-0 text-fg-tertiary" />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-fg-primary flex items-center gap-2 truncate">
                          {model}
                          {selectedModel === id && (
                            <Check className="h-4 w-4 flex-shrink-0 text-fg-primary" />
                          )}
                        </div>
                        <div className="text-xs text-fg-secondary truncate">
                          {status.runtime.name} · replies never leave this machine
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </>
          )}

          {showLocked && (
            <>
              <div className="h-px bg-border-subtle my-1" />
              <div className="px-3 py-1.5 text-xs font-medium text-fg-secondary uppercase">
                Locked
              </div>
              {/* Each row is a LINK to the place that unlocks it. They were
                  inert <div>s: tapping the only thing most of this menu
                  contains did nothing, gave no feedback, and said nothing
                  about what "locked" would cost to undo. */}
              {locked.map(model => (
                <Link
                  key={model.id}
                  href={ROUTES.SETTINGS_AI}
                  role="menuitem"
                  onClick={() => setIsOpen(false)}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-raised"
                  title={lockedModelTitle(model.name)}
                >
                  <Lock className="h-3.5 w-3.5 flex-shrink-0 text-fg-tertiary" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-fg-secondary">{model.name}</div>
                    <div className="truncate text-xs text-fg-tertiary">{model.provider}</div>
                  </div>
                  <span className="flex-shrink-0 text-xs font-medium text-fg-primary">Unlock</span>
                </Link>
              ))}
            </>
          )}

          {allowsCustom && (
            <>
              <div className="h-px bg-border-subtle my-1" />
              <div className="px-3 py-1.5 text-xs font-medium text-fg-secondary uppercase">
                Custom model
              </div>
              <div className="px-3 pb-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customModel}
                    onChange={e => setCustomModel(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyCustom();
                      }
                    }}
                    placeholder="e.g. anthropic/claude-sonnet-5"
                    className="min-w-0 flex-1 rounded-md border border-subtle bg-surface-base px-2 py-1.5 text-sm text-fg-primary placeholder:text-fg-tertiary"
                    aria-label="Custom model id"
                  />
                  <button
                    type="button"
                    onClick={applyCustom}
                    disabled={!customModel.trim()}
                    aria-label="Use custom model"
                    className="flex h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-md border border-subtle text-fg-secondary hover:bg-surface-raised disabled:opacity-40"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-fg-tertiary">
                  Any model id — your OpenRouter key routes it (Settings → AI).
                </p>
              </div>
            </>
          )}
          {loading && !access && (
            <div className="px-4 py-1.5 text-xs text-fg-tertiary">Checking your models…</div>
          )}
        </div>

        {/* PINNED footer, outside the scroll area. This link used to be the
                last row of a `max-h-80` scroller under five locked models, so
                on a phone the one action that changes anything was below the
                fold of a menu most of whose rows did nothing. */}
        {showLocked && (
          <Link
            href={ROUTES.SETTINGS_AI}
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="flex-shrink-0 border-t border-subtle px-4 py-2.5 text-xs font-medium text-fg-primary underline underline-offset-4 hover:bg-surface-raised"
          >
            {UNLOCK_LINK_TEXT}
          </Link>
        )}
      </div>
    </>
  );

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Model: ${selectedName}. Change model`}
        className={cn(
          'flex items-center gap-1.5 rounded-md text-sm transition-colors',
          subtle
            ? 'min-h-11 px-2 py-1 text-fg-secondary hover:bg-surface-raised hover:text-fg-primary'
            : 'border border-subtle bg-surface-raised px-3 py-1.5 hover:bg-surface-raised/80',
          disabled && 'opacity-50 cursor-not-allowed'
        )}
      >
        <Sparkles className="h-4 w-4 text-fg-secondary" />
        <span
          // In the composer on a phone the name would push the tools onto a
          // second row; the icon and the label (aria) say what it is.
          className={cn(
            'max-w-[120px] truncate',
            subtle ? 'hidden text-fg-secondary sm:inline' : 'text-fg-primary'
          )}
        >
          {selectedName}
        </span>
        <ChevronDown
          className={cn('h-4 w-4 text-fg-tertiary transition-transform', isOpen && 'rotate-180')}
        />
      </button>

      {isOpen && (isPhone ? createPortal(menu, document.body) : menu)}
    </div>
  );
}
