<template>
  <div class="map-page">
    <div class="page-header">
      <div class="page-header-info">
        <h1><font-awesome-icon icon="map-location-dot" /> Biblioteca 3D</h1>
        <p>Ubica cualquier libro, sigue la ruta desde la entrada o recorre la biblioteca en realidad virtual.</p>
      </div>
      <div class="header-actions">
        <div v-if="floors.length > 1" class="mode-switch">
          <button class="btn btn-sm" :class="visibleFloor === 'all' ? 'btn-primary' : 'btn-ghost'" @click="setFloor('all')">Todos los pisos</button>
          <button v-for="f in floors" :key="f.id" class="btn btn-sm" :class="visibleFloor === f.id ? 'btn-primary' : 'btn-ghost'" @click="setFloor(f.id)">{{ f.name }}</button>
        </div>
        <div class="mode-switch">
          <button v-for="m in modes" :key="m.id" class="btn btn-sm" :class="mode === m.id ? 'btn-primary' : 'btn-ghost'" @click="setMode(m.id)">
            <font-awesome-icon :icon="m.icon" /> {{ m.label }}
          </button>
        </div>
      </div>
    </div>

    <div class="map-layout">
      <!-- Panel lateral -->
      <aside class="map-panel card">
        <div class="card-body">
          <div class="search-box">
            <input
              v-model="query"
              class="form-control"
              placeholder="Buscar por título, autor o ISBN…"
              @keydown.enter="pickFirst"
              @keydown.esc="query = ''"
            />
            <ul v-if="results.length" class="results">
              <li v-for="b in results" :key="b.id" @click="select(b)">
                <strong>{{ b.title }}</strong>
                <small>{{ b.author }} · {{ bookCode(b) }}</small>
              </li>
            </ul>
          </div>

          <!-- Modo práctica (capacitación de bibliotecarios) -->
          <div class="practice">
            <button v-if="!practice" class="btn btn-ghost btn-sm w-full" :disabled="!books.length" @click="startPractice">
              <font-awesome-icon icon="stopwatch" /> Modo práctica: encuentra el libro
            </button>
            <div v-else class="practice-box">
              <div class="practice-head">
                <span>Práctica · {{ practice.round }}/{{ practice.rounds }}</span>
                <span>{{ elapsed }} s</span>
              </div>
              <div class="target">
                <BookCover :book="practice.target" small />
                <p>Encuentra y haz clic en:<br /><strong>{{ practice.target.title }}</strong><br /><small>{{ practice.target.author }}</small></p>
              </div>
              <p v-if="practice.feedback" class="feedback" :class="practice.ok ? 'ok' : 'bad'">{{ practice.feedback }}</p>
              <div class="row">
                <button class="btn btn-ghost btn-sm" :disabled="practice.hints >= 3" @click="hintPractice">Pista ({{ 3 - practice.hints }})</button>
                <button class="btn btn-ghost btn-sm" @click="stopPractice">Salir</button>
              </div>
              <p class="muted">Aciertos: {{ practice.hits }} · Pistas usadas: {{ practice.hints }}</p>
            </div>
          </div>

          <!-- Libro seleccionado -->
          <div v-if="selected" class="book-card">
            <div class="book-head">
              <BookCover :book="selected" />
              <div>
                <h3>{{ selected.title }}</h3>
                <p class="muted">{{ selected.author }}</p>
                <p class="muted">ISBN {{ selected.isbn }}</p>
                <code class="book-code" title="Estantería · Nivel · Posición">{{ bookCode(selected) }}</code>
              </div>
            </div>
            <div class="badges">
              <span class="badge" :class="statusBadge(selected.status)">{{ selected.status }}</span>
              <span class="badge badge-gray">{{ selected.genre }}</span>
              <span v-if="selected.estimated" class="badge badge-warning" title="Ubicación calculada por género; aún no se registró la real">Ubicación estimada</span>
            </div>

            <div class="directions">
              <font-awesome-icon icon="route" />
              <div>
                <p>{{ directions }}</p>
                <p v-if="route" class="muted">Recorrido desde la entrada: ~{{ route.meters }} m ({{ route.seconds }} s caminando)<template v-if="route.stairs">, subiendo por la escalera</template>.</p>
              </div>
            </div>

            <div class="row">
              <button class="btn btn-primary btn-sm" @click="tour"><font-awesome-icon icon="person-walking" /> Recorrido guiado</button>
              <a class="btn btn-ghost btn-sm" :href="`/ar/libro.html?isbn=${selected.isbn}`">Ver en AR</a>
            </div>

            <!-- Edición de ubicación (bibliotecario/admin) -->
            <details v-if="auth.can('books.manage')" class="edit-loc">
              <summary>Registrar ubicación real</summary>
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Estantería</label>
                  <select v-model="loc.shelf_code" class="form-control">
                    <option v-for="s in layout?.shelves || []" :key="s.code" :value="s.code">{{ s.code }} · {{ s.zone }}</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Nivel</label>
                  <input v-model.number="loc.shelf_level" type="number" min="1" :max="layout?.shelf.levels" class="form-control" />
                </div>
                <div class="form-group">
                  <label class="form-label">Posición</label>
                  <input v-model.number="loc.shelf_position" type="number" min="1" :max="layout?.shelf.per_level" class="form-control" />
                </div>
              </div>
              <button class="btn btn-gold btn-sm" :disabled="saving" @click="saveLocation">{{ saving ? 'Guardando…' : 'Guardar ubicación' }}</button>
            </details>
          </div>
          <div v-else-if="!practice" class="empty-state">
            <p class="muted">Busca un libro o haz clic sobre uno en la escena para ver dónde está y cómo llegar.</p>
          </div>

          <!-- Leyenda -->
          <div class="legend">
            <span class="legend-title">Leyenda</span>
            <span><i class="sw" style="background:#2563eb"></i> Ruta sugerida</span>
            <span><i class="sw" style="background:#facc15"></i> Libro buscado</span>
            <span><i class="sw" style="background:#8a8f98"></i> Prestado</span>
            <span><i class="sw" style="background:#f59e0b"></i> En mantenimiento</span>
            <span><i class="sw" style="background:#166534"></i> Entrada</span>
            <span><i class="sw" style="background:#60a5fa;border-radius:50%"></i> Punto que recorre la ruta</span>
            <span class="muted">Color del lomo = género. Etiqueta blanca del lomo = nivel-posición (ej. 3-05).</span>
          </div>
        </div>
      </aside>

      <!-- Escena -->
      <div class="map-stage card">
        <div ref="stage" class="stage"></div>
        <div v-if="loading" class="overlay"><div class="spinner spinner-lg"></div></div>
        <div v-else-if="error" class="overlay"><p>{{ error }}</p></div>
        <div v-else-if="mode === 'walk' && !walking && !touring" class="overlay clickable" @click="scene?.lockPointer()">
          <div class="walk-help">
            <font-awesome-icon icon="person-walking" size="2x" />
            <p><strong>Haz clic para caminar</strong></p>
            <p>W A S D / flechas para moverte · Mouse para mirar · Shift para ir más rápido<br />Clic sobre un libro para seleccionarlo · Esc para salir</p>
          </div>
        </div>
        <div v-if="mode === 'walk' && walking" class="crosshair">+</div>
        <div class="hint muted">
          <template v-if="mode === 'orbit'">Arrastra para girar · Rueda para acercar · Clic derecho para desplazar</template>
          <template v-else-if="mode === 'top'">Vista de plano · Rueda para acercar · Arrastra para desplazar</template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, reactive, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useAuthStore } from '@/store/auth'
import { libraryMapService } from '@/services/libraryMapService'
import { LibraryScene } from '@/vr/LibraryScene'
import { directionsText } from '@/vr/geometry'
import { bookCode } from '@/vr/LibraryScene'
import BookCover from '@/components/library/BookCover.vue'

const auth = useAuthStore()
const toast = useToast()
const routeQ = useRoute()

const stage = ref(null)
let scene = null
const sceneRef = ref(null)
const layout = ref(null)
const books = ref([])
const loading = ref(true)
const error = ref('')
const mode = ref('orbit')
const visibleFloor = ref('all')
const floors = computed(() => layout.value?.floors || [])
const walking = ref(false)
const touring = ref(false)
const query = ref('')
const selected = ref(null)
const route = ref(null)
const saving = ref(false)
const loc = reactive({ shelf_code: '', shelf_level: 1, shelf_position: 1 })
const practice = ref(null)
const now = ref(Date.now())
let timer = null

const modes = [
  { id: 'orbit', label: 'Vista 3D', icon: 'cube' },
  { id: 'top',   label: 'Plano',    icon: 'map-location-dot' },
  { id: 'walk',  label: 'Caminar',  icon: 'person-walking' },
]

const normalize = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const results = computed(() => {
  const q = normalize(query.value.trim())
  if (q.length < 2) return []
  return books.value
    .filter((b) => normalize(b.title).includes(q) || normalize(b.author).includes(q) || (b.isbn || '').includes(q))
    .slice(0, 8)
})

const directions = computed(() => (selected.value && layout.value ? directionsText(layout.value, selected.value) : ''))
const elapsed = computed(() => (practice.value ? Math.floor((now.value - practice.value.startedAt) / 1000) : 0))

const statusBadge = (s) => ({ Disponible: 'badge-success', Prestado: 'badge-gray', Mantenimiento: 'badge-warning' }[s] || 'badge-info')

function setFloor(f) {
  scene?.setVisibleFloor(f)
  scene?.setMode(mode.value, true)
}

function setMode(m) {
  mode.value = m
  scene?.setMode(m)
}

function select(book, { focus = true } = {}) {
  query.value = ''
  if (practice.value) return checkPractice(book)
  selected.value = book
  Object.assign(loc, { shelf_code: book.shelf_code, shelf_level: book.shelf_level, shelf_position: book.shelf_position })
  if (!focus) return
  const r = scene?.highlightBook(book)
  route.value = r ? { meters: Math.round(r.length), seconds: Math.round(r.length / 1.2), stairs: !!r.stairs } : null
}

function pickFirst() {
  if (results.value.length) select(results.value[0])
}

function tour() {
  if (!selected.value) return
  mode.value = 'walk'
  scene.highlightBook(selected.value)
  scene.startTour()
  touring.value = true
}

async function saveLocation() {
  saving.value = true
  try {
    await libraryMapService.updateLocation(selected.value.id, { ...loc })
    toast.success('Ubicación registrada')
    const id = selected.value.id
    await loadMap()
    const b = books.value.find((x) => x.id === id)
    if (b) select(b)
  } catch (e) {
    const errs = e.response?.data?.errors
    toast.error(errs ? Object.values(errs).flat().join(' ') : 'No se pudo guardar la ubicación')
  } finally {
    saving.value = false
  }
}

// ── Modo práctica ──────────────────────────────────────────────────────
function nextTarget() {
  const pool = books.value.filter((b) => b.id !== practice.value?.target?.id)
  return pool[Math.floor(Math.random() * pool.length)]
}

function startPractice() {
  selected.value = null
  scene.clearHighlight()
  practice.value = { round: 1, rounds: 5, hits: 0, hints: 0, target: null, startedAt: Date.now(), feedback: '', ok: false }
  practice.value.target = nextTarget()
  timer = setInterval(() => (now.value = Date.now()), 500)
  toast.info('Recorre la biblioteca (te recomendamos "Caminar") y haz clic en el libro indicado.')
}

function checkPractice(book) {
  const p = practice.value
  if (book.id === p.target.id) {
    p.hits++
    p.ok = true
    p.feedback = `¡Correcto! ${book.shelf_code}, nivel ${book.shelf_level}.`
    if (p.round >= p.rounds) {
      const secs = Math.floor((Date.now() - p.startedAt) / 1000)
      toast.success(`Práctica terminada: ${p.hits}/${p.rounds} aciertos en ${secs} s con ${p.hints} pista(s).`)
      return stopPractice()
    }
    p.round++
    p.target = nextTarget()
    scene.clearHighlight()
  } else {
    p.ok = false
    const target = p.target.shelf_code
    p.feedback = book.shelf_code === target
      ? `Ese es "${book.title}". Estás en la estantería correcta, revisa nivel ${p.target.shelf_level}.`
      : `Ese es "${book.title}" (${book.shelf_code}). No es el libro buscado.`
  }
}

function hintPractice() {
  const p = practice.value
  p.hints = Math.min(3, p.hints + 1)
  const t = p.target
  const shelf = layout.value.shelves.find((x) => x.code === t.shelf_code)
  p.ok = true
  // Cada pista es más precisa y siempre dibuja la ruta azul hasta el destino
  if (p.hints === 1) {
    scene.highlight({ book: t, precision: 'shelf' })
    p.feedback = `Pista 1: estantería ${t.shelf_code} (zona ${shelf?.zone}). Sigue la ruta azul.`
  } else if (p.hints === 2) {
    scene.highlight({ book: t, precision: 'level' })
    p.feedback = `Pista 2: estantería ${t.shelf_code}, nivel ${t.shelf_level} (resaltado en amarillo).`
  } else {
    scene.highlight({ book: t, precision: 'book' })
    p.feedback = `Pista 3: es el libro marcado, código ${bookCode(t)}.`
  }
}

function stopPractice() {
  practice.value = null
  clearInterval(timer)
  scene?.clearHighlight()
}

// ── Carga ──────────────────────────────────────────────────────────────
async function loadMap() {
  const { data } = await libraryMapService.getMap()
  layout.value = data.layout
  books.value = data.books
  scene.load(data)
}

onMounted(async () => {
  scene = new LibraryScene(stage.value, {
    onSelectBook: (b) => select(b),
    onModeChange: (m) => { walking.value = m === 'walk' && scene?.walk.isLocked },
    onFloorChange: (f) => { visibleFloor.value = f },
  })
  scene.onTourEnd = () => { touring.value = false }
  sceneRef.value = scene
  try {
    await loadMap()
    // Enlace directo: /library-map?isbn=... o ?book=ID (p. ej. desde el chatbot)
    const { isbn, book } = routeQ.query
    const target = books.value.find((b) => (isbn && b.isbn === isbn) || (book && String(b.id) === String(book)))
    if (target) select(target)
  } catch (e) {
    error.value = 'No se pudo cargar el mapa de la biblioteca.'
  } finally {
    loading.value = false
  }
})

watch(mode, (m) => { if (m !== 'walk') walking.value = false })

onBeforeUnmount(() => {
  clearInterval(timer)
  scene?.dispose()
  scene = null
})

defineExpose({ scene: sceneRef })
</script>

<style scoped>
.map-page { display: flex; flex-direction: column; height: calc(100vh - 110px); }
.header-actions { display: flex; gap: .5rem; }
.mode-switch { display: flex; gap: .35rem; flex-wrap: wrap; }
.header-actions { flex-wrap: wrap; justify-content: flex-end; }
.map-layout { flex: 1; display: grid; grid-template-columns: 340px 1fr; gap: 1rem; min-height: 0; }
.map-panel { overflow-y: auto; }
.map-panel .card-body { display: flex; flex-direction: column; gap: 1rem; }
.search-box { position: relative; }
.results { position: absolute; z-index: 5; left: 0; right: 0; top: 100%; margin: 4px 0 0; padding: 4px; list-style: none; background: #fff; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.15); }
.results li { padding: 8px 10px; border-radius: 6px; cursor: pointer; display: flex; flex-direction: column; }
.results li:hover { background: #f1f5f9; }
.results small { opacity: .7; }
.book-card h3 { margin: 0 0 .25rem; }
.book-head { display: flex; gap: .75rem; align-items: flex-start; }
.book-head p { margin: 0; }
.book-code { display: inline-block; margin-top: .35rem; padding: 2px 8px; background: #111827; color: #fff; border-radius: 6px; font-size: .8rem; }
.target { display: flex; gap: .6rem; align-items: center; }
.badges { display: flex; flex-wrap: wrap; gap: .35rem; margin: .5rem 0; }
.directions { display: flex; gap: .6rem; background: #eff6ff; color: #1e3a8a; border-radius: 8px; padding: .75rem; margin: .5rem 0; }
.directions p { margin: 0 0 .25rem; }
.row { display: flex; gap: .5rem; flex-wrap: wrap; }
.w-full { width: 100%; }
.muted { opacity: .7; font-size: .85rem; }
.edit-loc { margin-top: .75rem; }
.edit-loc summary { cursor: pointer; font-weight: 600; margin-bottom: .5rem; }
.edit-loc .form-row { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: .5rem; }
.practice-box { background: #fefce8; border: 1px solid #fde68a; border-radius: 8px; padding: .75rem; }
.practice-head { display: flex; justify-content: space-between; font-weight: 600; }
.feedback.ok { color: #166534; }
.feedback.bad { color: #b91c1c; }
.legend { display: flex; flex-direction: column; gap: .3rem; font-size: .85rem; border-top: 1px solid #e5e7eb; padding-top: .75rem; }
.legend-title { font-weight: 600; }
.sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 6px; vertical-align: middle; }
.map-stage { position: relative; overflow: hidden; min-height: 420px; }
.stage { position: absolute; inset: 0; }
.overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(15,23,42,.35); color: #fff; text-align: center; }
.overlay.clickable { cursor: pointer; }
.walk-help { background: rgba(15,23,42,.8); padding: 1.25rem 1.5rem; border-radius: 12px; max-width: 420px; }
.crosshair { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); color: #fff; font-size: 22px; text-shadow: 0 0 4px #000; pointer-events: none; }
.hint { position: absolute; left: 12px; bottom: 10px; background: rgba(255,255,255,.85); padding: 4px 10px; border-radius: 6px; pointer-events: none; }
.stage :deep(.vr-button) { position: absolute !important; }
@media (max-width: 900px) {
  .map-page { height: auto; }
  .map-layout { grid-template-columns: 1fr; }
  .map-stage { height: 65vh; }
}
</style>
