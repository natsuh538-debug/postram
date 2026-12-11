import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import firebaseAppletConfig from '../firebase-applet-config.json';

// Cấu hình Firebase: điền vào firebase-applet-config.json, hoặc đặt biến môi trường VITE_FIREBASE_* trên Vercel.
const metaEnv = (import.meta as any).env || {};
const cfg: Record<string, string> = firebaseAppletConfig as any;

const firebaseConfig = {
  apiKey: metaEnv.VITE_FIREBASE_API_KEY || cfg.apiKey,
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || cfg.authDomain,
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || cfg.projectId,
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || cfg.storageBucket,
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || cfg.messagingSenderId,
  appId: metaEnv.VITE_FIREBASE_APP_ID || cfg.appId,
  measurementId: metaEnv.VITE_FIREBASE_MEASUREMENT_ID || cfg.measurementId,
  firestoreDatabaseId: metaEnv.VITE_FIREBASE_DATABASE_ID || cfg.firestoreDatabaseId,
};

/** true khi đã điền cấu hình Firebase. Chưa điền thì app chạy chế độ lưu trên máy. */
export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | null = null;
let _db: Firestore | null = null;
let _auth: Auth | null = null;

if (firebaseReady) {
  app = initializeApp(firebaseConfig);
  _db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  _auth = getAuth(app);
}

// Chỉ dùng db/auth sau khi kiểm tra firebaseReady (hoặc isCloudOn() trong store).
export const db = _db as Firestore;
export const auth = _auth as Auth;
export const googleProvider = new GoogleAuthProvider();

export async function signInWithGoogle() {
  if (!firebaseReady) throw new Error('Chưa cấu hình Firebase');
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logOut() {
  if (!firebaseReady) return;
  await signOut(auth);
}

export function logFirestoreError(error: unknown, action: string, path: string) {
  console.error(`Lỗi Firestore (${action} ${path}):`, error instanceof Error ? error.message : error);
}
