import { ipcMain, shell, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { logger } from '../services/logger.js';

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

/** CSS px → microns (96 CSS px per inch; 1 inch = 25400 microns). */
function pxToMicrons(px) {
  const n = Number(px) || 0;
  return Math.max(1, Math.round((n * 25400) / 96));
}

/**
 * Print HTML to the Windows printer.
 *
 * silent: true  → direct print (default printer, no dialog) — Print Bill button
 * silent: false → native print dialog — Ctrl+P (inspect printer / paper size)
 *
 * Thermal receipts keep the physical 80 mm page width, while the receipt HTML is
 * constrained to the XP-80C's 72.1 mm printable width. Height is measured after
 * that layout has settled so silent jobs do not use the driver's fixed 80×297 mm
 * page length.
 */
function printHtml(html, options = {}) {
  const silent = options.silent !== false;

  return new Promise((resolve) => {
    let tempFile = null;
    let settled = false;

    const win = new BrowserWindow({
      show: false,
      width: 320,
      height: 900,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      try {
        if (!win.isDestroyed()) win.close();
      } catch (_) {}
      if (tempFile) {
        try {
          fs.unlinkSync(tempFile);
        } catch (_) {}
        tempFile = null;
      }
      resolve(result);
    };

    const failTimer = setTimeout(() => {
      finish({ ok: false, error: 'Print timed out' });
    }, 60000);

    win.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        try {
          if (win.isDestroyed()) {
            clearTimeout(failTimer);
            finish({ ok: false, error: 'Print window closed' });
            return;
          }

          let contentHeightPx = 600;
          try {
            const measured = await win.webContents.executeJavaScript(`
              (function () {
                var body = document.body;
                var htmlEl = document.documentElement;
                if (!body) return 600;
                var h = Math.max(
                  body.scrollHeight || 0,
                  body.offsetHeight || 0,
                  htmlEl ? (htmlEl.scrollHeight || 0) : 0,
                  htmlEl ? (htmlEl.offsetHeight || 0) : 0
                );
                return Math.ceil(h) || 600;
              })();
            `);
            if (typeof measured === 'number' && measured > 0) {
              contentHeightPx = measured;
            }
          } catch (_) {
            // keep fallback height
          }

          const pageWidthMicrons = 80000; // 80 mm
          const printableWidthMicrons = 72100; // XP-80C printable content width
          const padPx = 24;
          const pageHeightMicrons = Math.max(
            pxToMicrons(contentHeightPx + padPx),
            40000
          );

          let selectedPrinter = 'Windows default printer';
          try {
            const printers = await win.webContents.getPrintersAsync();
            const defaultPrinter = printers.find((printer) => printer.isDefault);
            if (defaultPrinter?.name) selectedPrinter = defaultPrinter.name;
          } catch (_) {
            // Printing still uses Windows' default printer when it cannot be listed.
          }

          const printOptions = {
            silent,
            printBackground: false,
            margins: { marginType: 'none' },
            pageSize: {
              width: pageWidthMicrons,
              height: pageHeightMicrons,
            },
          };

          logger.info(
            'Thermal receipt print requested',
            JSON.stringify({
              silent,
              printer: selectedPrinter,
              pageWidthMicrons,
              printableWidthMicrons,
              pageHeightMicrons,
              contentHeightPx,
              printOptions,
            })
          );

          win.webContents.print(
            printOptions,
            (success, failureReason) => {
              clearTimeout(failTimer);
              if (success) {
                logger.info('Thermal receipt print completed', JSON.stringify({ silent, printer: selectedPrinter }));
                finish({ ok: true, silent });
              } else {
                const error = failureReason || 'Print failed';
                logger.warn('Thermal receipt print failed', JSON.stringify({ silent, printer: selectedPrinter, error }));
                finish({ ok: false, error, silent });
              }
            }
          );
        } catch (err) {
          clearTimeout(failTimer);
          finish({ ok: false, error: err?.message || 'Print failed', silent });
        }
      }, 450);
    });

    win.webContents.on('did-fail-load', () => {
      clearTimeout(failTimer);
      finish({ ok: false, error: 'Could not load bill for printing', silent });
    });

    try {
      const dir = path.join(os.tmpdir(), 'alif-pos-print');
      fs.mkdirSync(dir, { recursive: true });
      tempFile = path.join(dir, `bill-${Date.now()}-${process.pid}.html`);
      fs.writeFileSync(tempFile, String(html || ''), 'utf8');
      const fileUrl = 'file:///' + tempFile.replace(/\\/g, '/');
      win.loadURL(fileUrl).catch((err) => {
        clearTimeout(failTimer);
        finish({
          ok: false,
          error: err?.message || 'Could not load bill for printing',
          silent,
        });
      });
    } catch (err) {
      tempFile = null;
      const dataUrl =
        'data:text/html;charset=utf-8,' + encodeURIComponent(String(html || ''));
      win.loadURL(dataUrl).catch((loadErr) => {
        clearTimeout(failTimer);
        finish({
          ok: false,
          error: loadErr?.message || err?.message || 'Could not load bill for printing',
          silent,
        });
      });
    }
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

  // options: { silent?: boolean } — default true (Print Bill); false = dialog (Ctrl+P)
  ipcMain.handle('shell:printHtml', async (_e, html, options) => {
    if (!html) return { ok: false, error: 'Nothing to print' };
    return printHtml(html, options || {});
  });
}
