import { ipcMain, shell } from 'electron';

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
}
