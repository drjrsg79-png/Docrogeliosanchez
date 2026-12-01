const STOP = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'para', 'por',
  'que', 'mi', 'mis', 'su', 'sus', 'al', 'lo', 'favor', 'gracias', 'mucho', 'mucha',
  'solo', 'solamente', 'dia', 'dias', 'semana', 'comida', 'casera', 'casa', 'cocina',
  'mercado', 'porfavor', 'quiero', 'gusta', 'tolero', 'como', 'comer', 'usar', 'uso',
  'incluir', 'agregar', 'anadir', 'preferencia', 'preferencias', 'alergia', 'alergias',
  'intolerancia', 'intolerancias', 'opcional', 'problema', 'problemas', 'nada',
])

const ALIASES = {
  nopal: ['nopal', 'nopales', 'nopalito', 'nopalitos'],
  cacahuate: ['cacahuate', 'cacahuates', 'mani', 'manies'],
  mani: ['mani', 'manies', 'cacahuate', 'cacahuates'],
  marisco: ['marisco', 'mariscos', 'camaron', 'camarones'],
  mariscos: ['marisco', 'mariscos', 'camaron', 'camarones'],
  camaron: ['camaron', 'camarones'],
  lactosa: ['lactosa', 'leche', 'yogurt', 'yogur', 'queso', 'crema', 'mantequilla'],
  lacteo: ['lacteo', 'lacteos', 'leche', 'yogurt', 'yogur', 'queso'],
  lacteos: ['lacteo', 'lacteos', 'leche', 'yogurt', 'yogur', 'queso'],
  gluten: ['gluten', 'trigo', 'pan', 'pasta'],
  huevo: ['huevo', 'huevos'],
  cerdo: ['cerdo', 'puerco'],
  puerco: ['puerco', 'cerdo'],
  res: ['res'],
}

export function stripAccents(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function isEmptyAllergy(raw) {
  const text = stripAccents(raw).replace(/[.,;]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return true
  return /^(no|nop|nada|ninguna|ninguno|ningunas|ningunos|sin alergias?|sin intolerancias?|no tengo( alergias?| intolerancias?)?|n\/a|na|no aplica|ninguna alergia|sin ninguna|no ninguna)$/.test(text)
}

function escapeReg(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function flex(word) {
  const map = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' }
  return [...stripAccents(word)].map((ch) => map[ch] || escapeReg(ch)).join('')
}

function stemsOf(term) {
  const base = stripAccents(term).replace(/\s+/g, ' ').trim()
  const out = new Set()
  if (!base) return []
  out.add(base)
  if (base.endsWith('s') && base.length > 4) out.add(base.slice(0, -1))
  if (base.endsWith('es') && base.length > 5) out.add(base.slice(0, -2))
  const aliasKey = [...out].find((item) => ALIASES[item])
  if (aliasKey) ALIASES[aliasKey].forEach((item) => out.add(stripAccents(item)))
  const grown = new Set(out)
  for (const item of out) {
    if (item.length >= 4 && !item.includes(' ')) {
      grown.add(`${item}ito`)
      grown.add(`${item}itos`)
      grown.add(`${item}ita`)
      grown.add(`${item}itas`)
    }
  }
  return [...grown].filter((item) => item.length >= 3 || item === 'ajo' || item === 'res')
}

function patternsFor(term) {
  return stemsOf(term)
    .sort((a, b) => b.length - a.length)
    .map((variant) => {
      if (variant.includes(' ')) {
        const parts = variant.split(' ').map(flex)
        return new RegExp(`(^|[^a-z0-9])${parts.join('[^a-z0-9]+')}(?=$|[^a-z0-9])`, 'i')
      }
      return new RegExp(`(^|[^a-z0-9])${flex(variant)}(?=$|[^a-z0-9])`, 'i')
    })
}

export function textHasTerm(text, terms) {
  const source = String(text || '')
  if (!source) return false
  return (terms || []).some((term) => patternsFor(term).some((re) => re.test(source)))
}

function cleanFood(raw) {
  let text = stripAccents(raw).replace(/\(.*?\)/g, ' ')
  text = text.replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()
  const words = []
  for (const word of text.split(' ')) {
    if (!word || STOP.has(word)) continue
    words.push(word)
    if (words.length === 3) break
  }
  if (!words.length) return ''
  const phrase = words.join(' ')
  if (phrase.length < 3 && phrase !== 'ajo' && phrase !== 'res') return ''
  return phrase
}

function splitFoods(chunk) {
  return String(chunk || '')
    .split(/\s+ni\s+|\s+o\s+|\s+y\s+/i)
    .map(cleanFood)
    .filter(Boolean)
}

function collectPreferenceFoods(foods, raw) {
  const text = String(raw || '')
  const re = /(?:^|[,.;])\s*(?:sin|no como|no quiero|no me gusta|no tolero|evitar|evita|nada de|no)\s+([^,.;]{1,80})/gi
  let match = re.exec(text)
  while (match) {
    splitFoods(match[1]).forEach((food) => foods.push(food))
    match = re.exec(text)
  }
}

function collectAllergyFoods(foods, raw) {
  const text = String(raw || '').trim()
  if (!text || isEmptyAllergy(text)) return
  if (/(sin|no como|no quiero|no tolero|evitar|evita|nada de|alerg)/i.test(text)) {
    collectPreferenceFoods(foods, text)
    if (foods.length) return
  }
  text.split(/[,;/]|\s+y\s+|\s+ni\s+/i).map(cleanFood).filter(Boolean).forEach((food) => foods.push(food))
}

export function parseExclusions(allergies, preferences) {
  const foods = []
  collectAllergyFoods(foods, allergies)
  collectPreferenceFoods(foods, preferences)
  const seen = new Set()
  const terms = []
  for (const food of foods) {
    const key = stripAccents(food)
    if (!key || seen.has(key)) continue
    seen.add(key)
    terms.push(food)
  }
  return terms
}

export function exclusionInstruction(terms) {
  if (!terms?.length) return ''
  return `PROHIBIDO usar o mencionar estos alimentos en el nombre del platillo, la porción, los ingredientes, las equivalencias y la preparación: ${terms.join(', ')}. No escribas esa palabra ni para aclarar que no va. Incorrecto: "con nopales... no, con calabacita". Correcto: "con calabacita", sin nombrar lo prohibido. Sustituye por otro alimento de mercado de la misma sección.`
}

function tidy(text) {
  let out = String(text || '')
  out = out.replace(/\s+/g, ' ')
  out = out.replace(/\s+([,.;:])/g, '$1')
  out = out.replace(/([,.;:]){2,}/g, '$1')
  out = out.replace(/\(\s*\)/g, '')
  out = out.replace(/\b(con|de)\s+(y|e)\s+/gi, '$1 ')
  out = out.replace(/\b(y|e)\s+(y|e)\b/gi, '$1')
  out = out.replace(/\s+\b(con|de|y|e)\s*([,.]|$)/gi, '$2')
  out = out.replace(/\(\s*([,.)])/g, '$1')
  out = out.replace(/([,.(])\s*\)/g, '$1')
  out = out.replace(/\b(si no hay|en lugar de|no uses|no use|sin)\s*,?\s*/gi, ' ')
  out = out.replace(/^[,.\s]+|[,.\s]+$/g, '')
  out = out.replace(/\s{2,}/g, ' ')
  out = out.trim()
  if (out.length < 4) return ''
  return out.charAt(0).toUpperCase() + out.slice(1)
}

export function scrubText(text, terms) {
  let out = String(text || '')
  if (!out || !terms?.length || !textHasTerm(out, terms)) return out
  const variants = []
  for (const term of terms) {
    for (const stem of stemsOf(term)) variants.push(stem)
  }
  variants.sort((a, b) => b.length - a.length)
  const seen = new Set()
  for (const variant of variants) {
    if (seen.has(variant)) continue
    seen.add(variant)
    const body = flex(variant)
    const correction = new RegExp(
      `${body}(?:[^.;\\n]{0,40}?)(?:\\.{2,}|…|,)?\\s*no,?\\s*con\\s+`,
      'gi',
    )
    out = out.replace(correction, '')
    const bare = new RegExp(`(^|[^a-z0-9áéíóúüñ])${body}(?=$|[^a-z0-9áéíóúüñ])`, 'gi')
    out = out.replace(bare, '$1')
  }
  return tidy(out)
}

function mealBlob(meal) {
  const ings = (meal?.ingredientes || []).map((ing) => `${ing?.item || ''} ${ing?.medida || ''}`)
  return [meal?.platillo, meal?.porcion, meal?.equivalentes, meal?.tip, ...ings].filter(Boolean).join(' · ')
}

export function mealHits(meal, terms) {
  if (!terms?.length) return []
  const hits = []
  const fields = [
    meal?.platillo,
    meal?.porcion,
    meal?.equivalentes,
    meal?.tip,
    ...(meal?.ingredientes || []).map((ing) => `${ing?.item || ''} ${ing?.medida || ''}`),
  ]
  for (const field of fields) {
    for (const term of terms) {
      if (textHasTerm(field, [term]) && !hits.includes(term)) hits.push(term)
    }
  }
  return hits
}

function nameWeakened(original, cleaned) {
  if (stripAccents(original) === stripAccents(cleaned)) return false
  const words = String(cleaned || '').split(/\s+/).filter((word) => word.length > 2)
  return words.length < 2
}

export function scrubMeal(meal, terms) {
  if (!meal || !terms?.length) return meal
  const ingredientes = (meal.ingredientes || []).filter((ing) => !textHasTerm(`${ing?.item || ''} ${ing?.medida || ''}`, terms))
  const platillo = scrubText(meal.platillo, terms)
  return {
    ...meal,
    platillo: nameWeakened(meal.platillo, platillo) ? 'Platillo casero ajustado' : platillo,
    porcion: scrubText(meal.porcion, terms),
    equivalentes: scrubText(meal.equivalentes, terms),
    tip: scrubText(meal.tip, terms),
    ingredientes,
  }
}

export function sanitizeMeals(comidas, terms) {
  return (comidas || []).map((meal) => scrubMeal(meal, terms))
}

export function exclusionsRemain(comidas, terms) {
  return (comidas || []).some((meal) => mealHits(meal, terms).length > 0)
}
