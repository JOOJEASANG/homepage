// 실제 고객 화면 코드를 그대로 실행하면서 Firebase만 메모리 저장소로 바꿉니다.
// 운영 데이터베이스에는 어떤 요청도 보내지 않습니다.

const APP_MODULE = `
export const initializeApp = () => ({}), getApps = () => [{}], getApp = () => ({});
`;

const AUTH_MODULE = `
const listeners = new Set();
const withToken = user => user && ({
  ...user,
  getIdToken: async () => 'token',
  getIdTokenResult: async () => ({ claims: user.claims || {}, authTime: new Date(Date.now() - (user.signedInMinutesAgo || 0) * 60000).toUTCString() }),
});
const auth = { currentUser: null, authStateReady: () => ready };
const ready = new Promise(resolve => setTimeout(resolve, 10)).then(() => {
  auth.currentUser = withToken(JSON.parse(localStorage.getItem('__testUser') || 'null'));
});
const notify = () => {
  const user = auth.currentUser;
  if (user) localStorage.setItem('__testUser', JSON.stringify(user));
  else localStorage.removeItem('__testUser');
  listeners.forEach(listener => listener(user));
};
export const initializeAuth = () => auth, getAuth = () => auth;
export const onAuthStateChanged = (_, callback) => {
  ready.then(() => { listeners.add(callback); queueMicrotask(() => callback(auth.currentUser)); });
  return () => listeners.delete(callback);
};
export const signInAnonymously = async () => {
  await ready;
  if (!auth.currentUser) { auth.currentUser = withToken({ uid: 'anon-1', isAnonymous: true }); notify(); }
  return { user: auth.currentUser };
};
export const signOut = async () => { auth.currentUser = null; notify(); };
export const deleteUser = async user => {
  await window.__backend('deleteUser', user.uid);
  auth.currentUser = null;
  notify();
};
export const setPersistence = async () => {}, updateProfile = async () => {}, sendPasswordResetEmail = async () => {};
export const browserLocalPersistence = {}, browserSessionPersistence = {}, indexedDBLocalPersistence = {};
export const signInWithEmailAndPassword = async () => { throw new Error('not available'); };
export const createUserWithEmailAndPassword = signInWithEmailAndPassword;
export const signInWithCustomToken = async () => ({ user: auth.currentUser });
`;

const FIRESTORE_MODULE = `
export class Timestamp {
  constructor(ms) { this.ms = ms; this.seconds = Math.floor(ms / 1000); this.nanoseconds = 0; }
  toDate() { return new Date(this.ms); }
  toMillis() { return this.ms; }
  static now() { return new Timestamp(Date.now()); }
  static fromDate(date) { return new Timestamp(+date); }
  static fromMillis(ms) { return new Timestamp(ms); }
}
const isPlain = value => value && typeof value === 'object' && !Array.isArray(value);
const mapObject = (value, fn) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, fn(v)]));
const encode = value => value instanceof Timestamp ? { __ts: value.ms }
  : value instanceof Date ? { __ts: +value }
  : Array.isArray(value) ? value.map(encode) : isPlain(value) ? mapObject(value, encode) : value;
const decode = value => value?.__ts !== undefined ? new Timestamp(value.__ts)
  : Array.isArray(value) ? value.map(decode) : isPlain(value) ? mapObject(value, decode) : value;

let nextId = 0;
const join = parts => parts.filter(part => typeof part === 'string').join('/');
export const getFirestore = () => ({});
export const collection = (base, ...parts) => ({ kind: 'collection', path: (base?.path ? base.path + '/' : '') + join(parts), filters: [] });
export const doc = (base, ...parts) => {
  const path = base?.kind === 'collection' ? base.path + '/' + (parts[0] || 'auto-' + (++nextId)) : join(parts);
  return { kind: 'doc', path, id: path.split('/').pop() };
};
export const query = (base, ...filters) => ({ ...base, filters: [...base.filters, ...filters] });
export const where = (field, op, value) => ({ type: 'where', field, op, value: encode(value) });
export const orderBy = (field, direction = 'asc') => ({ type: 'orderBy', field, direction });
export const limit = count => ({ type: 'limit', count });
export const serverTimestamp = () => new Timestamp(Date.now()), deleteField = () => ({ __delete: true });

const metadata = { fromCache: false, hasPendingWrites: false };
const docSnapshot = (path, data) => ({
  id: path.split('/').pop(), ref: doc(null, path), metadata,
  exists: () => data != null, data: () => data == null ? undefined : decode(data),
});
const querySnapshot = (rows, previous = []) => {
  const docs = rows.map(([path, data]) => docSnapshot(path, data));
  const known = new Set(previous.map(([path]) => path));
  return {
    docs, empty: !docs.length, size: docs.length, metadata, forEach: fn => docs.forEach(fn),
    docChanges: () => docs.filter(d => !known.has(d.ref.path)).map(d => ({ type: 'added', doc: d })),
  };
};
export const getDoc = async ref => docSnapshot(ref.path, await window.__backend('get', ref.path));
export const getDocs = async q => querySnapshot(await window.__backend('query', q));
export const setDoc = (ref, data, options) => window.__backend('set', ref.path, encode(data), !!options?.merge);
export const updateDoc = (ref, data) => window.__backend('update', ref.path, encode(data));
export const deleteDoc = ref => window.__backend('delete', ref.path);
export const addDoc = async (base, data) => { const ref = doc(base); await setDoc(ref, data); return ref; };
const collectWrites = () => {
  const writes = [];
  return {
    api: {
      set: (...args) => { writes.push(() => setDoc(...args)); },
      update: (...args) => { writes.push(() => updateDoc(...args)); },
      delete: ref => { writes.push(() => deleteDoc(ref)); },
    },
    commit: async () => { for (const write of writes) await write(); },
  };
};
export const writeBatch = () => { const { api, commit } = collectWrites(); return { ...api, commit }; };
export const runTransaction = async (_, fn) => {
  const { api, commit } = collectWrites();
  const result = await fn({ ...api, get: getDoc });
  await commit();
  return result;
};
export const onSnapshot = (target, first, second) => {
  const callback = typeof first === 'function' ? first : second;
  let stopped = false, lastJson, previous = [];
  (async () => {
    while (!stopped) {
      const value = await window.__backend(target.kind === 'doc' ? 'get' : 'query', target.kind === 'doc' ? target.path : target);
      const json = JSON.stringify(value ?? null);
      if (!stopped && json !== lastJson) {
        lastJson = json;
        callback(target.kind === 'doc' ? docSnapshot(target.path, value) : querySnapshot(value, previous));
        previous = value || [];
      }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  })();
  return () => { stopped = true; };
};
`;

const STORAGE_MODULE = `
export const getStorage = () => ({}), ref = (_, path) => ({ fullPath: path, path });
export const uploadBytes = async (target, file) => {
  await window.__backend('upload', target.path, { name: file.name, size: file.size, type: file.type });
  return { ref: target };
};
export const uploadBytesResumable = (target, file) => {
  const task = uploadBytes(target, file);
  return { snapshot: { ref: target }, on: (_, progress, fail, done) => { task.then(() => done?.(), fail); }, then: (...args) => task.then(...args) };
};
export const getDownloadURL = async target => 'https://firebasestorage.googleapis.com/o/' + encodeURIComponent(target.path) + '?alt=media';
export const deleteObject = target => window.__backend('deleteFile', target.path);
export const listAll = async () => ({ items: [], prefixes: [] });
`;

const isMap = value => value && typeof value === 'object' && !Array.isArray(value) && value.__ts === undefined;
const plain = value => value?.__ts !== undefined ? value.__ts : value;
const readField = (data, field) => field.split('.').reduce((value, key) => value?.[key], data);

function mergeData(target, source) {
  const result = { ...(target || {}) };
  for (const [key, value] of Object.entries(source)) {
    if (value?.__delete) delete result[key];
    else result[key] = isMap(value) && isMap(result[key]) ? mergeData(result[key], value) : value;
  }
  return result;
}

const compare = {
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '>=': (a, b) => a >= b,
  '<=': (a, b) => a <= b,
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  in: (a, b) => b.includes(a),
};

/** @param {Record<string, object>} seed 문서 경로별 초기 데이터 */
export function createBackend(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const backend = {
    docs,
    log: [],
    /** 다음 업로드부터 이 횟수만큼 실패합니다. */
    failUploads: 0,
    list: collectionPath => [...docs].filter(([path]) => path.startsWith(`${collectionPath}/`)
      && !path.slice(collectionPath.length + 1).includes('/')).map(([path, data]) => ({ id: path.split('/').pop(), ...data })),
    handle(_source, operation, target, data, merge) {
      if (operation !== 'get' && operation !== 'query') backend.log.push([operation, target, data]);
      switch (operation) {
        case 'get': return docs.get(target) ?? null;
        case 'set': docs.set(target, merge ? mergeData(docs.get(target), data) : data); return null;
        case 'delete': docs.delete(target); return null;
        case 'update': {
          if (!docs.has(target)) throw new Error('not-found');
          const next = structuredClone(docs.get(target));
          for (const [field, value] of Object.entries(data)) {
            const keys = field.split('.');
            const parent = keys.slice(0, -1).reduce((node, key) => (node[key] ??= {}), next);
            if (value?.__delete) delete parent[keys.at(-1)];
            else parent[keys.at(-1)] = value;
          }
          docs.set(target, next);
          return null;
        }
        case 'upload':
          if (backend.failUploads > 0) { backend.failUploads -= 1; throw new Error('storage/retry-limit-exceeded'); }
          return null;
        case 'query': {
          let rows = [...docs].filter(([path]) => path.startsWith(`${target.path}/`) && !path.slice(target.path.length + 1).includes('/'));
          for (const filter of target.filters) {
            if (filter.type === 'where') rows = rows.filter(([, row]) => compare[filter.op](plain(readField(row, filter.field)), plain(filter.value)));
            if (filter.type === 'limit') rows = rows.slice(0, filter.count);
            if (filter.type === 'orderBy') {
              const sign = filter.direction === 'desc' ? -1 : 1;
              rows = rows.filter(([, row]) => readField(row, filter.field) !== undefined)
                .sort(([, a], [, b]) => (plain(readField(a, filter.field)) > plain(readField(b, filter.field)) ? sign : -sign));
            }
          }
          return rows;
        }
        default: return null;
      }
    },
  };
  return backend;
}

/** 페이지가 불러오는 Firebase 모듈을 메모리 저장소로 연결합니다. */
export async function connectBackend(page, backend, { user = null, storage = {} } = {}) {
  await page.exposeBinding('__backend', backend.handle);
  const modules = {
    'firebase-app.js': APP_MODULE, 'firebase-auth.js': AUTH_MODULE,
    'firebase-firestore.js': FIRESTORE_MODULE, 'firebase-storage.js': STORAGE_MODULE,
  };
  await page.route('https://www.gstatic.com/firebasejs/**', route => {
    const name = Object.keys(modules).find(file => route.request().url().includes(file));
    return route.fulfill({
      contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' },
      body: name ? modules[name] : 'export {};',
    });
  });
  await page.route(/https:\/\/[^/]*(googleapis\.com|cloudfunctions\.net|run\.app|google-analytics\.com|googletagmanager\.com)\//, route => route.abort());
  await page.addInitScript(([signedInUser, entries]) => {
    if (window !== window.top || sessionStorage.getItem('__testReady')) return;
    sessionStorage.setItem('__testReady', '1');
    if (signedInUser) localStorage.setItem('__testUser', JSON.stringify(signedInUser));
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, [user, storage]);
}

const flat = price => [{ threshold: 1, price }];
const inner = () => ({ bw_simplex: flat(50), bw_duplex: flat(50), color_simplex: flat(200), color_duplex: flat(200) });
const binding = price => [{ pageOperator: 'gte', pageThreshold: 1, qtyOperator: 'gte', qtyThreshold: 1, price }];

export const samplePrices = {
  book: {
    cover: {
      snow200_color_simplex: flat(1500), snow200_color_duplex: flat(2000), snow250_color_simplex: flat(1800),
      snow250_color_duplex: flat(2500), arte190_color_simplex: flat(2000), arte190_color_duplex: flat(2800),
    },
    inner: { base_general: inner(), base_premium: inner(), upcharges: {} },
    interleaf: { sky: flat(80) },
    binding: { perfect: binding(2000), wire: binding(2500), saddle: binding(1000) },
    etc: { coverDesign: 0, coverOshi: 0 },
  },
  digital_print: {
    output_base: { snow_200: flat(500), arte_200: flat(600) },
    weight_factor: { snow_200: 1, snow_250: 1.1, arte_200: 1 },
    size: { minMultiplier: 0.6, multipliers: { A3: 2, A4: 1 } },
    oshi: { oneLine: 50, twoLine: 80 },
  },
};
