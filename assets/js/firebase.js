// ============================================================
// firebase.js — Firebase 앱 초기화 및 공통 모듈 재내보내기
//
// 역할:
//   - Firebase 앱을 단 한 번만 초기화 (중복 방지)
//   - auth / db / storage 인스턴스를 싱글턴으로 제공
//   - 모든 페이지가 이 파일 하나만 import 해서 Firebase 사용
// ============================================================

import { initializeApp, getApps, getApp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signOut, signInAnonymously,
  setPersistence, browserLocalPersistence, browserSessionPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, sendPasswordResetEmail, deleteUser,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, onSnapshot, query, orderBy,
  doc, updateDoc, addDoc, serverTimestamp, deleteDoc,
  getDoc, setDoc, getDocs, writeBatch, deleteField,
  limit, where, Timestamp, runTransaction,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL,
  deleteObject, uploadBytes, listAll,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ── 프로젝트 설정 ─────────────────────────────────────────────
// ※ 변경 시 Firebase 콘솔 → 프로젝트 설정 → 내 앱 참고
export const firebaseConfig = {
  apiKey:            "AIzaSyAtCY5WIDViQ7Fkml2fm4sA6FUumjOq9MA",
  authDomain:        "worklist-1e83a.firebaseapp.com",
  projectId:         "worklist-1e83a",
  storageBucket:     "worklist-1e83a.firebasestorage.app",
  messagingSenderId: "823710930262",
  appId:             "1:823710930262:web:acaf0fc8e99aa5faa472f7",
  measurementId:     "G-3R9SJYBTFK",
};

// ── 앱 인스턴스 (중복 초기화 방지) ──────────────────────────
let _app;
export function getFirebaseApp() {
  if (_app) return _app;
  const existing = getApps();
  _app = existing.length ? getApp() : initializeApp(firebaseConfig);
  return _app;
}

// 자주 쓰는 서비스 인스턴스 (전 파일 공유)
export const app     = getFirebaseApp();
// Prefer the same localStorage session in the admin page and its embedded editors.
// Keep older IndexedDB/sessionStorage logins available for migration.
function getSharedAuth() {
  try {
    return initializeAuth(app, {
      persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence],
    });
  } catch (error) {
    if (error.code !== 'auth/already-initialized') throw error;
    return getAuth(app);
  }
}
export const auth    = getSharedAuth();
export const db      = getFirestore(app);
export const storage = getStorage(app);

// ── 공사중(점검) 모드 읽기·저장: 관리자 화면(admin.js)에서 사용합니다 ──
function __maintenanceFlagFromData(data) {
  if (!data || typeof data !== 'object') return false;
  const flags = [
    data.maintenance,
    data.maintenanceMode,
    data.isMaintenance,
    data.isMaintenanceMode,
    data.siteMaintenance,
    data.siteMaintenanceMode,
    data.homepageMaintenance,
    data.homepageMaintenanceMode,
  ];
  if (flags.some(v => v === true || v === 'true' || v === 1 || v === '1' || v === 'on' || v === 'ON')) return true;
  const nested = data.site || data.homepage || data.settings || null;
  return !!(nested && typeof nested === 'object' && __maintenanceFlagFromData(nested));
}

export async function getMaintenanceModeState() {
  try {
    const snaps = await Promise.all([
      getDoc(doc(db, 'settings', 'site')).catch(() => null),
      getDoc(doc(db, 'settings', 'homepageContent')).catch(() => null),
    ]);
    return snaps.some(snap => snap && snap.exists() && __maintenanceFlagFromData(snap.data()));
  } catch (e) {
    console.warn('[maintenance-admin] read failed:', e);
    return false;
  }
}

async function __ensureAdminForMaintenance(user) {
  try {
    if (!user || user.isAnonymous || !user.uid) return false;
    const snap = await getDoc(doc(db, 'users', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch (e) {
    console.warn('[maintenance-admin] role check failed:', e);
    return false;
  }
}

export async function saveMaintenanceMode(next, message) {
  const user = auth.currentUser;
  const okAdmin = await __ensureAdminForMaintenance(user);
  if (!okAdmin) throw new Error('관리자 권한 확인 실패');

  const payload = {
    maintenance: next,
    maintenanceMode: next,
    isMaintenance: next,
    isMaintenanceMode: next,
    siteMaintenance: next,
    siteMaintenanceMode: next,
    homepageMaintenance: next,
    homepageMaintenanceMode: next,
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };
  if (typeof message === 'string') payload.maintenanceMessage = message;

  // 방문자 체크와 관리자 UI가 같은 값을 보도록 두 문서에 같이 저장합니다.
  await Promise.all([
    setDoc(doc(db, 'settings', 'site'), payload, { merge: true }),
    setDoc(doc(db, 'settings', 'homepageContent'), payload, { merge: true }),
  ]);

  try { localStorage.setItem('maintenanceModeLastSet', next ? '1' : '0'); } catch (e) {}
}

// ── 하위 모듈 함수 재내보내기 ────────────────────────────────
// 각 페이지에서 firebase.js 하나만 import 하면 모든 함수 사용 가능
export {
  // 앱 초기화
  initializeApp, getApps, getApp,
  // 인증(Auth)
  getAuth, onAuthStateChanged, signOut, signInAnonymously,
  setPersistence, browserLocalPersistence, browserSessionPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, sendPasswordResetEmail, deleteUser,
  // Firestore DB
  getFirestore, collection, onSnapshot, query, orderBy,
  doc, updateDoc, addDoc, serverTimestamp, deleteDoc,
  getDoc, setDoc, getDocs, writeBatch, deleteField,
  limit, where, Timestamp, runTransaction,
  // Storage (파일 업로드/다운로드)
  getStorage, ref, uploadBytesResumable, getDownloadURL,
  deleteObject, uploadBytes, listAll,
};
