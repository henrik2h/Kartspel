// Databaslager: Firebase vid spel med andra, lokal databas vid ensamspel och vid lokal test med ?mock=1.
import { firebaseConfig } from './firebase-config.js';

const lokal = ['localhost', '127.0.0.1'].includes(location.hostname);
export const mock = lokal && new URLSearchParams(location.search).has('mock');

export async function anslut() {
  return mock ? mockDb() : firebaseDb();
}

async function firebaseDb() {
  const bas = 'https://www.gstatic.com/firebasejs/10.12.2';
  const [{ initializeApp }, auth, db] = await Promise.all([
    import(`${bas}/firebase-app.js`), import(`${bas}/firebase-auth.js`), import(`${bas}/firebase-database.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  const a = auth.getAuth(app);
  await a.authStateReady();
  if (!a.currentUser) await auth.signInAnonymously(a);
  const d = db.getDatabase(app);
  let offset = 0;
  db.onValue(db.ref(d, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  const r = p => db.ref(d, p);
  return {
    uid: a.currentUser.uid,
    nu: () => Date.now() + offset,
    tid: () => db.serverTimestamp(),
    hamta: async p => (await db.get(r(p))).val(),
    satt: (p, v) => db.set(r(p), v),
    uppdatera: (p, v) => db.update(r(p), v),
    // Skriver endast om platsen är ledig (reglerna nekar annars).
    ta: async (p, v) => { try { await db.set(r(p), v); return true; } catch { return false; } },
    lyssna: (p, cb, fel) => db.onValue(r(p), s => cb(s.val()), fel)
  };
}

function mockDb() {
  let uid = sessionStorage.getItem('mock-uid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('mock-uid', uid); }
  return lokalDb(localStorage, uid);
}

// Ensamspel: allt stannar i minnet, ingen uppkoppling mot databasen behövs
export function soloDb() {
  let data = null;
  return lokalDb({ getItem: () => data, setItem: (_, v) => { data = v; } }, 'jag');
}

function lokalDb(lager, uid) {
  const NYCKEL = 'kartspel-mock';
  const lyssnare = new Set();
  const las = () => JSON.parse(lager.getItem(NYCKEL) || '{}');
  const hamta = p => p.split('/').reduce((o, k) => o?.[k], las()) ?? null;
  const meddela = () => setTimeout(() => lyssnare.forEach(f => f()), 0);
  const skriv = andringar => {
    const rot = las();
    for (const [p, v] of andringar) {
      const delar = p.split('/'), sista = delar.pop();
      const o = delar.reduce((o, k) => (o[k] ??= {}), rot);
      if (v === null) delete o[sista]; else o[sista] = v;
    }
    lager.setItem(NYCKEL, JSON.stringify(rot));
    meddela();
  };
  addEventListener('storage', meddela);
  return {
    uid, nu: () => Date.now(), tid: () => Date.now(),
    hamta: async p => hamta(p),
    satt: async (p, v) => skriv([[p, v]]),
    uppdatera: async (p, v) => skriv(Object.entries(v).map(([k, x]) => [`${p}/${k}`, x])),
    ta: async (p, v) => { if (hamta(p) !== null) return false; skriv([[p, v]]); return true; },
    lyssna: (p, cb) => {
      let forra;
      const f = () => { const v = hamta(p), s = JSON.stringify(v); if (s !== forra) { forra = s; cb(v); } };
      lyssnare.add(f); f();
      return () => lyssnare.delete(f);
    }
  };
}
