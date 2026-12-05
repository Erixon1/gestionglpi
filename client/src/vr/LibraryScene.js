// Escena 3D de la biblioteca (Three.js + WebXR), con varios pisos.
// Modos de cámara: 'orbit' (vista libre), 'top' (plano desde arriba) y 'walk' (primera persona).
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { VRButton } from 'three/examples/jsm/webxr/VRButton.js'
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js'
import {
  bookWorldPosition, standingPoint, deg2rad, floorsOf, floorOf, elevationOf, onFloor,
  boxRect, inRect, stairsProgress,
} from './geometry'
import { buildGrid, findRoute } from './pathfinding'
import { makeLabel, floorTexture, spineTexture, loadCover, bookCode } from './textures'

export { bookCode }

const EYE = 1.6
const BOOK_H = 0.3
const GENRE_COLORS = [0x8e3b46, 0x2f5d8a, 0x3f7f5f, 0xa0662a, 0x5e4b8b, 0x2a7f86, 0x9a8f3a, 0x7a3e6e, 0x46607a, 0xb5543c, 0x55703a, 0x8c4a2f]
const DECOR_COLORS = [0x6b5b4e, 0x7d6e5d, 0x5a5048, 0x8a7a66, 0x4f5a5f, 0x6a5f73, 0x7b6a4f, 0x5d6b5a, 0x8b6f5c, 0x52606d]
export const STATUS_COLORS = { Prestado: 0x8a8f98, Mantenimiento: 0xf59e0b }

/** Pseudoaleatorio determinístico (mismo relleno decorativo en cada carga). */
const rand = (a, b, c) => {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

export class LibraryScene {
  constructor(container, { onSelectBook, onModeChange, onFloorChange } = {}) {
    this.container = container
    this.onSelectBook = onSelectBook || (() => {})
    this.onModeChange = onModeChange || (() => {})
    this.onFloorChange = onFloorChange || (() => {})
    this.onTourEnd = () => {}
    this.mode = 'orbit'
    this.visibleFloor = 'all'
    this.keys = {}
    this.clock = new THREE.Clock()
    this.tour = null
    this.markerTime = 0
    this.walkFloor = 1

    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.xr.enabled = true
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xe9edf2)

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.05, 300)
    // "rig" para mover al usuario en VR (teletransporte)
    this.rig = new THREE.Group()
    this.rig.add(this.camera)
    this.scene.add(this.rig)

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.5))
    const sun = new THREE.DirectionalLight(0xffffff, 1.3)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 80 })
    this.sun = sun
    this.scene.add(sun, sun.target)

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbit.enableDamping = true
    this.orbit.maxPolarAngle = Math.PI / 2.05

    this.walk = new PointerLockControls(this.camera, this.renderer.domElement)
    this.walk.addEventListener('unlock', () => { if (this.mode === 'walk' && !this.tour) this.onModeChange('walk-paused') })
    this.walk.addEventListener('lock', () => this.onModeChange('walk'))

    this.raycaster = new THREE.Raycaster()
    this.pointer = new THREE.Vector2()
    this._down = null

    this._onResize = () => this.resize()
    this._onKeyDown = (e) => { this.keys[e.code] = true }
    this._onKeyUp = (e) => { this.keys[e.code] = false }
    this._onPointerDown = (e) => { this._down = { x: e.clientX, y: e.clientY } }
    this._onPointerUp = (e) => this.handleClick(e)
    window.addEventListener('resize', this._onResize)
    window.addEventListener('keydown', this._onKeyDown)
    window.addEventListener('keyup', this._onKeyUp)
    this.renderer.domElement.addEventListener('pointerdown', this._onPointerDown)
    this.renderer.domElement.addEventListener('pointerup', this._onPointerUp)

    this.setupVR()
    this.renderer.setAnimationLoop(() => this.tick())
  }

  get floors() { return floorsOf(this.layout) }
  get totalHeight() {
    const top = Math.max(...this.floors.map((f) => f.elevation || 0))
    return top + this.layout.height
  }

  // ── Construcción del plano ─────────────────────────────────────────────
  load({ layout, books }) {
    this.layout = layout
    this.books = books
    if (this.world) {
      this.scene.remove(this.world)
      this.world.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose?.(); o.material?.dispose?.() })
    }
    this.world = new THREE.Group()
    this.scene.add(this.world)

    const W = layout.width, D = layout.depth
    this.sun.target.position.set(W / 2, 0, D / 2)
    this.sun.position.set(W / 2 + 10, 30, D / 2 + 8)

    this.buildWalls()
    this.floorGroups = {}
    this.floorMeshes = []
    this.bookMeshes = []
    this.shelfByCode = Object.fromEntries(layout.shelves.map((s) => [s.code, { ...s, floor: s.floor || 1 }]))

    // Colores por género (estables entre pisos)
    this.genreColor = {}
    for (const b of books) {
      if (this.genreColor[b.genre] === undefined) this.genreColor[b.genre] = GENRE_COLORS[Object.keys(this.genreColor).length % GENRE_COLORS.length]
    }
    this.placed = books.filter((b) => this.shelfByCode[b.shelf_code])
    for (const b of this.placed) {
      const shelf = this.shelfByCode[b.shelf_code]
      b._floor = shelf.floor
      b._pos = bookWorldPosition(layout, shelf, b.shelf_level, b.shelf_position)
    }

    for (const f of this.floors) {
      const g = new THREE.Group()
      g.name = `floor-${f.id}`
      this.floorGroups[f.id] = g
      this.world.add(g)
      this.buildFloorSlab(f, g)
      this.buildLandmarks(f, g)
      this.buildShelves(f, g)
      this.buildBooks(f, g)
    }
    this.buildStairs()

    // Grillas para ruta (con margen) y para caminar (escalera transitable)
    this.navGrids = {}
    this.walkGrids = {}
    for (const f of this.floors) {
      this.navGrids[f.id] = buildGrid(layout, 0.25, 0.35, { floor: f.id })
      this.walkGrids[f.id] = buildGrid(layout, 0.1, 0.2, { floor: f.id, walkStairs: true })
    }
    const e = layout.entrance
    this.entrancePoint = { x: e.x, z: D - 0.6, floor: 1 }

    this.setVisibleFloor(this.visibleFloor)
    this.setMode(this.mode, true)
  }

  buildWalls() {
    const { width: W, depth: D, entrance: e } = this.layout
    const H = this.totalHeight
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
    const wall = (w, h, x, y, z, rotY = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.15), mat)
      m.position.set(x, y, z)
      m.rotation.y = rotY
      this.world.add(m)
    }
    wall(W, H, W / 2, H / 2, 0)
    wall(D, H, 0, H / 2, D / 2, Math.PI / 2)
    wall(D, H, W, H / 2, D / 2, Math.PI / 2)
    const leftW = e.x - e.width / 2, rightW = W - (e.x + e.width / 2)
    wall(leftW, H, leftW / 2, H / 2, D)
    wall(rightW, H, W - rightW / 2, H / 2, D)
    wall(e.width, H - 3, e.x, 3 + (H - 3) / 2, D) // dintel sobre la entrada

    const entLabel = makeLabel('ENTRADA', { bg: 'rgba(22,101,52,0.9)', scale: 0.01 })
    entLabel.position.set(e.x, 3.4, D + 0.3)
    const mat2 = new THREE.Mesh(new THREE.PlaneGeometry(e.width, 1.2), new THREE.MeshStandardMaterial({ color: 0x166534 }))
    mat2.rotation.x = -Math.PI / 2
    mat2.position.set(e.x, 0.01, D - 0.6)
    this.world.add(entLabel, mat2)
  }

  /** Losa del piso (con huecos para el atrio y la escalera en pisos superiores). */
  buildFloorSlab(f, g) {
    const { width: W, depth: D } = this.layout
    const shape = new THREE.Shape()
    // Coordenadas de la forma: (x, -z) para que tras rotar queden en el plano XZ
    shape.moveTo(0, 0); shape.lineTo(W, 0); shape.lineTo(W, -D); shape.lineTo(0, -D); shape.lineTo(0, 0)
    const holes = [
      ...(this.layout.voids || []).filter((v) => onFloor(v, f.id)),
      ...(this.layout.stairs || []).filter((st) => st.to === f.id),
    ]
    for (const h of holes) {
      const r = boxRect(h)
      const p = new THREE.Path()
      p.moveTo(r.minX, -r.minZ); p.lineTo(r.minX, -r.maxZ); p.lineTo(r.maxX, -r.maxZ); p.lineTo(r.maxX, -r.minZ); p.lineTo(r.minX, -r.minZ)
      shape.holes.push(p)
    }
    const thick = f.elevation > 0 ? 0.25 : 0.02
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false })
    geo.rotateX(-Math.PI / 2)
    const tex = floorTexture(f.elevation > 0 ? '#cfc6b8' : '#d8cbb3')
    const slab = new THREE.Mesh(geo, [
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x9c8f7c }),
    ])
    slab.position.y = (f.elevation || 0) - thick
    slab.receiveShadow = true
    slab.castShadow = f.elevation > 0
    slab.userData.floor = f.id
    g.add(slab)
    this.floorMeshes.push(slab)

    // Barandas de vidrio alrededor del atrio y de la escalera
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fd3e6, transparent: true, opacity: 0.35, depthWrite: false })
    const rail = new THREE.MeshStandardMaterial({ color: 0x4b5563 })
    const addRail = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1)
      const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 1, 0.04), glass)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.08), rail)
      for (const [m, y] of [[panel, 0.5], [bar, 1.02]]) {
        m.position.set((x1 + x2) / 2, (f.elevation || 0) + y, (z1 + z2) / 2)
        m.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
        g.add(m)
      }
    }
    for (const h of holes) {
      const r = boxRect(h)
      const edges = [
        [r.minX, r.minZ, r.maxX, r.minZ], [r.maxX, r.minZ, r.maxX, r.maxZ],
        [r.maxX, r.maxZ, r.minX, r.maxZ], [r.minX, r.maxZ, r.minX, r.minZ],
      ]
      // En la escalera se deja libre el borde por donde se sale (el más cercano a "top")
      let skip = -1
      if (h.top) {
        let best = Infinity
        edges.forEach(([a, b, c, d], i) => {
          const dist = Math.hypot((a + c) / 2 - h.top.x, (b + d) / 2 - h.top.z)
          if (dist < best) { best = dist; skip = i }
        })
      }
      edges.forEach((ed, i) => { if (i !== skip) addRail(...ed) })
    }

    if (this.floors.length > 1) {
      const sign = makeLabel(f.name, { bg: 'rgba(30,64,175,0.9)', scale: 0.012 })
      sign.position.set(1.8, (f.elevation || 0) + 3, this.layout.depth - 1)
      g.add(sign)
    }
  }

  buildLandmarks(f, g) {
    const el = f.elevation || 0
    for (const lm of (this.layout.landmarks || []).filter((l) => onFloor(l, f.id))) {
      const style = {
        desk: [1.05, 0x6b4f3a], table: [0.75, 0x9c7b5b], sofa: [0.8, 0x7c3f58],
        room: [2.6, 0xdbeafe], rug: [0.03, 0x60a5fa], plant: [1.4, 0x3f7f5f],
      }[lm.type] || [0.75, 0x9c7b5b]
      const [h, color] = style
      const mat = new THREE.MeshStandardMaterial({ color, transparent: lm.type === 'room', opacity: lm.type === 'room' ? 0.45 : 1 })
      const m = new THREE.Mesh(new THREE.BoxGeometry(lm.w, h, lm.d), mat)
      m.position.set(lm.x, el + h / 2, lm.z)
      m.castShadow = lm.type !== 'room' && lm.type !== 'rug'
      m.receiveShadow = true
      g.add(m)
      if (lm.type === 'table') {
        // sillas alrededor
        const chairGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45)
        const chairMat = new THREE.MeshStandardMaterial({ color: 0x3f3a36 })
        const n = Math.max(1, Math.floor((lm.w >= lm.d ? lm.w : lm.d) / 1.2))
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n - 0.5
          for (const side of [-1, 1]) {
            const ch = new THREE.Mesh(chairGeo, chairMat)
            if (lm.w >= lm.d) ch.position.set(lm.x + t * lm.w, el + 0.225, lm.z + side * (lm.d / 2 + 0.35))
            else ch.position.set(lm.x + side * (lm.w / 2 + 0.35), el + 0.225, lm.z + t * lm.d)
            g.add(ch)
          }
        }
      }
      if (lm.label) {
        const label = makeLabel(lm.label, { bg: 'rgba(107,79,58,0.9)', scale: 0.007 })
        label.position.set(lm.x, el + Math.max(h, 0.8) + 0.6, lm.z)
        g.add(label)
      }
    }
  }

  buildShelves(f, g) {
    const s = this.layout.shelf
    const el = f.elevation || 0
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.8 })
    const levelH = s.height / s.levels
    const zoneColor = {}
    for (const shelf of Object.values(this.shelfByCode).filter((x) => x.floor === f.id)) {
      const sg = new THREE.Group()
      sg.position.set(shelf.x, el, shelf.z)
      sg.rotation.y = deg2rad(shelf.rotation || 0)
      const back = new THREE.Mesh(new THREE.BoxGeometry(s.length, s.height, 0.04), woodMat)
      back.position.set(0, s.height / 2, -s.depth / 2 + 0.02)
      const sideGeo = new THREE.BoxGeometry(0.04, s.height, s.depth)
      const l = new THREE.Mesh(sideGeo, woodMat); l.position.set(-s.length / 2, s.height / 2, 0)
      const r = new THREE.Mesh(sideGeo, woodMat); r.position.set(s.length / 2, s.height / 2, 0)
      sg.add(back, l, r)
      for (let i = 0; i <= s.levels; i++) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(s.length, 0.04, s.depth), woodMat)
        board.position.set(0, Math.min(i * levelH + 0.02, s.height - 0.02), 0)
        sg.add(board)
      }
      sg.traverse((o) => { o.castShadow = o.receiveShadow = true })

      if (zoneColor[shelf.zone] === undefined) zoneColor[shelf.zone] = GENRE_COLORS[(Object.keys(zoneColor).length + f.id * 3) % GENRE_COLORS.length]
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(s.length, 0.6), new THREE.MeshStandardMaterial({ color: zoneColor[shelf.zone], transparent: true, opacity: 0.4 }))
      strip.rotation.x = -Math.PI / 2
      strip.position.set(0, 0.01, s.depth / 2 + 0.35)
      sg.add(strip)

      const label = makeLabel(`${shelf.code} · ${shelf.zone}`, { scale: 0.009 })
      label.position.set(0, s.height + 0.35, 0)
      sg.add(label)
      g.add(sg)
    }
  }

  /** Libros reales (seleccionables) + relleno decorativo + lomos impresos. */
  buildBooks(f, g) {
    const layout = this.layout
    const s = layout.shelf
    const density = layout.decor_density ?? 0.7
    const real = this.placed.filter((b) => b._floor === f.id)
    const colorOf = (b) => STATUS_COLORS[b.status] ?? this.genreColor[b.genre]
    const slot = s.length / s.per_level
    const geo = new THREE.BoxGeometry(slot * 0.8, 1, s.depth * 0.45)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color()
    const up = new THREE.Vector3(0, 1, 0)

    // Reales
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), Math.max(1, real.length))
    mesh.count = real.length
    mesh.castShadow = true
    real.forEach((b, i) => {
      const shelf = this.shelfByCode[b.shelf_code]
      q.setFromAxisAngle(up, deg2rad(shelf.rotation || 0))
      m4.compose(new THREE.Vector3(b._pos.x, b._pos.y, b._pos.z), q, new THREE.Vector3(1, BOOK_H, 1))
      mesh.setMatrixAt(i, m4)
      mesh.setColorAt(i, col.setHex(colorOf(b)))
    })
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    g.add(mesh)
    this.bookMeshes.push({ mesh, books: real, floor: f.id })

    // Decorativos en huecos libres
    const shelves = Object.values(this.shelfByCode).filter((x) => x.floor === f.id)
    const occupied = new Set(real.map((b) => `${b.shelf_code}:${b.shelf_level}:${b.shelf_position}`))
    const decor = []
    shelves.forEach((shelf, si) => {
      for (let lv = 1; lv <= s.levels; lv++) {
        for (let p = 1; p <= s.per_level; p++) {
          if (occupied.has(`${shelf.code}:${lv}:${p}`)) continue
          if (rand(si + f.id * 97, lv, p) > density) continue
          const h = 0.22 + rand(p, si, lv) * 0.12
          decor.push({ shelf, level: lv, position: p, height: h, color: DECOR_COLORS[Math.floor(rand(lv, p, si) * DECOR_COLORS.length)] })
        }
      }
    })
    if (decor.length) {
      const dm = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), decor.length)
      decor.forEach((d, i) => {
        const p = bookWorldPosition(layout, d.shelf, d.level, d.position)
        const y = p.y - BOOK_H / 2 + d.height / 2
        q.setFromAxisAngle(up, deg2rad(d.shelf.rotation || 0))
        m4.compose(new THREE.Vector3(p.x, y, p.z), q, new THREE.Vector3(1, d.height, 1))
        dm.setMatrixAt(i, m4)
        dm.setColorAt(i, col.setHex(d.color))
      })
      dm.castShadow = true
      g.add(dm)
    }

    // Lomos impresos sobre el frente de cada estantería
    for (const shelf of shelves) {
      const items = [
        ...real.filter((b) => b.shelf_code === shelf.code).map((b) => ({ level: b.shelf_level, position: b.shelf_position, height: BOOK_H, color: colorOf(b), book: b })),
        ...decor.filter((d) => d.shelf === shelf),
      ]
      if (!items.length) continue
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(s.length, s.height),
        new THREE.MeshStandardMaterial({ map: spineTexture(layout, items), transparent: true, alphaTest: 0.5, roughness: 0.8 }),
      )
      const local = new THREE.Vector3(0, s.height / 2, s.depth / 4 + (s.depth * 0.45) / 2 + 0.003)
      local.applyAxisAngle(up, deg2rad(shelf.rotation || 0))
      plane.position.set(shelf.x + local.x, (f.elevation || 0) + local.y, shelf.z + local.z)
      plane.rotation.y = deg2rad(shelf.rotation || 0)
      g.add(plane)
    }
  }

  /** Escaleras: peldaños macizos + barandas laterales. */
  buildStairs() {
    for (const st of this.layout.stairs || []) {
      const y0 = elevationOf(this.layout, st.from), y1 = elevationOf(this.layout, st.to)
      const rise = y1 - y0
      const n = Math.ceil(rise / 0.18)
      const dx = st.top.x - st.bottom.x, dz = st.top.z - st.bottom.z
      const alongX = Math.abs(dx) > Math.abs(dz)
      const run = alongX ? st.w : st.d
      const width = alongX ? st.d : st.w
      const dir = alongX ? Math.sign(dx) : Math.sign(dz)
      const g = new THREE.Group()
      const stepMat = new THREE.MeshStandardMaterial({ color: 0xb8a58a })
      for (let i = 0; i < n; i++) {
        const h = (rise * (i + 1)) / n
        const step = new THREE.Mesh(alongX ? new THREE.BoxGeometry(run / n, h, width) : new THREE.BoxGeometry(width, h, run / n), stepMat)
        const off = -run / 2 + (i + 0.5) * (run / n)
        step.position.set(st.x + (alongX ? off * dir : 0), y0 + h / 2, st.z + (alongX ? 0 : off * dir))
        step.castShadow = step.receiveShadow = true
        g.add(step)
      }
      // Barandas inclinadas a ambos lados
      const railMat = new THREE.MeshStandardMaterial({ color: 0x374151 })
      const len = Math.hypot(run, rise)
      for (const side of [-1, 1]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), railMat)
        const ox = alongX ? 0 : side * (width / 2), oz = alongX ? side * (width / 2) : 0
        r.position.set(st.x + ox, y0 + rise / 2 + 1, st.z + oz)
        r.lookAt(st.x + ox + (alongX ? dir * run / 2 : 0), y0 + rise + 1, st.z + oz + (alongX ? 0 : dir * run / 2))
        g.add(r)
      }
      const label = makeLabel(`Escalera → ${floorOf(this.layout, st.to).name}`, { bg: 'rgba(30,64,175,0.9)', scale: 0.008 })
      label.position.set(st.bottom.x, y0 + 2.6, st.bottom.z)
      g.add(label)
      this.world.add(g)
    }
  }

  // ── Pisos visibles ─────────────────────────────────────────────────────
  /** 'all' = todos; N = muestra los pisos hasta N (oculta los de arriba para ver dentro). */
  setVisibleFloor(v) {
    this.visibleFloor = v
    for (const f of this.floors) {
      this.floorGroups[f.id].visible = v === 'all' || f.id <= v
    }
    this.onFloorChange(v)
  }

  // ── Cámaras ────────────────────────────────────────────────────────────
  setMode(mode, force = false) {
    if (!this.layout || (mode === this.mode && !force)) { this.mode = mode; return }
    this.stopTour()
    this.mode = mode
    const { width: W, depth: D } = this.layout
    if (mode === 'walk') {
      this.orbit.enabled = false
      this.walkFloor = 1
      this.camera.position.set(this.entrancePoint.x, EYE, this.entrancePoint.z)
      this.camera.lookAt(this.entrancePoint.x, EYE, D / 2)
    } else {
      if (this.walk.isLocked) this.walk.unlock()
      this.orbit.enabled = true
      const fy = this.visibleFloor === 'all' ? 0 : elevationOf(this.layout, this.visibleFloor)
      if (mode === 'top') {
        this.camera.position.set(W / 2, fy + Math.max(W, D) * 1.1, D / 2 + 0.01)
        this.orbit.enableRotate = false
      } else {
        this.camera.position.set(W / 2, fy + 22, D + 18)
        this.orbit.enableRotate = true
      }
      this.orbit.target.set(W / 2, fy, D / 2)
      this.orbit.update()
    }
    this.onModeChange(mode)
  }

  lockPointer() { if (this.mode === 'walk') this.walk.lock() }

  // ── Búsqueda / resaltado / ruta ───────────────────────────────────────
  highlightBook(book, opts = {}) {
    return this.highlight({ ...opts, book, precision: 'book' })
  }

  /**
   * Resalta un destino con distinta precisión ('shelf' | 'level' | 'book') y dibuja
   * la ruta desde la entrada (o `from`) — subiendo por la escalera si está en otro piso.
   */
  highlight({ book, precision = 'book', from } = {}) {
    this.clearHighlight()
    const b = this.placed.find((x) => x.id === book.id)
    if (!b) return null
    const shelf = this.shelfByCode[b.shelf_code]
    const S = this.layout.shelf
    const el = elevationOf(this.layout, shelf.floor)
    const rot = deg2rad(shelf.rotation || 0)
    const levelH = S.height / S.levels
    const g = new THREE.Group()
    const yellow = 0xfacc15

    // Mostrar el piso del libro (ocultando los de arriba)
    if (this.mode !== 'walk' && this.floors.length > 1) {
      const maxFloor = Math.max(...this.floors.map((f) => f.id))
      this.setVisibleFloor(shelf.floor === maxFloor ? 'all' : shelf.floor)
    }

    let boxSize, boxPos, goal
    if (precision === 'book') {
      boxSize = [0.3, 0.42, 0.42]
      boxPos = b._pos
      goal = standingPoint(this.layout, shelf, b.shelf_position)
    } else {
      const y = el + (precision === 'level' ? (b.shelf_level - 0.5) * levelH : S.height / 2)
      boxSize = [S.length + 0.15, precision === 'level' ? levelH : S.height + 0.1, S.depth + 0.15]
      boxPos = { x: shelf.x, y, z: shelf.z }
      goal = standingPoint(this.layout, shelf, S.per_level / 2)
    }
    const box = new THREE.Mesh(new THREE.BoxGeometry(...boxSize), new THREE.MeshBasicMaterial({ color: yellow, transparent: true, opacity: 0.3, depthWrite: false }))
    box.add(new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: 0xca8a04 })))
    box.position.set(boxPos.x, boxPos.y, boxPos.z)
    box.rotation.y = rot
    g.add(box)

    // Haz de luz vertical (visible desde cualquier punto, también desde el plano)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 8, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: yellow, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    )
    beam.position.set(boxPos.x, el + 4, boxPos.z)
    g.add(beam)

    const text = precision === 'book' ? `📖 ${b.title} · ${bookCode(b)}`
      : precision === 'level' ? `Estantería ${shelf.code} · nivel ${b.shelf_level}` : `Estantería ${shelf.code}`
    const label = makeLabel(text, { bg: 'rgba(202,138,4,0.95)', scale: 0.008 })
    label.position.set(boxPos.x, el + S.height + 1.1, boxPos.z)
    g.add(label)

    // Portada flotante sobre el libro
    if (precision === 'book') {
      const cover = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffffff, depthTest: false, transparent: true }))
      cover.scale.set(0.9, 1.35, 1)
      cover.position.set(boxPos.x, el + S.height + 2.4, boxPos.z)
      cover.renderOrder = 11
      g.add(cover)
      loadCover(b, this.genreColor[b.genre]).then((tex) => {
        if (this.marker?.group !== g) return
        cover.material.map = tex
        cover.material.needsUpdate = true
        const img = tex.image
        if (img?.width && img?.height) cover.scale.set(1.35 * (img.width / img.height), 1.35, 1)
      })
    }

    // Ruta (tubo grueso + flechas + punto que la recorre)
    const start = from || this.entrancePoint
    const { points: pts, stairs } = findRoute(this.layout, this.navGrids, start, goal)
    this.path = pts
    const curve = new THREE.CurvePath()
    for (let i = 1; i < pts.length; i++) {
      curve.add(new THREE.LineCurve3(new THREE.Vector3(pts[i - 1].x, pts[i - 1].y + 0.06, pts[i - 1].z), new THREE.Vector3(pts[i].x, pts[i].y + 0.06, pts[i].z)))
    }
    const total = curve.getLength()
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(64, pts.length * 24), 0.14, 8, false),
      new THREE.MeshBasicMaterial({ color: 0x2563eb }),
    )
    g.add(tube)
    const arrowGeo = new THREE.ConeGeometry(0.32, 0.7, 3)
    arrowGeo.rotateX(Math.PI / 2)
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x1e40af })
    for (let d = 1; d < total - 0.6; d += 1.6) {
      const p = curve.getPointAt(d / total)
      const n = curve.getPointAt(Math.min(1, (d + 0.1) / total))
      const arrow = new THREE.Mesh(arrowGeo, arrowMat)
      arrow.position.set(p.x, p.y + 0.08, p.z)
      arrow.lookAt(n.x, n.y + 0.08, n.z)
      g.add(arrow)
    }
    const runner = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0x60a5fa }))
    g.add(runner)

    // Inicio ("Estás aquí") y destino
    const sy = elevationOf(this.layout, start.floor || 1)
    const here = makeLabel('Estás aquí', { bg: 'rgba(22,101,52,0.95)', scale: 0.008 })
    here.position.set(start.x, sy + 1.6, start.z)
    const startDot = new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), new THREE.MeshBasicMaterial({ color: 0x16a34a }))
    startDot.rotation.x = -Math.PI / 2
    startDot.position.set(start.x, sy + 0.07, start.z)
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.62, 32), new THREE.MeshBasicMaterial({ color: yellow, side: THREE.DoubleSide }))
    ring.rotation.x = -Math.PI / 2
    ring.position.set(goal.x, el + 0.07, goal.z)
    g.add(here, startDot, ring)

    this.marker = { group: g, box, ring, book: b, goal, curve, runner, precision }
    this.scene.add(g)
    this.focusOn(boxPos, start)
    return { path: pts, goal, book: b, length: total, stairs }
  }

  /** Encuadra la cámara para ver la ruta completa (vista 3D) o centrarla (plano). */
  focusOn(target, start) {
    if (this.mode === 'walk' || this.renderer.xr.isPresenting) return
    const cx = (target.x + start.x) / 2, cz = (target.z + start.z) / 2
    const fy = Math.floor(target.y / (this.layout.height || 4.5)) * (this.layout.height || 4.5)
    this.orbit.target.set(cx, fy, cz)
    if (this.mode === 'orbit') {
      const span = Math.hypot(target.x - start.x, target.z - start.z)
      this.camera.position.set(cx + 2, fy + Math.max(10, span * 0.9), cz + Math.max(9, span * 0.8))
    } else {
      this.camera.position.set(cx, fy + Math.max(this.layout.width, this.layout.depth) * 1.1, cz + 0.01)
    }
    this.orbit.update()
  }

  clearHighlight() {
    if (this.marker) {
      this.scene.remove(this.marker.group)
      this.marker.group.traverse((o) => {
        o.geometry?.dispose()
        if (o.material && o.material.map && !o.isSprite) o.material.map.dispose()
        o.material?.dispose?.()
      })
    }
    this.marker = null
    this.path = null
  }

  /** Recorrido guiado en primera persona por la ruta actual (incluye la escalera). */
  startTour(speed = 1.4) {
    if (!this.path || !this.marker) return
    if (this.mode !== 'walk') this.setMode('walk')
    this.setVisibleFloor('all')
    const pts = this.path
    const segs = []
    let total = 0
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z)
      segs.push({ a: pts[i - 1], b: pts[i], len, start: total })
      total += len
    }
    this.tour = { segs, total, t: 0, speed }
    this.camera.position.set(pts[0].x, pts[0].y + EYE, pts[0].z)
  }

  stopTour() {
    if (this.tour) {
      this.tour = null
      this.walkFloor = this.marker?.book?._floor || this.walkFloor
      this.onTourEnd()
    }
  }

  // ── Interacción ────────────────────────────────────────────────────────
  pickBook() {
    const meshes = this.bookMeshes.filter((m) => this.floorGroups[m.floor].visible)
    const hits = this.raycaster.intersectObjects(meshes.map((m) => m.mesh), false)
    const hit = hits[0]
    if (!hit || hit.instanceId === undefined) return null
    const entry = meshes.find((m) => m.mesh === hit.object)
    return entry?.books[hit.instanceId] || null
  }

  handleClick(e) {
    if (!this._down || !this.bookMeshes) return
    const moved = Math.hypot(e.clientX - this._down.x, e.clientY - this._down.y)
    this._down = null
    if (moved > 5) return
    if (this.mode === 'walk') {
      if (!this.walk.isLocked) return
      this.pointer.set(0, 0)
    } else {
      const rect = this.renderer.domElement.getBoundingClientRect()
      this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    }
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const b = this.pickBook()
    if (b) this.onSelectBook(b)
  }

  blockedOn(floor, x, z) {
    const g = this.walkGrids[floor]
    const c = Math.floor(x / g.cell), r = Math.floor(z / g.cell)
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return true
    return !!g.blocked[r * g.cols + c]
  }

  /** Escalera en (x,z), si la hay. */
  stairsAt(x, z) {
    return (this.layout.stairs || []).find((st) => inRect(boxRect(st), x, z)) || null
  }

  /** ¿Se puede pasar de la posición actual a (x,z)? Considera escaleras y pisos. */
  canWalk(from, x, z) {
    const stNow = this.stairsAt(from.x, from.z)
    const stNext = this.stairsAt(x, z)
    if (stNext) {
      const t = stairsProgress(stNext, x, z)
      if (stNow === stNext) return true
      // Sólo se entra a la escalera por sus extremos
      if (this.walkFloor === stNext.from) return t < 0.15
      if (this.walkFloor === stNext.to) return t > 0.85
      return false
    }
    if (stNow) {
      // Sólo se sale por los extremos (no saltando por los costados)
      const t = stairsProgress(stNow, from.x, from.z)
      if (t > 0.15 && t < 0.85) return false
      const floor = t >= 0.5 ? stNow.to : stNow.from
      return !this.blockedOn(floor, x, z)
    }
    return !this.blockedOn(this.walkFloor, x, z)
  }

  // ── Realidad virtual (WebXR) ──────────────────────────────────────────
  setupVR() {
    this.vrButton = VRButton.createButton(this.renderer)
    this.vrButton.classList.add('vr-button')
    this.container.appendChild(this.vrButton)
    // Ocultar el botón en navegadores sin realidad virtual (en vez de "VR NOT SUPPORTED")
    const hideVR = () => { this.vrButton.style.display = 'none' }
    if (!navigator.xr) hideVR()
    else navigator.xr.isSessionSupported('immersive-vr').then((ok) => { if (!ok) hideVR() }).catch(hideVR)

    this.renderer.xr.addEventListener('sessionstart', () => {
      this.stopTour()
      this.orbit.enabled = false
      this.setVisibleFloor('all')
      // En VR el rig se ubica frente al libro buscado (o en la entrada)
      const p = this.marker?.goal || this.entrancePoint
      this.rig.position.set(p?.x || 0, elevationOf(this.layout, p?.floor || 1), p?.z || 0)
      this.camera.position.set(0, 0, 0)
    })
    this.renderer.xr.addEventListener('sessionend', () => {
      this.rig.position.set(0, 0, 0)
      this.setMode(this.mode, true)
    })

    // Teletransporte: apuntar al piso (de cualquier nivel) y soltar el gatillo
    const factory = new XRControllerModelFactory()
    this.teleportMarker = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }))
    this.teleportMarker.rotation.x = -Math.PI / 2
    this.teleportMarker.visible = false
    this.scene.add(this.teleportMarker)
    this.controllers = [0, 1].map((i) => {
      const c = this.renderer.xr.getController(i)
      const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -10)]), new THREE.LineBasicMaterial({ color: 0x22c55e }))
      c.add(ray)
      c.addEventListener('selectend', () => this.vrSelect(c))
      this.rig.add(c)
      const grip = this.renderer.xr.getControllerGrip(i)
      grip.add(factory.createControllerModel(grip))
      this.rig.add(grip)
      return c
    })
  }

  vrRay(controller) {
    const m = new THREE.Matrix4().extractRotation(controller.matrixWorld)
    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld)
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(m)
  }

  floorHit() {
    const hit = this.raycaster.intersectObjects(this.floorMeshes || [], false)[0]
    if (!hit || hit.face?.normal?.y < 0.5) return null // sólo superficies horizontales
    return hit
  }

  vrSelect(controller) {
    this.vrRay(controller)
    const b = this.pickBook()
    if (b) { this.onSelectBook(b); return }
    const hit = this.floorHit()
    if (!hit) return
    const floor = hit.object.userData.floor || 1
    if (this.blockedOn(floor, hit.point.x, hit.point.z)) return
    // Mover el rig para que la cabeza quede sobre el punto elegido (y a la altura de ese piso)
    const head = new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld)
    this.rig.position.x += hit.point.x - head.x
    this.rig.position.z += hit.point.z - head.z
    this.rig.position.y = hit.point.y
  }

  // ── Bucle de render ───────────────────────────────────────────────────
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.1)
    this.markerTime += dt

    if (this.marker) {
      const s = 1 + Math.sin(this.markerTime * 4) * 0.12
      if (this.marker.precision === 'book') this.marker.box.scale.set(s, s, s)
      this.marker.ring.scale.set(s, s, s)
      const p = this.marker.curve.getPointAt((this.markerTime * 0.2) % 1)
      this.marker.runner.position.set(p.x, p.y + 0.22, p.z)
    }

    if (this.renderer.xr.isPresenting) {
      this.teleportMarker.visible = false
      for (const c of this.controllers) {
        this.vrRay(c)
        const hit = this.floorHit()
        if (hit) { this.teleportMarker.position.set(hit.point.x, hit.point.y + 0.01, hit.point.z); this.teleportMarker.visible = true }
      }
    } else if (this.tour) {
      this.updateTour(dt)
    } else if (this.mode === 'walk' && this.walk.isLocked) {
      this.updateWalk(dt)
    } else if (this.orbit.enabled) {
      this.orbit.update()
    }

    this.renderer.render(this.scene, this.camera)
  }

  updateWalk(dt) {
    const speed = (this.keys.ShiftLeft || this.keys.ShiftRight ? 3.2 : 1.8) * dt
    const fwd = (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) - (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0)
    const side = (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) - (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0)
    const p = this.camera.position
    if (fwd || side) {
      const dir = new THREE.Vector3()
      this.camera.getWorldDirection(dir)
      dir.y = 0
      dir.normalize()
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0))
      const move = dir.multiplyScalar(fwd).add(right.multiplyScalar(side)).normalize().multiplyScalar(speed)
      if (this.canWalk(p, p.x + move.x, p.z)) p.x += move.x
      if (this.canWalk(p, p.x, p.z + move.z)) p.z += move.z
    }
    // Altura: sobre la escalera se interpola; al salir se fija el piso
    const st = this.stairsAt(p.x, p.z)
    if (st) {
      const t = stairsProgress(st, p.x, p.z)
      const y0 = elevationOf(this.layout, st.from), y1 = elevationOf(this.layout, st.to)
      p.y = y0 + (y1 - y0) * t + EYE
      this.walkFloor = t >= 0.5 ? st.to : st.from
    } else {
      p.y = elevationOf(this.layout, this.walkFloor) + EYE
    }
  }

  updateTour(dt) {
    const t = this.tour
    t.t = Math.min(t.total, t.t + t.speed * dt)
    const at = (d) => {
      const seg = t.segs.find((s) => d <= s.start + s.len) || t.segs[t.segs.length - 1]
      const k = seg.len ? (d - seg.start) / seg.len : 1
      return { x: seg.a.x + (seg.b.x - seg.a.x) * k, y: seg.a.y + (seg.b.y - seg.a.y) * k, z: seg.a.z + (seg.b.z - seg.a.z) * k }
    }
    const cur = at(t.t)
    this.camera.position.set(cur.x, cur.y + EYE, cur.z)
    const look = new THREE.Vector3()
    if (t.t >= t.total - 0.01) {
      const b = this.marker.book._pos
      look.set(b.x, b.y + 0.2, b.z)
    } else {
      const ah = at(Math.min(t.total, t.t + 1.5))
      look.set(ah.x, ah.y + EYE - 0.15, ah.z)
    }
    const target = new THREE.Matrix4().lookAt(this.camera.position, look, new THREE.Vector3(0, 1, 0))
    const q = new THREE.Quaternion().setFromRotationMatrix(target)
    this.camera.quaternion.slerp(q, Math.min(1, dt * 4))
    if (t.t >= t.total && this.camera.quaternion.angleTo(q) < 0.02) this.stopTour()
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight
    if (!w || !h) return
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    window.removeEventListener('resize', this._onResize)
    window.removeEventListener('keydown', this._onKeyDown)
    window.removeEventListener('keyup', this._onKeyUp)
    this.walk.dispose?.()
    this.orbit.dispose()
    this.clearHighlight()
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose?.(); o.material?.dispose?.() })
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.vrButton?.remove()
  }
}
