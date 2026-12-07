// Texturas generadas en canvas: etiquetas, lomos de libros, portadas y piso.
import * as THREE from 'three'

export const hex = (n) => '#' + n.toString(16).padStart(6, '0')

/** Identificador visible del ejemplar: estantería · nivel · posición (ej. A-03·N3·P05). */
export const bookCode = (b) => `${b.shelf_code}·N${b.shelf_level}·P${String(b.shelf_position).padStart(2, '0')}`

export function makeLabel(text, { size = 48, bg = 'rgba(16,29,26,0.85)', color = '#ffffff', scale = 0.006 } = {}) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  ctx.font = `600 ${size}px system-ui, sans-serif`
  canvas.width = Math.ceil(ctx.measureText(text).width) + size
  canvas.height = size * 1.6
  ctx.font = `600 ${size}px system-ui, sans-serif`
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(0, 0, canvas.width, canvas.height, size * 0.4)
  ctx.fill()
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.fillText(text, size / 2, canvas.height / 2)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
  sprite.scale.set(canvas.width * scale, canvas.height * scale, 1)
  sprite.renderOrder = 10
  return sprite
}

/** Piso de madera con líneas cada 1 m (la UV de las geometrías está en metros). */
export function floorTexture(base = '#d8cbb3', line = '#bfae8f') {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = 'rgba(0,0,0,.04)'
  for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 32, 128, 1)
  ctx.strokeStyle = line
  ctx.lineWidth = 3
  ctx.strokeRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * Lomos de todos los libros de una estantería (reales con título + identificador;
 * decorativos sólo con color). `items` = [{ level, position, color, height, book? }]
 */
function wrapLines(ctx, words, maxW) {
  const lines = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = w } else cur = next
  }
  if (cur) lines.push(cur)
  return lines
}

export function spineTexture(layout, items) {
  const S = layout.shelf
  const ppm = 256
  const c = document.createElement('canvas')
  c.width = Math.round(S.length * ppm)
  c.height = Math.round(S.height * ppm)
  const ctx = c.getContext('2d')
  const slot = S.length / S.per_level
  const levelH = S.height / S.levels
  const bw = slot * 0.8 * ppm
  for (const it of items) {
    const bh = it.height * ppm
    const cx = (it.position - 0.5) * slot * ppm
    const bottom = c.height - ((it.level - 1) * levelH + 0.06) * ppm
    const x = cx - bw / 2, y = bottom - bh
    ctx.fillStyle = hex(it.color)
    ctx.fillRect(x, y, bw, bh)
    ctx.fillStyle = 'rgba(255,255,255,.22)'
    ctx.fillRect(x, y + 4, bw, 2)
    ctx.fillRect(x, bottom - (it.book ? 20 : 8), bw, 2)
    if (!it.book) continue
    // Título en vertical
    ctx.save()
    ctx.translate(cx, y + (bh - 20) / 2 + 3)
    ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Título completo: se reparte en varias líneas y se reduce la fuente hasta que quepa
    const maxW = bh - 30
    const words = (it.book.title || '').trim().split(/\s+/)
    let size = Math.floor(bw * 0.42), lines
    for (;;) {
      ctx.font = `600 ${size}px system-ui, sans-serif`
      lines = wrapLines(ctx, words, maxW)
      if ((lines.length * size * 1.1 <= bw * 0.92 && lines.every((l) => ctx.measureText(l).width <= maxW)) || size <= 6) break
      size--
    }
    const lh = size * 1.1
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * lh))
    ctx.restore()
    // Etiqueta de identificación (nivel-posición)
    ctx.fillStyle = '#fff'
    ctx.fillRect(x + 1, bottom - 17, bw - 2, 15)
    ctx.fillStyle = '#111'
    ctx.font = `700 ${Math.floor(bw * 0.3)}px ui-monospace, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${it.level}-${String(it.position).padStart(2, '0')}`, cx, bottom - 9)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

// ── Portadas ─────────────────────────────────────────────────────────────
const coverCache = new Map()

/** Portada generada (cuando no hay imagen o no se puede usar en WebGL). */
function generatedCover(book, color = 0x2f5d8a) {
  const c = document.createElement('canvas')
  c.width = 300
  c.height = 450
  const ctx = c.getContext('2d')
  ctx.fillStyle = hex(color)
  ctx.fillRect(0, 0, 300, 450)
  ctx.fillStyle = 'rgba(255,255,255,.15)'
  ctx.fillRect(18, 18, 264, 414)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = '700 30px Georgia, serif'
  let line = '', y = 120
  for (const w of (book.title || '').split(' ')) {
    if (ctx.measureText(line + w).width > 240 && line) { ctx.fillText(line.trim(), 150, y); y += 38; line = '' }
    line += w + ' '
  }
  ctx.fillText(line.trim(), 150, y)
  ctx.font = 'italic 20px Georgia, serif'
  ctx.fillText(book.author || '', 150, 400)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export const coverCandidates = (b) => [
  b.cover_url,
  b.isbn && `https://covers.openlibrary.org/b/isbn/${b.isbn}-M.jpg?default=false`,
].filter(Boolean)

/** Carga la portada como textura (con CORS); si falla usa una portada generada. */
export function loadCover(book, color) {
  if (coverCache.has(book.id)) return coverCache.get(book.id)
  const urls = coverCandidates(book)
  const loader = new THREE.TextureLoader()
  loader.setCrossOrigin('anonymous')
  const tryNext = (i) => new Promise((resolve) => {
    if (i >= urls.length) return resolve(generatedCover(book, color))
    loader.load(urls[i], (tex) => {
      // Open Library devuelve una imagen de 1x1 cuando no tiene portada
      if (tex.image?.width < 10) return resolve(tryNext(i + 1))
      tex.colorSpace = THREE.SRGBColorSpace
      resolve(tex)
    }, undefined, () => resolve(tryNext(i + 1)))
  })
  const p = tryNext(0)
  coverCache.set(book.id, p)
  return p
}
