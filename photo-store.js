// Safari can drop a connection when a tab is suspended. Never keep a failed
// open promise for the lifetime of the camera.
let opening;
function disconnect(db) {
  db.close();
  if (opening?.db === db) opening = null;
}
function connect(retry = true) {
  if (opening) return opening.promise;
  const entry = {};
  opening = entry;
  entry.promise = new Promise((resolve, reject) => {
    const request = indexedDB.open("ttt35", 1);
    const timer = setTimeout(
      () => reject(new DOMException("打开本机照片集超时", "TimeoutError")),
      1550,
    );
    request.onupgradeneeded = () => {
      for (const key of ["info", "source"])
        request.result.createObjectStore(key);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (opening !== entry) return db.close();
      entry.db = db;
      db.onversionchange = () => disconnect(db);
      db.onclose = () => {
        if (opening === entry) opening = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
  }).catch((error) => {
    if (opening === entry) opening = null;
    if (retry && error.name === "TimeoutError") return connect(false);
    throw error;
  });
  return entry.promise;
}

// Run the operation inside an active transaction. If the deadline expires,
// abort before any retry so a late callback cannot save a duplicate.
export async function transaction(stores, mode, execute, ms = 12000) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(stores, mode);
    } catch (e) {
      disconnect(db);
      reject(e);
      return;
    }
    const timer = setTimeout(() => {
      try {
        tx.abort();
      } catch {}
      disconnect(db);
      reject(Error("本机照片集响应超时"));
    }, ms);
    let request, reason;
    tx.oncomplete = () => {
      clearTimeout(timer);
      resolve(request?.result);
    };
    tx.onabort = () => {
      clearTimeout(timer);
      reject(reason || tx.error || Error("未保存"));
    };
    function abort(error) {
      reason = error;
      try {
        tx.abort();
      } catch {
        clearTimeout(timer);
        reject(error);
      }
    }
    try {
      request = execute(tx, abort);
    } catch (e) {
      abort(e);
    }
  });
}
export async function read(store, id) {
  const value = await transaction(
    store,
    "readonly",
    (t) => {
      const data = t.objectStore(store);
      return id ? data.get(id) : data.getAll();
    },
    6000,
  );
  if (store === "source" && value?.bytes instanceof ArrayBuffer)
    return new Blob([value.bytes], { type: value.type });
  return value;
}
