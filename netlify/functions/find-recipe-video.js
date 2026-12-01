import { rateLimitAndSize } from './_shared/guard.mjs'
import { parseExclusions } from '../../src/lib/foodExclusions.js'
import { parseDuration, rankRecipeVideos, videoIsSafe, watchUrl } from '../../src/lib/recipeVideo.js'

const CLIENT = {
  clientName: 'WEB',
  clientVersion: '2.20241120.01.00',
  hl: 'es',
  gl: 'MX',
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function runs(node) {
  if (!node) return ''
  if (typeof node.simpleText === 'string') return node.simpleText
  if (Array.isArray(node.runs)) return node.runs.map((run) => run.text || '').join('')
  return ''
}

function collectVideos(node, found, depth = 0) {
  if (!node || depth > 14 || found.length > 12) return
  if (node.videoRenderer?.videoId) {
    const video = node.videoRenderer
    const snippet = (video.detailedMetadataSnippets || [])
      .map((item) => runs(item.snippetText))
      .join(' ')
    found.push({
      id: video.videoId,
      title: runs(video.title),
      channel: runs(video.ownerText) || runs(video.longBylineText),
      seconds: parseDuration(video.lengthText?.simpleText || ''),
      description: snippet,
    })
  }
  if (Array.isArray(node)) {
    node.forEach((child) => collectVideos(child, found, depth + 1))
    return
  }
  if (typeof node === 'object') {
    Object.values(node).forEach((child) => collectVideos(child, found, depth + 1))
  }
}

function collectDescription(node, chunks, depth = 0) {
  if (!node || depth > 16 || chunks.length > 3) return
  const body = node.expandableVideoDescriptionBodyRenderer?.descriptionBodyText
  if (body) chunks.push(runs(body))
  if (typeof node.attributedDescriptionBodyText?.content === 'string') {
    chunks.push(node.attributedDescriptionBodyText.content)
  }
  if (Array.isArray(node)) {
    node.forEach((child) => collectDescription(child, chunks, depth + 1))
    return
  }
  if (typeof node === 'object') {
    Object.values(node).forEach((child) => collectDescription(child, chunks, depth + 1))
  }
}

async function youtube(path, body) {
  const response = await fetch(`https://www.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0',
      'Accept-Language': 'es-MX,es;q=0.9',
    },
    body: JSON.stringify({ context: { client: CLIENT }, ...body }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error('youtube')
  return response.json()
}

async function searchRecipes(platillo) {
  const data = await youtube('search', { query: `cómo preparar ${platillo} receta` })
  const found = []
  collectVideos(data, found)
  return found
}

async function descriptionOf(id) {
  const data = await youtube('next', { videoId: id })
  const chunks = []
  collectDescription(data, chunks)
  return chunks.join('\n').slice(0, 1500)
}

async function confirmVideo(id) {
  const response = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`,
    { signal: AbortSignal.timeout(8000) },
  )
  if (!response.ok) return null
  const data = await response.json()
  if (!data?.title || !data?.author_name) return null
  return { title: String(data.title), channel: String(data.author_name) }
}

export default async function handler(request) {
  try {
    if (request.method !== 'POST') return json({ video: null }, 405)
    const limited = rateLimitAndSize(request, { maxPerMin: 80, maxBytes: 20000 })
    if (limited) return limited
    const body = await request.json()
    const platillo = String(body.platillo || '').trim()
    if (platillo.length < 3) return json({ video: null })
    const context = {
      platillo,
      exclusions: parseExclusions(body.allergies, body.preferences),
      diabetes: Boolean(body.diabetes),
    }
    const ranked = rankRecipeVideos(await searchRecipes(platillo), context).slice(0, 3)
    for (const candidate of ranked) {
      let description = candidate.description || ''
      try {
        const full = await descriptionOf(candidate.id)
        if (full) description = `${description}\n${full}`
      } catch {
        // La ficha de búsqueda sigue siendo suficiente para filtrar el título.
      }
      const confirmed = await confirmVideo(candidate.id).catch(() => null)
      if (!confirmed) continue
      const chosen = {
        ...candidate,
        title: confirmed.title,
        channel: confirmed.channel,
        description,
      }
      if (!videoIsSafe(chosen, context) || !rankRecipeVideos([chosen], context).length) continue
      return json({
        video: {
          id: candidate.id,
          url: watchUrl(candidate.id),
          titulo: confirmed.title,
          canal: confirmed.channel,
        },
      })
    }
    return json({ video: null })
  } catch (err) {
    console.log('recipe_video_error', err.message)
    return json({ video: null })
  }
}
