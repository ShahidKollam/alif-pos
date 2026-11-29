import { ipcMain, shell, BrowserWindow } from 'electron';

/**
 * Prefer the native WhatsApp Desktop app over the browser.
 * - whatsapp:// links open the installed app when registered on Windows
 * - https://wa.me / api.whatsapp.com links are rewritten to whatsapp:// first;
 *   if that fails, the original browser URL is opened
 */
function toWhatsAppAppUrl(url) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (/^whatsapp:/i.test(u)) return u;

  // https://wa.me/9198xxxx?text=...  or  https://wa.me/?text=...
  let m = u.match(/^https?:\/\/wa\.me\/(?:(\d+))?\/?(?:\?([^#]*))?/i);
  if (m) {
    const phone = m[1] || '';
    const qs = m[2] || '';
    const textMatch = qs.match(/(?:^|&)text=([^&]*)/i);
    const text = textMatch ? textMatch[1] : '';
    return phone
      ? `whatsapp://send?phone=${phone}&text=${text}`
      : `whatsapp://send?text=${text}`;
  }

  // https://api.whatsapp.com/send?phone=...&text=...
  m = u.match(/^https?:\/\/api\.whatsapp\.com\/send\/?\?([^#]*)/i);
  if (m) {
    const qs = m[1] || '';
    const phoneMatch = qs.match(/(?:^|&)phone=(\d+)/i);
    const textMatch = qs.match(/(?:^|&)text=([^&]*)/i);
    const phone = phoneMatch ? phoneMatch[1] : '';
    const text = textMatch ? textMatch[1] : '';
    return phone
      ? `whatsapp://send?phone=${phone}&text=${text}`
      : `whatsapp://send?text=${text}`;
  }

  return null;
}

/**
 * Silent print HTML to the Windows default printer (same one Busy uses if it is default).
 * No print dialog — matches Busy-style direct print on button press.
 */
function printHtmlSilent(html) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      show: false,
      width: 400,
      height: 600,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const cleanup = () => {
      try {
        if (!win.isDestroyed()) win.close();
      } catch (_) {}
    };

    const failTimer = setTimeout(() => {
      cleanup();
      resolve({ ok: false, error: 'Print timed out' });
    }, 30000);

    win.webContents.on('did-finish-load', () => {
      // Slight delay so layout/fonts settle before sending to printer
      setTimeout(() => {
        try {
          win.webContents.print(
            {
              silent: true,
              printBackground: false,
              margins: { marginType: 'none' },
              // empty deviceName = Windows default printer (Busy's printer if set as default)
            },
            (success, failureReason) => {
              clearTimeout(failTimer);
              cleanup();
              if (success) resolve({ ok: true });
              else resolve({ ok: false, error: failureReason || 'Print failed' });
            }
          );
        } catch (err) {
          clearTimeout(failTimer);
          cleanup();
          resolve({ ok: false, error: err?.message || 'Print failed' });
        }
      }, 200);
    });

    win.webContents.on('did-fail-load', () => {
      clearTimeout(failTimer);
      cleanup();
      resolve({ ok: false, error: 'Could not load bill for printing' });
    });

    const dataUrl =
      'data:text/html;charset=utf-8,' + encodeURIComponent(String(html || ''));
    win.loadURL(dataUrl).catch((err) => {
      clearTimeout(failTimer);
      cleanup();
      resolve({ ok: false, error: err?.message || 'Could not load bill for printing' });
    });
  });
}

export function registerShellIpc() {
  ipcMain.handle('shell:openExternal', async (_e, url) => {
    if (!url) return false;
    const raw = String(url);
    const appUrl = toWhatsAppAppUrl(raw);

    if (appUrl) {
      try {
        await shell.openExternal(appUrl);
        return true;
      } catch {
        // App not installed / protocol not registered — fall back to browser URL
      }
      // If caller already passed whatsapp:// and it failed, try wa.me browser link
      if (/^whatsapp:/i.test(raw)) {
        const phoneMatch = raw.match(/phone=(\d+)/i);
        const textMatch = raw.match(/text=([^&]*)/i);
        const phone = phoneMatch ? phoneMatch[1] : '';
        const text = textMatch ? textMatch[1] : '';
        const web = phone
          ? `https://wa.me/${phone}?text=${text}`
          : `https://wa.me/?text=${text}`;
        await shell.openExternal(web);
        return true;
      }
    }

    await shell.openExternal(raw);
    return true;
  });

  ipcMain.handle('shell:printHtml', async (_e, html) => {
    if (!html) return { ok: false, error: 'Nothing to print' };
    return printHtmlSilent(html);
  });
}
