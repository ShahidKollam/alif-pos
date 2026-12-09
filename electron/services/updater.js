/**
 * Production-only internet updater via GitHub Releases (alif-pos-releases).
 * Never runs in development. Never auto-installs. Database is untouched
 * (lives in userData, outside the install folder).
 */
import electronUpdater from 'electron-updater';
import { app, BrowserWindow } from 'electron';
import { logger } from './logger.js';

const { autoUpdater } = electronUpdater;

let status = {
  checking: false,
  available: false,
  downloading: false,
  downloaded: false,
  progress: 0,
  version: null,
  releaseNotes: null,
  error: null
};

let checkTimer = null;
let listenersAttached = false;

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      try {
        win.webContents.send(channel, payload);
      } catch (_) {}
    }
  }
}

function setStatus(partial) {
  status = { ...status, ...partial };
  broadcast('updater:status', { ...status });
}

export function getUpdaterStatus() {
  return { ...status, currentVersion: app.getVersion() };
}

export function initUpdater() {
  if (!app.isPackaged) {
    logger.info('Updater skipped (not packaged)');
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = logger;

  // Feed is taken from package.json build.publish (GitHub: ShahidKollam/alif-pos-releases)

  if (!listenersAttached) {
    listenersAttached = true;

    autoUpdater.on('checking-for-update', () => {
      setStatus({ checking: true, error: null });
    });

    autoUpdater.on('update-available', (info) => {
      setStatus({
        checking: false,
        available: true,
        version: info.version,
        releaseNotes: typeof info.releaseNotes === 'string'
          ? info.releaseNotes
          : Array.isArray(info.releaseNotes)
            ? info.releaseNotes.map((n) => n.note || n).join('\n')
            : null,
        error: null
      });
      logger.info('Update available', info.version);
    });

    autoUpdater.on('update-not-available', () => {
      setStatus({
        checking: false,
        available: false,
        downloading: false,
        downloaded: false,
        version: null,
        releaseNotes: null,
        error: null
      });
    });

    autoUpdater.on('download-progress', (p) => {
      setStatus({
        downloading: true,
        progress: Math.round(p.percent || 0)
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      setStatus({
        downloading: false,
        downloaded: true,
        progress: 100,
        version: info.version,
        error: null
      });
      logger.info('Update downloaded', info.version);
    });

    autoUpdater.on('error', (err) => {
      const msg = err?.message || String(err);
      // Common offline / rate-limit — do not scare the user
      const soft = /net::|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|403|404|rate limit/i.test(msg);
      setStatus({
        checking: false,
        downloading: false,
        error: soft ? 'Could not reach update server. Check internet and try again.' : msg
      });
      logger.warn('Updater error', msg);
    });
  }

  // Quiet check a few seconds after start — never blocks billing
  if (checkTimer) clearTimeout(checkTimer);
  checkTimer = setTimeout(() => {
    checkForUpdates().catch(() => {});
  }, 8000);
}

export async function checkForUpdates() {
  if (!app.isPackaged) {
    return { ...getUpdaterStatus(), message: 'Updates only work in the installed app' };
  }
  if (status.checking || status.downloading) {
    return getUpdaterStatus();
  }
  try {
    setStatus({ checking: true, error: null });
    await autoUpdater.checkForUpdates();
  } catch (err) {
    setStatus({
      checking: false,
      error: err?.message || 'Update check failed'
    });
  }
  return getUpdaterStatus();
}

export async function downloadUpdate() {
  if (!app.isPackaged || !status.available || status.downloading || status.downloaded) {
    return getUpdaterStatus();
  }
  try {
    setStatus({ downloading: true, progress: 0, error: null });
    await autoUpdater.downloadUpdate();
  } catch (err) {
    setStatus({
      downloading: false,
      error: err?.message || 'Download failed'
    });
  }
  return getUpdaterStatus();
}

/**
 * Install only when user explicitly asks. Closes app and runs the NSIS updater.
 * Database is in userData and is never touched by the installer.
 */
export function quitAndInstall() {
  if (!app.isPackaged || !status.downloaded) {
    return { ok: false, error: 'No update ready to install' };
  }
  // isSilent=false, isForceRunAfter=true
  setTimeout(() => {
    autoUpdater.quitAndInstall(false, true);
  }, 300);
  return { ok: true };
}
