import { useState, useEffect } from 'react';
import { api } from '../utils/api';

export default function Settings({ showToast }) {
  const [info, setInfo] = useState(null);
  const [paths, setPaths] = useState({});
  const [backups, setBackups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [upd, setUpd] = useState({
    currentVersion: '—',
    checking: false,
    available: false,
    downloading: false,
    downloaded: false,
    progress: 0,
    version: null,
    releaseNotes: null,
    error: null
  });

  const refresh = async () => {
    try {
      const [i, p, b, u] = await Promise.all([
        api.app.info(),
        api.backup.paths(),
        api.backup.list(),
        api.updater.status()
      ]);
      setInfo(i);
      setPaths(p);
      setBackups(b);
      if (u) setUpd((prev) => ({ ...prev, ...u }));
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  useEffect(() => {
    refresh();
    const unsub = api.updater.onStatus((data) => {
      if (data) setUpd((prev) => ({ ...prev, ...data }));
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const createBackup = async () => {
    setBusy(true);
    try {
      const res = await api.backup.create();
      showToast(`Backup created: ${res.path}`, 'success');
      refresh();
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (path) => {
    if (!confirm('Restore this backup? Current data will be replaced. Restart the app after restore.')) return;
    setBusy(true);
    try {
      await api.backup.restore(path);
      showToast('Restored. Please restart Alif POS.', 'success');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const checkUpdates = async () => {
    try {
      const r = await api.updater.check();
      if (r) setUpd((prev) => ({ ...prev, ...r }));
      if (r?.message) showToast(r.message, 'info');
      else if (r?.available) showToast(`Update available: v${r.version}`, 'success');
      else if (!r?.error) showToast('You are on the latest version', 'success');
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const downloadUpdate = async () => {
    try {
      await api.updater.download();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const installUpdate = async () => {
    if (!confirm('Install update and restart Alif POS now?\n\nFinish any open bill first. Your database is safe and will not be changed.')) return;
    try {
      const r = await api.updater.install();
      if (r && r.ok === false) showToast(r.error || 'Install failed', 'error');
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  return (
    <div className="flex flex-col h-full overflow-auto">
      <div className="bg-white border-b border-slate-200 px-4 py-3 shrink-0">
        <h1 className="text-base font-semibold">Settings</h1>
      </div>
      <div className="p-4 space-y-4 max-w-3xl">
        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Application</h2>
          <div className="text-sm text-slate-600 space-y-1">
            <div>
              Version: <strong>{info?.version || '—'}</strong>
            </div>
            <div>Packaged: {info?.isPackaged ? 'Yes' : 'No (dev)'}</div>
            <div className="text-xs break-all text-slate-400">User data: {info?.userData}</div>
          </div>
        </div>

        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Software updates</h2>
          <p className="text-xs text-slate-500 mb-3">
            Updates are downloaded from the official Alif POS release channel. Your database stays outside the install
            folder and is never overwritten by an update.
          </p>
          <div className="text-sm text-slate-600 space-y-1 mb-3">
            <div>
              Current version: <strong>{upd.currentVersion || info?.version || '—'}</strong>
            </div>
            {upd.available && (
              <div>
                New version: <strong className="text-emerald-700">{upd.version}</strong>
              </div>
            )}
            {upd.releaseNotes && (
              <div className="text-xs text-slate-500 whitespace-pre-wrap border-l-2 border-slate-200 pl-2 mt-1">
                {upd.releaseNotes}
              </div>
            )}
            {upd.downloading && (
              <div className="text-xs text-slate-600">
                Downloading… {upd.progress}%
                <div className="h-1.5 bg-slate-100 rounded mt-1 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${upd.progress || 0}%` }} />
                </div>
              </div>
            )}
            {upd.downloaded && <div className="text-xs text-emerald-700 font-medium">Update ready to install</div>}
            {upd.error && <div className="text-xs text-red-600">{upd.error}</div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-ghost"
              disabled={upd.checking || upd.downloading}
              onClick={checkUpdates}
            >
              {upd.checking ? 'Checking…' : 'Check for updates'}
            </button>
            {upd.available && !upd.downloaded && (
              <button className="btn btn-primary" disabled={upd.downloading} onClick={downloadUpdate}>
                {upd.downloading ? `Downloading ${upd.progress}%` : 'Download update'}
              </button>
            )}
            {upd.downloaded && (
              <button className="btn btn-primary" onClick={installUpdate}>
                Restart and install
              </button>
            )}
          </div>
        </div>

        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-1">Database &amp; backup</h2>
          <p className="text-xs text-slate-500 mb-3">
            The live database is stored outside the install folder so upgrades never wipe business data. Backups are full
            copies of the SQLite file.
          </p>
          <div className="text-xs text-slate-500 space-y-1 mb-3 break-all">
            <div>
              <span className="font-medium text-slate-700">Database:</span> {paths.database || '—'}
            </div>
            <div>
              <span className="font-medium text-slate-700">Backups folder:</span> {paths.backups || '—'}
            </div>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={createBackup}>
            Create backup now
          </button>
        </div>

        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Backup history</h2>
          {backups.length === 0 ? (
            <p className="text-sm text-slate-400">No backups yet</p>
          ) : (
            <table className="pos-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Modified</th>
                  <th className="text-right">Size</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.path}>
                    <td className="text-xs font-mono">{b.name}</td>
                    <td className="text-xs text-slate-500">{b.mtime}</td>
                    <td className="text-right text-xs">{Math.round(b.size / 1024)} KB</td>
                    <td>
                      <button className="btn btn-ghost text-xs py-1" disabled={busy} onClick={() => restore(b.path)}>
                        Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Demo data</h2>
          <p className="text-xs text-slate-500 mb-3">
            Sample products and customers for testing. Marked as demo and never mixed with production imports.
          </p>
          <div className="flex gap-2">
            <button
              className="btn btn-ghost"
              onClick={async () => {
                const r = await api.demo.load();
                showToast(r.alreadyLoaded ? 'Already loaded' : `Loaded ${r.count} products`, 'success');
              }}
            >
              Load demo
            </button>
            <button
              className="btn btn-ghost"
              onClick={async () => {
                if (confirm('Remove demo records only?')) {
                  await api.demo.reset();
                  showToast('Demo data removed', 'success');
                }
              }}
            >
              Reset demo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
