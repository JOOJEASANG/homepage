// firebase.js 함수를 import 하지 않고 쓰면 버튼을 누를 때에야 오류가 나므로 미리 찾습니다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'js');
const NAMES = [
  'runTransaction', 'serverTimestamp', 'writeBatch', 'deleteField', 'onSnapshot', 'orderBy',
  'addDoc', 'setDoc', 'updateDoc', 'deleteDoc', 'getDoc', 'getDocs',
  'uploadBytes', 'uploadBytesResumable', 'getDownloadURL', 'deleteObject', 'listAll',
];
const FIREBASE_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["'][^"']*\/firebase\.js(?:\?[^"']*)?["']/g;

export function missingFirebaseImports(source) {
  const imports = [...source.matchAll(FIREBASE_IMPORT)];
  if (!imports.length) return [];
  const imported = new Set(imports.flatMap(match => match[1].split(',').map(name => name.trim().split(/\s+as\s+/).pop())));
  const body = source.replace(FIREBASE_IMPORT, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  // 직접 호출하거나 { db, doc, runTransaction } 처럼 그대로 넘기는 경우만 봅니다.
  return NAMES.filter(name => !imported.has(name)
    && new RegExp(`(?<![.\\w$])${name}\\s*\\(|[{,]\\s*${name}\\s*(?=[,}])`).test(body));
}

assert.deepEqual(missingFirebaseImports("import { db } from './firebase.js'; run({ db, runTransaction, x });"), ['runTransaction']);
assert.deepEqual(missingFirebaseImports("import { db, getDoc } from './firebase.js'; getDoc(db); api.setDoc(db);"), []);

const files = fs.readdirSync(root, { recursive: true }).filter(file => file.endsWith('.js') && file !== 'firebase.js');
const problems = files.flatMap(file => missingFirebaseImports(fs.readFileSync(path.join(root, file), 'utf8')).map(name => `${file}: ${name}`));
assert.deepEqual(problems, [], 'firebase.js에서 가져오지 않은 함수를 사용합니다');
console.log(`firebase imports verified in ${files.length} modules`);
