import { describe, it, expect } from 'vitest'
import { buildGrid, findPath, pathLength } from './pathfinding'
import { shelfRect, standingPoint, bookWorldPosition, directionsText } from './geometry'

const layout = {
  width: 30, depth: 20, height: 4,
  entrance: { x: 15, z: 20, width: 3 },
  shelf: { length: 4, depth: 0.5, height: 2.2, levels: 5, per_level: 20 },
  landmarks: [{ id: 'desk', label: 'Mostrador', type: 'desk', x: 15, z: 16.5, w: 5, d: 1.2 }],
  shelves: [
    { code: 'A-01', x: 4, z: 3, rotation: 0, zone: 'Terror', genres: ['Terror'] },
    { code: 'B-01', x: 15, z: 8, rotation: 0, zone: 'General', genres: [] },
    { code: 'C-01', x: 25, z: 10, rotation: 90, zone: 'General', genres: [] },
  ],
}

const inside = (p, r) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ

describe('geometría del plano', () => {
  it('coloca el libro dentro de su estantería', () => {
    const shelf = layout.shelves[0]
    const p = bookWorldPosition(layout, shelf, 3, 1)
    expect(inside(p, shelfRect(layout, shelf))).toBe(true)
    expect(p.y).toBeGreaterThan(0.8)
  })

  it('respeta la rotación (estantería mirando al este)', () => {
    const shelf = layout.shelves[2]
    const r = shelfRect(layout, shelf)
    expect(r.maxZ - r.minZ).toBeCloseTo(4)
    expect(standingPoint(layout, shelf, 10).x).toBeGreaterThan(shelf.x)
  })

  it('genera indicaciones legibles', () => {
    const txt = directionsText(layout, { shelf_code: 'A-01', shelf_level: 3, shelf_position: 2 })
    expect(txt).toContain('A-01')
    expect(txt).toContain('altura de los ojos')
  })
})

describe('ruta (A*)', () => {
  it('va de la entrada al libro sin atravesar muebles', () => {
    const grid = buildGrid(layout)
    const from = { x: 15, z: 19.4 }
    const to = standingPoint(layout, layout.shelves[0], 5)
    const pts = findPath(grid, from, to)
    expect(pts[0]).toEqual(from)
    expect(pts.at(-1)).toEqual({ x: to.x, z: to.z })
    // Ningún punto intermedio de la ruta cae sobre un mueble
    const rects = [...layout.shelves.map((s) => shelfRect(layout, s)), { minX: 12.5, maxX: 17.5, minZ: 15.9, maxZ: 17.1 }]
    for (let i = 1; i < pts.length; i++) {
      for (let t = 0; t <= 1; t += 0.05) {
        const p = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t }
        expect(rects.some((r) => inside(p, r))).toBe(false)
      }
    }
    expect(pathLength(pts)).toBeGreaterThan(Math.hypot(to.x - from.x, to.z - from.z) - 0.01)
  })
})

describe('ruta entre pisos', () => {
  const two = {
    ...layout,
    floors: [{ id: 1, name: 'Planta baja', elevation: 0 }, { id: 2, name: 'Segundo piso', elevation: 4.5 }],
    stairs: [{ id: 's', from: 1, to: 2, x: 27, z: 15, w: 2, d: 6, bottom: { x: 27, z: 18.8 }, top: { x: 27, z: 11.2 } }],
    shelves: [...layout.shelves, { code: 'D-01', floor: 2, x: 6, z: 6, rotation: 0, zone: 'Romance', genres: ['Romance'] }],
  }
  it('sube por la escalera hasta el segundo piso', async () => {
    const { findRoute } = await import('./pathfinding')
    const grids = { 1: buildGrid(two, 0.25, 0.35, { floor: 1 }), 2: buildGrid(two, 0.25, 0.35, { floor: 2 }) }
    const to = standingPoint(two, two.shelves[3], 5)
    const { points, stairs } = findRoute(two, grids, { x: 15, z: 19.4, floor: 1 }, to)
    expect(stairs.id).toBe('s')
    expect(points[0].y).toBe(0)
    expect(points.at(-1).y).toBe(4.5)
    expect(points.at(-1).floor).toBe(2)
    expect(directionsText(two, { shelf_code: 'D-01', shelf_level: 3, shelf_position: 5 })).toContain('Sube por la escalera')
  })
})
