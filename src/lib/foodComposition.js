// Gramos de macronutrientes por 100 g de alimento cocido o listo para comer.
// Alineados al Sistema Mexicano de Alimentos Equivalentes
// (Pérez-Lizaur AB, Palacios González B. SMAE, 4.ª ed.) y a las porciones
// de referencia del INCMNSZ. La energía de cada tiempo es siempre
// 4·HC + 4·proteína + 9·grasa, calculada después de fijar los gramos.

const FOODS = [
  { id: 'aceite', keys: ['aceite'], hc: 0, prot: 0, fat: 100, role: 'fat', min: 0, max: 15, step: 5 },
  { id: 'aguacate', keys: ['aguacate'], hc: 2, prot: 2, fat: 15, role: 'fat', min: 10, max: 60, step: 10 },
  { id: 'nuez', keys: ['nuez', 'almendra', 'cacahuate'], hc: 16, prot: 20, fat: 50, role: 'fat', min: 5, max: 25, step: 5 },
  { id: 'queso', keys: ['queso', 'panela', 'requeson'], hc: 3, prot: 18, fat: 8, role: 'dairy', min: 20, max: 40, step: 10 },
  { id: 'yogur', keys: ['yogur', 'yogurt'], hc: 5, prot: 4, fat: 2, role: 'dairy', min: 100, max: 180, step: 20 },
  { id: 'leche', keys: ['descremada', 'leche'], hc: 5, prot: 3.4, fat: 1, role: 'dairy', min: 100, max: 240, step: 40 },
  { id: 'clara', keys: ['clara'], hc: 1, prot: 11, fat: 0.2, role: 'prot', min: 30, max: 100, step: 30 },
  { id: 'huevo', keys: ['huevo'], hc: 1, prot: 13, fat: 10, role: 'prot', min: 50, max: 150, step: 50 },
  { id: 'atun', keys: ['atun'], hc: 0, prot: 25, fat: 1, role: 'prot', min: 60, max: 120, step: 20 },
  { id: 'camaron', keys: ['camaron'], hc: 1, prot: 24, fat: 1, role: 'prot', min: 60, max: 120, step: 20 },
  { id: 'pavo', keys: ['pavo'], hc: 0, prot: 29, fat: 2, role: 'prot', min: 40, max: 120, step: 10 },
  { id: 'pollo', keys: ['pollo', 'pechuga'], hc: 0, prot: 31, fat: 3.6, role: 'prot', min: 50, max: 140, step: 10 },
  { id: 'res', keys: ['res', 'bistec'], hc: 0, prot: 28, fat: 6, role: 'prot', min: 50, max: 120, step: 10 },
  { id: 'cerdo', keys: ['cerdo', 'puerco', 'lomo'], hc: 0, prot: 27, fat: 6, role: 'prot', min: 50, max: 120, step: 10 },
  { id: 'pescado', keys: ['pescado', 'filete'], hc: 0, prot: 20, fat: 2, role: 'prot', min: 80, max: 150, step: 20 },
  { id: 'tortilla', keys: ['tortilla', 'tostada'], hc: 48, prot: 6, fat: 3, role: 'carb', min: 30, max: 120, step: 15 },
  { id: 'arroz', keys: ['arroz'], hc: 28, prot: 2.5, fat: 0.3, role: 'carb', min: 40, max: 120, step: 20 },
  { id: 'avena', keys: ['avena'], hc: 12, prot: 2.5, fat: 1.5, role: 'carb', min: 80, max: 180, step: 20 },
  { id: 'papa', keys: ['papa'], hc: 17, prot: 2, fat: 0.1, role: 'carb', min: 50, max: 150, step: 25 },
  { id: 'frijol', keys: ['frijol', 'lenteja', 'garbanzo'], hc: 20, prot: 8, fat: 0.5, role: 'carb', min: 40, max: 100, step: 20 },
  { id: 'leguminosa-seca', keys: ['lenteja cruda', 'frijol crudo', 'garbanzo crudo', 'lenteja seca'], hc: 60, prot: 24, fat: 1, role: 'carb', min: 20, max: 50, step: 10 },
  { id: 'elote', keys: ['elote'], hc: 19, prot: 3, fat: 1.2, role: 'carb', min: 40, max: 150, step: 20 },
  { id: 'pozole', keys: ['pozolero', 'pozole', 'maiz'], hc: 18, prot: 3, fat: 1, role: 'carb', min: 50, max: 160, step: 20 },
  { id: 'mole', keys: ['mole'], hc: 12, prot: 4, fat: 10, role: 'carb', min: 30, max: 80, step: 10 },
  { id: 'gelatina', keys: ['gelatina'], hc: 2, prot: 2, fat: 0, role: 'veg', min: 50, max: 120, step: 10 },
  { id: 'platano', keys: ['platano'], hc: 23, prot: 1.1, fat: 0.3, role: 'carb', min: 50, max: 120, step: 20 },
  { id: 'manzana', keys: ['manzana', 'pera'], hc: 14, prot: 0.3, fat: 0.2, role: 'carb', min: 80, max: 160, step: 20 },
  { id: 'citrico', keys: ['naranja', 'mandarina', 'toronja'], hc: 9, prot: 0.8, fat: 0.1, role: 'carb', min: 80, max: 160, step: 20 },
  { id: 'fruta', keys: ['papaya', 'mango', 'fresa', 'melon', 'pina', 'fruta'], hc: 10, prot: 0.6, fat: 0.2, role: 'carb', min: 80, max: 160, step: 20 },
  { id: 'jitomate', keys: ['jitomate', 'tomate'], hc: 4, prot: 0.9, fat: 0.2, role: 'veg', min: 30, max: 100, step: 10 },
  { id: 'cebolla', keys: ['cebolla'], hc: 9, prot: 1.1, fat: 0.1, role: 'veg', min: 15, max: 50, step: 10 },
  { id: 'chile', keys: ['poblano', 'chile'], hc: 5, prot: 1, fat: 0.2, role: 'veg', min: 20, max: 80, step: 10 },
  { id: 'calabacita', keys: ['calabacita', 'calabaza', 'chayote'], hc: 3.5, prot: 1.2, fat: 0.2, role: 'veg', min: 40, max: 150, step: 10 },
  { id: 'hoja', keys: ['lechuga', 'espinaca', 'pepino', 'jicama'], hc: 3, prot: 1, fat: 0.2, role: 'veg', min: 30, max: 120, step: 10 },
]

const FALLBACK = { id: 'otro', hc: 4, prot: 1, fat: 0.3, role: 'veg', min: 20, max: 80, step: 10 }

function strip(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function keyHits(text, key) {
  return new RegExp(`(^|[^a-z])${key}s?([^a-z]|$)`).test(text)
}

function foodsInName(name) {
  const text = strip(name)
  const hits = FOODS.filter((food) => food.keys.some((key) => keyHits(text, key)))
  const namedFat = /^(aceite|aguacate|nueces|nuez|almendras|almendra|cacahuates|cacahuate)\b/.test(text.trim())
  const withoutFat = namedFat ? [] : hits.filter((food) => food.role !== 'fat')
  const chosen = withoutFat.length ? withoutFat : hits
  if (chosen.some((food) => food.id === 'pavo') && text.includes('pavo')) {
    return chosen.filter((food) => food.id !== 'pollo')
  }
  if (!/pescado|atun|camaron|salmon/.test(text)) {
    const landed = chosen.filter((food) => food.id !== 'pescado')
    if (landed.length) return landed
  }
  return chosen
}

export function matchFood(name) {
  const text = strip(name)
  const hits = foodsInName(name)
  if (!hits.length) return { ...FALLBACK }
  const matchedLength = (food) => Math.max(...food.keys.filter((key) => keyHits(text, key)).map((key) => key.length))
  return hits.slice().sort((a, b) => matchedLength(b) - matchedLength(a))[0]
}

function round1(value) {
  return Math.round(value * 10) / 10
}

export function contribution(food, grams) {
  const portion = Number(grams) || 0
  const hc = (food.hc * portion) / 100
  const prot = (food.prot * portion) / 100
  const fat = (food.fat * portion) / 100
  return {
    hc: round1(hc),
    prot: round1(prot),
    fat: round1(fat),
    kcal: 4 * hc + 4 * prot + 9 * fat,
  }
}

function mealFromIngredients(ingredients) {
  const detailed = ingredients.map((ingredient) => {
    const food = ingredient.food || matchFood(ingredient.item)
    const aporte = contribution(food, ingredient.gramos)
    return { ...ingredient, foodId: food.id, aporte, medida: `${ingredient.gramos} g` }
  })
  const hc = Math.round(detailed.reduce((sum, item) => sum + item.aporte.hc, 0))
  const prot = Math.round(detailed.reduce((sum, item) => sum + item.aporte.prot, 0))
  const fat = Math.round(detailed.reduce((sum, item) => sum + item.aporte.fat, 0))
  return {
    ingredientes: detailed,
    carbohidratos_g: hc,
    proteina_g: prot,
    grasas_g: fat,
    calorias: 4 * hc + 4 * prot + 9 * fat,
    porcion: detailed.map((item) => `${item.item}: ${item.gramos} g`).join('; '),
    equivalentes: '',
  }
}

function prepareIngredient(ingredient) {
  const food = matchFood(ingredient.item || '')
  const grams = Number(ingredient.gramos)
  const written = Number.isFinite(grams) && grams > 0 ? Math.round(grams) : 0
  const gramos = written || (food.id === 'otro' ? 0 : food.min)
  return { ...ingredient, gramos, food }
}

function dayTotals(meals) {
  return meals.reduce((sum, meal) => ({
    hc: sum.hc + meal.carbohidratos_g,
    prot: sum.prot + meal.proteina_g,
    fat: sum.fat + meal.grasas_g,
    kcal: sum.kcal + meal.calorias,
  }), { hc: 0, prot: 0, fat: 0, kcal: 0 })
}

function nutrientValue(totals, nutrient) {
  if (nutrient === 'carb') return totals.hc
  if (nutrient === 'prot') return totals.prot
  return totals.fat
}

function nutrientTarget(targets, nutrient) {
  if (nutrient === 'carb') return targets.carbohidratos_g || 0
  if (nutrient === 'prot') return targets.proteina_g || 0
  return targets.grasas_g || 0
}

function recompute(meals) {
  return meals.map((meal) => {
    const counted = mealFromIngredients(meal.ingredientes)
    return { ...meal, ...counted }
  })
}

function candidates(meals, nutrient, direction) {
  const list = []
  meals.forEach((meal, mealIndex) => {
    meal.ingredientes.forEach((ingredient, ingredientIndex) => {
      const food = ingredient.food
      if (!food || food.role === 'veg') return
      const serves = food.role === nutrient
        || (food.role === 'dairy' && (nutrient === 'prot' || nutrient === 'fat'))
        || (food.role === 'carb' && nutrient === 'carb')
      if (!serves) return
      const next = ingredient.gramos + direction * food.step
      if (next < food.min || next > food.max) return
      const density = nutrient === 'carb' ? food.hc : nutrient === 'prot' ? food.prot : food.fat
      list.push({ mealIndex, ingredientIndex, density, step: food.step })
    })
  })
  list.sort((a, b) => b.density - a.density)
  return list
}

function applyStep(meals, choice, direction) {
  const copy = meals.map((meal) => ({
    ...meal,
    ingredientes: meal.ingredientes.map((ingredient) => ({ ...ingredient })),
  }))
  const ingredient = copy[choice.mealIndex].ingredientes[choice.ingredientIndex]
  ingredient.gramos += direction * choice.step
  return recompute(copy)
}

export function composeDay(day, targets) {
  if (!day?.comidas?.length) return day
  let meals = recompute(day.comidas.map((meal) => ({
    ...meal,
    ingredientes: (meal.ingredientes || []).map(prepareIngredient).filter((item) => item.gramos > 0),
  })))
  const goal = Number(targets?.calorias_diarias) || 0
  if (!goal) {
    return { ...day, comidas: meals, totales: null }
  }
  for (let step = 0; step < 36; step += 1) {
    const totals = dayTotals(meals)
    const gaps = [
      ['carb', (targets.carbohidratos_g || 0) - totals.hc],
      ['prot', (targets.proteina_g || 0) - totals.prot],
      ['fat', (targets.grasas_g || 0) - totals.fat],
    ].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    if (gaps.every(([, gap]) => Math.abs(gap) < 8) && Math.abs(totals.kcal - goal) < goal * 0.08) break
    let moved = false
    for (const [nutrient, gap] of gaps) {
      if (Math.abs(gap) < 4) continue
      const direction = gap > 0 ? 1 : -1
      for (const choice of candidates(meals, nutrient, direction)) {
        const next = applyStep(meals, choice, direction)
        const nextGap = Math.abs(nutrientTarget(targets, nutrient) - nutrientValue(dayTotals(next), nutrient))
        if (nextGap < Math.abs(gap) - 0.4) {
          meals = next
          moved = true
          break
        }
      }
      if (moved) break
    }
    if (!moved) break
  }
  return { ...day, comidas: meals }
}
