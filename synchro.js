// La copie locale, la connexion et les échanges avec Supabase. On peut tout lire et noter sans réseau.
import { URL_BASE, CLE } from './config.js'
import { fusion, complete } from './calculs.js'

const PAGE = 500
const lire = (cle, sinon) => { try { return JSON.parse(localStorage.getItem('seance.' + cle)) ?? sinon } catch { return sinon } }
/** Faux si le navigateur a refusé, par exemple faute de place. */
const garder = (cle, v) => {
  try { v == null ? localStorage.removeItem('seance.' + cle) : localStorage.setItem('seance.' + cle, JSON.stringify(v)); return true } catch { return false }
}

export const configure = URL_BASE != '' && CLE != ''
export let lignes = lire('lignes', {})
export let enCours = lire('enCours', null)
/** { acces, relance, fin, id }. Lu à chaque fois : un autre onglet a pu le renouveler. */
const session = () => lire('session', null)

/** ok, attente (pas encore envoyé), reseau, reconnexion, refus */
export const etat = { mot: 'attente', le: lire('synchroLe', null) }

/** Un compte a déjà été utilisé ici : ses données restent visibles même si la connexion a expiré. */
export const connu = () => lire('compte', null) != null

export function garderEnCours(c) { enCours = c; return garder('enCours', c) }

/** Ajoute ou remplace une ligne ici. Elle partira à la prochaine synchronisation. */
export function noter(type, contenu) {
  // Un autre onglet a pu écrire depuis.
  const ici = lire('lignes', lignes)
  lignes = { ...ici, [type]: { ...ici[type], [contenu.id]: contenu } }
  etat.mot = 'attente'
  return garder('lignes', lignes)
}

class Refus extends Error { constructor(code) { super('Refus ' + code); this.code = code } }

async function appeler(chemin, options = {}, acces) {
  const r = await fetch(URL_BASE + chemin, {
    ...options, signal: AbortSignal.timeout(20000), cache: 'no-store',
    headers: { apikey: CLE, 'Content-Type': 'application/json', ...(acces ? { Authorization: 'Bearer ' + acces } : {}), ...options.headers }
  })
  if (!r.ok) throw new Refus(r.status)
  return r
}

function ouvrir(j) { garder('session', { acces: j.access_token, relance: j.refresh_token, fin: Date.now() + j.expires_in * 1000, id: j.user.id }) }

/** Nil si tout va bien, sinon ce qu'il faut dire. */
export async function connecter(email, motDePasse) {
  let j
  try {
    j = await (await appeler('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: motDePasse }) })).json()
  } catch (e) {
    if (!(e instanceof Refus)) return 'Pas de réseau, ou le serveur est en pause. Réessaie dans un moment.'
    return e.code == 429 ? 'Trop d’essais. Attends quelques minutes.' : e.code >= 500 ? 'Le serveur ne répond pas. Réessaie dans un moment.' : 'Adresse mail ou mot de passe incorrect.'
  }
  // Un autre compte ne doit ni voir ni recevoir les données de celui d'avant.
  if (connu() && lire('compte') != j.user.id) effacer()
  garder('compte', j.user.id)
  ouvrir(j)
  return null
}

function effacer() {
  for (const cle of ['lignes', 'enCours', 'session', 'compte', 'synchroLe']) garder(cle, null)
  lignes = {}; enCours = null; etat.mot = 'attente'; etat.le = null
}

/** Rien n'est gardé sur cet appareil. */
export async function deconnecter() {
  const s = session()
  effacer()
  if (s) await appeler('/auth/v1/logout?scope=local', { method: 'POST' }, s.acces).catch(() => {})
}

/** Un seul onglet à la fois : une clé de renouvellement ne sert qu'une fois. */
const seul = faire => navigator.locks ? navigator.locks.request('seance', faire) : faire()

async function jeton(force) {
  const s = session()
  if (!s) throw new Refus(401)
  if (!force && s.fin - Date.now() > 60e3) return s.acces
  try {
    const j = await (await appeler('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.relance }) })).json()
    if (!session()) throw new Refus(401)   // déconnecté entre-temps
    ouvrir(j)
  } catch (e) {
    if (e instanceof Refus && e.code >= 400 && e.code < 500 && e.code != 429) { garder('session', null); throw new Refus(401) }
    throw e
  }
  return session().acces
}

let marche = null
/** Reçoit, réunit, puis envoie ce que le serveur n'a pas. Vrai si l'affichage doit changer. */
export function synchroniser() {
  return marche ??= seul(tout).finally(() => { marche = null })
}

async function tout() {
  if (!configure) return false
  const avant = lignes, motAvant = etat.mot
  try {
    let acces = await jeton(false), distantes
    try { distantes = await recevoir(acces) } catch (e) {
      if (!(e instanceof Refus) || e.code != 401) throw e
      acces = await jeton(true); distantes = await recevoir(acces)
    }
    if (!session()) throw new Refus(401)   // déconnecté entre-temps : rien ne doit revenir ici
    // Une séance a pu être finie pendant la réception, ici ou dans un autre onglet : on repart de ce qui est gardé.
    const locales = lire('lignes', {}), neuves = {}, connues = new Set(), envoi = []
    for (const type in locales) neuves[type] = { ...locales[type] }
    for (const { type, id, contenu } of distantes) {
      connues.add(type + ' ' + id)
      const ici = locales[type]?.[id]
      // Les programmes et les bilans ne viennent que de l'app.
      if (type == 'reference' || !ici) { (neuves[type] ??= {})[id] = contenu; continue }
      const f = neuves[type][id] = fusion(type, contenu, ici)
      if (complete(f, contenu)) envoi.push({ type, id, contenu: f })
    }
    for (const type in locales) for (const id in locales[type]) {
      if (type != 'reference' && !connues.has(type + ' ' + id)) envoi.push({ type, id, contenu: locales[type][id] })
    }
    if (JSON.stringify(neuves) != JSON.stringify(locales)) { lignes = neuves; garder('lignes', neuves) } else if (JSON.stringify(locales) != JSON.stringify(lignes)) lignes = locales
    for (let i = 0; i < envoi.length; i += 50) {
      await appeler('/rest/v1/lignes?on_conflict=proprietaire,type,id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(envoi.slice(i, i + 50))
      }, acces)
    }
    etat.mot = 'ok'; etat.le = Date.now(); garder('synchroLe', etat.le)
  } catch (e) {
    etat.mot = !(e instanceof Refus) || e.code >= 500 || e.code == 429 ? 'reseau' : e.code == 401 ? 'reconnexion' : 'refus'
  }
  return lignes != avant || etat.mot != motAvant
}

async function recevoir(acces) {
  const toutes = []
  for (let debut = 0; ; debut += PAGE) {
    const page = await (await appeler(`/rest/v1/lignes?select=type,id,contenu&order=type,id&limit=${PAGE}&offset=${debut}`, {}, acces)).json()
    toutes.push(...page)
    if (page.length < PAGE) return toutes
  }
}
