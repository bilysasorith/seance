// Les écrans. Tout ce qui vient des données passe par `e()` avant d'entrer dans la page.
import * as S from './synchro.js'
import { Donnees, enMs, cleReglage, charges, libelle, lireNombre, repos, enregistrer } from './calculs.js'
import { CORPS, FACE, DOS, CIEL } from './dessins.js'

const $ = id => document.getElementById(id), racine = $('r'), N = '\u00A0'
const e = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const MOIS = 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ')
const COURTS = 'janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.'.split(' ')
const f = v => String(+(+v).toFixed(2)).replace('.', ',')
const pl = (n, un, des) => `${n} ${n > 1 ? des ?? un + 's' : un}`
const jour = (t, noms = MOIS) => {
  const d = new Date(t), an = d.getFullYear() == new Date().getFullYear() ? '' : ' ' + d.getFullYear()
  return (d.getDate() == 1 ? '1er' : d.getDate()) + ' ' + noms[d.getMonth()] + an
}
const serie = (s, livres) => s.kg ? `${f(s.kg)}${livres ? N + 'lb' : ''}${N}×${N}${s.reps}` : `${s.reps}${N}${s.reps > 1 ? 'reps' : 'rep'}`
const plat = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const grand = matchMedia('(min-width: 861px)')
const PAGES = [['progression', 'Progression'], ['exercices', 'Exercices'], ['seances', 'Séances'], ['poids', 'Poids']]

let d = new Donnees(S.lignes)
/** Ce que l'on regarde. Perdu à la fermeture, sauf la séance en cours. */
const v = { page: 'progression', cycle: 0, muscle: '', exercice: '', version: 0, seance: null, cherche: '', detail: false, periode: 92, pesees: false, ouvert: 0, fin: 0, connexion: false, dit: '' }
let courbeLue = null

// MARK: Dessins

function corps(zones, groupes, nom) {
  const cles = { arriere: 'arriereEpaules', avantbras: 'avantBras' }
  const moitie = `<path class="pc" d="${CORPS}"/>` + Object.entries(zones).map(([zone, traces]) => {
    const muscle = cles[zone] ?? zone, g = groupes.find(g => g.muscle == muscle)
    return traces.map(t => `<path class="z ${g && 'mpb'.includes(g.etat) ? 's-' + g.etat : ''} ${muscle == v.muscle ? 'vu' : ''}" d="${t}"/>`).join('')
  }).join('')
  return `<svg class="${v.muscle ? 'foc' : ''}" viewBox="-82 0 164 397" role="img" aria-label="${nom}"><g>${moitie}</g><g transform="scale(-1,1)">${moitie}</g></svg>`
}

/** `points` : { t, y, titre, detail }. `nuage` : des points sans ligne. */
function courbe(points, { L, H, nom, record, nuage = [], repere, pause }) {
  const g = 42, dr = L - 12, h = 12, b = H - 32, ys = [...points, ...nuage].map(p => p.y), ts = [...points, ...nuage].map(p => p.t)
  const min = Math.min(...ys), max = Math.max(...ys), pas = [1, 2, 5, 10, 20, 25, 50, 100].find(p => (max - min) / p <= 5) ?? 200
  let bas = Math.floor(min / pas) * pas, haut = Math.ceil(max / pas) * pas
  if (bas == haut) { bas = Math.max(0, bas - pas); haut += pas }
  const t0 = Math.min(...ts), t1 = Math.max(...ts)
  const X = t => t1 == t0 ? (g + dr) / 2 : g + 10 + (t - t0) / (t1 - t0) * (dr - g - 20), Y = y => b - (y - bas) / (haut - bas) * (b - h)
  let s = ''
  for (let y = bas; y <= haut; y += pas) s += `<line x1="${g}" x2="${dr}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--ln)"/><text x="${g - 8}" y="${Y(y) + 4}" text-anchor="end">${f(y)}</text>`
  let dernier = -99
  for (let m = new Date(new Date(t0).getFullYear(), new Date(t0).getMonth() + 1, 1); +m <= t1; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const x = X(+m)
    if (x - dernier > 58 && x < dr - 14) { s += `<text x="${x}" y="${H - 8}" text-anchor="middle">${COURTS[m.getMonth()]}</text>`; dernier = x }
  }
  if (repere > t0 && repere < t1) s += `<line x1="${X(repere)}" x2="${X(repere)}" y1="${h}" y2="${b}" stroke="var(--fg)" stroke-width="1.5" stroke-dasharray="3 4"/>`
  s += nuage.map(p => `<circle cx="${X(p.t)}" cy="${Y(p.y)}" r="${nuage.length > 60 ? 2 : 3}" fill="var(--so)" opacity=".6"/>`).join('')
  const C = points.map(p => [X(p.t), Y(p.y)])
  for (let i = 1; i < C.length; i++) s += `<line x1="${C[i - 1][0]}" y1="${C[i - 1][1]}" x2="${C[i][0]}" y2="${C[i][1]}" stroke="var(--li)" stroke-width="2.5" stroke-linecap="round" ${points[i].t - points[i - 1].t > pause * 864e5 ? 'stroke-dasharray="1 6"' : ''}/>`
  if (!nuage.length) s += C.map((c, i) => `<circle cx="${c[0]}" cy="${c[1]}" r="${i == record ? 6 : 4}" fill="var(${i == record ? '--ok' : '--li'})" stroke="var(--ca)" stroke-width="2"/>`).join('')
  s += `<line id="cx" y1="${h}" y2="${b}" stroke="var(--so)"/><circle id="cp" r="7" fill="var(--li)" stroke="var(--ca)" stroke-width="2"/>`
  courbeLue = { C, points, L }
  return `<div class="gr"><div class="lu" id="lu"></div><svg id="sv" viewBox="0 0 ${L} ${H}" role="img" aria-label="${e(nom)}. Chaque valeur est dans la liste.">${s}</svg></div>`
}

function lireCourbe(i) {
  const p = courbeLue.points[i], [x, y] = courbeLue.C[i]
  $('lu').innerHTML = `<b>${e(p.titre)}</b><small class="so">${e(p.detail)}</small>`
  for (const [id, a, val] of [['cx', 'x1', x], ['cx', 'x2', x], ['cp', 'cx', x], ['cp', 'cy', y]]) $(id).setAttribute(a, val)
}

// MARK: Suivi

const vide = (titre, texte) => ({ h: titre, p: '', c: `<p class="vide">${texte}</p>` })

function progression() {
  const cycles = d.bilans?.cycles ?? [], c = cycles[Math.min(v.cycle, cycles.length - 1)]
  if (!c) return vide('Ta progression', d.seances.length ? 'Le premier bilan arrive quand un cycle est commencé.' : 'Tes séances arrivent dès que l’app de ton iPhone est connectée au même compte.')
  const n = etat => c.groupes.filter(g => g.muscle && g.etat == etat).length, m = n('m'), b = n('b')
  const compte = [m && pl(m, 'muscle monte', 'muscles montent'), b && (m ? pl(b, 'baisse', 'baissent') : pl(b, 'muscle baisse', 'muscles baissent'))].filter(Boolean).join(', ')
  const attente = d.seances.length > d.bilans.nombre
  return {
    h: compte || 'Rien n’a bougé', p: `${c.titre}. ${c.periode}`,
    c: `${attente ? '<p class="av">Ta dernière séance entrera dans ce bilan à la prochaine ouverture de l’app.</p>' : ''}<div class="d2 tj"><div class="gauche col">
      ${cycles.length > 1 ? `<div class="ch"><select id="cy" aria-label="Cycle affiché">${cycles.map((x, i) => `<option value="${i}" ${x == c ? 'selected' : ''}>${jour(enMs(x.debut), COURTS)} au ${jour(enMs(x.fin), COURTS)}${i ? '' : ', le dernier'}</option>`).join('')}</select></div>` : ''}
      <div class="co">${corps(FACE, c.groupes, 'De face')}${corps(DOS, c.groupes, 'De dos')}</div>
      <div class="lg"><span><i style="background:var(--ok)"></i>Monte</span><span><i style="background:var(--so)"></i>Pareil</span><span><i style="background:var(--ba)"></i>Baisse</span></div></div>
      <div class="droite"><div class="k">${c.groupes.map(g => groupe(g)).join('')}</div>${c.pasFaits.length ? `<p class="un" style="padding:14px 4px">Pas faits cette fois : ${e(c.pasFaits.join(', '))}.</p>` : ''}</div></div>`
  }
}

const couleur = etat => etat == 'm' ? 'm' : etat == 'b' ? 'b' : 'e'
function groupe(g) {
  const cle = g.muscle ?? 'autres', ouvert = cle == v.muscle
  return `<button class="l" data-muscle="${e(cle)}" aria-expanded="${ouvert}"><span><b>${e(g.nom)}</b><small>${e(g.resume)}</small></span><em class="et ${couleur(g.etat)}">${e(g.mot)}</em></button>` +
    (ouvert ? `<div class="sous">${g.exercices.map(x => `<button class="l c-${e(x.etat)}" data-exercice="${e(x.nom)}" data-reglage="${e(cleReglage(x.reglage))}"><span><b>${e(x.nom)}</b><small class="${x.note.startsWith('▲') ? 'm' : ''}">${e([x.detail, x.note || x.mot].filter(Boolean).join('. '))}</small></span><em><b>${e(x.serie)}</b>${x.avant ? `<small>avant ${e(x.avant)}</small>` : ''}${x.dateAvant != null ? `<small>le ${jour(enMs(x.dateAvant), COURTS)}</small>` : ''}</em></button>`).join('')}</div>` : '')
}

function liste() {
  const groupes = {}
  for (const x of Object.values(d.exercices)) if (plat(x.nom).includes(plat(v.cherche))) (groupes[d.fiches[x.nom]?.groupe ?? 'Autres'] ??= []).push(x)
  return Object.keys(groupes).sort((a, b) => a.localeCompare(b, 'fr')).map(g => `<div class="gm">${e(g)}</div><div class="k">${groupes[g]
    .sort((a, b) => b.versions[0].points.at(-1).t - a.versions[0].points.at(-1).t).map(x => {
      const w = x.versions[0], p = w.points.at(-1)
      return `<button class="l" data-exercice="${e(x.nom)}" ${x.nom == v.exercice ? 'aria-current="true"' : ''}><span><b>${e(x.nom)}</b><small>${jour(p.t)}</small></span><em><b>${serie(p.meilleure, w.livres)}</b></em></button>`
    }).join('')}</div>`).join('') || '<p class="un">Aucun exercice à ce nom.</p>'
}

function exercices() {
  const tous = Object.values(d.exercices)
  if (!tous.length) return vide('Tes exercices', 'Aucune séance pour l’instant.')
  const nombre = x => x.versions.reduce((n, w) => n + w.points.length, 0)
  const x = d.exercices[v.exercice] ?? tous.reduce((a, b) => nombre(b) > nombre(a) ? b : a)
  v.exercice = x.nom
  const w = x.versions[v.version] ?? x.versions[0], P = w.points, R = P[w.record], depuis = P.length - 1 - w.record, nom = libelle(w.reglage)
  const t = grand.matches
  return {
    h: 'Tes exercices', p: 'La charge la plus lourde de chaque séance, réglage par réglage.',
    c: `<div class="d2 ${v.detail ? 'ouv' : ''}"><div class="gauche"><input type="search" id="q" placeholder="Chercher un exercice" aria-label="Chercher un exercice" value="${e(v.cherche)}"><div id="li">${liste()}</div></div>
      <div class="droite col"><button class="ret" data-retour>‹ Tous les exercices</button><div class="k p"><h2>${e(x.nom)}</h2>
      ${x.versions.length > 1 ? `<div class="ch" style="margin:12px 0 4px">${x.versions.map((y, i) => `<button data-version="${i}" aria-pressed="${y == w}">${e(libelle(y.reglage)) || 'Sans réglage'}</button>`).join('')}</div>` : nom ? `<p class="so">${e(nom)}</p>` : ''}
      <div class="rec" style="margin-top:14px"><small class="so">Record, le ${jour(R.t)}</small><div class="big">${serie(R.meilleure, w.livres)}${d.parMain(x.nom) ? ' <span style="font-size:20px;color:var(--so)">par main</span>' : ''}</div>
      <p class="${depuis || P.length < 2 ? 'so' : 'm'}" style="font-size:16px">${P.length < 2 ? 'Une seule séance pour l’instant.' : depuis ? pl(depuis, 'séance') + ' depuis, sans faire mieux.' : 'Battu à ta dernière séance.'}</p></div>
      ${P.length > 1 ? courbe(P.map(p => ({ t: p.t, y: w.sansPoids ? p.meilleure.reps : p.meilleure.kg, titre: serie(p.meilleure, w.livres), detail: `${jour(p.t)}, ${p.seance.nom}` })), { L: t ? 620 : 350, H: t ? 290 : 220, nom: x.nom, record: w.record, pause: 30 }) : ''}</div>
      <div class="k">${[...P].reverse().map(p => `<button class="l" data-seance="${e(p.seance.id)}"><span><b>${p.series.map(s => serie(s, w.livres)).join(', ')}</b><small>${jour(p.t)}, ${e(p.seance.nom)}</small></span>${p.record ? '<em class="et m">▲ Record</em>' : ''}</button>`).join('')}</div></div></div>`
  }
}

function seances() {
  if (!d.seances.length) return vide('Tes séances', 'Aucune séance pour l’instant.')
  const mois = {}, s = d.seances.find(s => s.id == v.seance) ?? d.seances.at(-1)
  for (const x of d.seances) { const j = new Date(enMs(x.debut)); (mois[`${MOIS[j.getMonth()].replace(/^./, c => c.toUpperCase())} ${j.getFullYear()}`] ??= []).push(x) }
  const min = Math.round(s.dureeSecondes / 60), total = Math.round(d.total(s))
  return {
    h: pl(d.seances.length, 'séance'), p: `Depuis le ${jour(enMs(d.seances[0].debut))}.`,
    c: `<div class="d2 ${v.detail ? 'ouv' : ''}"><div class="gauche">${Object.keys(mois).reverse().map(m => `<div class="gm">${m}</div><div class="k">${mois[m].reverse().map(x => `<button class="l" data-seance="${e(x.id)}" ${x == s ? 'aria-current="true"' : ''}><span><b>${e(x.nom)}</b><small>${e(x.muscles)}</small></span><em>${jour(enMs(x.debut), COURTS)}</em></button>`).join('')}</div>`).join('')}</div>
      <div class="droite col"><button class="ret" data-retour>‹ Toutes les séances</button><div class="k p"><h2>${e(s.nom)}</h2><p class="so" style="font-size:16px">${e(s.muscles)}</p>
      <p style="margin-top:10px">${total ? `<b>${total.toLocaleString('fr-FR')} kg</b> soulevés${min > 0 && min < 180 ? ` en ${min} min` : ''}, le ` : 'Le '}${jour(enMs(s.debut))}</p></div>
      <div class="k">${s.exercices.filter(x => x.series.length || x.casse).map(x => {
        const livres = d.livres(x.nom, x), sous = [libelle(x), x.message && `« ${x.message} »`, x.casse && 'Machine cassée'].filter(Boolean).join('. ')
        return `<button class="l" ${x.series.length ? `data-exercice="${e(x.nom)}" data-reglage="${e(cleReglage(x))}"` : 'disabled'}><span><b>${e(x.nom)}</b><small>${e(sous)}</small></span><em>${x.series.map(y => serie(livres ? { kg: Math.round(y.kg / 0.45359237), reps: y.reps } : y, livres)).join('<br>')}</em></button>`
      }).join('')}</div></div></div>`
  }
}

function poids() {
  if (!d.pesees.length) return vide('Ton poids', 'Aucune pesée pour l’instant. Elles se notent dans l’app.')
  const semaines = new Map()
  for (const p of d.pesees) {
    const l = new Date(enMs(p.date)); l.setHours(0, 0, 0, 0); l.setDate(l.getDate() - (l.getDay() + 6) % 7)
    semaines.has(+l) ? semaines.get(+l).push(p) : semaines.set(+l, [p])
  }
  const moyenne = (L, cle) => L.reduce((t, p) => t + p[cle], 0) / L.length
  const toutes = [...semaines].map(([lundi, L]) => ({ lundi, n: L.length, t: enMs(moyenne(L, 'date')), kg: moyenne(L, 'kg') }))
  let S4 = toutes.filter(s => s.t >= Date.now() - v.periode * 864e5)
  if (S4.length < 2) S4 = toutes.slice(-2)
  const nuage = d.pesees.map(p => ({ t: enMs(p.date), y: p.kg })).filter(p => p.t >= S4[0].lundi), der = d.pesees.at(-1), r = d.bilans?.poids, t = grand.matches
  return {
    h: `${f(der.kg)} kg, le ${jour(enMs(der.date))}`, p: r ? `${r.texte} depuis le ${jour(enMs(r.depuis))}, sur ${pl(r.nombre, 'pesée')}. ${r.avis}` : '',
    c: `<div class="d2 tj" style="grid-template-columns:${t ? 'minmax(0,1.7fr) minmax(0,1fr)' : 'minmax(0,1fr)'}"><div class="gauche"><div class="ch">${[[92, '3 mois'], [183, '6 mois'], [99999, 'Tout']].map(([n, mot]) => `<button data-periode="${n}" aria-pressed="${n == v.periode}">${mot}</button>`).join('')}</div>
      <div class="k p">${courbe(S4.map(s => ({ t: s.t, y: s.kg, titre: f(s.kg.toFixed(1)) + ' kg', detail: `Semaine du ${jour(s.lundi)}, ${pl(s.n, 'pesée')}` })), { L: t ? 760 : 350, H: t ? 340 : 230, nom: 'Ton poids moyen par semaine', nuage, pause: 24, repere: d.bilans ? enMs(d.bilans.repere) : 0 })}
      <div class="lg" style="justify-content:flex-start;padding-top:8px"><span><i style="background:var(--li);height:3px;width:20px;border-radius:2px"></i>moyenne de la semaine</span><span><i style="background:var(--so);width:7px;height:7px"></i>une pesée</span></div></div></div>
      <div class="droite"><div class="k">${[...d.pesees].reverse().slice(0, v.pesees ? undefined : 12).map(p => `<div class="l" style="min-height:48px"><span><b>${f(p.kg)} kg</b></span><em class="so">${jour(enMs(p.date))}</em></div>`).join('')}</div>
      ${d.pesees.length > 12 ? `<div class="ch" style="margin-top:12px"><button data-pesees>${v.pesees ? 'Voir moins' : `Voir les ${d.pesees.length} pesées`}</button></div>` : ''}</div></div>`
  }
}

// MARK: Noter une séance

const uuid = () => crypto.randomUUID().toUpperCase()
const texte = kg => kg == null ? '' : f(kg)

/** Un exercice prêt à noter. `x` garde ce qui est déjà validé quand le réglage ne change pas. */
function preparer(prevu, occurrence, seanceID, nom = prevu.nom, choisi) {
  const p = d.preparer(nom, prevu, occurrence, seanceID, choisi)
  return {
    ...p, id: uuid(), prevu, occurrence, superset: prevu.superset ?? null,
    series: p.series.map(s => ({ id: uuid(), kg: texte(s.kg), base: s.kg, reps: String(s.reps), demandees: s.reps, consigne: s.consigne, reposAvant: s.reposAvant, decharge: s.decharge, avant: s.avant, ok: false, faitLe: 0 }))
  }
}

function commencer(id) {
  const s = d.aFaire(id), vus = {}
  if (!s) return
  S.garderEnCours({
    id: uuid(), seanceID: id, nom: s.nom, muscles: s.muscles, debut: Date.now(),
    exercices: s.exercices.map(x => { const n = vus[x.nom] ?? 0; vus[x.nom] = n + 1; return preparer(x, n, id) })
  })
  v.ouvert = 0; v.fin = 0
}

function choisir() {
  if (!d.actif) return vide('Noter une séance', 'Le programme n’est pas encore arrivé. Ouvre l’app de ton iPhone une fois, connectée au même compte.')
  const { faites, suivante } = d.cycle(), titre = d.actif.nom ?? `Programme ${d.actif.numero}`, s = d.aFaire(suivante)
  return {
    h: titre, p: `${pl(faites.size, 'séance')} sur ${d.actif.seances.length} dans ce cycle`,
    c: `<div class="ec"><div class="k p"><small class="so">À faire maintenant</small><h2>${e(s.nom)}</h2><p class="so">${e(s.muscles)}</p><button class="cta" style="width:100%;margin-top:14px" data-commencer="${e(s.id)}">Commencer</button></div>
      <h3>Une autre séance</h3><div class="k">${d.actif.seances.filter(x => x.id != suivante).map(x => { const y = d.aFaire(x.id); return `<button class="l" data-commencer="${e(y.id)}"><span><b>${e(y.nom)}</b><small>${e(y.muscles)}</small></span><em>${faites.has(y.id) ? 'faite le ' + jour(enMs(faites.get(y.id).debut), COURTS) : ''}</em></button>` }).join('')}</div></div>`
  }
}

function noter() {
  const c = S.enCours
  if (!c) return choisir()
  const finis = c.exercices.filter(x => x.series.every(s => s.ok)).length
  return { h: c.nom, p: `${pl(finis, 'exercice')} sur ${c.exercices.length}`, c: `<div class="ec"><div class="env"><i></i><span>Chaque série est gardée sur cet appareil. « Terminer » envoie la séance à ton iPhone.</span></div>
    ${c.exercices.map((x, i) => carte(x, i)).join('')}
    <button class="cta" style="width:100%;margin-top:6px" data-terminer>Terminer la séance</button><button class="cta gris" data-abandonner>Abandonner</button>
    ${v.fin > Date.now() ? '<div class="rp"><span><b class="big" id="ti"></b> repos</span><button data-plus>+15 s</button><button data-passer>Passer</button></div>' : ''}</div>` }
}

function carte(x, i) {
  const faites = x.series.filter(s => s.ok).length, fini = faites == x.series.length, ouvert = i == v.ouvert, active = x.series.findIndex(s => !s.ok)
  if (!ouvert) return `<div class="ex ${fini ? 'fini' : ''}"><button data-ouvrir="${i}" aria-expanded="false"><span>${e(x.nom)}</span><small>${fini ? '✓ Fait' : faites ? `${faites} sur ${x.series.length}` : pl(x.series.length, 'série')}</small></button></div>`
  // Changer remet les séries à zéro : possible seulement avant la première.
  const noms = [x.prevu.nom, ...x.prevu.remplacants], reglages = d.reglages(x.nom), ici = cleReglage(x.reglage)
  if (!reglages.some(r => cleReglage(r) == ici)) reglages.unshift(x.reglage)
  const choix = faites ? '' : `<div class="ch2">${noms.length > 1 ? `<select data-remplacer="${i}" aria-label="Exercice">${noms.map(n => `<option ${n == x.nom ? 'selected' : ''}>${e(n)}</option>`).join('')}</select>` : ''}${reglages.length > 1 ? `<select data-regler="${i}" aria-label="Réglage">${reglages.map((r, k) => `<option value="${k}" ${cleReglage(r) == ici ? 'selected' : ''}>${e(libelle(r)) || 'Sans réglage'}</option>`).join('')}</select>` : ''}</div>`
  const nom = libelle(x.reglage), lignes = [reglages.length < 2 || faites ? nom : '', x.machine, x.conseil].filter(t => t && !(t == nom && x.conseil.includes(nom)))
  return `<div class="ex ${fini ? 'fini' : ''}"><button data-ouvrir="${i}" aria-expanded="true"><span>${e(x.nom)}</span><small>${fini ? '✓ Fait' : pl(x.series.length, 'série')}</small></button>
    ${choix}${lignes.length || x.mot ? `<div class="cs">${x.mot ? `<p class="mot">Ton mot : « ${e(x.mot)} »</p>` : ''}${e(lignes.map(t => t.replace(/\.$/, '') + '.').join(' '))}</div>` : ''}
    <div class="se tete"><i></i><span>Consigne</span><i>${x.livres ? 'lb' : d.parMain(x.nom) ? 'kg / main' : 'kg'}</i><i>reps</i><i></i></div>
    ${x.series.map((s, j) => `<div class="se ${s.ok ? 'ok' : j == active ? 'act' : ''}"><small>${j + 1}</small><span>${e(s.consigne) || 'Série ' + (j + 1)}${s.avant ? `<small>avant ${serie(s.avant, x.livres)}</small>` : ''}</span>
      <input inputmode="decimal" autocomplete="off" data-kg="${i},${j}" value="${e(s.kg)}" placeholder="0" aria-label="Série ${j + 1}, charge"><input inputmode="numeric" autocomplete="off" data-reps="${i},${j}" value="${e(s.reps)}" aria-label="Série ${j + 1}, reps">
      <button class="v" data-ok="${i},${j}" aria-label="${s.ok ? 'Dévalider' : 'Valider'} la série ${j + 1}">${s.ok ? '✓' : j == active ? 'OK' : ''}</button></div>`).join('')}<div class="fin"></div></div>`
}

/** Reporte les charges validées sur les séries à venir. Une séance commencée avant cette règle n'a pas de `base` : elle ne change pas. */
const reporter = x => charges(x.series).forEach((kg, j) => { const s = x.series[j]; if (!s.ok && !s.touche && s.base !== undefined) s.kg = texte(kg) })

const repsValides = t => /^\d{1,3}$/.test(t.trim()) && Number(t) > 0

function valider(i, j) {
  const c = S.enCours, x = c.exercices[i], s = x.series[j]
  if (s.ok) { Object.assign(s, { ok: false, touche: true }); v.fin = 0 } else {
    const champ = lireNombre(s.kg) == null ? 'kg' : !repsValides(s.reps) ? 'reps' : null
    if (champ) { document.querySelector(`[data-${champ}="${i},${j}"]`)?.focus(); return false }
    Object.assign(s, { ok: true, faitLe: Date.now(), kg: texte(lireNombre(s.kg)), reps: String(Number(s.reps)) })
    const r = repos(c.exercices, i, j)
    v.fin = r ? Date.now() + r * 1000 : 0
    // En superset, on enchaîne ; sinon la carte finie laisse la place à la suivante.
    const partenaire = x.superset ? c.exercices.findIndex(y => y != x && y.superset == x.superset && y.series[j] && !y.series[j].ok) : -1
    if (partenaire >= 0) v.ouvert = partenaire
    else if (x.series.every(y => y.ok)) v.ouvert = c.exercices.findIndex(y => y.series.some(z => !z.ok))
  }
  reporter(x)
  return garderTout()
}

function garderTout() {
  if (S.garderEnCours(S.enCours)) return true
  alert('Cet appareil refuse d’enregistrer (stockage plein, ou navigation privée). Garde cette page ouverte.')
  return true
}

function terminer() {
  const c = S.enCours, reste = c.exercices.filter(x => x.series.some(s => !s.ok)).length, s = enregistrer(c, Date.now())
  if (!s) return alert('Aucune série validée. Rien à enregistrer.')
  if (!confirm(reste ? `Terminer ? ${pl(reste, 'exercice')} pas fini${reste > 1 ? 's' : ''}. Tes séries validées sont enregistrées.` : 'Terminer la séance ?')) return
  // La séance en cours n'est retirée qu'une fois la séance finie bien gardée.
  if (!S.noter('seance', s)) return alert('Cet appareil refuse d’enregistrer. Garde cette page ouverte.')
  S.garderEnCours(null)
  Object.assign(v, { fin: 0, page: 'seances', seance: s.id, detail: true })
  d = new Donnees(S.lignes)
  envoyer()
}

// MARK: La page

function connexion() {
  if (!S.configure) return '<div class="cx"><h1 class="big">Séance</h1><p class="so" style="font-size:16px;margin-top:6px">Le site n’est pas encore relié à sa base.</p></div>'
  return `<form class="cx" id="cn"><h1 class="big">Séance</h1><p class="so" style="font-size:16px;margin-top:6px">Connecte-toi pour voir tes séances. Rien n’est visible sans ton compte.</p>
    <label for="em">Adresse mail</label><input id="em" type="email" autocomplete="username" required><label for="mp">Mot de passe</label><input id="mp" type="password" autocomplete="current-password" required>
    <button class="cta">Se connecter</button><p class="err" id="er" role="alert"></p><p class="so" style="font-size:14.5px">Tu restes connecté sur cet appareil.</p>${S.connu() ? '<button type="button" class="li" data-page="progression">Continuer sans se connecter</button>' : ''}</form>`
}

function pied() {
  const mots = { ok: S.etat.le ? `À jour, ${new Date(S.etat.le).toLocaleString('fr-FR', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}` : 'À jour', attente: 'Synchronisation…', reseau: 'Pas de réseau. L’envoi se fera tout seul.', reconnexion: '', refus: 'Le serveur a refusé l’envoi. Tes données restent sur cet appareil.' }
  return `<footer class="pied"><span id="et">${mots[S.etat.mot]}</span><button class="li" data-deconnecter>Se déconnecter</button></footer>`
}

function rendre() {
  if (!S.connu() || v.connexion) { racine.innerHTML = connexion(); return }
  courbeLue = null
  const x = { progression, exercices, seances, poids, noter }[v.page](), n = v.page == 'noter', ici = p => p == v.page ? 'aria-current="page"' : ''
  racine.innerHTML = `<div class="${n ? 'nt' : ''}"><header class="ciel">${CIEL}<div class="in"><div class="haut">${n ? '<b><button data-page="progression" style="min-height:44px">‹ Quitter</button></b>'
    : `<b>Séance</b><nav class="on" aria-label="Pages">${PAGES.map(([p, mot]) => `<button data-page="${p}" ${ici(p)}>${mot}</button>`).join('')}</nav><button class="cta" data-page="noter">${S.enCours ? 'Reprendre la séance' : 'Noter une séance'}</button>`}</div>
    <div class="tit"><h1 class="big">${e(x.h)}</h1>${x.p ? `<p>${e(x.p)}</p>` : ''}</div></div></header>
    <main class="in">${S.etat.mot == 'reconnexion' ? '<div class="av"><span>Ta connexion a expiré. Tes séances sont gardées sur cet appareil, mais ne partent plus.</span><button class="li" data-connexion>Se reconnecter</button></div>' : ''}${x.c}${n ? '' : pied()}</main>
    ${n ? '' : `<nav class="bas" aria-label="Pages">${PAGES.map(([p, mot]) => `<button data-page="${p}" ${ici(p)}>${mot}</button>`).join('')}</nav>`}</div>`
  if (courbeLue) {
    lireCourbe(courbeLue.points.length - 1)
    $('sv').onpointerdown = $('sv').onpointermove = ev => {
      const b = $('sv').getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * courbeLue.L
      lireCourbe(courbeLue.C.reduce((m, c, i, C) => Math.abs(c[0] - x) < Math.abs(C[m][0] - x) ? i : m, 0))
    }
  }
  battre()
}

/** Échange avec le serveur, puis met l'écran à jour sans gêner une saisie. */
async function envoyer() {
  if (!S.connu() || !await S.synchroniser()) return
  d = new Donnees(S.lignes)
  if (v.page != 'noter' && !v.connexion && !document.activeElement?.matches('input, select')) rendre()
  else if (v.page == 'noter' && !S.enCours) rendre()
}

function battre() {
  const t = $('ti')
  if (!t) return
  const reste = Math.ceil((v.fin - Date.now()) / 1000)
  if (reste > 0) t.textContent = `${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}`
  else { v.fin = 0; document.querySelector('.rp')?.remove() }
}
setInterval(battre, 250)

function voirExercice(nom, cle) {
  if (!d.exercices[nom]) return
  v.page = 'exercices'; v.exercice = nom; v.detail = true
  v.version = Math.max(0, d.exercices[nom].versions.findIndex(w => cleReglage(w.reglage) == cle))
}

const actions = {
  page: p => { Object.assign(v, { page: p, detail: false, connexion: false }); if (p == 'noter' && S.enCours) v.ouvert = S.enCours.exercices.findIndex(x => x.series.some(s => !s.ok)); return true },
  connexion: () => { v.connexion = true; return true },
  muscle: m => { v.muscle = v.muscle == m ? '' : m },
  exercice: (nom, b) => { const haut = v.page != 'exercices' || !grand.matches; voirExercice(nom, b.dataset.reglage); return haut },
  version: i => { v.version = +i },
  seance: id => { const haut = v.page != 'seances' || !grand.matches; Object.assign(v, { page: 'seances', seance: id, detail: true }); return haut },
  retour: () => { v.detail = false; return true },
  periode: n => { v.periode = +n },
  pesees: () => { v.pesees = !v.pesees },
  commencer: id => { commencer(id); return true },
  ouvrir: i => { v.ouvert = v.ouvert == +i ? -1 : +i },
  ok: cle => valider(...cle.split(',').map(Number)) ? undefined : 'rien',
  plus: () => { v.fin += 15e3 },
  passer: () => { v.fin = 0 },
  terminer: () => { terminer(); return S.enCours == null },
  abandonner: () => { if (!confirm('Abandonner cette séance ? Rien n’est enregistré.')) return; S.garderEnCours(null); v.fin = 0; return true },
  deconnecter: () => { if (confirm('Se déconnecter ? Tes données sont retirées de cet appareil.' + (S.etat.mot == 'ok' && !S.enCours ? '' : ' Attention : ce qui n’est pas encore envoyé sera perdu.'))) { S.deconnecter(); d = new Donnees(S.lignes); Object.assign(v, { page: 'progression', detail: false }) } return true }
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button')
  const cle = b && Object.keys(actions).find(a => a in b.dataset)
  if (!cle) return
  const haut = actions[cle](b.dataset[cle], b)
  if (haut == 'rien') return
  rendre()
  if (haut) scrollTo(0, 0)
})

document.addEventListener('input', ev => {
  const t = ev.target
  if (t.id == 'q') { v.cherche = t.value; $('li').innerHTML = liste(); return }
  for (const champ of ['kg', 'reps']) if (t.dataset[champ]) {
    const [i, j] = t.dataset[champ].split(',').map(Number)
    const s = S.enCours.exercices[i].series[j]
    s[champ] = t.value
    if (champ == 'kg') s.touche = t.value.trim() != ''
    garderTout()
  }
})

document.addEventListener('change', ev => {
  const t = ev.target, c = S.enCours
  if (t.id == 'cy') { v.cycle = +t.value; v.muscle = ''; rendre() }
  if (t.dataset.remplacer) { const x = c.exercices[+t.dataset.remplacer]; c.exercices[+t.dataset.remplacer] = preparer(x.prevu, x.occurrence, c.seanceID, t.value); garderTout(); rendre() }
  if (t.dataset.regler) {
    const i = +t.dataset.regler, x = c.exercices[i], R = d.reglages(x.nom)
    if (!R.some(r => cleReglage(r) == cleReglage(x.reglage))) R.unshift(x.reglage)
    c.exercices[i] = preparer(x.prevu, x.occurrence, c.seanceID, x.nom, R[+t.value]); garderTout(); rendre()
  }
  // Une série déjà validée, corrigée : une valeur impossible la dévalide.
  for (const champ of ['kg', 'reps']) if (t.dataset[champ]) {
    const [i, j] = t.dataset[champ].split(',').map(Number), s = c.exercices[i].series[j]
    if (s.ok) {
      s.ok = lireNombre(s.kg) != null && repsValides(s.reps)
      reporter(c.exercices[i])
      garderTout()
      // Tout redessiner ici avalerait l'appui sur « OK » qui a fermé le clavier.
      if (!s.ok) rendre()
      else c.exercices[i].series.forEach((y, k) => { const champ = document.querySelector(`[data-kg="${i},${k}"]`); if (champ && k != j) champ.value = y.kg })
    }
  }
})
document.addEventListener('focusin', ev => { if (ev.target.matches('.se input')) ev.target.select() })

document.addEventListener('submit', async ev => {
  ev.preventDefault()
  const b = ev.target.querySelector('.cta')
  b.disabled = true; $('er').textContent = ''
  const probleme = await S.connecter($('em').value.trim(), $('mp').value)
  if (probleme) { b.disabled = false; $('er').textContent = probleme; return }
  v.connexion = false; v.page = 'progression'
  d = new Donnees(S.lignes)
  rendre()
  envoyer()
})

grand.addEventListener('change', rendre)
addEventListener('online', envoyer)
document.addEventListener('visibilitychange', () => { if (document.visibilityState == 'visible') envoyer() })
// Une page restée ouverte sur le PC reçoit la séance faite entre-temps.
setInterval(() => { if (document.visibilityState == 'visible') envoyer() }, 5 * 60e3)

if (S.enCours && S.connu()) { v.page = 'noter'; v.ouvert = S.enCours.exercices.findIndex(x => x.series.some(s => !s.ok)) }
rendre()
envoyer()
navigator.storage?.persist?.()
navigator.serviceWorker?.register('sw.js').catch(() => {})
