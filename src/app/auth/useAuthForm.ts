import { authUrlErrorMessage } from './url-error';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth, useRedirectIfAuthenticated } from '@/hooks/useAuth';
import { signInAnonymously } from '@/services/supabase/auth';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import supabase from '@/lib/supabase/browser';
import { useAuthSubmission } from './useAuthSubmission';
import type { Provider } from '@supabase/supabase-js';
import { OAUTH_TO_SUPABASE, type OAuthProvider } from './oauth-provider-map';
import { callbackUrl, readHandoff, safeReturnPath } from '@/lib/oauth/handoff';
import { landingAfterSignIn } from '@/lib/auth/landing';

/**
 * The side of the form a ?mode= opens. 'forgot' is a linkable entry (reset
 * emails, support replies). 'signup' is how people and other sites write
 * "create account" (QA 2026-11-19: /auth?mode=signup opened Sign in), and
 * 'signin' its pair. Anything else is no instruction. Pure.
 */
export function authModeFromParam(param: string | null | undefined): AuthMode | null {
  switch (param) {
    case 'login':
    case 'signin':
      return 'login';
    case 'register':
    case 'signup':
      return 'register';
    case 'forgot':
      return 'forgot';
    default:
      return null;
  }
}

export type { OAuthProvider };

export type AuthMode = 'login' | 'register' | 'forgot';

export interface AuthFormData {
  email: string;
  password: string;
  confirmPassword: string;
}

/** The sign-in fields as they stand on the page right now; nothing on the server. */
export function readTypedBeforeLoad(
  doc: Pick<Document, 'getElementById'> | undefined = typeof document === 'undefined'
    ? undefined
    : document
): Partial<AuthFormData> {
  const value = (id: string) => {
    const el = doc?.getElementById(id);
    return el && 'value' in el && typeof el.value === 'string' ? el.value : '';
  };
  return {
    email: value('email'),
    password: value('password'),
    confirmPassword: value('confirmPassword'),
  };
}

export function useAuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signIn, signUp, isLoading: authLoading, hydrated, session, profile, clear } = useAuth();
  const { isLoading: redirectLoading } = useRedirectIfAuthenticated();

  const [mode, setMode] = useState<AuthMode>(
    () => authModeFromParam(searchParams?.get('mode')) ?? 'login'
  );

  useEffect(() => {
    const fromParam = authModeFromParam(searchParams?.get('mode'));
    if (fromParam) {
      setMode(fromParam);
    }
  }, [searchParams]);

  // The Sign in / Create account switch. Keeps ?mode= in step, so a reload or
  // a shared link opens the same side.
  const switchMode = useCallback((next: AuthMode) => {
    setMode(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', next);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, []);

  useEffect(() => {
    if (hydrated && !session && !profile) {
      clear();
    }
  }, [hydrated, session, profile, clear]);

  // The OAuth callback at /auth/callback/route.ts redirects back to
  // /auth?error=... when exchangeCodeForSession fails. Without consuming
  // the param here, the user lands on a clean-looking sign-in form with
  // no explanation of why their Google/GitHub/X attempt didn't work.
  // Surface the URL error into the on-page error pin (same surface that
  // displays submission errors) and strip it from the URL so a manual
  // refresh doesn't keep replaying it.
  const [urlError, setUrlError] = useState<string | null>(null);
  useEffect(() => {
    const errParam = searchParams?.get('error');
    if (errParam) {
      setUrlError(authUrlErrorMessage(errParam));
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('error');
        window.history.replaceState({}, '', url.toString());
      }
    }
  }, [searchParams]);

  // What another app asked for on the person's behalf (lib/oauth/handoff.ts).
  const handoff = readHandoff({ get: name => searchParams?.get(name) ?? null });

  const [formData, setFormData] = useState<AuthFormData>({
    email: handoff.email ?? '',
    password: '',
    confirmPassword: '',
  });
  // What was typed before the page's scripts took the form over. The form is
  // drawn by the server first, and a person on a slow connection starts
  // typing at once; when React took over, those fields were set back to
  // empty and the form was sent with no address ("Enter your email
  // address."). Read off the page during the first render, before anything
  // is reset, and put back once mounted.
  const typedEarly = useRef<Partial<AuthFormData> | null>(null);
  if (typedEarly.current === null) {
    typedEarly.current = readTypedBeforeLoad();
  }
  useEffect(() => {
    const early = typedEarly.current;
    if (early && Object.values(early).some(Boolean)) {
      setFormData(now => ({
        email: now.email || early.email || '',
        password: now.password || early.password || '',
        confirmPassword: now.confirmPassword || early.confirmPassword || '',
      }));
    }
  }, []);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showMFAVerify, setShowMFAVerify] = useState(false);

  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const captchaEnabled = !!turnstileSiteKey;

  const handleCaptchaSuccess = useCallback((token: string) => {
    setCaptchaToken(token);
  }, []);

  const handleCaptchaError = useCallback((_err: string) => {
    setCaptchaToken(null);
  }, []);

  const handleCaptchaExpire = useCallback(() => {
    setCaptchaToken(null);
  }, []);

  const {
    localLoading,
    error,
    retryable,
    fieldErrors,
    setFieldErrors,
    success,
    retryCount,
    handleSubmit,
    handleForgotPassword,
    handleRetry: submissionRetry,
    handleClearError: submissionClearError,
  } = useAuthSubmission({
    formData,
    mode,
    captchaEnabled,
    captchaToken,
    setCaptchaToken,
    setMode,
    setShowMFAVerify,
    rememberMe,
    signIn,
    signUp,
    returnTo: safeReturnPath(searchParams?.get('from')),
  });

  const loading = localLoading || authLoading;
  // Its own flag, so the spinner shows on the button that was pressed only.
  const [anonLoading, setAnonLoading] = useState(false);
  const _isCurrentlyLoading = loading || redirectLoading;

  // Wrap submission's retry/clear so the URL-error layer clears too —
  // otherwise hitting Retry on a callback-surfaced error leaves it
  // pinned even after the next attempt succeeds.
  const handleRetry = useCallback(() => {
    setUrlError(null);
    submissionRetry();
  }, [submissionRetry]);
  const handleClearError = useCallback(() => {
    setUrlError(null);
    submissionClearError();
  }, [submissionClearError]);

  useEffect(() => {
    if (!(session?.user && hydrated)) {
      return;
    }
    // One rule for every way in (lib/auth/landing.ts); same-origin `from` only.
    const redirectUrl = landingAfterSignIn({
      from: searchParams?.get('from'),
      isNewAccount: !!session.user.is_anonymous || mode === 'register',
      onboardingCompleted: profile?.onboarding_completed,
    });
    router.replace(redirectUrl);
    // The soft replace can race the server's view of the fresh auth cookie
    // (e.g. right after anonymous sign-in): middleware 307s back to /auth,
    // this page renders the "Welcome back!" spinner, and nothing ever retries
    // — an eternal spinner even though the session exists. A hard navigation
    // after a grace period re-runs the server pass with the cookies as they
    // are NOW, which settles it.
    const fallback = setTimeout(() => {
      if (window.location.pathname.startsWith('/auth')) {
        window.location.assign(redirectUrl);
      }
    }, 2500);
    return () => clearTimeout(fallback);
    // Decided once, when the session arrives: a profile loading a moment later
    // must not send the person somewhere else mid-navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, hydrated, router, searchParams]);

  const handleMFAVerificationComplete = () => {
    setShowMFAVerify(false);
  };

  const handleMFACancelled = () => {
    setShowMFAVerify(false);
    clear();
  };

  const handleOAuthSignIn = async (provider: OAuthProvider) => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        // Map app id → GoTrue/supabase key (X is `twitter`, LinkedIn is
        // `linkedin_oidc`). Cast to supabase-js's own Provider union derived
        // from the map (SSOT) rather than a hardcoded list.
        provider: OAUTH_TO_SUPABASE[provider] as Provider,
        // Carry `from` through the provider round trip, or a person who
        // started on Solon lands on OrangeCat's welcome page instead.
        options: {
          redirectTo: callbackUrl(window.location.origin, searchParams?.get('from') ?? null),
        },
      });
      if (error) {
        throw error;
      }
    } catch (err) {
      // OAuth can fail when the provider is misconfigured, the user
      // cancels the popup, or the redirect URL is wrong. Same silent
      // swallow pattern as anonymous sign-in — surface to the user.
      const message = apiErrorMessage(err, `Failed to sign in with ${provider}`);
      toast.error(message);
    }
  };

  // They already chose Google/GitHub/… on the other app's screen: go there
  // directly instead of making them choose again. Once per page load.
  const providerStarted = useRef(false);
  useEffect(() => {
    if (!hydrated || session || providerStarted.current || !handoff.provider) {
      return;
    }
    providerStarted.current = true;
    void handleOAuthSignIn(handoff.provider);
    // handleOAuthSignIn is recreated each render; the ref makes this run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, session, handoff.provider]);

  const handleAnonymousSignIn = async () => {
    setAnonLoading(true);
    try {
      const result = await signInAnonymously(captchaToken);
      if (result.error) {
        throw new Error(apiErrorMessage(result.error, 'Anonymous sign-in failed'));
      }
      // Same-origin `from` only (landingAfterSignIn) — without the check this
      // was an open redirect. The spinner stays until the page changes.
      router.replace(
        landingAfterSignIn({
          from: searchParams?.get('from'),
          isNewAccount: true,
          onboardingCompleted: undefined,
        })
      );
    } catch (err) {
      setAnonLoading(false);
      // Surface the failure: anonymous sign-in can fail for environment
      // reasons (provider disabled in Supabase, captcha required, rate
      // limit). The previous handler swallowed the error to the console
      // only, leaving the user staring at a spinner that silently reset.
      const message = apiErrorMessage(err, 'Anonymous sign-in failed');
      toast.error(message);
    }
  };

  return {
    mode,
    setMode,
    switchMode,
    formData,
    setFormData: (data: AuthFormData) => {
      setFormData(data);
      // A field's message goes once the person edits that field.
      setFieldErrors(prev => {
        const next = { ...prev };
        (Object.keys(next) as (keyof AuthFormData)[]).forEach(key => {
          if (data[key] !== formData[key]) {
            delete next[key];
          }
        });
        return next;
      });
    },
    fieldErrors,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    loading,
    anonLoading,
    error: error || urlError,
    // A callback error (a cancelled Google sign-in, an expired link) is not
    // fixed by resubmitting this form, so it never offers "Try again".
    retryable: !!error && retryable,
    success,
    rememberMe,
    setRememberMe,
    showMFAVerify,
    setShowMFAVerify,
    handoff,
    session,
    hydrated,
    captchaToken,
    captchaEnabled,
    turnstileSiteKey,
    handleCaptchaSuccess,
    handleCaptchaError,
    handleCaptchaExpire,
    handleSubmit,
    handleForgotPassword,
    handleRetry,
    handleClearError,
    handleMFAVerificationComplete,
    handleMFACancelled,
    handleOAuthSignIn,
    handleAnonymousSignIn,
    _isCurrentlyLoading,
    retryCount,
  };
}
