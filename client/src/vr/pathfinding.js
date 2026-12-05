// A* sobre una grilla por piso para trazar la ruta desde la entrada hasta un libro,
// pasando por la escalera cuando el libro está en otro piso.
import { shelfRect, boxRect, onFloor, elevationOf } from './geometry'

/**
 * Grilla de un piso. Obstáculos: estanterías y muebles de ese piso, huecos (atrio)
 * y la escalera (salvo `walkStairs`, usado para caminar en primera persona).
 */
export function buildGrid(layout, cell = 0.25, margin = 0.35, { floor = 1, walkStairs = false } = {}) {
  const cols = Math.ceil(layout.width / cell)
  const rows = Math.ceil(layout.depth / cell)
  const blocked = new Uint8Array(cols * rows)
  const rects = [
    ...layout.shelves.filter((s) => onFloor(s, floor)).map((s) => ({ ...shelfRect(layout, s), m: margin })),
    ...(layout.landmarks || []).filter((l) => onFloor(l, floor) && !l.walkable).map((l) => ({ ...boxRect(l), m: margin })),
    ...(layout.voids || []).filter((v) => onFloor(v, floor)).map((v) => ({ ...boxRect(v), m: margin })),
    ...(walkStairs ? [] : (layout.stairs || []).filter((st) => st.from === floor || st.to === floor).map((st) => ({ ...boxRect(st), m: margin }))),
  ]
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cell
      const z = (r + 0.5) * cell
      const nearWall = x < margin || z < margin || x > layout.width - margin || z > layout.depth - margin
      const inside = rects.some((q) => x > q.minX - q.m && x < q.maxX + q.m && z > q.minZ - q.m && z < q.maxZ + q.m)
      if (nearWall || inside) blocked[r * cols + c] = 1
    }
  }
  return { cols, rows, cell, blocked, floor }
}

function nearestFree(grid, c, r) {
  const { cols, rows, blocked } = grid
  for (let rad = 0; rad < Math.max(cols, rows); rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const cc = c + dc, rr = r + dr
        if (cc >= 0 && rr >= 0 && cc < cols && rr < rows && !blocked[rr * cols + cc]) return [cc, rr]
      }
    }
  }
  return [c, r]
}

function lineFree(grid, a, b) {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2)
  for (let i = 0; i <= steps; i++) {
    const c = Math.round(a[0] + ((b[0] - a[0]) * i) / steps)
    const r = Math.round(a[1] + ((b[1] - a[1]) * i) / steps)
    if (grid.blocked[r * grid.cols + c]) return false
  }
  return true
}

/** Devuelve una lista de puntos {x,z} (en metros) desde `from` hasta `to` dentro de un piso. */
export function findPath(grid, from, to) {
  const { cols, rows, cell, blocked } = grid
  const toCell = (p) => nearestFree(grid,
    Math.min(cols - 1, Math.max(0, Math.floor(p.x / cell))),
    Math.min(rows - 1, Math.max(0, Math.floor(p.z / cell))))
  const [sc, sr] = toCell(from)
  const [gc, gr] = toCell(to)
  const start = sr * cols + sc, goal = gr * cols + gc

  const g = new Float32Array(cols * rows).fill(Infinity)
  const came = new Int32Array(cols * rows).fill(-1)
  const closed = new Uint8Array(cols * rows)
  const h = (i) => Math.hypot((i % cols) - gc, Math.floor(i / cols) - gr)
  // Montículo binario (cola de prioridad)
  const heap = []
  const push = (item) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][0] <= heap[i][0]) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]
        i = m
      }
    }
    return top
  }
  push([h(start), start])
  g[start] = 0
  const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

  while (heap.length) {
    const [, cur] = pop()
    if (cur === goal) break
    if (closed[cur]) continue
    closed[cur] = 1
    const cc = cur % cols, cr = Math.floor(cur / cols)
    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc, nr = cr + dr
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
      const n = nr * cols + nc
      if (blocked[n] || closed[n]) continue
      if (dc && dr && (blocked[cr * cols + nc] || blocked[nr * cols + cc])) continue // no cortar esquinas
      const ng = g[cur] + cost
      if (ng < g[n]) { g[n] = ng; came[n] = cur; push([ng + h(n), n]) }
    }
  }
  if (came[goal] === -1 && goal !== start) return [{ x: from.x, z: from.z }, { x: to.x, z: to.z }]

  const cells = []
  for (let i = goal; i !== -1; i = came[i]) cells.unshift([i % cols, Math.floor(i / cols)])

  // Suavizado por línea de visión
  const smooth = [cells[0]]
  let anchor = 0
  for (let i = 2; i < cells.length; i++) {
    if (!lineFree(grid, cells[anchor], cells[i])) { smooth.push(cells[i - 1]); anchor = i - 1 }
  }
  if (cells.length > 1) smooth.push(cells[cells.length - 1])

  const pts = smooth.map(([c, r]) => ({ x: (c + 0.5) * cell, z: (r + 0.5) * cell }))
  pts[0] = { x: from.x, z: from.z }
  pts[pts.length - 1] = { x: to.x, z: to.z }
  return pts
}

/**
 * Ruta entre dos puntos {x,z,floor}, cambiando de piso por la escalera si hace falta.
 * Devuelve puntos 3D {x,y,z,floor} y si se usó la escalera.
 */
export function findRoute(layout, grids, from, to) {
  const ff = from.floor || 1, tf = to.floor || 1
  const y = (f) => elevationOf(layout, f)
  const at = (pts, f) => pts.map((p) => ({ x: p.x, y: y(f), z: p.z, floor: f }))
  if (ff === tf) return { points: at(findPath(grids[ff], from, to), ff), stairs: null }

  const st = (layout.stairs || []).find((s) => (s.from === ff && s.to === tf) || (s.from === tf && s.to === ff))
  if (!st) return { points: at([from, to], tf), stairs: null }
  const going = st.from === ff // subiendo
  const exitA = going ? st.bottom : st.top
  const exitB = going ? st.top : st.bottom
  const a = at(findPath(grids[ff], from, exitA), ff)
  const b = at(findPath(grids[tf], exitB, to), tf)
  return { points: [...a, ...b], stairs: st }
}

export const pathLength = (pts) => pts.reduce((acc, p, i) => (i ? acc + Math.hypot(p.x - pts[i - 1].x, (p.y || 0) - (pts[i - 1].y || 0), p.z - pts[i - 1].z) : 0), 0)
