import { rateLimitAndSize } from './_shared/guard.mjs'
import { energyKcal, mealCalorieTargets } from '../../src/lib/dietTargets.js'
import {
  exclusionInstruction,
  exclusionsRemain,
  isEmptyAllergy,
  mealHits,
  parseExclusions,
  sanitizeMeals,
} from '../../src/lib/foodExclusions.js'

const SEGMENTS = {
  manana: {
    tipos: ['desayuno', 'colacion_manana'],
    count: 2,
    label: 'desayuno y colación de media mañana',
  },
  tarde: {
    tipos: ['comida', 'colacion_tarde', 'cena'],
    count: 3,
    label: 'comida, colación de media tarde y cena',
  },
  dia: {
    tipos: ['desayuno', 'colacion_manana', 'comida', 'colacion_tarde', 'cena'],
    count: 5,
    label: 'los cinco tiempos del día',
  },
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function extractJson(text) {
  let cleaned = String(text || '').replace(/```json|```/g, '').trim()
  cleaned = cleaned.replace(/[\u0000-\u001F]+/g, ' ')
  const first = cleaned.indexOf('{')
  if (first === -1) throw new Error('sin objeto')
  cleaned = cleaned.slice(first)
  cleaned = cleaned.replace(/,\s*([\]}])/g, '$1')
  try {
    return JSON.parse(cleaned)
  } catch {
    let repaired = cleaned.replace(/,\s*$/, '')
    // If truncated mid-string, close the string before closing brackets.
    const quotes = (repaired.match(/"/g) || []).length
    if (quotes % 2 === 1) repaired += '"'
    const openSq = (repaired.match(/\[/g) || []).length - (repaired.match(/\]/g) || []).length
    const openCu = (repaired.match(/\{/g) || []).length - (repaired.match(/\}/g) || []).length
    repaired += ']'.repeat(Math.max(0, openSq)) + '}'.repeat(Math.max(0, openCu))
    repaired = repaired.replace(/,\s*([\]}])/g, '$1')
    return JSON.parse(repaired)
  }
}

function readApiKey() {
  try {
    if (typeof Netlify !== 'undefined' && Netlify.env?.get) {
      const value = Netlify.env.get('ANTHROPIC_API_KEY')
      if (value) return value
    }
  } catch {
    // Fuera de Netlify se usa la variable de entorno del proceso.
  }
  return process.env.ANTHROPIC_API_KEY || ''
}

function expand(parsed) {
  const raw = parsed.comidas || parsed.c || []
  return {
    comidas: raw.map((c) => {
      const ings = c.ingredientes || c.i || []
      return {
        tipo: c.tipo || c.t,
        platillo: c.platillo || c.p,
        porcion: c.porcion || c.po,
        ingredientes: ings.map((ing) => (
          Array.isArray(ing)
            ? { item: ing[0], medida: ing[1], gramos: ing[2], seccion: ing[3] }
            : ing
        )),
        calorias: c.calorias ?? c.k,
        carbohidratos_g: c.carbohidratos_g ?? c.h,
        proteina_g: c.proteina_g ?? c.pr,
        grasas_g: c.grasas_g ?? c.g,
        equivalentes: c.equivalentes || c.e || '',
        tip: c.tip || c.s || '',
      }
    }),
  }
}

export default async function handler(request) {
  try {
    const limited = rateLimitAndSize(request, { maxPerMin: 80, maxBytes: 80000 })
    if (limited) return limited
    const body = await request.json()
    const {
      day,
      theme,
      goal,
      diabetesType,
      hipertension,
      erc,
      allergies,
      preferences,
      budget,
      currentWeight,
      heightCm,
      caloriasDiarias,
      macros,
      usedDishes,
      segment = 'dia',
    } = body

    const seg = SEGMENTS[segment] || SEGMENTS.dia
    const kcal = caloriasDiarias || 1800
    const hc = macros?.carbohidratos_g || Math.round((kcal * 0.45) / 4)
    const prot = macros?.proteina_g || Math.round((kcal * 0.22) / 4)
    const fat = macros?.grasas_g || Math.round((kcal * 0.33) / 9)
    const tieneDiabetes = diabetesType && diabetesType !== 'ninguna'
    const yaUsados = Array.isArray(usedDishes) && usedDishes.length
      ? `NO repitas estos platillos ya usados: ${usedDishes.join('; ')}.`
      : ''

    const exclusiones = parseExclusions(allergies, preferences)
    const prohibido = exclusionInstruction(exclusiones)
    const condiciones = []
    if (tieneDiabetes) {
      condiciones.push(`Diabetes: ${diabetesType}. Carga glucémica baja o moderada; reparte hidratos; no jugos ni harinas refinadas; tortilla de maíz, avena y fruta entera.`)
    }
    if (hipertension) condiciones.push('Hipertensión: sin sal de mesa ni embutidos; hierbas, ajo y limón.')
    if (erc) condiciones.push('Enfermedad renal crónica: proteína moderada; no abusar de plátano, naranja, jitomate o papa; sin sal añadida.')
    if (prohibido) condiciones.push(prohibido)
    else if (allergies && !isEmptyAllergy(allergies)) condiciones.push(`Excluir: ${allergies}.`)
    if (preferences) condiciones.push(`Preferencias del paciente: ${preferences}. Si pide quitar un alimento, no lo incluyas ni lo menciones.`)
    if (budget === 'accesible') condiciones.push('Ingredientes de mercado, de temporada, accesibles.')
    if (budget === 'moderado') condiciones.push('Ingredientes de supermercado mexicano, sin lujos.')

    const porTiempo = mealCalorieTargets(kcal)
    const tiposList = seg.tipos.join(', ')
    const sumaBloque = seg.tipos.reduce((sum, tipo) => sum + (porTiempo[tipo] || 0), 0)
    const share = (tipo) => (porTiempo[tipo] || 0) / kcal
    const bloque = seg.tipos.map((tipo) => {
      const parte = share(tipo)
      return `${tipo}: cerca de ${Math.round(hc * parte)} g HC, ${Math.round(prot * parte)} g prot y ${Math.round(fat * parte)} g grasa`
    }).join('; ')
    const systemPrompt = `Eres un médico internista y nutriólogo clínico que elabora parte del menú de un día para el consultorio del Dr. José Rogelio Sánchez García, en México. No menciones inteligencia artificial ni que eres un modelo. Responde ÚNICAMENTE un JSON compacto, sin markdown.

Día: "${day}". Bloque: ${seg.label}. Tema: ${theme || 'comida casera mexicana'}.
Objetivo: ${goal || 'alimentación saludable'}. Peso: ${currentWeight || 's/d'} kg. Estatura: ${heightCm || 's/d'} cm.
Meta del DÍA COMPLETO: ${kcal} kcal, que salen de ${hc} g HC, ${prot} g prot y ${fat} g grasa.
Macros de ESTE bloque, que sí debes alcanzar: ${bloque}.
La energía de cada tiempo es 4*h + 4*pr + 9*g. El campo k tiene que ser esa cuenta, no otro número.
Si faltan hidratos, sube tortilla, arroz, avena, papa o fruta. Si sobra proteína, baja la carne. Si falta grasa, sube el aceite o el aguacate en cucharaditas. No uses azúcar, miel, jugo ni refresco.
${condiciones.join('\n')}
${yaUsados}

Reglas: exactamente ${seg.count} tiempos, en este orden: ${tiposList}. Platillos mexicanos caseros, distintos a los ya usados. Porción en medida casera Y gramos, acorde con h, pr y g. Máximo 5 ingredientes por comida. "seccion" una de: Frutas; Verduras y hortalizas; Proteínas; Lácteos; Cereales y tubérculos; Leguminosas; Grasas y oleaginosas; Abarrotes y otros. No pongas precios ni marcas. Sé breve en el texto.

Forma: {"c":[{"t":"desayuno","p":"nombre","po":"medidas y g","i":[["item","1 taza",150,"Verduras y hortalizas"]],"k":0,"h":0,"pr":0,"g":0,"e":"equivalencia breve"}]}`

    const apiKey = readApiKey()
    if (!apiKey) return json({ error: 'No se pudo preparar el menú en este momento. Intenta de nuevo.' }, 500)

    async function askModel(extra) {
      const ban = exclusiones.length
        ? ` Sin estos alimentos y sin nombrarlos: ${exclusiones.join(', ')}.`
        : ''
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-5',
          max_tokens: 2000,
          thinking: { type: 'disabled' },
          system: systemPrompt,
          messages: [{
            role: 'user',
            content: `JSON compacto de ${day} (${seg.label}).${ban}${extra ? ` ${extra}` : ''} Forma {"c":[...]}`,
          }],
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        console.log('anthropic_error', response.status, data?.error?.type || '')
        const error = new Error(data.error?.message || 'Error al generar el día')
        error.status = response.status
        throw error
      }
      const textContent = data.content?.find((c) => c.type === 'text')?.text
        || data.content?.map((c) => c.text).filter(Boolean).join('\n')
        || ''
      const contentTypes = (data.content || []).map((c) => c.type)
      console.log('diet_day', day, segment, 'stop', data.stop_reason, 'chars', textContent.length, 'types', contentTypes)
      try {
        return expand(extractJson(textContent))
      } catch (err) {
        console.log('parse_fail', err.message, textContent.slice(0, 240))
        throw new Error('No se pudo interpretar el menú del día. Intenta de nuevo.')
      }
    }

    let parsed = await askModel('')
    let hits = parsed.comidas?.flatMap((meal) => mealHits(meal, exclusiones)) || []
    if (exclusiones.length && hits.length) {
      console.log('diet_exclusion_retry', day, segment, hits.join(','))
      parsed = await askModel(`El intento anterior incluyó un alimento prohibido (${[...new Set(hits)].join(', ')}). Rehaz el JSON sin esa palabra.`)
      hits = parsed.comidas?.flatMap((meal) => mealHits(meal, exclusiones)) || []
    }
    if (exclusiones.length && hits.length) {
      parsed = { comidas: sanitizeMeals(parsed.comidas, exclusiones) }
    }
    if (!Array.isArray(parsed.comidas) || parsed.comidas.length < seg.count) {
      return json({ error: 'El menú del día llegó incompleto. Intenta de nuevo.' }, 500)
    }
    if (exclusiones.length && (exclusionsRemain(parsed.comidas, exclusiones) || parsed.comidas.some((meal) => meal.platillo === 'Platillo casero ajustado'))) {
      return json({ error: 'El menú incluyó un alimento que pediste evitar. Intenta de nuevo.' }, 500)
    }

    const withEnergy = (menu) => ({
      comidas: (menu.comidas || []).map((meal) => ({
        ...meal,
        calorias: energyKcal(meal.carbohidratos_g, meal.proteina_g, meal.grasas_g),
      })),
    })
    parsed = withEnergy(parsed)
    const blockEnergy = (menu) => menu.comidas.reduce((sum, meal) => sum + meal.calorias, 0)
    const got = blockEnergy(parsed)
    if (sumaBloque && Math.abs(got - sumaBloque) / sumaBloque > 0.12) {
      console.log('diet_energy_retry', day, segment, got, sumaBloque)
      try {
        const again = withEnergy(await askModel(`Los macros anteriores suman ${got} kcal (4*h+4*pr+9*g) y este bloque debe quedar cerca de ${sumaBloque} kcal. Corrige h, pr y g. k tiene que ser esa cuenta.`))
        if (Math.abs(blockEnergy(again) - sumaBloque) < Math.abs(got - sumaBloque)) parsed = again
      } catch (err) {
        console.log('diet_energy_retry_fail', err.message)
      }
    }

    return json(parsed)
  } catch (err) {
    console.log('diet_day_error', err.message)
    return json({ error: err.message || 'Error interno' }, 500)
  }
}
