# TeemBOOK installer

Windows and macOS installers for the **TeemBOOK** desktop app (Chat + company feed). After install, the app talks to the live dropV Ops site at https://ops.dropv.com.

## After install

- App name: **TeemBOOK**
- Desktop shortcut (Windows) and Start Menu / Applications entry
- Starts automatically when the user signs into the computer
- Sign in with the same dropV Ops account used on the website

## Build

From the repo root (needs Node 22+):

```bash
npm install
npm run build:installer:win    # Windows .exe  (run on a Windows PC)
npm run build:installer:mac    # macOS .dmg    (run on a Mac)
```

Output:

- `TeemBOOK-Setup-1.0.0-win.exe` — Windows installer
- `TeemBOOK-1.0.0-mac.dmg` — Mac installer

The installer binaries are gitignored. Share the `.exe` / `.dmg` from this folder after you build.

**iPhone / iPad:** this is a desktop app. Use https://ops.dropv.com in Safari.
