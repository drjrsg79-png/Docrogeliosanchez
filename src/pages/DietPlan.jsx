import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadProfile, saveProfile, loadStore, saveStore, LOCAL_NOTE } from '../lib/localStore'
import { AGENDA_URL, DOCTOR_DIET_LINE, WHATSAPP_DISPLAY, whatsappUrl } from '../lib/clinic'
import {
  DAY_THEMES,
  DIAS,
  DISCLAIMER,
  MEAL_LABELS,
  MEAL_ORDER,
  calcDietTargets,
  dishKey,
  hasDiabetes,
  hasMealSet,
  mainDishNames,
  normalizeDayMeals,
  sumMacros,
} from '../lib/dietTargets'
import { downloadDietPdf } from '../lib/dietPdf'
import { fetchDietSegmentResilient, mensajeCorte } from '../lib/dietRequest'
import { assemblePlan, daysToKeep, dietInputSignature, nextPendingDay, presentPlan } from '../lib/dietWeek'
import { mealHits, parseExclusions, sanitizeMeals } from '../lib/foodExclusions'
import { isConcreteWatchUrl, SIN_VIDEO } from '../lib/recipeVideo'
import { formatShoppingListText, storeHomeLinks, storeLinks, whatsappListUrl } from '../lib/shoppingShare'

const PRINCIPAL = new Set(['desayuno', 'comida', 'cena'])

async function fetchRecipeVideo(platillo, profile) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    const res = await fetch('/.netlify/functions/find-recipe-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platillo,
        allergies: profile.allergies,
        preferences: profile.food_preferences,
        diabetes: hasDiabetes(profile),
      }),
      signal: ctrl.signal,
    })
    const data = await res.json()
    return isConcreteWatchUrl(data?.video?.url) ? data.video : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchFullDay(basePayload, usedDishes, onSegment) {
  if (onSegment) onSegment('manana')
  const morning = await fetchDietSegmentResilient(
    { ...basePayload, segment: 'manana', usedDishes },
    { onAttempt: (attempt) => onSegment?.('manana', attempt) },
  )
  const morningMeals = normalizeDayMeals(morning.comidas)
  const used = [...usedDishes, ...mainDishNames(morningMeals)]
  if (onSegment) onSegment('tarde')
  const afternoon = await fetchDietSegmentResilient(
    { ...basePayload, segment: 'tarde', usedDishes: used },
    { onAttempt: (attempt) => onSegment?.('tarde', attempt) },
  )
  const comidas = normalizeDayMeals([...morningMeals, ...normalizeDayMeals(afternoon.comidas)])
  if (!hasMealSet(comidas)) throw new Error('El menú del día llegó incompleto')
  return comidas
}

function persistProfile(profile, goal) {
  saveProfile({
    full_name: profile.full_name || '',
    diabetes_type: profile.diabetes_type || '',
    current_weight: profile.current_weight ? Number(profile.current_weight) : null,
    height_cm: profile.height_cm ? Number(profile.height_cm) : null,
    weight_goal_kg: profile.weight_goal_kg ? Number(profile.weight_goal_kg) : null,
    sex: profile.sex || '',
    age: profile.age ? Number(profile.age) : null,
    hipertension: Boolean(profile.hipertension),
    erc: Boolean(profile.erc),
    allergies: profile.allergies || '',
    food_preferences: profile.food_preferences || '',
    budget_level: profile.budget_level || '',
    goal: goal || '',
  })
}

async function copyPlainText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Algunos iPhone niegan el portapapeles si la página no está activa.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '0'
    area.style.left = '-9999px'
    document.body.appendChild(area)
    area.focus()
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

async function holdScreenAwake() {
  if (!navigator.wakeLock?.request) return { async release() {} }
  let current = null
  const request = async () => {
    try {
      current = await navigator.wakeLock.request('screen')
    } catch {
      current = null
    }
  }
  await request()
  const onVisible = () => {
    if (document.visibilityState === 'visible') request()
  }
  document.addEventListener('visibilitychange', onVisible)
  return {
    async release() {
      document.removeEventListener('visibilitychange', onVisible)
      try {
        await current?.release()
      } catch {
        // La pantalla ya se apagó.
      }
    },
  }
}

function ingredientLine(meal) {
  const items = (meal.ingredientes || [])
    .map((ing) => (ing.medida ? `${ing.item} (${ing.medida})` : ing.item))
    .filter(Boolean)
  return items.join('; ')
}

export default function DietPlan() {
  const [profile, setProfile] = useState(() => loadProfile())
  const [goal, setGoal] = useState(() => loadProfile().goal || '')
  const [plan, setPlan] = useState(() => loadStore('diet-plan', null))
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const videoFlight = useRef(new Set())

  useEffect(() => {
    const stored = loadStore('diet-plan', null)
    if (stored) setPlan(stored)
  }, [])

  const shown = useMemo(() => presentPlan(plan, profile), [plan, profile])
  const firma = dietInputSignature(profile, goal)
  const reanudables = daysToKeep(shown, firma)
  const siguiente = reanudables.length ? nextPendingDay(reanudables) : null

  function update(field, value) {
    setProfile((current) => ({ ...current, [field]: value }))
  }

  function applyVideo(diaNombre, tipo, patch) {
    setPlan((current) => {
      if (!current?.dias?.some((day) => day.dia === diaNombre)) return current
      const next = {
        ...current,
        dias: current.dias.map((day) => day.dia !== diaNombre ? day : {
          ...day,
          comidas: (day.comidas || []).map((meal) => meal.tipo === tipo ? { ...meal, ...patch } : meal),
        }),
      }
      saveStore('diet-plan', next)
      return next
    })
  }

  function solicitarVideo(diaNombre, meal, onPatch) {
    const key = `${diaNombre}|${meal.tipo}|${meal.platillo}`
    if (!meal?.platillo || meal.video?.url || meal.videoNota || meal.videoEstado === 'buscando' || meal.videoEstado === 'sin_video') return
    if (videoFlight.current.has(key)) return
    videoFlight.current.add(key)
    onPatch?.({ videoEstado: 'buscando' })
    applyVideo(diaNombre, meal.tipo, { videoEstado: 'buscando' })
    const principal = PRINCIPAL.has(meal.tipo)
    fetchRecipeVideo(meal.platillo, profile).then((video) => {
      const patch = video
        ? { video, videoEstado: 'listo', videoNota: '' }
        : {
          video: null,
          videoEstado: 'sin_video',
          videoNota: principal ? SIN_VIDEO : '',
        }
      onPatch?.(patch)
      applyVideo(diaNombre, meal.tipo, patch)
    }).finally(() => {
      videoFlight.current.delete(key)
    })
  }

  const videosPendientes = (plan?.dias || [])
    .flatMap((day) => (day.comidas || [])
      .filter((meal) => meal.platillo && !meal.video?.url && !meal.videoNota && meal.videoEstado !== 'buscando' && meal.videoEstado !== 'sin_video')
      .map((meal) => `${day.dia}|${meal.tipo}|${meal.platillo}`))
    .join(';')

  useEffect(() => {
    if (generating || !videosPendientes) return
    for (const day of plan?.dias || []) {
      for (const meal of day.comidas || []) solicitarVideo(day.dia, meal)
    }
  }, [videosPendientes, generating])

  async function handleGenerate(event, mode) {
    event?.preventDefault()
    persistProfile(profile, goal)
    const firmaActual = dietInputSignature(profile, goal)
    const dias = mode === 'fresh' ? [] : daysToKeep(shown, firmaActual).map((day) => ({ ...day }))
    const usedDishes = dias.flatMap((day) => mainDishNames(day.comidas))
    setGenerating(true)
    setError('')
    setCopied(false)
    if (!dias.length) setPlan(null)

    const targets = calcDietTargets(profile, goal)
    const wake = await holdScreenAwake()
    const exclusiones = parseExclusions(profile.allergies, profile.food_preferences)

    try {
      for (let i = 0; i < DIAS.length; i += 1) {
        const diaNombre = DIAS[i]
        if (dias.some((day) => day.dia === diaNombre)) continue
        setProgress({ day: diaNombre, segment: 'manana', done: dias.length, attempt: 1 })

        const payload = {
          day: diaNombre,
          theme: DAY_THEMES[diaNombre],
          goal,
          diabetesType: profile.diabetes_type,
          hipertension: Boolean(profile.hipertension),
          erc: Boolean(profile.erc),
          allergies: profile.allergies,
          preferences: profile.food_preferences,
          budget: profile.budget_level,
          currentWeight: profile.current_weight ? Number(profile.current_weight) : undefined,
          heightCm: profile.height_cm ? Number(profile.height_cm) : undefined,
          caloriasDiarias: targets.calorias_diarias,
          macros: {
            carbohidratos_g: targets.carbohidratos_g,
            proteina_g: targets.proteina_g,
            grasas_g: targets.grasas_g,
          },
          usedDishes,
        }

        let comidas
        try {
          const received = await fetchFullDay(payload, usedDishes, (segment, attempt = 1) => {
            setProgress({ day: diaNombre, segment, done: dias.length, attempt })
          })
          comidas = sanitizeMeals(received, exclusiones)
          const names = mainDishNames(comidas).map(dishKey)
          const repeated = names.some((name) => name && usedDishes.map(dishKey).includes(name))
          const forbidden = comidas.some((meal) => mealHits(meal, exclusiones).length || meal.platillo === 'Platillo casero ajustado')
          if (repeated || forbidden) {
            setProgress({ day: diaNombre, segment: 'manana', done: dias.length, attempt: 2 })
            const again = await fetchFullDay({
              ...payload,
              usedDishes: [...usedDishes, ...mainDishNames(comidas)],
            }, usedDishes, (segment, attempt = 1) => {
              setProgress({ day: diaNombre, segment, done: dias.length, attempt: attempt + 1 })
            })
            comidas = sanitizeMeals(again, exclusiones)
            if (comidas.some((meal) => mealHits(meal, exclusiones).length || meal.platillo === 'Platillo casero ajustado')) {
              throw new Error('El menú incluyó un alimento que pediste evitar. Intenta de nuevo.')
            }
          }
        } catch (err) {
          const partial = dias.length
            ? assemblePlan({ targets, dias, profile, goal })
            : null
          if (partial) {
            setPlan(partial)
            saveStore('diet-plan', partial)
          }
          setError(mensajeCorte(dias.length, diaNombre, err))
          return
        }

        dias.push({ dia: diaNombre, comidas, totales: sumMacros(comidas) })
        mainDishNames(comidas).forEach((name) => {
          if (name) usedDishes.push(name)
        })
        const partial = assemblePlan({ targets, dias, profile, goal })
        setPlan(partial)
        saveStore('diet-plan', partial)
        for (const meal of comidas) {
          solicitarVideo(diaNombre, meal, (patch) => Object.assign(meal, patch))
        }
        setProgress({ day: diaNombre, segment: 'listo', done: dias.length, attempt: 1 })
      }
    } finally {
      await wake.release()
      setGenerating(false)
      setProgress(null)
    }
  }

  const progressLabel = progress
    ? `${progress.day}: ${
      progress.segment === 'tarde'
        ? 'comida, media tarde y cena'
        : progress.segment === 'listo'
          ? 'listo'
          : 'desayuno y media mañana'
    } (${progress.done} de 7)${progress.attempt > 1 ? ` · intento ${progress.attempt}` : ''}`
    : ''

  const listText = shown?.lista_compras?.length
    ? formatShoppingListText(shown.lista_compras, { daysReady: shown.dias?.length || 0 })
    : ''
  const homes = storeHomeLinks()

  async function handleCopyList() {
    const ok = await copyPlainText(listText)
    setCopied(ok)
    if (ok) setTimeout(() => setCopied(false), 2500)
    else setError('No se pudo copiar la lista. Selecciónala y cópiala a mano.')
  }

  const waMessage = shown
    ? `Hola, quiero comentar mi plan de alimentación semanal${profile.full_name ? ` (${profile.full_name})` : ''} con el Dr. Rogelio Sánchez.`
    : ''

  return (
    <div className="page">
      <div className="header">
        <div className="header-kicker">{DOCTOR_DIET_LINE}</div>
        <div className="header-title">Plan de alimentación</div>
        <div className="header-subtitle">Semana completa, cinco tiempos, formato de consulta</div>
      </div>

      <div className="container" style={{ flex: 1 }}>
        <Link to="/" className="footer-link" style={{ display: 'block', marginBottom: '1rem', marginTop: 0 }}>
          ← Volver al inicio
        </Link>

        <div className="card">
          <div className="section-label" style={{ marginBottom: '0.75rem' }}>Datos para personalizar el plan</div>
          <p className="card-meta" style={{ marginBottom: '1rem' }}>{LOCAL_NOTE}</p>
          <form onSubmit={(event) => handleGenerate(event)}>
            <div className="field">
              <label>Nombre (opcional, aparece en el documento)</label>
              <input type="text" value={profile.full_name || ''} onChange={(e) => update('full_name', e.target.value)} placeholder="Nombre y apellidos" />
            </div>
            <div className="diet-grid">
              <div className="field">
                <label>Edad (años, opcional)</label>
                <input type="number" inputMode="numeric" value={profile.age || ''} onChange={(e) => update('age', e.target.value)} />
              </div>
              <div className="field">
                <label>Sexo (opcional)</label>
                <select value={profile.sex || ''} onChange={(e) => update('sex', e.target.value)}>
                  <option value="">Prefiero no indicarlo</option>
                  <option value="female">Femenino</option>
                  <option value="male">Masculino</option>
                </select>
              </div>
            </div>
            <div className="diet-grid">
              <div className="field">
                <label>Peso actual (kg, opcional)</label>
                <input type="number" inputMode="decimal" value={profile.current_weight || ''} onChange={(e) => update('current_weight', e.target.value)} />
              </div>
              <div className="field">
                <label>Estatura (cm, opcional)</label>
                <input type="number" inputMode="decimal" value={profile.height_cm || ''} onChange={(e) => update('height_cm', e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label>Peso meta (kg, opcional)</label>
              <input type="number" inputMode="decimal" value={profile.weight_goal_kg || ''} onChange={(e) => update('weight_goal_kg', e.target.value)} />
            </div>
            <div className="field">
              <label>Objetivo</label>
              <input type="text" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ej. Bajar de peso de forma gradual, cuidar la glucosa" />
            </div>
            <div className="field">
              <label>Diabetes (opcional)</label>
              <select value={profile.diabetes_type || ''} onChange={(e) => update('diabetes_type', e.target.value)}>
                <option value="">No lo indico</option>
                <option value="ninguna">No tengo diabetes</option>
                <option value="prediabetes">Prediabetes</option>
                <option value="tipo_2">Tipo 2</option>
                <option value="tipo_1">Tipo 1</option>
                <option value="gestacional">Gestacional</option>
              </select>
            </div>
            <label className="diet-check">
              <input type="checkbox" checked={Boolean(profile.hipertension)} onChange={(e) => update('hipertension', e.target.checked)} />
              Hipertensión
            </label>
            <label className="diet-check">
              <input type="checkbox" checked={Boolean(profile.erc)} onChange={(e) => update('erc', e.target.checked)} />
              Enfermedad renal crónica
            </label>
            <div className="field">
              <label>Alergias o intolerancias (opcional)</label>
              <input type="text" value={profile.allergies || ''} onChange={(e) => update('allergies', e.target.value)} placeholder="Ej. lactosa, cacahuate, mariscos" />
            </div>
            <div className="field">
              <label>Preferencias (opcional)</label>
              <input type="text" value={profile.food_preferences || ''} onChange={(e) => update('food_preferences', e.target.value)} placeholder="Ej. no como res, prefiero comida casera" />
            </div>
            <div className="field">
              <label>Presupuesto de despensa (opcional)</label>
              <select value={profile.budget_level || ''} onChange={(e) => update('budget_level', e.target.value)}>
                <option value="">Sin preferencia</option>
                <option value="accesible">Accesible (mercado y cocina de casa)</option>
                <option value="moderado">Moderado</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary diet-submit" disabled={generating}>
              {generating ? (progressLabel || 'Preparando su plan…') : (siguiente ? `Continuar desde el ${siguiente.toLowerCase()}` : 'Sacar mi dieta de la semana')}
            </button>
            {siguiente && !generating && (
              <button type="button" className="btn btn-link diet-restart" onClick={() => handleGenerate(null, 'fresh')}>
                Empezar la semana de nuevo
              </button>
            )}
          </form>
          {generating && (
            <p className="card-meta" style={{ marginTop: '0.75rem', textAlign: 'center' }}>
              {progressLabel || 'Preparando su plan…'} Deja esta pantalla abierta. Si se bloquea el teléfono, lo ya listo se guarda y puedes continuar.
            </p>
          )}
        </div>

        {error && <div className="alert-error" role="alert">{error}</div>}

        {generating && (
          <div className="card" aria-live="polite">
            <div className="section-label">Armando la semana</div>
            <p className="card-meta">{progressLabel || 'Preparando el primer día…'}</p>
            <ul className="diet-progress-list">
              {DIAS.map((dia) => {
                const ready = (shown?.dias || []).some((day) => day.dia === dia && hasMealSet(day.comidas))
                const current = progress?.day === dia && progress?.segment !== 'listo'
                const estado = ready ? 'Listo' : current ? 'En curso' : 'Pendiente'
                return <li key={dia}><strong>{estado}</strong> · {dia}</li>
              })}
            </ul>
          </div>
        )}

        {shown && (
          <>
            <div className="card diet-summary-card">
              <div className="section-label">Plan semanal</div>
              {shown.incompleto && (
                <p className="card-meta">Van {shown.dias?.length || 0} de 7 días. Lo listo queda en este teléfono.</p>
              )}
              <p className="card-meta">{shown.resumen}</p>
              <div className="diet-macro-row">
                <span><strong>{shown.calorias_diarias}</strong> kcal/día</span>
                <span>{shown.carbohidratos_g} g HC</span>
                <span>{shown.proteina_g} g prot</span>
                <span>{shown.grasas_g} g grasa</span>
              </div>
              {shown.dias?.length > 0 && (
                <div className="diet-actions">
                  <button type="button" onClick={() => downloadDietPdf(shown, profile, goal)} className="btn btn-primary">
                    Descargar PDF
                  </button>
                  <a className="btn btn-secondary" href={whatsappUrl(waMessage)} target="_blank" rel="noopener noreferrer">
                    WhatsApp {WHATSAPP_DISPLAY}
                  </a>
                  <a className="btn btn-secondary" href={AGENDA_URL} target="_blank" rel="noopener noreferrer">
                    Agendar cita
                  </a>
                </div>
              )}
              <p className="card-meta diet-disclaimer">{DISCLAIMER}</p>
            </div>

            {shown.dias?.length > 0 && (
              <div className="card diet-week-card">
                <div className="section-label">Menú de la semana</div>
                <p className="card-meta">Cada día se acerca a {shown.calorias_diarias} kcal.</p>
                <div className="diet-week-scroll">
                  <table className="diet-week-table">
                    <thead>
                      <tr>
                        <th>Día</th>
                        {MEAL_ORDER.map((meal) => (
                          <th key={meal}>{MEAL_LABELS[meal].replace('Colación de media ', 'Col. ')}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.dias.map((dia) => (
                        <tr key={dia.dia}>
                          <td>
                            <strong>{dia.dia}</strong>
                            <div className="card-meta">{sumMacros(dia.comidas).calorias} kcal</div>
                          </td>
                          {MEAL_ORDER.map((meal) => {
                            const comida = dia.comidas?.find((item) => item.tipo === meal)
                            return <td key={meal}>{comida?.platillo || '—'}</td>
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {shown.dias?.map((dia) => (
              <div key={dia.dia} className="card">
                <div className="card-title">{dia.dia}</div>
                <div className="card-meta" style={{ marginBottom: '0.5rem' }}>
                  {sumMacros(dia.comidas).calorias} kcal · {sumMacros(dia.comidas).carbohidratos_g} g HC · {sumMacros(dia.comidas).proteina_g} g prot · {sumMacros(dia.comidas).grasas_g} g grasa
                </div>
                {MEAL_ORDER.map((tipo) => {
                  const comida = dia.comidas?.find((item) => item.tipo === tipo)
                  if (!comida) return null
                  const ingredientes = ingredientLine(comida)
                  return (
                    <div key={tipo} className="diet-meal">
                      <div className="diet-meal-kicker">{MEAL_LABELS[tipo]}</div>
                      <div className="diet-meal-title">{comida.platillo}</div>
                      {comida.porcion && <div className="card-meta">Porción: {comida.porcion}</div>}
                      {ingredientes && <div className="card-meta">Ingredientes: {ingredientes}</div>}
                      <div className="card-meta">{comida.calorias} kcal · {comida.carbohidratos_g} g HC · {comida.proteina_g} g prot · {comida.grasas_g} g grasa</div>
                      {comida.equivalentes && <div className="card-meta">Equivalencia: {comida.equivalentes}</div>}
                      {isConcreteWatchUrl(comida.video?.url) && (
                        <>
                          <a className="btn btn-secondary diet-video" href={comida.video.url} target="_blank" rel="noopener noreferrer">
                            Ver video de la receta
                          </a>
                          <div className="card-meta diet-video-meta">{comida.video.titulo} · {comida.video.canal}</div>
                        </>
                      )}
                      {!comida.video?.url && comida.videoEstado === 'buscando' && (
                        <div className="card-meta">Buscando el video de la receta…</div>
                      )}
                      {!comida.video?.url && comida.videoNota && (
                        <div className="card-meta">{comida.videoNota}</div>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}

            {shown.lista_compras?.length > 0 && (
              <div className="card">
                <div className="card-title">Lista de compras de la semana</div>
                <p className="card-meta">
                  {shown.dias.length < 7
                    ? `Con lo que ya se armó (${shown.dias.length} de 7 días). `
                    : 'Cantidades para los 7 días, por sección del mercado. '}
                  Cada liga abre la búsqueda de ese producto. El carrito no se llena solo.
                </p>
                <div className="diet-shop-actions">
                  <button type="button" className="btn btn-primary" onClick={handleCopyList}>
                    {copied ? 'Lista copiada' : 'Copiar lista'}
                  </button>
                  <a className="btn btn-secondary" href={whatsappListUrl(listText)} target="_blank" rel="noopener noreferrer">
                    Compartir lista por WhatsApp
                  </a>
                  <p className="card-meta">Se abre WhatsApp para que elijas a quién enviarla. No se manda sola.</p>
                </div>
                {shown.lista_compras.map((group) => (
                  <div key={group.seccion} className="diet-shop-group">
                    <div className="diet-shop-label">{group.seccion}</div>
                    <ul className="diet-shop-list">
                      {group.items.map((item) => {
                        const links = storeLinks(item.item)
                        return (
                          <li key={item.item} className="diet-shop-item">
                            <div>{item.item}{item.detalle ? ` — ${item.detalle}` : ''}</div>
                            <div className="diet-shop-links">
                              <a href={links.walmart} target="_blank" rel="noopener noreferrer">Walmart</a>
                              <a href={links.chedraui} target="_blank" rel="noopener noreferrer">Chedraui</a>
                              <a href={links.rappi} target="_blank" rel="noopener noreferrer">Rappi</a>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
                <p className="card-meta diet-shop-homes">
                  Tiendas:{' '}
                  <a href={homes.walmart} target="_blank" rel="noopener noreferrer">Walmart</a>
                  {' · '}
                  <a href={homes.chedraui} target="_blank" rel="noopener noreferrer">Chedraui</a>
                  {' · '}
                  <a href={homes.rappi} target="_blank" rel="noopener noreferrer">Rappi</a>
                </p>
              </div>
            )}

            {shown.recomendaciones?.length > 0 && !generating && (
              <div className="card">
                <div className="card-title">Recomendaciones</div>
                {shown.recomendaciones.map((rec) => (
                  <div key={rec.titulo} className="diet-rec">
                    <strong>{rec.titulo}</strong>
                    <p className="card-meta">{rec.texto}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
