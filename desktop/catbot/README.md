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

Nothing is built on a laptop. To release: raise `version` in `package.json`,
merge, then push the tag `catbot-v<version>`. The download page
(`/download`, `src/config/catbot-desktop.ts`) links to the newest release.

For development against a local site: `CATBOT_URL=http://localhost:3000 npm start`.

Not signed with Apple or Microsoft yet: Mac and Windows ask once before
opening it. Signing needs an Apple Developer account and a Windows
certificate.
