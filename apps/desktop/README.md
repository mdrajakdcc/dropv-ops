# TeemBOOK desktop

Windows and macOS app for Chat and TeemBOOK. It loads the same dropV Ops UI and talks to the same API.

## Develop

```bash
npm run dev:api
npm run dev:web
npm run dev:desktop
```

Dev loads `http://localhost:5173/feeds`. Override with `TEEMBOOK_URL` or `DROPV_CHAT_URL`.

If `npm run dev:desktop` prints **Access is denied** and exits, the installed TeemBOOK app is already running (it starts with Windows). Dev now uses a separate profile (`%AppData%\TeemBOOK-dev`), so both can run. If it still exits, quit the installed app from the tray first.

## Installers

```bash
npm run build:installer:win    # NSIS .exe → installer/
npm run build:installer:mac    # DMG + zip → installer/  (needs macOS)
```

See [installer/README.md](../../installer/README.md).

Deep links: `dropv-chat://chat/<channelId>?msg=<messageId>` or `teembook://chat/<channelId>`

Closing the window minimizes to the tray if the tray icon is available; **Quit** from the tray exits.

The app starts at login by default. Toggle that from the tray menu.
