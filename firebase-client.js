/**
 * Cliente compartido de Firebase (Firestore + Google Auth)
 * Compatible con Vite (AI Studio) y con GitHub Pages sin compilación previa.
 */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

export const AUTHORIZED_EMAIL = 'kevinbastidas784@gmail.com';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

let firebaseState = null;

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(1000000, Math.round((n + Number.EPSILON) * 100) / 100);
}

function cleanExpenseList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .slice(0, 50)
    .map((item) => {
      const val = round2(item && item.valor);
      const rawDet = item && item.detalle !== undefined && item.detalle !== null
        ? String(item.detalle).trim()
        : '';
      const detalle = (rawDet || 'Gasto').slice(0, 120);
      return { valor: val, detalle };
    });
}

export function expenseDocId(year, month, week) {
  return `${Number(year)}-${String(Number(month)).padStart(2, '0')}-S${Number(week)}`;
}

export function budgetDocId(year, month) {
  return `${Number(year)}-${String(Number(month)).padStart(2, '0')}`;
}

export function handleFirestoreError(error, operationType, path) {
  const auth = firebaseState ? firebaseState.auth : null;
  const currentUser = auth ? auth.currentUser : null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser ? currentUser.uid : null,
      email: currentUser ? currentUser.email : null,
      emailVerified: currentUser ? currentUser.emailVerified : null,
      isAnonymous: currentUser ? currentUser.isAnonymous : null,
      tenantId: currentUser ? currentUser.tenantId : null,
      providerInfo: currentUser && currentUser.providerData
        ? currentUser.providerData.map((p) => ({
            providerId: p.providerId,
            email: p.email
          }))
        : []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(db) {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function initFirebaseCloud() {
  if (firebaseState) return firebaseState;

  const response = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('No se encontró firebase-applet-config.json.');
  }
  const firebaseConfig = await response.json();
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  firebaseState = { app, auth, db, googleProvider, config: firebaseConfig };

  if (typeof window !== 'undefined') {
    testConnection(db);
  }

  return firebaseState;
}

export async function signInWithGoogle() {
  const { auth, googleProvider } = await initFirebaseCloud();
  return signInWithPopup(auth, googleProvider);
}

export async function signOutGoogle() {
  const { auth } = await initFirebaseCloud();
  return signOut(auth);
}

export async function subscribeAuth(callback) {
  const { auth } = await initFirebaseCloud();
  return onAuthStateChanged(auth, callback);
}

export async function loadUserExpenses(uid) {
  const { db } = await initFirebaseCloud();
  const colPath = `users/${uid}/weeklyExpenses`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        'Año': data['Año'],
        Mes: data.Mes,
        Semana: data.Semana,
        valorMercado: data.valorMercado,
        valorTuti: data.valorTuti,
        GatosVarios: data.GatosVarios || {
          GatosAdicionales: [],
          Carro: [],
          TarjetaCredito: []
        }
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function loadUserBudgets(uid) {
  const { db } = await initFirebaseCloud();
  const colPath = `users/${uid}/monthlyBudgets`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        'Año': data['Año'],
        Mes: data.Mes,
        presupuestoTotal: data.presupuestoTotal,
        presupuestoPorCategoria: data.presupuestoPorCategoria || {
          mercado: 0,
          tuti: 0,
          carro: 0,
          gastosAdicionales: 0,
          tarjetaCredito: 0
        }
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveWeeklyExpense(uid, record) {
  const { db } = await initFirebaseCloud();
  const year = parseInt(record['Año'], 10);
  const month = parseInt(record.Mes, 10);
  const week = parseInt(record.Semana, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error('Año fuera de rango (2000–2100).');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Mes inválido (1–12).');
  }
  if (!Number.isInteger(week) || week < 1 || week > 4) {
    throw new Error('Semana inválida (1–4).');
  }

  const id = Math.max(1, Math.min(999999999, parseInt(record.id, 10) || 1));
  const docId = expenseDocId(year, month, week);
  const docPath = `users/${uid}/weeklyExpenses/${docId}`;
  const docRef = doc(db, 'users', uid, 'weeklyExpenses', docId);

  const gvRaw = record.GatosVarios || {};
  const cardRaw = Array.isArray(gvRaw.TarjetaCredito)
    ? gvRaw.TarjetaCredito
    : Array.isArray(record.tarjetaCredito)
      ? record.tarjetaCredito
      : [];

  const sanitizedGV = {
    GatosAdicionales: cleanExpenseList(gvRaw.GatosAdicionales),
    Carro: cleanExpenseList(gvRaw.Carro),
    TarjetaCredito: cleanExpenseList(cardRaw)
  };

  const valorMercado = round2(record.valorMercado);
  const valorTuti = round2(record.valorTuti);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        valorMercado,
        valorTuti,
        GatosVarios: sanitizedGV,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(docRef, {
        id,
        ownerId: uid,
        'Año': year,
        Mes: month,
        Semana: week,
        valorMercado,
        valorTuti,
        GatosVarios: sanitizedGV,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteWeeklyExpense(uid, year, month, week) {
  const { db } = await initFirebaseCloud();
  const docId = expenseDocId(year, month, week);
  const docPath = `users/${uid}/weeklyExpenses/${docId}`;
  const docRef = doc(db, 'users', uid, 'weeklyExpenses', docId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function saveMonthlyBudget(uid, budget) {
  const { db } = await initFirebaseCloud();
  const year = parseInt(budget['Año'], 10);
  const month = parseInt(budget.Mes, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error('Año fuera de rango (2000–2100).');
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Mes inválido (1–12).');
  }

  const docId = budgetDocId(year, month);
  const docPath = `users/${uid}/monthlyBudgets/${docId}`;
  const docRef = doc(db, 'users', uid, 'monthlyBudgets', docId);

  const cats = budget.presupuestoPorCategoria || {};
  const sanitizedCats = {
    mercado: round2(cats.mercado),
    tuti: round2(cats.tuti),
    carro: round2(cats.carro),
    gastosAdicionales: round2(cats.gastosAdicionales),
    tarjetaCredito: round2(cats.tarjetaCredito)
  };
  const presupuestoTotal = round2(budget.presupuestoTotal);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        presupuestoTotal,
        presupuestoPorCategoria: sanitizedCats,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(docRef, {
        ownerId: uid,
        'Año': year,
        Mes: month,
        presupuestoTotal,
        presupuestoPorCategoria: sanitizedCats,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function syncLocalRecordsToCloud(uid, records, budgets) {
  let uploadedExpenses = 0;
  let uploadedBudgets = 0;

  if (Array.isArray(records)) {
    for (const rec of records) {
      await saveWeeklyExpense(uid, rec);
      uploadedExpenses++;
    }
  }
  if (Array.isArray(budgets)) {
    for (const b of budgets) {
      await saveMonthlyBudget(uid, b);
      uploadedBudgets++;
    }
  }
  return { uploadedExpenses, uploadedBudgets };
}
