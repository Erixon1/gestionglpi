<template>
  <div class="chatbot-view">
    <div class="chatbot-header">
      <div>
        <h2><font-awesome-icon icon="robot" /> Asistente IA ReadOut</h2>
        <p>Recepción bibliotecaria, asesor literario, transcriptor de voz y automatización (Email · Sheets · WhatsApp).</p>
      </div>
      <a :href="chatbotUrl" target="_blank" rel="noopener" class="btn btn-ghost">Abrir en pestaña nueva</a>
    </div>
    <iframe
      :src="chatbotUrl"
      class="chatbot-frame"
      title="Asistente IA ReadOut"
      allow="microphone; clipboard-write"
    ></iframe>
  </div>
</template>

<script setup>
// URL del servicio Streamlit (carpeta /chatbot). Configurable con VITE_CHATBOT_URL.
const chatbotUrl = import.meta.env.VITE_CHATBOT_URL || 'http://localhost:8501'
</script>

<style scoped>
.chatbot-view { display: flex; flex-direction: column; gap: 1rem; height: calc(100vh - 120px); }
.chatbot-header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.chatbot-header h2 { margin: 0; display: flex; gap: .5rem; align-items: center; }
.chatbot-header p { margin: .25rem 0 0; opacity: .75; font-size: .9rem; }
.chatbot-frame { flex: 1; width: 100%; border: 0; border-radius: 12px; background: #090B10; min-height: 600px; }
</style>
