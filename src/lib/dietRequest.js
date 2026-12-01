// Netlify corta la función a los 60 s. El abort a los 20 s era el "Fetch is aborted" de Safari.
export const DIET_FETCH_TIMEOUT_MS = 58000

export function motivoAmable(err) {
  const name = err?.name || ''
  const msg = String(err?.message || err || '')
  if (name === 'AbortError' || /abort/i.test(msg) || /fetch is aborted/i.test(msg)) {
    return 'la espera se cortó en este teléfono'
  }
  if (/load failed|failed to fetch|networkerror|network error/i.test(msg)) {
    return 'se cortó la conexión'
  }
  return msg || 'error de conexión'
}

export function mensajeCorte(hechos, dia, err) {
  const porQue = motivoAmable(err)
  const cola = hechos > 0
    ? ` Los días listos quedaron guardados en este teléfono. Pulsa otra vez para continuar desde ${dia}.`
    : ` Pulsa otra vez para empezar por ${dia}.`
  return `Se armó hasta ${hechos} de 7 días. Faltó ${dia}: ${porQue}.${cola}`
}

export function isRetryableDietError(err) {
  const msg = String(err?.message || '')
  if (/demasiadas solicitudes/i.test(msg)) return false
  if (/demasiado grande/i.test(msg)) return false
  return true
}

function defaultVisibility() {
  if (typeof document === 'undefined') {
    return { get hidden() { return false }, subscribe() {}, unsubscribe() {} }
  }
  const listeners = new Set()
  const onChange = () => listeners.forEach((fn) => fn())
  return {
    get hidden() { return document.hidden },
    subscribe(fn) {
      listeners.add(fn)
      if (listeners.size === 1) document.addEventListener('visibilitychange', onChange)
    },
    unsubscribe(fn) {
      listeners.delete(fn)
      if (listeners.size === 0) document.removeEventListener('visibilitychange', onChange)
    },
  }
}

export function waitUntilVisible(visibility = defaultVisibility()) {
  if (!visibility.hidden) return Promise.resolve()
  return new Promise((resolve) => {
    const check = () => {
      if (!visibility.hidden) {
        visibility.unsubscribe(check)
        resolve()
      }
    }
    visibility.subscribe(check)
  })
}

export async function fetchDietSegment(body, options = {}) {
  const timeoutMs = options.timeoutMs ?? DIET_FETCH_TIMEOUT_MS
  const fetchImpl = options.fetchImpl ?? fetch
  const visibility = options.visibility ?? defaultVisibility()
  const ctrl = new AbortController()
  let remaining = timeoutMs
  let sliceStart = Date.now()
  let timer = null

  const clear = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const arm = () => {
    clear()
    if (visibility.hidden) return
    timer = setTimeout(() => ctrl.abort(), Math.max(0, remaining))
  }
  const onVisibility = () => {
    if (visibility.hidden) {
      remaining -= Date.now() - sliceStart
      clear()
      return
    }
    sliceStart = Date.now()
    if (remaining <= 0) ctrl.abort()
    else arm()
  }

  visibility.subscribe(onVisibility)
  arm()
  try {
    const res = await fetchImpl('/.netlify/functions/generate-diet-day', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: 'no-store',
    })
    const text = await res.text()
    if (!text) throw new Error('Respuesta vacía')
    let data
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error('No se pudo leer la respuesta del menú')
    }
    if (!res.ok || data.error) throw new Error(data.error || 'Error del servidor')
    return data
  } finally {
    clear()
    visibility.unsubscribe(onVisibility)
  }
}

export async function fetchDietSegmentResilient(body, options = {}) {
  const attempts = options.attempts ?? 3
  const delayMs = options.retryDelayMs ?? 500
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (options.onAttempt) options.onAttempt(attempt)
    try {
      return await fetchDietSegment(body, options)
    } catch (err) {
      lastError = err
      if (!isRetryableDietError(err) || attempt === attempts) break
      await waitUntilVisible(options.visibility ?? defaultVisibility())
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt))
    }
  }
  throw lastError
}
