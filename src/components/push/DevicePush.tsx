'use client';

/**
 * Notifications on this device: one switch, two places.
 *
 * `DevicePushRow` sits at the top of Catbot's list for as long as the device
 * is not told anything, and can be put away. `DevicePushSetting` is the same
 * switch in Settings, where it can also be turned off again. The browser asks
 * its own question only after the tap.
 */

import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import Button from '@/components/ui/Button';
import { SettingToggleRow } from '@/components/ui/SettingToggleRow';
import { PUSH_COPY } from '@/config/push';
import { STORAGE_KEYS } from '@/config/storage-keys';
import {
  PushServiceOff,
  pushState,
  turnPushOff,
  turnPushOn,
  type PushState,
} from '@/lib/push/client';
import { inCatbotDesktop } from '@/lib/catbot-desktop';
import { logger } from '@/utils/logger';

/** What to tell the person when the switch did not take. */
function whyNot(error: unknown): string {
  if (error instanceof PushServiceOff) {
    return error.brave ? PUSH_COPY.serviceOffBrave : PUSH_COPY.serviceOff;
  }
  return PUSH_COPY.failed;
}

function useDevicePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void pushState().then(next => {
      if (!cancelled) {
        setState(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const set = useCallback(async (on: boolean) => {
    setBusy(true);
    setFailed(null);
    try {
      setState(await (on ? turnPushOn() : turnPushOff()));
    } catch (error) {
      logger.error('device push did not switch', error, 'DevicePush');
      setFailed(whyNot(error));
      setState(await pushState().catch(() => 'off' as const));
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, failed, set };
}

/** Why the switch cannot be used here, if it cannot. */
function reason(state: PushState | null, failed: string | null): string | null {
  if (failed) {
    return failed;
  }
  if (state === 'needs-install') {
    return PUSH_COPY.needsInstall;
  }
  if (state === 'blocked') {
    return PUSH_COPY.blocked;
  }
  return state === 'unsupported' ? PUSH_COPY.unsupported : null;
}

export function DevicePushRow() {
  const { state, busy, failed, set } = useDevicePush();
  const [putAway, setPutAway] = useState(true);
  useEffect(() => {
    try {
      setPutAway(localStorage.getItem(STORAGE_KEYS.PUSH_ROW_PUT_AWAY) === '1');
    } catch {
      setPutAway(false);
    }
  }, []);
  // In the desktop app the app itself notifies (desktop/catbot): nothing to turn on.
  if (putAway || inCatbotDesktop() || (state !== 'off' && state !== 'needs-install')) {
    return null;
  }
  const copy = PUSH_COPY.row;
  return (
    <div className="mx-2 mb-2 rounded-2xl bg-surface-raised px-4 py-3">
      <p className="mb-0 flex items-center gap-2 text-base font-medium text-fg-primary">
        <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
        {copy.title}
      </p>
      <p className="mb-0 mt-1 text-sm text-fg-secondary">{reason(state, failed) ?? copy.body}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            try {
              localStorage.setItem(STORAGE_KEYS.PUSH_ROW_PUT_AWAY, '1');
            } catch {
              // Not remembered; it still goes for now.
            }
            setPutAway(true);
          }}
        >
          {copy.later}
        </Button>
        <Button
          type="button"
          variant="primary"
          isLoading={busy}
          disabled={state === 'needs-install'}
          onClick={() => void set(true)}
        >
          {copy.on}
        </Button>
      </div>
    </div>
  );
}

export function DevicePushSetting() {
  const { state, busy, failed, set } = useDevicePush();
  const copy = PUSH_COPY.setting;
  const usable = state === 'on' || state === 'off';
  return (
    <section className="rounded-lg border border-subtle">
      <div className="border-b border-subtle px-4 py-3">
        <h2 className="text-sm font-medium text-fg-primary">{copy.title}</h2>
      </div>
      <div className="px-4">
        <SettingToggleRow
          label={copy.label}
          detail={reason(state, failed) ?? copy.detail}
          checked={state === 'on'}
          onCheckedChange={on => void set(on)}
          disabled={busy || !usable}
        />
      </div>
    </section>
  );
}
