<template>
  <div class="video">
    <img :key="intento" :src="url" alt="Cámara del carrito en vivo" @error="alFallar" />
    <span class="etiqueta">● En vivo</span>
    <button class="reconectar" type="button" title="Si el video se congela" @click="reconectar">↻ Reconectar video</button>
  </div>
</template>

<script>
// Video MJPEG de la cámara del carrito. Si la conexión se corta, se vuelve a abrir sola a los 2 s;
// si se congela sin dar error (el navegador deja el último cuadro), queda el botón para reconectar.
export default {
  name: 'VideoCarrito',
  props: {
    src: { type: String, required: true }
  },
  data: () => ({ intento: 0 }),
  computed: {
    // El parámetro nuevo obliga al navegador a abrir otra conexión en vez de reutilizar la cortada
    url() {
      return this.intento ? `${this.src}${this.src.includes('?') ? '&' : '?'}r=${this.intento}` : this.src
    }
  },
  beforeUnmount() {
    clearTimeout(this.temporizador)
  },
  methods: {
    alFallar() {
      clearTimeout(this.temporizador)
      this.temporizador = setTimeout(this.reconectar, 2000)
    },
    reconectar() {
      this.intento++
    }
  }
}
</script>

<style scoped>
.video {
  position: relative;
  width: 100%;
  height: 100%;
  background: #000;
}
img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.etiqueta {
  position: absolute;
  top: 10px;
  left: 10px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.reconectar {
  position: absolute;
  bottom: 10px;
  right: 10px;
  border: none;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.reconectar:hover {
  background: rgba(0, 0, 0, 0.8);
}
</style>
