// Les mêmes règles que l'app (Magasin, Copie, Cycle, Charge). Aucun accès à la page ni au réseau.

/** Les dates de l'app sont en secondes depuis 2001. */
export const enMs = s => (s + 978307200) * 1000
export const enSecondes = ms => ms / 1000 - 978307200

// MARK: Fusion

/** Pour une même ligne, la plus récente gagne ; à égalité, la dernière liste. */
function reunir(listes, faire = (_, x) => x) {
  const par = new Map()
  for (const x of listes.flat()) par.has(x.id) ? par.get(x.id).push(x) : par.set(x.id, [x])
  return [...par.values()].map(memes => faire(memes, memes.reduce((a, b) => b.modifieLe >= a.modifieLe ? b : a)))
}

export function fusion(type, a, b) {
  if (type != 'seance') return reunir([[a, b]])[0]
  return reunir([[a, b]], (memes, s) => ({
    ...s, exercices: reunir(memes.map(m => m.exercices), (memes, e) => ({ ...e, series: reunir(memes.map(m => m.series)) }))
  }))[0]
}

/** `a` a une ligne que `b` n'a pas, ou l'a dans une version plus récente. */
export function complete(a, b) {
  const dates = x => {
    const d = new Map([[x.id, x.modifieLe]])
    for (const e of x.exercices ?? []) { d.set(e.id, e.modifieLe); for (const s of e.series) d.set(s.id, s.modifieLe) }
    return d
  }
  const siennes = dates(b)
  return [...dates(a)].some(([id, t]) => !siennes.has(id) || t > siennes.get(id))
}

// MARK: Charges

const LIVRE = 0.45359237
export const dixieme = v => Math.round(v * 10) / 10
export const enLivres = kg => Math.round(kg / LIVRE)
export const enKilos = lb => dixieme(lb * LIVRE)
/** Plus lourd, ou la même charge avec plus de reps. */
export const bat = (a, b) => a.kg - b.kg >= .05 || !(b.kg - a.kg >= .05) && a.reps > b.reps
export const meilleure = L => L.reduce((m, s) => bat(s, m) ? s : m)
/** Virgule ou point. Nil si ce n'est pas un nombre de 0 à 999. */
export function lireNombre(texte) {
  const t = String(texte).trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(t)) return null
  return Number(t)
}

// MARK: Séances

export const cleReglage = r => JSON.stringify([r?.marque ?? '', r?.accessoire ?? '', r?.prise ?? '', r?.inclinaison ?? null])
export const libelle = r => [r.marque, r.accessoire, r.prise, r.inclinaison == null ? '' : r.inclinaison + '°'].filter(Boolean).join(', ')

/** Tout ce que les écrans lisent, préparé une fois par changement. */
export class Donnees {
  constructor(lignes) {
    const ref = lignes.reference ?? {}
    this.bilans = ref.bilans ?? null
    this.programmes = ref.programmes?.programmes ?? []
    this.actif = this.programmes.find(p => p.numero == ref.programmes?.actif) ?? this.programmes[0] ?? null
    this.fiches = Object.fromEntries((ref.programmes?.fiches ?? []).map(f => [f.nom, f]))
    this.pesees = Object.values(lignes.pesee ?? {}).filter(p => p.supprimeLe == null).sort((a, b) => a.date - b.date)
    this.seances = Object.values(lignes.seance ?? {}).filter(s => s.supprimeLe == null).sort((a, b) => a.debut - b.debut).map(s => {
      const exercices = s.exercices.filter(e => e.supprimeLe == null).sort((a, b) => a.ordre - b.ordre)
        .map(e => ({ ...e, series: e.series.filter(x => x.supprimeLe == null).sort((a, b) => a.ordre - b.ordre) }))
      return { ...s, ...this.intitule(s), exercices }
    })
    this.exercices = this.parExercice()
  }

  seanceProgramme(id) { return this.programmes.flatMap(p => p.seances).find(s => s.id == id) }

  intitule(s) {
    const p = this.seanceProgramme(s.seanceID)
    if (p) return { nom: p.nom, muscles: p.musclesB && p.musclesB == s.muscles ? p.musclesB : p.muscles }
    const m = /^(Séance \d+)\s+(.+)$/.exec(s.titre)
    if (!m) return { nom: s.titre || 'Séance', muscles: s.muscles ?? '' }
    const muscles = m[2].toLowerCase()
    return { nom: m[1], muscles: muscles[0].toUpperCase() + muscles.slice(1) }
  }

  parMain(nom) { return this.fiches[nom]?.unite.includes('main') ?? false }
  livres(nom, r) { return this.fiches[nom]?.livres?.includes(r.marque) ?? false }

  total(s) {
    return s.exercices.reduce((t, e) => t + e.series.reduce((u, x) => u + x.kg * x.reps, 0) * (this.parMain(e.nom) ? 2 : 1), 0)
  }

  /** Chaque exercice, une version par réglage. Fait deux fois dans la même séance : un seul point. */
  parExercice() {
    const tous = {}
    for (const s of this.seances) for (const e of s.exercices) {
      if (!e.series.length) continue
      const x = tous[e.nom] ??= { nom: e.nom, versions: {} }, livres = this.livres(e.nom, e)
      const v = x.versions[cleReglage(e)] ??= { reglage: e, livres, points: [] }
      const series = e.series.map(y => ({ kg: livres ? enLivres(y.kg) : y.kg, reps: y.reps }))
      const dernier = v.points.at(-1)
      if (dernier?.seance.id == s.id) dernier.series.push(...series)
      else v.points.push({ seance: s, t: enMs(s.debut), series })
    }
    for (const x of Object.values(tous)) {
      x.versions = Object.values(x.versions).sort((a, b) => b.points.at(-1).t - a.points.at(-1).t)
      for (const v of x.versions) {
        let haut = null
        v.sansPoids = v.points.every(p => p.series.every(s => s.kg == 0))
        v.points.forEach((p, i) => {
          p.meilleure = meilleure(p.series)
          p.record = haut != null && bat(p.meilleure, haut)
          if (haut == null || p.record) { haut = p.meilleure; v.record = i }
        })
      }
    }
    return tous
  }

  /** Les séances faites dans le cycle en cours, et la suivante. Même règle que l'app. */
  cycle() {
    const prevues = this.actif?.seances ?? [], ids = prevues.map(s => s.id), faites = new Map()
    const siennes = this.seances.filter(s => ids.includes(s.seanceID))
    for (const s of siennes) {
      if (s.seanceID == ids[0] || faites.has(s.seanceID)) faites.clear()
      faites.set(s.seanceID, s)
    }
    const rang = siennes.length ? ids.indexOf(siennes.at(-1).seanceID) : -1
    return { faites, suivante: ids.slice(rang + 1).find(id => !faites.has(id)) ?? ids[0] ?? null }
  }

  /** La séance à faire, variante A ou B une fois sur deux. */
  aFaire(id) {
    const s = this.seanceProgramme(id)
    const b = s?.exercicesB && this.seances.filter(x => x.seanceID == id).length % 2 == 1
    return b ? { ...s, exercices: s.exercicesB, muscles: s.musclesB ?? s.muscles } : s
  }

  /** Les passages d'un exercice, du plus ancien au plus récent. */
  faits(nom) {
    return this.seances.flatMap(s => s.exercices.filter(e => e.nom == nom && e.series.length).map(e => ({ seance: s, exercice: e })))
  }

  reglages(nom) {
    const vus = new Map()
    for (const f of this.faits(nom).reverse()) if (!vus.has(cleReglage(f.exercice))) vus.set(cleReglage(f.exercice), reglage(f.exercice))
    return [...vus.values()]
  }

  /** Le réglage de départ, la dernière fois série par série, et les charges à préremplir. */
  preparer(nom, prevu, occurrence, seanceID, choisi) {
    const faits = this.faits(nom), memes = faits.filter(f => f.seance.seanceID == seanceID)
    const derniere = memes.findLast(f => f.exercice.occurrence == occurrence)
    const defaut = nom == prevu.nom ? prevu.reglageDefaut : null
    const depart = reglage(defaut ?? (derniere ?? memes.at(-1) ?? faits.at(-1))?.exercice ?? { marque: this.fiches[nom]?.marqueHabituelle })
    const r = choisi ? reglage(choisi) : depart
    const siens = faits.filter(f => cleReglage(f.exercice) == cleReglage(r)), siennes = siens.filter(f => f.seance.seanceID == seanceID)
    const seance = siennes.at(-1)?.seance.id
    const ref = siens.find(f => f.seance.id == seance && f.exercice.occurrence == occurrence) ?? siennes.at(-1) ?? siens.at(-1)
    const livres = this.livres(nom, r), affiche = kg => livres ? enLivres(kg) : kg
    // Première fois dans cette séance : la charge de la consigne passe devant la dernière, comme dans l'app.
    const viser = nom == prevu.nom && !siennes.length && cleReglage(r) == cleReglage(depart)
    const visees = prevu.series.map(s => viser ? visee(s.consigne, livres) : null), vise = prevu.series.some((s, i) => !s.decharge && visees[i] != null)
    let avant = null
    const series = prevu.series.map((s, i) => {
      const x = ref?.exercice.series.find(y => y.ordre == i)
      const kg = vise ? visees[i] ?? (s.decharge ? null : avant) : x ? affiche(x.kg) : s.decharge ? null : avant
      if (!s.decharge) avant = kg
      return { reps: s.reps, consigne: s.consigne ?? '', reposAvant: s.reposAvant ?? null, decharge: s.decharge ?? false,
               avant: x ? { kg: affiche(x.kg), reps: x.reps } : null, kg }
    })
    return { nom, reglage: r, livres, series, mot: derniere?.exercice.message || '',
             conseil: (nom == prevu.nom ? prevu.conseil : prevu.conseilsRemplacants?.[nom]) ?? '', machine: this.fiches[nom]?.machine ?? '' }
  }
}

/** « 75 lb, 2 s négative » : 75 sur une machine en livres, 34 sinon. Nil sans charge écrite. */
export function visee(consigne, livres) {
  const m = /(?:^|, )(\d+(?:,\d+)?) (kg|lb)(?=,|$)/.exec(consigne ?? '')
  if (!m) return null
  const n = lireNombre(m[1])
  return m[2] == 'lb' ? (livres ? n : enKilos(n)) : livres ? enLivres(n) : n
}

export const reglage = e => ({ marque: e.marque ?? '', accessoire: e.accessoire ?? '', prise: e.prise ?? '', inclinaison: e.inclinaison ?? null })

// MARK: Séance notée ici

/**
 * Les charges proposées pour les séries pas encore faites, selon les séries validées. Même règle que `Charge.proposee` dans l'app.
 * `base` : la charge préremplie, ou null. `touche` : écrite à la main, on n'y touche plus. Nil : ne rien changer.
 */
export function charges(series) {
  const faite = i => series[i].ok && !series[i].decharge ? lireNombre(series[i].kg) : null
  return series.map((s, j) => {
    if (s.ok || s.touche || s.base === undefined) return null
    const rangs = [...series.keys()].slice(0, j)
    if (s.decharge) {
      const derniere = rangs.filter(i => series[i].ok).at(-1)
      return s.base ?? (derniere == null ? null : Math.floor(lireNombre(series[derniere].kg) * 0.8))
    }
    if (s.reposAvant != null && j && faite(j - 1) != null) return faite(j - 1)
    const plusLourdes = rangs.filter(i => faite(i) != null && (s.base == null || (series[i].base != null && faite(i) > series[i].base + 0.04 && s.base >= series[i].base))).map(faite)
    return plusLourdes.length ? Math.max(s.base ?? 0, ...plusLourdes) : s.base
  })
}

/** Le repos après une série validée, en secondes. Nil s'il n'y en a pas : dernière série, décharge, ou superset à enchaîner. */
export function repos(exercices, e, j) {
  const x = exercices[e], groupe = x.superset ? exercices.filter(y => y.superset == x.superset) : [x]
  if (groupe.some(y => y != x && y.series[j] && !y.series[j].ok)) return null
  const suite = exercices.flatMap(y => y.series).some(s => !s.ok)
  if (!suite) return null
  const prochaine = x.series[j + 1]
  return prochaine && !prochaine.ok ? prochaine.reposAvant ?? (prochaine.decharge ? null : 90) : 90
}

/** La séance terminée, dans le format de l'app. Nil sans aucune série validée. */
export function enregistrer(c, maintenant) {
  const faites = c.exercices.flatMap(x => x.series.filter(s => s.ok))
  if (!faites.length) return null
  const t = enSecondes(maintenant)
  // Comme dans l'app : une pause de plus d'une heure ne compte pas, « Terminer » oublié non plus.
  const moments = [c.debut, ...faites.map(s => s.faitLe).filter(x => x > c.debut && x < maintenant), maintenant].sort((a, b) => a - b)
  const duree = moments.slice(1).map((x, i) => x - moments[i]).filter(x => x > 0 && x <= 3600e3).reduce((a, x) => a + x, 0)
  return {
    id: c.id, seanceID: c.seanceID, titre: c.nom, muscles: c.muscles, debut: enSecondes(c.debut),
    dureeSecondes: Math.floor(duree / 1000), modifieLe: t,
    exercices: c.exercices.map((x, ordre) => ({ x, ordre })).filter(({ x }) => x.series.some(s => s.ok)).map(({ x, ordre }) => ({
      id: x.id, nom: x.nom, ordre, occurrence: x.occurrence, ...(x.superset ? { superset: x.superset } : {}),
      marque: x.reglage.marque, accessoire: x.reglage.accessoire, prise: x.reglage.prise,
      ...(x.reglage.inclinaison == null ? {} : { inclinaison: x.reglage.inclinaison }),
      message: '', messageEnLivres: x.livres, ajoute: false, modifieLe: t,
      series: x.series.map((s, rang) => ({ s, rang })).filter(({ s }) => s.ok).map(({ s, rang }) => ({
        id: s.id, ordre: rang, kg: x.livres ? enKilos(lireNombre(s.kg)) : lireNombre(s.kg), reps: Number(s.reps),
        repsDemandees: s.demandees, decharge: s.decharge, modifieLe: enSecondes(s.faitLe)
      }))
    }))
  }
}
