import type { ReactNode } from 'react';
import { APP_NAME } from '@/config/brand';

/**
 * What the sign-in screen is titled, by where the person is headed: another
 * app that sent them, a bot they tapped Talk on, one of our own apps, or
 * nothing in particular.
 */
export function authWords(
  mode: 'login' | 'register' | 'forgot',
  to: { clientName: string | null; talkTo: string | null; ownApp: string | null }
): { title: string; lede: string } {
  if (mode === 'forgot') {
    return { title: 'Reset password', lede: 'Enter your email to receive reset instructions' };
  }
  const signIn = mode === 'login';
  if (to.clientName) {
    return {
      title: signIn
        ? `Sign in to continue to ${to.clientName}`
        : `Create your account for ${to.clientName}`,
      lede: `One account for ${to.clientName}, ${APP_NAME} and the apps built with it.`,
    };
  }
  const lede = signIn ? `Sign in to your ${APP_NAME} account` : `Create your ${APP_NAME} account`;
  if (to.talkTo) {
    return {
      title: signIn
        ? `Sign in to talk to ${to.talkTo}`
        : `Create your account to talk to ${to.talkTo}`,
      lede: 'You come straight back to the conversation.',
    };
  }
  if (to.ownApp) {
    return {
      title: signIn ? `Sign in to ${to.ownApp}` : `Create your account for ${to.ownApp}`,
      lede,
    };
  }
  return { title: signIn ? 'Welcome back' : 'Get started', lede };
}

/**
 * The title block every account screen opens with — sign in, create account,
 * forgotten password, the reset code, the new password, the done screen. One
 * shape, so the recovery steps read as the same place and not three others
 * (one had a card, one an icon tile, one Title Case).
 */
export function AuthTitle({
  title,
  lede,
  above,
}: {
  title: string;
  lede?: string;
  /** A face over the title: the bot the person is on their way to. */
  above?: ReactNode;
}) {
  return (
    <div className="mb-8 text-center max-[359px]:mb-4">
      {above && <div className="mb-3 flex justify-center">{above}</div>}
      <h1 className="mb-2 text-2xl font-semibold text-fg-primary">{title}</h1>
      {lede && <p className="mb-0 text-fg-secondary">{lede}</p>}
    </div>
  );
}

/** The page around a single account step: centred, one column, the page surface. */
export function AuthStepPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-page px-4 py-12">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
