const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");

admin.initializeApp();
const db = admin.firestore();

const OWNER_EMAIL = "ibadullahsultan11@gmail.com";
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000; // 60 seconds

function hashPin(pin, salt) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(pin), s, 64).toString("hex");
  return `${s}:${derived}`;
}

function verifyPinHash(pin, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  const derived = crypto.scryptSync(String(pin), salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function assertAdminAuth(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }
  const token = request.auth.token || {};
  const isOwner = token.email && token.email.toLowerCase() === OWNER_EMAIL;
  if (!token.admin && !isOwner) {
    throw new HttpsError("permission-denied", "Unauthorized account.");
  }
  if (!token.email_verified) {
    throw new HttpsError("permission-denied", "Email must be verified.");
  }
  return request.auth;
}

/**
 * Verifies the admin PIN server-side with rate-limiting & lockout.
 * Also sets the admin custom claim on the owner account if not yet present.
 */
exports.verifyAdminPin = onCall({ cors: true }, async (request) => {
  const auth = assertAdminAuth(request);
  const pin = String(request.data?.pin || "").trim();

  if (!/^\d{4,12}$/.test(pin)) {
    throw new HttpsError("invalid-argument", "PIN must be 4 to 12 digits.");
  }

  const secRef = db.doc("adminConfig/security");
  const secSnap = await secRef.get();
  const secData = secSnap.exists ? secSnap.data() : {};

  const now = Date.now();
  if (secData.lockedUntil && secData.lockedUntil > now) {
    const waitSec = Math.ceil((secData.lockedUntil - now) / 1000);
    throw new HttpsError("resource-exhausted", `Too many attempts. Wait ${waitSec}s.`);
  }

  if (!secData.pinHash) {
    throw new HttpsError(
      "failed-precondition",
      "Admin PIN not initialized. Run setup or initialize PIN first."
    );
  }

  const valid = verifyPinHash(pin, secData.pinHash);
  if (!valid) {
    const attempts = (secData.failedAttempts || 0) + 1;
    const update = {
      failedAttempts: attempts >= MAX_ATTEMPTS ? 0 : attempts,
      lockedUntil: attempts >= MAX_ATTEMPTS ? now + LOCKOUT_MS : 0,
      lastFailedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await secRef.set(update, { merge: true });
    if (attempts >= MAX_ATTEMPTS) {
      throw new HttpsError("resource-exhausted", "Too many wrong PINs. Locked for 60 seconds.");
    }
    throw new HttpsError("permission-denied", "Invalid PIN.");
  }

  // Success: reset failed attempts and ensure admin custom claim is set
  await secRef.set(
    {
      failedAttempts: 0,
      lockedUntil: 0,
      lastLoginAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  if (!auth.token.admin && auth.token.email?.toLowerCase() === OWNER_EMAIL) {
    await admin.auth().setCustomUserClaims(auth.uid, { admin: true });
  }

  return { verified: true, serverTime: now };
});

/**
 * One-time PIN initialization if adminConfig/security.pinHash does not exist yet.
 */
exports.initAdminPin = onCall({ cors: true }, async (request) => {
  assertAdminAuth(request);
  const pin = String(request.data?.pin || "").trim();
  if (!/^\d{4,12}$/.test(pin)) {
    throw new HttpsError("invalid-argument", "PIN must be 4 to 12 digits.");
  }

  const secRef = db.doc("adminConfig/security");
  const secSnap = await secRef.get();
  if (secSnap.exists && secSnap.data().pinHash) {
    throw new HttpsError("already-exists", "Admin PIN is already configured.");
  }

  await secRef.set(
    {
      pinHash: hashPin(pin),
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { initialized: true };
});

/**
 * Updates the admin PIN after verifying the current PIN.
 */
exports.updateAdminPin = onCall({ cors: true }, async (request) => {
  assertAdminAuth(request);
  const currentPin = String(request.data?.currentPin || "").trim();
  const newPin = String(request.data?.newPin || "").trim();

  if (!/^\d{4,12}$/.test(newPin)) {
    throw new HttpsError("invalid-argument", "New PIN must be 4 to 12 digits.");
  }

  const secRef = db.doc("adminConfig/security");
  const secSnap = await secRef.get();
  if (!secSnap.exists || !secSnap.data().pinHash) {
    throw new HttpsError("failed-precondition", "Admin PIN not initialized.");
  }

  if (!verifyPinHash(currentPin, secSnap.data().pinHash)) {
    throw new HttpsError("permission-denied", "Current PIN is incorrect.");
  }

  await secRef.set(
    {
      pinHash: hashPin(newPin),
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { updated: true };
});
