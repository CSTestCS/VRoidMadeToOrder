// IndexedDB key/value storage for imported files (VRMs, FBX animations, templates) and saves.
// In the packaged Electron app this lives in the app's userData folder.
const DB = 'vroid-made-to-order';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { for (const s of ['files', 'kv']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
  });
}
export const putFile = (key, data) => tx('files', 'readwrite', s => s.put(data, key));
export const getFile = key => tx('files', 'readonly', s => s.get(key));
export const delFile = key => tx('files', 'readwrite', s => s.delete(key));
export const putKV = (key, data) => tx('kv', 'readwrite', s => s.put(data, key));
export const getKV = key => tx('kv', 'readonly', s => s.get(key));
export const delKV = key => tx('kv', 'readwrite', s => s.delete(key));

export function pickFiles(accept, multiple = true) {
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...i.files]);
    i.click();
  });
}

// Save exported PNGs: in Electron via the preload bridge (Documents/VRoidMadeToOrder/Exports),
// otherwise as browser downloads.
export async function exportPNGs(folderName, files) {
  if (window.vmto && window.vmto.saveExports) {
    const out = await window.vmto.saveExports(folderName, files.map(f => ({ name: f.name, dataURL: f.canvas.toDataURL('image/png') })));
    return out;
  }
  for (const f of files) {
    const a = document.createElement('a');
    a.href = f.canvas.toDataURL('image/png'); a.download = folderName + '_' + f.name; a.click();
    await new Promise(r => setTimeout(r, 150));
  }
  return 'your Downloads folder';
}
