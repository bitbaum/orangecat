# Catbot, the desktop app

A window on <https://orangecat.ch/catbot>. The screen is the website's own, so
there is one Catbot and it is never behind. This folder adds only what a
browser tab cannot do: a window and icon of its own, a tray icon,
notifications while the window is closed, `catbot://` links, and updates of
itself.

- `src/rules.mjs`: every decision the app makes (which address stays in the
  window, which notification is new, what a link opens), without Electron.
  Tested in `__tests__/unit/desktop/catbot-desktop.test.ts`.
- `src/main.mjs`: wires the rules to Electron.
- `.github/workflows/catbot-desktop.yml`: starts the app on every pull
  request that touches it and keeps a picture; builds and publishes on a tag.

Signing in goes through the person's own browser, because Google refuses a
sign-in page inside an app window and a passkey lives in the browser. The
sign-in page moves the window to `/auth/desktop/start`; the app catches
that, makes a secret, and opens the browser at `/auth/desktop` with the
secret's SHA-256. The browser answers with `catbot://signin?code=…`, and the
window exchanges the code at `/api/auth/desktop/exchange`. The secret never
reaches a page: the app adds it as a header to that one request
(`src/services/auth/desktop-handover.ts` on the site's side).

Nothing is built on a laptop. To release: raise `version` in `package.json`,
merge, then push the tag `catbot-v<version>`. The download page
(`/download`, `src/config/catbot-desktop.ts`) links to the newest release.

For development against a local site: `CATBOT_URL=http://localhost:3000 npm start`.

Not signed with Apple or Microsoft yet: Mac and Windows ask once before
opening it. Signing needs an Apple Developer account and a Windows
certificate.
