// ===================== PROFILES.JS – Firebase Realtime Database alapú profil-kezelő =====================

// ===== KONSTANSOK =====

const RANKS = [
  { name: "Kezdő",    icon: "🌱", minXP: 0    },
  { name: "Tanuló",   icon: "📖", minXP: 100  },
  { name: "Kíváncsi", icon: "🔍", minXP: 250  },
  { name: "Okos",     icon: "💡", minXP: 500  },
  { name: "Tudós",    icon: "🔬", minXP: 900  },
  { name: "Zseni",    icon: "🧠", minXP: 1500 },
  { name: "Mester",   icon: "🏆", minXP: 2500 },
  { name: "Legenda",  icon: "⭐", minXP: 4000 },
];

const AVATARS = [
  "🦊","🐯","🦁","🐻","🐼","🐨","🦄","🐲",
  "🦅","🦋","🐬","🦈","🐙","🦉","🐺","🦝",
  "🐸","🐵","🌟","⚡","🔥","💎","🎯","🚀"
];

const CAT_META = {
  science: { label: "Tudomány",     icon: "🔬" },
  history: { label: "Történelem",   icon: "📜" },
  nature:  { label: "Természet",    icon: "🌿" },
  fun:     { label: "Érdekességek", icon: "😄" },
};

const XP_PER_CORRECT = { easy: 5, medium: 10, hard: 20, all: 8 };
const XP_BONUS_PERFECT = 30;

// ===== FIREBASE KONFIGURÁCIÓ =====

const firebaseConfig = {
  apiKey:            "AIzaSyCGsphXJcwzzRk6B5b3-P5daZNI_MY0j8s",
  authDomain:        "igazvagyhamis-4ae2a.firebaseapp.com",
  databaseURL:       "https://igazvagyhamis-4ae2a-default-rtdb.europe-west1.firebasedatabase.app",
  projectId:         "igazvagyhamis-4ae2a",
  storageBucket:     "igazvagyhamis-4ae2a.firebasestorage.app",
  messagingSenderId: "869972591725",
  appId:             "1:869972591725:web:4cad94e12d720a3171ab64",
  measurementId:     "G-WKBCTF6KVX"
};

// Firebase inicializálás (compat SDK)
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.database();

// ===== IN-MEMORY CACHE =====
// - Profilok: Firebase-ben tárolva (minden eszközön közös)
// - activeId:  localStorage-ban tárolva (eszközönként külön)

let _profiles  = {};   // Firebase-ből töltve
let _activeId  = null; // localStorage-ból töltve

/**
 * Betölti a profilokat Firebase-ből, az activeId-t localStorage-ból.
 * Az oldal indulásakor egyszer kell meghívni, await-tel.
 */
async function initStore() {
  // activeId – eszközönként helyi
  _activeId = localStorage.getItem('hvi_activeId') || null;

  // Profilok – Firebase-ből (közös, minden eszközön)
  try {
    const snap = await db.ref('profiles').once('value');
    const val  = snap.val();
    _profiles  = val || {};
  } catch (e) {
    console.warn('Firebase betöltési hiba, üres profil listával indulunk:', e);
    _profiles = {};
  }

  // Ha az activeId már nem létezik a Firebase-ben, töröljük
  if (_activeId && !_profiles[_activeId]) {
    _activeId = null;
    localStorage.removeItem('hvi_activeId');
  }
}

/** Szinkron cache olvasás – visszaadja a store-szerű objektumot (kompatibilitás) */
function loadStore() {
  return { activeId: _activeId, profiles: _profiles };
}

/** Egyetlen profil mentése Firebase-be */
async function _saveProfile(p) {
  _profiles[p.id] = p;
  try {
    await db.ref('profiles/' + p.id).set(p);
  } catch (e) {
    console.error('Firebase profil mentési hiba:', e);
  }
}

/** activeId mentése localStorage-ba */
function _saveActiveId(id) {
  _activeId = id;
  if (id) localStorage.setItem('hvi_activeId', id);
  else    localStorage.removeItem('hvi_activeId');
}

// ===== PROFIL MŰVELETEK =====

function getActiveProfile() {
  if (!_activeId || !_profiles[_activeId]) return null;
  return ensureProfileDefaults(_profiles[_activeId]);
}

async function setActiveProfile(id) {
  _saveActiveId(id);
  // Nincs Firebase írás – az activeId csak helyi
}

async function saveActiveProfile(p) {
  await _saveProfile(p);
}

function getAllProfiles() {
  return Object.values(_profiles).map(ensureProfileDefaults);
}

// ===== PIN HASH =====

async function hashPin(pin) {
  const msgBuffer = new TextEncoder().encode('hvi_salt_2024_' + pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray  = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function createProfile(name, avatar, pinRaw) {
  const id      = 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  const pinHash = pinRaw ? await hashPin(pinRaw) : null;
  const p       = ensureProfileDefaults({
    id, name, avatar,
    pinHash,
    createdAt: new Date().toLocaleDateString('hu-HU'),
  });
  await _saveProfile(p);
  _saveActiveId(id);
  return p;
}

async function deleteProfile(id) {
  delete _profiles[id];
  try {
    await db.ref('profiles/' + id).remove();
  } catch (e) {
    console.error('Firebase profil törlési hiba:', e);
  }
  if (_activeId === id) {
    const remaining = Object.keys(_profiles);
    _saveActiveId(remaining.length > 0 ? remaining[0] : null);
  }
}

function ensureProfileDefaults(p) {
  const def = {
    totalXP: 0, gamesPlayed: 0, totalCorrect: 0, totalAnswered: 0, bestStreak: 0,
    catStats: {
      science: { correct: 0, answered: 0 },
      history: { correct: 0, answered: 0 },
      nature:  { correct: 0, answered: 0 },
      fun:     { correct: 0, answered: 0 }
    },
    history: []
  };
  const merged = Object.assign({}, def, p);
  for (const k of ['science', 'history', 'nature', 'fun']) {
    if (!merged.catStats[k]) merged.catStats[k] = { correct: 0, answered: 0 };
  }
  if (!Array.isArray(merged.history)) merged.history = [];
  return merged;
}

// ===== RANG SEGÉDFÜGGVÉNYEK =====

function getRank(xp) {
  let r = RANKS[0];
  for (const rank of RANKS) { if (xp >= rank.minXP) r = rank; }
  return r;
}

function getNextRank(xp) {
  for (const rank of RANKS) { if (xp < rank.minXP) return rank; }
  return null;
}
