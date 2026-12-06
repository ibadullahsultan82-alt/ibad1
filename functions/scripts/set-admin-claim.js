/**
 * One-time setup script to grant admin custom claims and initialize the admin PIN.
 * Usage:
 *   1. Download a Service Account key JSON from Firebase Console -> Project Settings -> Service Accounts
 *   2. Run: GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/set-admin-claim.js <PIN>
 */
const admin = require("firebase-admin");
const crypto = require("crypto");

const OWNER_EMAIL = "ibadullahsultan11@gmail.com";
const pinArg = process.argv[2];

if (!pinArg || !/^\d{4,12}$/.test(pinArg)) {
  console.error("Usage: node scripts/set-admin-claim.js <4-to-12-digit-PIN>");
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
});

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(pin), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const user = await admin.auth().getUserByEmail(OWNER_EMAIL);
  await admin.auth().setCustomUserClaims(user.uid, { admin: true });
  console.log(`Admin custom claim set for ${OWNER_EMAIL} (uid: ${user.uid})`);

  await admin.firestore().doc("adminConfig/security").set(
    {
      pinHash: hashPin(pinArg),
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  console.log("Server-side admin PIN hash initialized in Firestore adminConfig/security.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});
