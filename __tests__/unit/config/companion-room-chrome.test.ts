import { describe, it, expect } from 'vitest';
import { getRouteChrome, getRouteSurface, isCompanionTalkPath } from '@/config/routes';

/**
 * In a companion's room the conversation is the page: no floating Cat, no
 * mobile bottom nav, sidebar collapsed — the same focus the Cat hub gets.
 * Everywhere else on /companions the normal app chrome stays.
 */
describe('companion room chrome', () => {
  it('recognises the room and nothing else', () => {
    expect(isCompanionTalkPath('/companions/abc/talk')).toBe(true);
    expect(isCompanionTalkPath('/companions/abc/talk/')).toBe(true);
    expect(isCompanionTalkPath('/companions/talk')).toBe(true);
    expect(isCompanionTalkPath('/companions/talk/')).toBe(true);
    // Catbot's own address; the two above forward to it.
    expect(isCompanionTalkPath('/catbot')).toBe(true);
    expect(isCompanionTalkPath('/catbot/')).toBe(true);
    expect(isCompanionTalkPath('/catbots')).toBe(false);
    expect(isCompanionTalkPath('/companions/abc')).toBe(false);
    expect(isCompanionTalkPath('/companions/abc/memory')).toBe(false);
    expect(isCompanionTalkPath('/companions')).toBe(false);
    expect(isCompanionTalkPath('/dashboard/companions/abc')).toBe(false);
  });

  it('strips the chrome in the room, keeps it on the profile', () => {
    expect(getRouteChrome('/companions/abc/talk')).toEqual({
      ownsMobileNavClearance: false,
      hideMobileBottomNav: true,
      preferCollapsedSidebar: true,
      hideGlobalCat: true,
      // Not from the path: an open chat hides the header on a phone itself
      // (IMMERSIVE_CHAT_ATTR, immersive-chat.test.ts); its own back button
      // returns to the list.
      immersiveChat: false,
      // Its composer reaches the edge: feedback is in the account menu here.
      feedbackTab: false,
      quietHeaderSignup: false,
      ownApp: null,
    });
    expect(getRouteChrome('/companions/abc')).toEqual({
      ownsMobileNavClearance: false,
      hideMobileBottomNav: false,
      preferCollapsedSidebar: false,
      hideGlobalCat: false,
      immersiveChat: false,
      feedbackTab: true,
      quietHeaderSignup: false,
      ownApp: null,
    });
  });

  it('keeps the Cat hub exactly as it was', () => {
    expect(getRouteChrome('/dashboard/cat')).toEqual({
      ownsMobileNavClearance: false,
      hideMobileBottomNav: true,
      preferCollapsedSidebar: true,
      hideGlobalCat: true,
      // The Cat hub owns the phone: its toolbar floats and carries Home.
      immersiveChat: true,
      feedbackTab: true,
      quietHeaderSignup: false,
      ownApp: null,
    });
  });

  it('is an app surface, so the room renders inside the shell', () => {
    expect(getRouteSurface('/companions/abc/talk')).toBe('app');
    expect(getRouteSurface('/companions/talk')).toBe('app');
    expect(getRouteChrome('/companions/talk').hideMobileBottomNav).toBe(true);
    expect(getRouteSurface('/catbot')).toBe('app');
    expect(getRouteChrome('/catbot').hideMobileBottomNav).toBe(true);
  });
});

it('delegates bottom-nav clearance to the fixed-height messaging frame only', () => {
  expect(getRouteChrome('/messages').ownsMobileNavClearance).toBe(true);
  expect(getRouteChrome('/messages/legacy-id').ownsMobileNavClearance).toBe(true);
  expect(getRouteChrome('/dashboard').ownsMobileNavClearance).toBe(false);
});
