# Alif POS — Setup Guide

## Requirements

- Windows 10/11 (primary)
- Node.js 18+ (20.12+ recommended; 20.9 works with this project’s Vite 5 pin)
- For development only — the client installer does **not** need Node.js

## Development

```bash
unzip Alif_POS_v2.0.0.zip
cd alif-pos
npm install
npm run electron:dev
```

### Scripts

| Command | Purpose |
|---------|---------|
| `npm run electron:dev` | Vite + Electron development |
| `npm run build` | Production React build |
| `npm run electron:build` | Windows NSIS installer |

### Release versioning

From the repository root, run the command for the type of release:

```bash
# Bug fixes / small changes: 2.4.15 → 2.4.16
npm version patch

# New backwards-compatible features: 2.4.15 → 2.5.0
npm version minor

# Breaking changes: 2.4.15 → 3.0.0
npm version major
```

`npm version` updates `package.json` and `package-lock.json`, creates a Git
commit, and creates a matching version tag. Build the installer and push the
release commit and tag with:

```bash
npm run electron:build
git push origin main --follow-tags
```

The installer is created in `dist-installer/` as
`Alif_POS_v<version>_Setup.exe`.

## Production install (client)

1. Build: `npm run electron:build`
2. Run `dist-installer/Alif_POS_v2.0.0_Setup.exe`
3. Open **Alif POS** from desktop shortcut
4. Settings → Create backup
5. Test wholesale and retail bills

## Database location

SQLite file is **outside** the install folder:

`%APPDATA%\alif-pos\data\alif_pos.db`

(Electron `userData` path — exact path shown in Settings.)

Upgrades and uninstall must not delete this file for normal use.

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| F1 | Help |
| F2 | Products / Add product |
| F8 | Billing / new bill tab |
| Ctrl+T | New bill tab |
| Ctrl+L | Customers page + focus search |
| Alt+2 | Sales History + focus customer search |
| W | Wholesale mode |
| R | Retail mode |

Full list: **F1** in app, or `docs/KEYBOARD_SHORTCUTS.md`.

## Architecture

```
React UI  →  preload.cjs (contextBridge)  →  Electron Main  →  sql.js SQLite
```

- `contextIsolation: true`
- `nodeIntegration: false`
- Money stored as integer **paise**
- Invoice + stock + customer balances in one DB transaction
