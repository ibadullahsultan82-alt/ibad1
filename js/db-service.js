import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch
} from "./firebase-config.js";
import { DEF, mergeState, savePublicCache } from "./state.js";

export const COL_MAP = {
  items: "portfolio",
  services: "services",
  exp: "experience",
  plans: "pricing",
  reviews: "reviews",
  faqs: "faq",
  steps: "process",
  ads: "advertisements",
  games: "games",
  customContent: "customContent"
};

let unsubs = [];

export function stopRealtimeSync() {
  for (const u of unsubs) {
    try { u(); } catch {}
  }
  unsubs = [];
}

function sortByOrder(arr) {
  return [...arr].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
}

/**
 * Starts deduplicated Firestore real-time listeners.
 * Public visitors only subscribe to published/visible queries matching firestore.rules.
 */
export function startRealtimeSync(stateRef, { isAdmin, onUpdate, onStatus }) {
  stopRealtimeSync();
  onStatus?.("syncing");

  const markConnected = (snap) => {
    const fromCache = snap?.metadata?.fromCache;
    onStatus?.(fromCache ? "cached" : "live");
  };

  const handleErr = (err) => {
    console.warn("Firestore listener error:", err?.code || err?.message);
    if (err?.code === "unavailable") onStatus?.("offline");
    else onStatus?.("error");
  };

  // 1. Settings
  unsubs.push(
    onSnapshot(doc(db, "settings", "main"), (snap) => {
      markConnected(snap);
      if (snap.exists()) {
        const d = snap.data();
        stateRef.settings = mergeState(DEF(), { settings: d }).settings;
        stateRef.rev = d.rev || Date.now();
        savePublicCache(stateRef);
        onUpdate();
      }
    }, handleErr)
  );

  // 2. Ad Settings
  unsubs.push(
    onSnapshot(doc(db, "settings", "ads"), (snap) => {
      if (snap.exists()) {
        stateRef.adSettings = { ...DEF().adSettings, ...snap.data() };
        savePublicCache(stateRef);
        onUpdate();
      }
    }, handleErr)
  );

  // 3. Sections
  unsubs.push(
    onSnapshot(doc(db, "sections", "config"), (snap) => {
      if (snap.exists() && Array.isArray(snap.data().list)) {
        stateRef.sections = mergeState(DEF(), { sections: snap.data().list }).sections;
        savePublicCache(stateRef);
        onUpdate();
      }
    }, handleErr)
  );

  // 4. Legal pages
  unsubs.push(
    onSnapshot(doc(db, "sitePages", "legal"), (snap) => {
      if (snap.exists()) {
        stateRef.legal = { ...DEF().legal, ...snap.data() };
        savePublicCache(stateRef);
        onUpdate();
      }
    }, handleErr)
  );

  // 5. Collections
  const colQueries = [
    {
      key: "items",
      col: "portfolio",
      pubQ: () => query(collection(db, "portfolio"), where("status", "==", "published"), where("visible", "==", true))
    },
    {
      key: "services",
      col: "services",
      pubQ: () => query(collection(db, "services"), where("visible", "==", true))
    },
    {
      key: "exp",
      col: "experience",
      pubQ: () => query(collection(db, "experience"), where("visible", "==", true))
    },
    {
      key: "plans",
      col: "pricing",
      pubQ: () => query(collection(db, "pricing"), where("visible", "==", true))
    },
    {
      key: "reviews",
      col: "reviews",
      pubQ: () => query(collection(db, "reviews"), where("visible", "==", true))
    },
    {
      key: "faqs",
      col: "faq",
      pubQ: () => query(collection(db, "faq"), where("visible", "==", true))
    },
    {
      key: "steps",
      col: "process",
      pubQ: () => collection(db, "process")
    },
    {
      key: "ads",
      col: "advertisements",
      pubQ: () => query(collection(db, "advertisements"), where("active", "==", true))
    },
    {
      key: "games",
      col: "games",
      pubQ: () => query(collection(db, "games"), where("enabled", "==", true), where("published", "==", true))
    },
    {
      key: "customContent",
      col: "customContent",
      pubQ: () => query(collection(db, "customContent"), where("status", "==", "published"), where("visible", "==", true))
    }
  ];

  for (const cfg of colQueries) {
    const qRef = isAdmin ? collection(db, cfg.col) : cfg.pubQ();
    unsubs.push(
      onSnapshot(qRef, (snap) => {
        markConnected(snap);
        if (!snap.empty || isAdmin) {
          const rows = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
          stateRef[cfg.key] = sortByOrder(rows);
          savePublicCache(stateRef);
          onUpdate();
        }
      }, handleErr)
    );
  }

  // 6. Admin-only analytics & activity logs
  if (isAdmin) {
    unsubs.push(
      onSnapshot(doc(db, "analytics", "summary"), (snap) => {
        if (snap.exists()) {
          stateRef.lastPublishedAt = snap.data().lastPublishedAt || null;
          onUpdate();
        }
      }, handleErr)
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "analytics", "logs", "entries"), orderBy("createdAt", "desc"), limit(15)),
        (snap) => {
          stateRef.logs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          onUpdate();
        },
        handleErr
      )
    );
  }
}

export async function logActivity(action, detail = "") {
  try {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, "analytics", "logs", "entries", id), {
      action,
      detail,
      createdAt: serverTimestamp(),
      ts: Date.now()
    });
  } catch {
    // Non-blocking
  }
}

export async function saveSettingsToDb(settings) {
  await setDoc(doc(db, "settings", "main"), {
    ...settings,
    rev: Date.now(),
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export async function saveAdSettingsToDb(adSettings) {
  await setDoc(doc(db, "settings", "ads"), {
    ...adSettings,
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export async function saveSectionsToDb(sections) {
  await setDoc(doc(db, "sections", "config"), {
    list: sections,
    updatedAt: serverTimestamp()
  });
}

export async function saveLegalToDb(legal) {
  await setDoc(doc(db, "sitePages", "legal"), {
    ...legal,
    updatedAt: serverTimestamp()
  });
}

export async function saveItemToDb(colKey, item) {
  const fsCol = COL_MAP[colKey];
  if (!fsCol) throw new Error(`Unknown collection: ${colKey}`);
  const payload = {
    ...item,
    updatedAt: serverTimestamp(),
    createdAt: item.createdAt || serverTimestamp()
  };
  await setDoc(doc(db, fsCol, item.id), payload, { merge: true });
}

export async function deleteItemFromDb(colKey, id) {
  const fsCol = COL_MAP[colKey];
  if (!fsCol) throw new Error(`Unknown collection: ${colKey}`);
  await deleteDoc(doc(db, fsCol, id));
}

export async function saveOrderBatchToDb(colKey, list) {
  const fsCol = COL_MAP[colKey];
  if (!fsCol) return;
  const batch = writeBatch(db);
  list.forEach((item, idx) => {
    item.order = idx;
    batch.set(doc(db, fsCol, item.id), { order: idx, updatedAt: serverTimestamp() }, { merge: true });
  });
  await batch.commit();
}

export async function publishAllToDb(state) {
  await saveSettingsToDb(state.settings);
  await saveAdSettingsToDb(state.adSettings);
  await saveSectionsToDb(state.sections);
  await saveLegalToDb(state.legal);

  const nowIso = new Date().toISOString();
  await setDoc(doc(db, "analytics", "summary"), {
    lastPublishedAt: nowIso,
    updatedAt: serverTimestamp()
  }, { merge: true });

  await logActivity("Published Live", "Synced all settings, sections, and content");
  return nowIso;
}

export async function ensureInitialFirestoreSeed(state) {
  const snap = await getDoc(doc(db, "settings", "main"));
  if (snap.exists()) return false;

  await saveSettingsToDb(state.settings);
  await saveAdSettingsToDb(state.adSettings);
  await saveSectionsToDb(state.sections);
  await saveLegalToDb(state.legal);

  for (const [colKey, fsCol] of Object.entries(COL_MAP)) {
    const list = state[colKey] || [];
    if (!list.length) continue;
    const batch = writeBatch(db);
    list.forEach((item, idx) => {
      batch.set(doc(db, fsCol, item.id), {
        ...item,
        order: idx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    });
    await batch.commit();
  }

  await setDoc(doc(db, "analytics", "summary"), {
    lastPublishedAt: new Date().toISOString(),
    updatedAt: serverTimestamp()
  });
  await logActivity("Initialized Database", "Seeded default IBADACREAT content to Firestore");
  return true;
}

export function buildBackupPayload(state) {
  return {
    _meta: {
      app: "IBADACREAT",
      version: "2.0.0",
      exportedAt: new Date().toISOString(),
      projectId: "newibadedi"
    },
    settings: state.settings,
    adSettings: state.adSettings,
    sections: state.sections,
    items: state.items,
    services: state.services,
    exp: state.exp,
    plans: state.plans,
    reviews: state.reviews,
    faqs: state.faqs,
    steps: state.steps,
    ads: state.ads,
    games: state.games,
    customContent: state.customContent,
    legal: state.legal
  };
}

export async function restoreBackupToDb(parsed) {
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
    throw new Error("Invalid backup JSON: missing required portfolio items array.");
  }
  const merged = mergeState(DEF(), parsed);

  // Clear existing docs in each collection and write restored ones
  for (const [colKey, fsCol] of Object.entries(COL_MAP)) {
    const existing = await getDocs(collection(db, fsCol));
    const batch = writeBatch(db);
    existing.docs.forEach((d) => batch.delete(d.ref));
    (merged[colKey] || []).forEach((item, idx) => {
      batch.set(doc(db, fsCol, item.id), {
        ...item,
        order: idx,
        updatedAt: serverTimestamp(),
        createdAt: item.createdAt || serverTimestamp()
      });
    });
    await batch.commit();
  }

  await saveSettingsToDb(merged.settings);
  await saveAdSettingsToDb(merged.adSettings);
  await saveSectionsToDb(merged.sections);
  await saveLegalToDb(merged.legal);
  await logActivity("Restored Backup", `Imported ${merged.items.length} portfolio items`);
  return merged;
}
