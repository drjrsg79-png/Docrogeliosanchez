import { stripAccents, textHasTerm } from './foodExclusions.js'

const STOP = new Set([
  'con', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'en', 'al', 'a', 'un', 'una',
  'estilo', 'casero', 'casera', 'mexicano', 'mexicana', 'facil', 'receta', 'como',
  'hacer', 'preparar', 'para', 'por', 'su', 'sus',
])

const PROTEINS = {
  pollo: ['pollo', 'pechuga'],
  pavo: ['pavo'],
  res: ['res', 'bistec', 'picadillo'],
  cerdo: ['cerdo', 'puerco', 'lomo'],
  pescado: ['pescado'],
  atun: ['atun'],
  camaron: ['camaron', 'camarones'],
  huevo: ['huevo', 'huevos', 'omelette', 'omelet'],
  lenteja: ['lenteja', 'lentejas'],
  frijol: ['frijol', 'frijoles'],
}

const SWEET = /\b(azucar|cajeta|lechera|nutella|chocolate|postre|mermelada|condensada|betun|pastel|brownie|churro|dona|donut|frosting|miel|cheesecake|pay|flan|galleta|helado|nieve|crumble|tarta)\b/i

export function dishTokens(value) {
  return stripAccents(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !STOP.has(word))
}

export function parseDuration(text) {
  const parts = String(text || '').trim().split(':').map((part) => Number(part))
  if (!parts.length || parts.some((part) => !Number.isFinite(part))) return 0
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return 0
}

export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`
}

export function isConcreteWatchUrl(url) {
  return /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(String(url || ''))
}

function hasWord(text, word) {
  return new RegExp(`\\b${word}s?\\b`, 'i').test(stripAccents(text))
}

const DIFFERENT_DISH = ['agua', 'te', 'jugo', 'licuado', 'atole', 'smoothie', 'pasta', 'avena', 'empanada', 'empanadilla', 'hotcake', 'quesadilla', 'mantequilla']

function sameDishKind(dish, title) {
  const dishText = stripAccents(dish)
  const titleText = stripAccents(title)
  return DIFFERENT_DISH.every((word) => !hasWord(titleText, word) || hasWord(dishText, word))
}

function proteinOk(dish, title) {
  const dishText = stripAccents(dish)
  const titleText = stripAccents(title)
  for (const [key, words] of Object.entries(PROTEINS)) {
    if (!hasWord(dishText, key)) continue
    if (!words.some((word) => hasWord(titleText, word))) return false
  }
  return true
}

function tooSweet(text, dish) {
  const found = stripAccents(text).match(SWEET)
  if (!found) return false
  return !stripAccents(dish).includes(found[0])
}

function recipeLead(description) {
  return String(description || '').split(/https?:\/\/|•|suscrib/i)[0].slice(0, 400)
}

export function videoIsSafe(candidate, { platillo, exclusions = [], diabetes = false } = {}) {
  const title = String(candidate?.title || '')
  const lead = recipeLead(candidate?.description || '')
  if (!title.trim()) return false
  if (exclusions.length && textHasTerm(`${title} ${lead}`, exclusions)) return false
  if (diabetes && tooSweet(title, platillo)) return false
  return true
}

export function titleScore(dish, title) {
  const wanted = dishTokens(dish)
  const have = new Set(dishTokens(title))
  if (!wanted.length || !have.size) return 0
  const hits = wanted.filter((word) => have.has(word))
  if (!hits.length) return 0
  const lead = wanted[0]
  if (wanted.length >= 2 && !hits.includes(lead) && hits.length < 2) return 0
  if (!proteinOk(dish, title) || !sameDishKind(dish, title)) return 0
  return hits.length / wanted.length + (hits.includes(lead) ? 0.35 : 0)
}

export function rankRecipeVideos(candidates, context) {
  return (candidates || [])
    .filter((candidate) => /^[A-Za-z0-9_-]{11}$/.test(candidate?.id || ''))
    .filter((candidate) => !candidate.seconds || candidate.seconds >= 45)
    .map((candidate) => ({ ...candidate, score: titleScore(context.platillo, candidate.title) }))
    .filter((candidate) => candidate.score > 0 && videoIsSafe(candidate, context))
    .sort((a, b) => {
      const durationA = a.seconds > 0 && a.seconds <= 20 * 60 ? 0.2 : 0
      const durationB = b.seconds > 0 && b.seconds <= 20 * 60 ? 0.2 : 0
      return (b.score + durationB) - (a.score + durationA)
    })
}

export const SIN_VIDEO = 'No encontré un video de cómo se cocina este platillo.'
