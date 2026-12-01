const STORE_HOME = {
  walmart: 'https://www.walmart.com.mx/',
  chedraui: 'https://www.chedraui.com.mx/',
  rappi: 'https://www.rappi.com.mx/search',
}

export function storeLinks(itemName) {
  const query = encodeURIComponent(String(itemName || '').trim())
  return {
    walmart: `https://www.walmart.com.mx/search?q=${query}`,
    chedraui: `https://www.chedraui.com.mx/${query}?_q=${query}&map=ft`,
    rappi: `https://www.rappi.com.mx/search?query=${query}`,
  }
}

export function storeHomeLinks() {
  return STORE_HOME
}

export function formatShoppingListText(groups, { daysReady = 7 } = {}) {
  const lines = ['Lista de compras de la semana']
  if (daysReady > 0 && daysReady < 7) {
    lines.push(`(Con ${daysReady} de 7 días armados)`)
  }
  lines.push('')
  for (const group of groups || []) {
    lines.push(String(group.seccion || '').toUpperCase())
    for (const item of group.items || []) {
      lines.push(item.detalle ? `- ${item.item} — ${item.detalle}` : `- ${item.item}`)
    }
    lines.push('')
  }
  lines.push('Guía para el mercado. El carrito de la tienda no se llena solo.')
  return lines.join('\n').trim()
}

export function whatsappListUrl(text) {
  const body = String(text || '')
  const capped = body.length > 1800 ? `${body.slice(0, 1750).trim()}\n…` : body
  return `https://wa.me/?text=${encodeURIComponent(capped)}`
}
