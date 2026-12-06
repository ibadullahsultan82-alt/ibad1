import {
  auth,
  db,
  functions,
  OWNER_EMAIL,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  httpsCallable
} from "./firebase-config.js";

const LOCK_KEY = "ibad_lock_v2";
const SESSION_KEY = "ibad_admin_session_v2";
const SESSION_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours inactivity timeout

export function getLockInfo() {
  try {
    return JSON.parse(localStorage.getItem(LOCK_KEY)) || { n: 0, until: 0 };
  } catch {
    return { n: 0, until: 0 };
  }
}

function recordFailedAttempt() {
  const li = getLockInfo();
  li.n += 1;
  if (li.n >= 5) {
    li.until = Date.now() + 60000;
    li.n = 0;
  }
  try {
    localStorage.setItem(LOCK_KEY, JSON.stringify(li));
  } catch {
    // Ignore
  }
  return li;
}

function clearLock() {
  try {
    localStorage.removeItem(LOCK_KEY);
  } catch {
    // Ignore
  }
}

export function touchAdminSession() {
  try {
    sessionStorage.setItem(SESSION_KEY, String(Date.now() + SESSION_TIMEOUT_MS));
  } catch {
    // Ignore
  }
}

export function clearAdminSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function isAdminSessionValid() {
  try {
    const exp = Number(sessionStorage.getItem(SESSION_KEY) || 0);
    return exp > Date.now();
  } catch {
    return false;
  }
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Full 3-step login verification:
 * 1. Authenticates with Firebase Email/Password Auth.
 * 2. Verifies the account is the authorized admin (custom claim or owner email).
 * 3. Verifies the PIN server-side via Cloud Function (or admin-only Firestore hash if Functions are not deployed).
 */
export async function loginAdmin(pin, email, password) {
  const li = getLockInfo();
  if (li.until > Date.now()) {
    const wait = Math.ceil((li.until - Date.now()) / 1000);
    throw new Error(`Too many tries. Wait ${wait}s.`);
  }

  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPin = String(pin || "").trim();

  if (!cleanEmail || !password || !/^\d{4,12}$/.test(cleanPin)) {
    throw new Error("Please complete all 3 steps.");
  }

  if (cleanEmail !== OWNER_EMAIL) {
    recordFailedAttempt();
    throw new Error("Unauthorized email address.");
  }

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  } catch (err) {
    const nextLock = recordFailedAttempt();
    if (nextLock.until > Date.now()) {
      throw new Error("Too many failed attempts. Locked for 60 seconds.");
    }
    throw new Error("Invalid Gmail or password.");
  }

  const user = cred.user;
  const tokenRes = await user.getIdTokenResult(true);
  const isOwner = user.email?.toLowerCase() === OWNER_EMAIL;
  const isAdminClaim = tokenRes.claims?.admin === true;

  if (!isOwner && !isAdminClaim) {
    await signOut(auth);
    throw new Error("Account lacks administrator privileges.");
  }

  // Server-side PIN verification via Cloud Function
  try {
    const verifyFn = httpsCallable(functions, "verifyAdminPin");
    await verifyFn({ pin: cleanPin });
  } catch (fnErr) {
    // Handle case where Cloud Functions are not deployed yet or PIN isn't initialized
    const code = fnErr?.code || "";
    if (code === "functions/permission-denied" || code === "functions/resource-exhausted") {
      await signOut(auth);
      recordFailedAttempt();
      throw new Error(fnErr.message || "Invalid PIN.");
    }

    // Check admin-only Firestore security doc as fallback if Cloud Functions are unavailable
    try {
      const secSnap = await getDoc(doc(db, "adminConfig", "security"));
      if (secSnap.exists() && secSnap.data().clientPinHash) {
        const expected = secSnap.data().clientPinHash;
        const salt = secSnap.data().clientSalt || "ibad_pin";
        const actual = await sha256Hex(`${salt}::${cleanPin}`);
        if (actual !== expected) {
          await signOut(auth);
          recordFailedAttempt();
          throw new Error("Invalid PIN.");
        }
      } else if (!secSnap.exists()) {
        // First-time setup: store salted SHA-256 hash in admin-only Firestore doc
        const salt = crypto.getRandomValues(new Uint32Array(2)).join("");
        const hash = await sha256Hex(`${salt}::${cleanPin}`);
        await setDoc(doc(db, "adminConfig", "security"), {
          clientSalt: salt,
          clientPinHash: hash,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
    } catch (fsErr) {
      if (fsErr.message === "Invalid PIN.") throw fsErr;
      await signOut(auth);
      throw new Error("Admin security verification failed. Check Firebase setup.");
    }
  }

  clearLock();
  touchAdminSession();
  return user;
}

export async function updateAdminCredentials({ currentPassword, currentPin, newPin, newPassword }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in.");

  // Re-authenticate with current password
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, cred);

  if (newPassword) {
    if (newPassword.length < 6) throw new Error("Password needs at least 6 characters.");
    await updatePassword(user, newPassword);
  }

  if (newPin) {
    if (!/^\d{4,12}$/.test(newPin)) throw new Error("PIN must be 4 to 12 digits.");
    try {
      const updateFn = httpsCallable(functions, "updateAdminPin");
      await updateFn({ currentPin, newPin });
    } catch {
      const salt = crypto.getRandomValues(new Uint32Array(2)).join("");
      const hash = await sha256Hex(`${salt}::${newPin}`);
      await setDoc(doc(db, "adminConfig", "security"), {
        clientSalt: salt,
        clientPinHash: hash,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
  }
}

export async function logoutAdmin() {
  clearAdminSession();
  await signOut(auth);
}

export function subscribeAuth(cb) {
  return onAuthStateChanged(auth, cb);
}
