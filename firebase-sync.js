/* =========================================================
   RYAN FINANCE - Firebase Auth & Firestore Cloud Sync
   ========================================================= */

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  initializeFirestore,
  getFirestore,
  doc,
  setDoc,
  onSnapshot,
  serverTimestamp,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAfZFcxBrKNG0ZZuRw09gbcvHgBN59oefU",
  authDomain: "ryan-prescott.firebaseapp.com",
  projectId: "ryan-prescott",
  storageBucket: "ryan-prescott.firebasestorage.app",
  messagingSenderId: "1040282763931",
  appId: "1:1040282763931:web:bd7b868bc5557d00c67c3e",
  measurementId: "G-L2KV5X1JKJ"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch (_) {
  db = getFirestore(app);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

const FINANCE_COLLECTION = "ryan_finance_users";

function getUserDocRef(uid) {
  return doc(db, FINANCE_COLLECTION, String(uid), "state", "snapshot");
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, (user) => {
    callback(user || null);
  });
}

export async function loginWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = err?.code || "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request"
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function logoutGoogle() {
  await signOut(auth);
}

export async function saveFinanceSnapshot(uid, payload) {
  if (!uid || !payload) return;
  const ref = getUserDocRef(uid);
  await setDoc(
    ref,
    {
      transaksi: Array.isArray(payload.transaksi) ? payload.transaksi : [],
      catatan: Array.isArray(payload.catatan) ? payload.catatan : [],
      hutangPiutang: Array.isArray(payload.hutangPiutang) ? payload.hutangPiutang : [],
      riwayatKalkulator: Array.isArray(payload.riwayatKalkulator) ? payload.riwayatKalkulator : [],
      kategoriCustom: payload.kategoriCustom || { pengeluaran: [], pemasukan: [] },
      budgetBulanan: Number(payload.budgetBulanan) || 0,
      profil: payload.profil || { nama: "", tujuan: "" },
      clientUpdatedAt: Number(payload.clientUpdatedAt) || Date.now(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

export function subscribeFinanceSnapshot(uid, onData, onError) {
  if (!uid) return () => {};
  const ref = getUserDocRef(uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data());
    },
    (err) => {
      if (typeof onError === "function") onError(err);
    }
  );
}
