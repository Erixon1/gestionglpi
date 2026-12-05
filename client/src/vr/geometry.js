// Utilidades geométricas del plano de la biblioteca (sin dependencias de Three.js).
// El plano puede tener varios pisos: cada estantería / mueble indica `floor` (por defecto 1).

export const deg2rad = (d) => (d * Math.PI) / 180

export const floorsOf = (layout) => layout.floors?.length ? layout.floors : [{ id: 1, name: 'Planta baja', elevation: 0 }]
export const floorOf = (layout, id = 1) => floorsOf(layout).find((f) => f.id === (id || 1)) || floorsOf(layout)[0]
export const elevationOf = (layout, id = 1) => floorOf(layout, id).elevation || 0
export const onFloor = (item, floor) => (item.floor || 1) === floor

/** Rota un punto local (x,z) de una estantería según su rotación y lo traslada a coordenadas del mundo. */
export function shelfLocalToWorld(shelf, lx, lz) {
  const r = deg2rad(shelf.rotation || 0)
  // Rotación alrededor de Y (misma convención que Three.js: +z -> +x con +90°)
  const x = lx * Math.cos(r) + lz * Math.sin(r)
  const z = -lx * Math.sin(r) + lz * Math.cos(r)
  return { x: shelf.x + x, z: shelf.z + z }
}

/** Posición 3D (centro) de un libro dentro de su estantería. */
export function bookWorldPosition(layout, shelf, level, position) {
  const s = layout.shelf
  const slot = s.length / s.per_level
  const lx = -s.length / 2 + (position - 0.5) * slot
  const lz = s.depth / 4
  const levelH = s.height / s.levels
  const y = elevationOf(layout, shelf.floor) + (level - 1) * levelH + 0.06 + 0.15
  const p = shelfLocalToWorld(shelf, lx, lz)
  return { x: p.x, y, z: p.z }
}

/** Punto del piso frente al libro (donde debe pararse la persona). */
export function standingPoint(layout, shelf, position) {
  const s = layout.shelf
  const slot = s.length / s.per_level
  const lx = -s.length / 2 + (position - 0.5) * slot
  return { ...shelfLocalToWorld(shelf, lx, s.depth / 2 + 0.7), floor: shelf.floor || 1 }
}

/** Rectángulo (AABB) que ocupa una estantería en el piso. */
export function shelfRect(layout, shelf) {
  const s = layout.shelf
  const corners = [
    [-s.length / 2, -s.depth / 2], [s.length / 2, -s.depth / 2],
    [s.length / 2, s.depth / 2], [-s.length / 2, s.depth / 2],
  ].map(([x, z]) => shelfLocalToWorld(shelf, x, z))
  const xs = corners.map((c) => c.x)
  const zs = corners.map((c) => c.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** Rectángulo de cualquier elemento definido por centro (x,z) y tamaño (w,d). */
export const boxRect = (o) => ({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2 })
export const landmarkRect = boxRect

/** Fracción (0 = abajo, 1 = arriba) de un punto a lo largo de una escalera. */
export function stairsProgress(st, x, z) {
  const dx = st.top.x - st.bottom.x, dz = st.top.z - st.bottom.z
  const len = Math.hypot(dx, dz)
  const ux = dx / len, uz = dz / len
  // borde inferior del tramo = centro - dirección * (largo/2)
  const run = Math.abs(ux) > Math.abs(uz) ? st.w : st.d
  const ex = st.x - ux * run / 2, ez = st.z - uz * run / 2
  return Math.min(1, Math.max(0, ((x - ex) * ux + (z - ez) * uz) / run))
}

export const inRect = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ

/** Indicaciones en texto ("Segundo piso · Zona Fantasía, estantería A-03, nivel 3 ..."). */
export function directionsText(layout, book) {
  const shelf = layout.shelves.find((s) => s.code === book.shelf_code)
  if (!shelf) return 'Ubicación no disponible.'
  const levels = layout.shelf.levels
  const altura = book.shelf_level <= 1 ? 'abajo del todo'
    : book.shelf_level >= levels ? 'arriba del todo'
    : book.shelf_level === Math.ceil(levels / 2) ? 'a la altura de los ojos'
    : book.shelf_level < levels / 2 ? 'en la parte baja' : 'en la parte alta'
  const lado = book.shelf_position <= layout.shelf.per_level / 3 ? 'hacia la izquierda'
    : book.shelf_position > (2 * layout.shelf.per_level) / 3 ? 'hacia la derecha' : 'al centro'
  const fila = shelf.code.split('-')[0]
  const floor = floorOf(layout, shelf.floor)
  const piso = floorsOf(layout).length > 1
    ? ((shelf.floor || 1) > 1 ? `Sube por la escalera al ${floor.name}. ` : `${floor.name}. `)
    : ''
  return `${piso}Zona ${shelf.zone}: estantería ${shelf.code} (fila ${fila}), nivel ${book.shelf_level} (${altura}), posición ${book.shelf_position} ${lado}.`
}
