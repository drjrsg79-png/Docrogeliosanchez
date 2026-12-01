import assert from 'node:assert/strict'
import test from 'node:test'
import { buildShoppingList, calcDietTargets, energyKcal, reconcileDay } from './dietTargets.js'
import {
  exclusionInstruction,
  exclusionsRemain,
  isEmptyAllergy,
  mealHits,
  parseExclusions,
  scrubMeal,
  scrubText,
} from './foodExclusions.js'
import { isConcreteWatchUrl, rankRecipeVideos, SIN_VIDEO, watchUrl } from './recipeVideo.js'
import { fetchDietSegment, mensajeCorte, motivoAmable } from './dietRequest.js'
import { assemblePlan, daysToKeep, dietInputSignature } from './dietWeek.js'
import { formatShoppingListText, storeLinks, whatsappListUrl } from './shoppingShare.js'

const NARRATE = 'Huevos revueltos con nopales... no, con calabacita y claras'

test('sin nopales no se interpreta como otra cosa y «No» no es una alergia', () => {
  assert.deepEqual(parseExclusions('No', 'Sin nopales'), ['nopales'])
  assert.equal(isEmptyAllergy('No'), true)
  assert.equal(isEmptyAllergy('ninguna'), true)
  assert.deepEqual(parseExclusions('', 'prefiero comida casera'), [])
  assert.deepEqual(parseExclusions('lactosa, cacahuate', ''), ['lactosa', 'cacahuate'])
  assert.deepEqual(parseExclusions('', 'no como res ni cerdo'), ['res', 'cerdo'])
  assert.match(exclusionInstruction(['nopales']), /PROHIBIDO/)
  assert.match(exclusionInstruction(['nopales']), /no, con calabacita/)
})

test('quita el nopal del nombre narrado, ingredientes, equivalencia y preparación', () => {
  const meal = scrubMeal({
    tipo: 'desayuno',
    platillo: NARRATE,
    porcion: '1 taza de nopales y 2 claras',
    equivalentes: 'Si no hay nopales, usa calabacita',
    tip: 'No uses nopal.',
    ingredientes: [
      { item: 'Nopales', medida: '1 taza', gramos: 80 },
      { item: 'Calabacita', medida: '1 taza', gramos: 150 },
      { item: 'Clara de huevo', medida: '3 piezas', gramos: 100 },
    ],
  }, ['nopales'])
  const packed = JSON.stringify(meal).toLowerCase()
  assert.equal(packed.includes('nopal'), false)
  assert.match(meal.platillo, /calabacita/i)
  assert.match(meal.platillo, /claras/i)
  assert.equal(meal.platillo.includes('no, con'), false)
  assert.doesNotMatch(meal.tip, /no uses|nopal/i)
  assert.match(meal.equivalentes, /calabacita/i)
  assert.doesNotMatch(meal.equivalentes, /si no hay|nopal/i)
  assert.deepEqual(meal.ingredientes.map((ing) => ing.item), ['Calabacita', 'Clara de huevo'])
  assert.equal(mealHits(meal, ['nopales']).length, 0)
})

test('otras formas de escribir nopal también salen', () => {
  for (const name of ['Ensalada de nopalitos y jitomate', 'Nópales asados con queso', 'Tacos de NOPAL']) {
    const cleaned = scrubText(name, ['nopales'])
    assert.equal(cleaned.toLowerCase().includes('nopal'), false, name)
  }
  const weakened = scrubMeal({ platillo: 'Nopales asados', ingredientes: [{ item: 'Nopal', medida: '1 pieza' }] }, ['nopales'])
  assert.equal(weakened.platillo, 'Platillo casero ajustado')
  assert.equal(JSON.stringify(weakened).toLowerCase().includes('nopal'), false)
})

test('la lista suma cantidades y no mete el alimento excluido', () => {
  const dias = [
    {
      dia: 'Lunes',
      comidas: [{
        ingredientes: [
          { item: 'Calabacita', medida: '1 taza', gramos: 150, seccion: 'Verduras y hortalizas' },
          { item: 'Nopales', medida: '1 taza', gramos: 80, seccion: 'Verduras y hortalizas' },
          { item: 'Huevo', medida: '2 piezas', gramos: 100, seccion: 'Proteínas' },
        ],
      }],
    },
    {
      dia: 'Martes',
      comidas: [{
        ingredientes: [
          { item: 'calabacita', medida: '1 taza', gramos: 150, seccion: 'Verduras' },
          { item: 'cucharadita de aceite', medida: '1 cucharadita', gramos: 5, seccion: 'Grasas' },
        ],
      }],
    },
  ]
  const groups = buildShoppingList(dias, ['nopales'])
  const packed = JSON.stringify(groups).toLowerCase()
  assert.equal(packed.includes('nopal'), false)
  const verduras = groups.find((group) => group.seccion === 'Verduras y hortalizas')
  assert.equal(verduras.items.length, 1)
  assert.match(verduras.items[0].detalle, /2 tazas/)
  assert.match(verduras.items[0].detalle, /300 g/)
  assert.match(verduras.items[0].detalle, /en la semana/)
  const grasas = groups.find((group) => group.seccion === 'Grasas y oleaginosas')
  assert.match(grasas.items[0].detalle, /cucharadita/)
  assert.doesNotMatch(grasas.items[0].detalle, /cucharadas en la semana/)
})

test('las fracciones no se cuentan como el número de abajo', () => {
  const dias = [{
    dia: 'Lunes',
    comidas: [{
      ingredientes: [
        { item: 'Arroz', medida: '1/2 taza', gramos: 80, seccion: 'Cereales' },
        { item: 'Arroz', medida: '1/2 taza', gramos: 80, seccion: 'Cereales' },
        { item: 'Cebolla', medida: '1/4 pieza', gramos: 30, seccion: 'Verduras' },
        { item: 'Yogur', medida: '3/4 de taza', gramos: 180, seccion: 'Lácteos' },
      ],
    }],
  }]
  const groups = buildShoppingList(dias)
  const arroz = groups.find((group) => group.seccion === 'Cereales y tubérculos').items[0]
  const cebolla = groups.find((group) => group.seccion === 'Verduras y hortalizas').items[0]
  const yogur = groups.find((group) => group.seccion === 'Lácteos').items[0]
  assert.match(arroz.detalle, /1 taza/)
  assert.match(arroz.detalle, /160 g/)
  assert.doesNotMatch(arroz.detalle, /2 tazas|4 tazas/)
  assert.match(cebolla.detalle, /1\/4 pieza/)
  assert.match(yogur.detalle, /3\/4 taza/)
})

test('copiar, WhatsApp y tiendas', () => {
  const text = formatShoppingListText([
    { seccion: 'Verduras y hortalizas', items: [{ item: 'Calabacita', detalle: '2 tazas en la semana' }] },
  ], { daysReady: 7 })
  assert.match(text, /Lista de compras de la semana/)
  assert.match(text, /CALABACITA|Calabacita/)
  assert.match(text, /no se llena solo/)
  const partial = formatShoppingListText([{ seccion: 'Frutas', items: [{ item: 'Manzana', detalle: '3 piezas en la semana' }] }], { daysReady: 2 })
  assert.match(partial, /2 de 7/)
  const wa = whatsappListUrl(text)
  assert.match(wa, /^https:\/\/wa\.me\/\?text=/)
  assert.equal(wa.includes('5569320331'), false)
  assert.equal(wa.includes('5215569320331'), false)
  const links = storeLinks('Chile serrano')
  assert.match(links.walmart, /^https:\/\/www\.walmart\.com\.mx\/search\?q=Chile%20serrano$/)
  assert.match(links.chedraui, /^https:\/\/www\.chedraui\.com\.mx\/Chile%20serrano\?_q=Chile%20serrano&map=ft$/)
  assert.equal(links.chedraui.includes('/search'), false)
  assert.match(links.rappi, /^https:\/\/www\.rappi\.com\.mx\/search\?query=Chile%20serrano$/)
})

test('reanuda solo el plan incompleto con los mismos datos', () => {
  const profile = { allergies: 'No', food_preferences: 'Sin nopales', current_weight: '92', height_cm: '177', diabetes_type: 'prediabetes', budget_level: 'accesible' }
  const goal = 'Bajar de peso y marcar músculos'
  const firma = dietInputSignature(profile, goal)
  const meal = (tipo, platillo) => ({ tipo, platillo, calorias: 100, carbohidratos_g: 10, proteina_g: 8, grasas_g: 4, ingredientes: [] })
  const day = (dia) => ({
    dia,
    comidas: ['desayuno', 'colacion_manana', 'comida', 'colacion_tarde', 'cena'].map((tipo) => meal(tipo, `${dia} ${tipo}`)),
  })
  const partial = { firma, incompleto: true, dias: [day('Lunes'), day('Martes')] }
  assert.deepEqual(daysToKeep(partial, firma).map((item) => item.dia), ['Lunes', 'Martes'])
  assert.deepEqual(daysToKeep({ ...partial, incompleto: false }, firma), [])
  assert.deepEqual(daysToKeep(partial, dietInputSignature({ ...profile, food_preferences: 'Sin huevo' }, goal)), [])
})

test('el plan armado no conserva nopales ni la frase no, con', () => {
  const plan = assemblePlan({
    targets: { calorias_diarias: 1600, carbohidratos_g: 160, proteina_g: 90, grasas_g: 50, resumen: 'Plan' },
    profile: { allergies: 'No', food_preferences: 'Sin nopales' },
    goal: 'Bajar de peso',
    dias: [{
      dia: 'Lunes',
      comidas: [{
        tipo: 'desayuno',
        platillo: NARRATE,
        porcion: '2 claras',
        equivalentes: 'calabacita en lugar de nopales',
        tip: 'Saltéalo.',
        calorias: 200,
        carbohidratos_g: 8,
        proteina_g: 16,
        grasas_g: 6,
        ingredientes: [
          { item: 'Nopalitos', medida: '1 taza', gramos: 80 },
          { item: 'Calabacita', medida: '1 taza', gramos: 150 },
        ],
      }],
    }],
  })
  const visible = JSON.stringify({
    dias: plan.dias,
    lista: plan.lista_compras,
    recomendaciones: plan.recomendaciones,
    resumen: plan.resumen,
  }).toLowerCase()
  assert.equal(visible.includes('nopal'), false)
  assert.equal(visible.includes('no, con'), false)
  assert.equal(exclusionsRemain(plan.dias[0].comidas, plan.exclusiones), false)
  assert.deepEqual(plan.exclusiones, ['nopales'])
})

test('el error de Safari no se muestra en inglés', () => {
  const err = new Error('Fetch is aborted')
  err.name = 'AbortError'
  assert.equal(motivoAmable(err), 'la espera se cortó en este teléfono')
  const text = mensajeCorte(0, 'Lunes', err)
  assert.match(text, /0 de 7 días/)
  assert.match(text, /Lunes/)
  assert.doesNotMatch(text, /fetch is aborted/i)
  assert.match(mensajeCorte(2, 'Miércoles', err), /continuar desde Miércoles/)
})

function fakeVisibility(hidden) {
  let isHidden = hidden
  const listeners = new Set()
  return {
    get hidden() { return isHidden },
    setHidden(value) {
      isHidden = value
      listeners.forEach((fn) => fn())
    },
    subscribe(fn) { listeners.add(fn) },
    unsubscribe(fn) { listeners.delete(fn) },
  }
}

test('no aborta la petición mientras la pantalla está oculta', async () => {
  const visibility = fakeVisibility(true)
  let aborted = false
  let finish
  const pending = fetchDietSegment({ day: 'Lunes' }, {
    timeoutMs: 30,
    visibility,
    fetchImpl: (_url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        aborted = true
        const err = new Error('Fetch is aborted')
        err.name = 'AbortError'
        reject(err)
      })
      finish = () => resolve(new Response(JSON.stringify({ comidas: [] }), { status: 200 }))
    }),
  })
  await new Promise((resolve) => setTimeout(resolve, 45))
  assert.equal(aborted, false)
  visibility.setHidden(false)
  finish()
  const data = await pending
  assert.deepEqual(data, { comidas: [] })
})

test('sí aborta si la pantalla sigue visible y se vence el tiempo', async () => {
  const visibility = fakeVisibility(false)
  await assert.rejects(
    () => fetchDietSegment({ day: 'Lunes' }, {
      timeoutMs: 20,
      visibility,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('Fetch is aborted')
          err.name = 'AbortError'
          reject(err)
        })
      }),
    }),
    (err) => err.name === 'AbortError',
  )
})

function anthropic(text) {
  return new Response(JSON.stringify({
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
  }), { status: 200 })
}

function meal(tipo, platillo, ingredients, extra = {}) {
  return {
    t: tipo,
    p: platillo,
    po: extra.po || '1 taza',
    i: ingredients,
    k: 200,
    h: 10,
    pr: 12,
    g: 7,
    e: extra.e || '1 equivalente',
    s: extra.s || 'Cocina en casa.',
  }
}

const BAD = JSON.stringify({
  c: [
    meal('desayuno', NARRATE, [
      ['Nopales', '1 taza', 80, 'Verduras y hortalizas'],
      ['Calabacita', '1 taza', 150, 'Verduras y hortalizas'],
      ['Clara de huevo', '3 piezas', 100, 'Proteínas'],
    ], { e: 'nopales o calabacita', s: 'Sin nopal, mejor calabacita.' }),
    meal('colacion_manana', 'Manzana', [['Manzana', '1 pieza', 120, 'Frutas']]),
  ],
})

const CLEAN = JSON.stringify({
  c: [
    meal('desayuno', 'Huevos revueltos con calabacita y claras', [
      ['Calabacita', '1 taza', 150, 'Verduras y hortalizas'],
      ['Clara de huevo', '3 piezas', 100, 'Proteínas'],
    ]),
    meal('colacion_manana', 'Manzana', [['Manzana', '1 pieza', 120, 'Frutas']]),
  ],
})

const ONLY_NOPAL = JSON.stringify({
  c: [
    meal('desayuno', 'Nopales asados', [['Nopales', '1 taza', 100, 'Verduras y hortalizas']]),
    meal('colacion_manana', 'Manzana', [['Manzana', '1 pieza', 120, 'Frutas']]),
  ],
})

test('la función regenera o limpia y no devuelve nopales', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key'
  const mod = await import('../../netlify/functions/generate-diet-day.js')
  const original = globalThis.fetch
  try {
    const scripts = [BAD, CLEAN]
    const bodies = []
    globalThis.fetch = async (_url, init) => {
      bodies.push(JSON.parse(init.body))
      return anthropic(scripts.shift() || CLEAN)
    }
    const res = await mod.default(new Request('https://example.test/generate-diet-day', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        day: 'Lunes',
        segment: 'manana',
        preferences: 'Sin nopales',
        allergies: 'No',
        budget: 'accesible',
        goal: 'Bajar de peso y marcar músculos',
        diabetesType: 'prediabetes',
        caloriasDiarias: 1600,
        macros: { carbohidratos_g: 160, proteina_g: 90, grasas_g: 50 },
      }),
    }))
    const data = await res.json()
    assert.equal(res.status, 200)
    const packed = JSON.stringify(data).toLowerCase()
    assert.equal(packed.includes('nopal'), false)
    assert.match(data.comidas[0].platillo, /calabacita/i)
    assert.match(bodies[0].system, /PROHIBIDO/)
    assert.doesNotMatch(bodies[0].system, /Excluir: No/)
    assert.ok(bodies.length >= 2)

    const bothBad = [BAD, BAD]
    globalThis.fetch = async () => anthropic(bothBad.shift() || CLEAN)
    const scrubbed = await mod.default(new Request('https://example.test/generate-diet-day', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({ day: 'Martes', segment: 'manana', preferences: 'Sin nopales', allergies: 'No' }),
    }))
    const scrubbedData = await scrubbed.json()
    assert.equal(scrubbed.status, 200)
    assert.equal(JSON.stringify(scrubbedData).toLowerCase().includes('nopal'), false)
    assert.match(scrubbedData.comidas[0].platillo, /calabacita/i)

    const only = [ONLY_NOPAL, ONLY_NOPAL]
    globalThis.fetch = async () => anthropic(only.shift() || ONLY_NOPAL)
    const rejected = await mod.default(new Request('https://example.test/generate-diet-day', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({ day: 'Miércoles', segment: 'manana', preferences: 'Sin nopales', allergies: 'No' }),
    }))
    const rejectedData = await rejected.json()
    assert.equal(rejected.status, 500)
    assert.match(rejectedData.error, /alimento que pediste evitar/)
  } finally {
    globalThis.fetch = original
  }
})

test('las kcal de cada tiempo salen de sus macros y el día se acerca a la meta', () => {
  const targets = calcDietTargets({
    current_weight: 92,
    height_cm: 177,
    weight_goal_kg: 88,
    diabetes_type: 'prediabetes',
  }, 'Bajar de peso y marcar músculos')
  assert.equal(targets.calorias_diarias, 1870)
  const meal = (tipo, hc, prot, fat, foods) => ({
    tipo,
    platillo: tipo === 'desayuno' ? 'Picadillo de pavo con papa' : `Platillo ${tipo}`,
    porcion: 'porción del modelo',
    calorias: 470,
    carbohidratos_g: hc,
    proteina_g: prot,
    grasas_g: fat,
    ingredientes: foods,
    video: { url: 'https://www.youtube.com/watch?v=MApjmL_6xlA', titulo: 'Picadillo', canal: 'Elideth' },
  })
  const day = reconcileDay({
    dia: 'Lunes',
    comidas: [
      meal('desayuno', 30, 40, 18, [
        { item: 'Pavo molido', medida: '150 g', gramos: 150, seccion: 'Proteínas' },
        { item: 'Papa', medida: '100 g', gramos: 100, seccion: 'Cereales y tubérculos' },
      ]),
      meal('colacion_manana', 12, 18, 8, [{ item: 'Manzana', medida: '1 pieza', gramos: 150, seccion: 'Frutas' }]),
      meal('comida', 50, 36, 20, [
        { item: 'Pechuga de pollo', medida: '150 g', gramos: 150, seccion: 'Proteínas' },
        { item: 'Arroz', medida: '1/2 taza', gramos: 80, seccion: 'Cereales y tubérculos' },
      ]),
      meal('colacion_tarde', 16, 12, 8, [{ item: 'Yogur natural', medida: '3/4 taza', gramos: 180, seccion: 'Lácteos' }]),
      meal('cena', 40, 28, 17, [
        { item: 'Tortilla de maíz', medida: '2 piezas', gramos: 60, seccion: 'Cereales y tubérculos' },
        { item: 'Pollo deshebrado', medida: '100 g', gramos: 100, seccion: 'Proteínas' },
      ]),
    ],
  }, targets)
  for (const comida of day.comidas) {
    assert.equal(comida.calorias, energyKcal(comida.carbohidratos_g, comida.proteina_g, comida.grasas_g))
  }
  const totals = day.comidas.reduce((sum, comida) => ({
    calorias: sum.calorias + comida.calorias,
    carbohidratos_g: sum.carbohidratos_g + comida.carbohidratos_g,
    proteina_g: sum.proteina_g + comida.proteina_g,
    grasas_g: sum.grasas_g + comida.grasas_g,
  }), { calorias: 0, carbohidratos_g: 0, proteina_g: 0, grasas_g: 0 })
  assert.equal(totals.calorias, energyKcal(totals.carbohidratos_g, totals.proteina_g, totals.grasas_g))
  assert.ok(Math.abs(totals.carbohidratos_g - 196) < Math.abs(148 - 196), `HC ${totals.carbohidratos_g}`)
  assert.ok(Math.abs(totals.proteina_g - 103) < Math.abs(140 - 103), `P ${totals.proteina_g}`)
  assert.ok(Math.abs(totals.calorias - 1870) < 150, `kcal ${totals.calorias}`)
  assert.equal(day.comidas[0].calorias, energyKcal(day.comidas[0].carbohidratos_g, day.comidas[0].proteina_g, day.comidas[0].grasas_g))
  assert.notEqual(day.comidas[0].calorias, 470)
  assert.equal(day.comidas[0].video.url.includes('watch?v='), true)
  assert.ok(day.comidas[0].ingredientes.find((item) => item.item === 'Papa').gramos > 100)
  assert.ok(day.comidas[0].ingredientes.find((item) => item.item === 'Pavo molido').gramos < 150)
})

test('el video de la receta es un watch concreto y no uno con nopal ni azúcar', () => {
  const context = {
    platillo: 'Tinga de pollo con calabacita',
    exclusions: ['nopales'],
    diabetes: true,
  }
  const ranked = rankRecipeVideos([
    { id: '5hkWR5K8TBk', title: 'tinga de pollo y nopal', channel: 'Chef', seconds: 194, description: 'con nopales' },
    { id: 'DD6vtQku9_Q', title: 'CÓMO HACER TINGA DE POLLO', channel: 'Vicky Receta Fácil', seconds: 621, description: 'pollo, jitomate y cebolla' },
    { id: 'pastelchoc1', title: 'Pastel de chocolate con mucha azúcar', channel: 'Postres', seconds: 480, description: 'azúcar y chocolate' },
    { id: 'corto000001', title: 'Tinga de pollo en 20 segundos', channel: 'Shorts', seconds: 20, description: 'pollo' },
    { id: 'noesunid__', title: 'Tinga de pollo', channel: 'X', seconds: 300, description: 'pollo' },
  ], context)
  assert.equal(ranked[0].id, 'DD6vtQku9_Q')
  assert.equal(ranked.some((item) => /nopal/i.test(item.title)), false)
  assert.equal(isConcreteWatchUrl(watchUrl(ranked[0].id)), true)
  assert.equal(isConcreteWatchUrl('https://www.youtube.com/results?search_query=tinga'), false)
  assert.match(SIN_VIDEO, /No encontré un video/)
  const fruta = rankRecipeVideos([
    { id: 'mielmanzan1', title: 'Manzana con miel y azúcar', channel: 'Dulce', seconds: 180, description: 'mucha miel' },
  ], { platillo: 'Manzana con canela', exclusions: [], diabetes: true })
  assert.equal(fruta.length, 0)
  const promo = rankRecipeVideos([
    {
      id: 'MApjmL_6xlA',
      title: 'TINGA DE POLLO fácil',
      channel: 'Rashel',
      seconds: 292,
      description: 'Tinga de pollo con jitomate. Receta de donas • DONAS DE AZÚCAR',
    },
  ], context)
  assert.equal(promo[0]?.id, 'MApjmL_6xlA')
  const conNopal = rankRecipeVideos([
    {
      id: 'DD6vtQku9_Q',
      title: 'CÓMO HACER TINGA DE POLLO',
      channel: 'Vicky',
      seconds: 621,
      description: 'Ingredientes: pollo y nopales picados.',
    },
  ], context)
  assert.equal(conNopal.length, 0)
  const otraPreparacion = rankRecipeVideos([
    { id: 'vo8FHtClJrY', title: 'Agua de jicama con limón', channel: 'Rosy', seconds: 180, description: 'agua fresca' },
    { id: 'mheBc1GQ7yM', title: 'Té de manzana y canela', channel: 'Dietas', seconds: 200, description: 'té' },
  ], { platillo: 'Jícama con limón', exclusions: ['nopales'], diabetes: true })
  assert.equal(otraPreparacion.length, 0)
})
