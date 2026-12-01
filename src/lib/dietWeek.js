import { parseExclusions, sanitizeMeals } from './foodExclusions.js'
import { DIAS, buildRecommendations, buildShoppingList, fitDayToTarget, hasMealSet, sumMacros } from './dietTargets.js'

function norm(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function dietInputSignature(profile = {}, goal = '') {
  return JSON.stringify({
    g: norm(goal),
    d: profile.diabetes_type || '',
    h: profile.hipertension ? 1 : 0,
    e: profile.erc ? 1 : 0,
    a: norm(profile.allergies),
    p: norm(profile.food_preferences),
    b: profile.budget_level || '',
    w: String(profile.current_weight || ''),
    t: String(profile.height_cm || ''),
    m: String(profile.weight_goal_kg || ''),
    s: profile.sex || '',
    age: String(profile.age || ''),
  })
}

export function daysToKeep(plan, firma) {
  if (!plan || plan.firma !== firma || !plan.incompleto) return []
  const byDay = new Map()
  for (const day of plan.dias || []) {
    if (hasMealSet(day.comidas)) byDay.set(day.dia, day)
  }
  return DIAS.filter((dia) => byDay.has(dia)).map((dia) => byDay.get(dia))
}

export function nextPendingDay(dias) {
  const ready = new Set((dias || []).filter((day) => hasMealSet(day.comidas)).map((day) => day.dia))
  return DIAS.find((dia) => !ready.has(dia)) || null
}

function cleanDays(dias, terms) {
  return (dias || []).map((day) => {
    const comidas = sanitizeMeals(day.comidas, terms)
    return { ...day, comidas, totales: sumMacros(comidas) }
  })
}

function withTargets(dias, targets) {
  return (dias || []).map((day) => fitDayToTarget(day, targets))
}

export function assemblePlan({ targets, dias, profile, goal }) {
  const exclusiones = parseExclusions(profile?.allergies, profile?.food_preferences)
  const diasListos = withTargets(cleanDays(dias, exclusiones), targets)
  const listos = diasListos.filter((day) => hasMealSet(day.comidas)).length
  return {
    ...targets,
    firma: dietInputSignature(profile, goal),
    exclusiones,
    dias: diasListos,
    incompleto: listos < 7,
    lista_compras: buildShoppingList(diasListos, exclusiones),
    recomendaciones: buildRecommendations(profile, targets, goal),
  }
}

export function presentPlan(plan, profile) {
  if (!plan) return null
  const terms = []
  const seen = new Set()
  for (const term of [...(plan.exclusiones || []), ...parseExclusions(profile?.allergies, profile?.food_preferences)]) {
    const key = String(term || '').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    terms.push(key)
  }
  const dias = withTargets(cleanDays(plan.dias, terms), plan)
  const listos = dias.filter((day) => hasMealSet(day.comidas)).length
  return {
    ...plan,
    dias,
    exclusiones: terms,
    lista_compras: buildShoppingList(dias, terms),
    incompleto: listos < 7,
  }
}
