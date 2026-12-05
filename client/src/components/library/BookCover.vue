<template>
  <div class="cover" :class="{ small }">
    <img v-if="src" :src="src" :alt="`Portada de ${book.title}`" @load="onLoad" @error="next" />
    <div v-else class="fallback">
      <span>{{ book.title }}</span>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({ book: { type: Object, required: true }, small: Boolean })
const candidates = ref([])
const src = ref(null)

function reset() {
  candidates.value = [
    props.book.cover_url,
    props.book.isbn && `https://covers.openlibrary.org/b/isbn/${props.book.isbn}-M.jpg?default=false`,
  ].filter(Boolean)
  src.value = candidates.value.shift() || null
}
function next() { src.value = candidates.value.shift() || null }
// Open Library responde 1x1 px cuando no hay portada
function onLoad(e) { if (e.target.naturalWidth < 10) next() }

watch(() => props.book?.id, reset, { immediate: true })
</script>

<style scoped>
.cover { width: 84px; height: 126px; flex-shrink: 0; border-radius: 6px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,.2); background: #2f5d8a; }
.cover.small { width: 52px; height: 78px; }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.fallback { height: 100%; display: flex; align-items: center; justify-content: center; padding: 6px; text-align: center; color: #fff; font: 600 11px Georgia, serif; }
.small .fallback { font-size: 8px; }
</style>
