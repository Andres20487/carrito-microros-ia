<template>
  <section class="card camara">
    <div class="head">
      <h2 class="card-title">Visión</h2>
      <span class="estado" :class="{ activa: vision.disponible && vision.clave }">{{ textoEstado }}</span>
    </div>
    <p class="nota">
      {{ usaCarrito ? 'Usa la cámara del carrito (el video en vivo está en la tarjeta principal).' : 'Apunta la cámara hacia donde mira el carrito.' }}
      La IA describe lo que ve y decide el siguiente movimiento.
    </p>

    <!-- Con la cámara del carrito, el video en vivo está en la tarjeta principal: un segundo stream
         no cargaría, porque el ESP32-CAM atiende a un solo cliente -->
    <div v-if="!usaCarrito" class="visor">
      <video v-show="encendida" ref="video" autoplay playsinline muted></video>
      <div v-if="!encendida" class="apagada">
        <button v-if="soportaCamara" class="btn btn-primary" @click="encender()">Encender cámara</button>
        <small v-else>Este navegador no permite usar la cámara aquí (solo funciona en localhost o https). Toma una foto:</small>
      </div>
    </div>
    <p v-if="error" class="fallo">{{ error }}</p>

    <select v-if="encendida && camaras.length > 1" v-model="camaraId" @change="encender(camaraId)">
      <option v-for="c in camaras" :key="c.deviceId" :value="c.deviceId">{{ c.label || 'Cámara' }}</option>
    </select>

    <input v-model="objetivo" placeholder="Objetivo (opcional): ej. busca la botella" maxlength="300" :disabled="ocupado" />
    <label class="mover">
      <input v-model="mover" type="checkbox" />
      Mover el carrito según la decisión
    </label>

    <button v-if="usaCarrito || encendida" class="btn btn-primary" :disabled="ocupado" @click="mirar">
      {{ ocupado && !buscando ? 'Pensando…' : 'Mirar y decidir' }}
    </button>
    <template v-if="usaCarrito || encendida">
      <button v-if="!buscando" class="btn btn-ghost" :disabled="ocupado || !objetivo.trim()" @click="$emit('buscar', { objetivo: objetivo.trim() })">
        Ir hasta el objetivo
      </button>
      <button v-else class="btn btn-danger" @click="$emit('detener')">Detener</button>
      <small class="ayuda">
        {{ buscando ? 'Mirando y avanzando hasta que la IA diga que llegó…' : '"Ir hasta el objetivo" repite mirar → decidir → moverse hasta llegar (máximo 10 veces).' }}
      </small>
    </template>
    <label v-if="!usaCarrito" class="foto" :class="{ deshabilitada: ocupado }">
      {{ encendida ? 'o usa una foto' : 'Tomar o subir foto' }}
      <!-- En el celular, capture abre la cámara aunque la página no esté en https -->
      <input type="file" accept="image/*" capture="environment" :disabled="ocupado" @change="usarFoto" />
    </label>
    <button v-if="streamCarrito" class="enlace" :disabled="ocupado" @click="preferirCarrito = !preferirCarrito">
      {{ usaCarrito ? 'Usar la cámara del celular o del PC' : 'Usar la cámara del carrito' }}
    </button>
  </section>
</template>

<script>
import { estadoVision, fotoDelCarrito } from '@/services/carrito'
import { fotoDeArchivo, fotoDeVideo } from '@/services/imagen'
import { mensajeDeError } from '@/services/api'

export default {
  name: 'CamaraCarrito',
  props: {
    ocupado: { type: Boolean, default: false },
    buscando: { type: Boolean, default: false },
    // Video en vivo del carrito con cámara (kit ESP32-CAM); null si no está conectado
    streamCarrito: { type: String, default: null }
  },
  emits: ['capturar', 'buscar', 'detener'],
  data() {
    return {
      soportaCamara: Boolean(navigator.mediaDevices?.getUserMedia),
      encendida: false,
      camaras: [],
      camaraId: '',
      objetivo: '',
      mover: true,
      error: '',
      preferirCarrito: true,
      vision: { disponible: false, clave: false, modelos: [] }
    }
  },
  computed: {
    usaCarrito() {
      return Boolean(this.streamCarrito) && this.preferirCarrito
    },
    textoEstado() {
      if (!this.vision.disponible) return 'VML apagado'
      return this.vision.clave ? 'VML listo' : 'VML sin clave'
    }
  },
  created() {
    this.revisarVision()
    this.temporizador = setInterval(this.revisarVision, 10000)
  },
  beforeUnmount() {
    clearInterval(this.temporizador)
    this.apagar()
  },
  methods: {
    async revisarVision() {
      try {
        this.vision = await estadoVision()
      } catch {
        this.vision = { disponible: false, clave: false, modelos: [] }
      }
    },
    async encender(deviceId) {
      this.apagar()
      this.error = ''
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' }
        })
        this.$refs.video.srcObject = this.stream
        this.encendida = true
        // Los nombres de las cámaras solo están disponibles después de dar permiso
        this.camaras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
        this.camaraId = this.stream.getVideoTracks()[0]?.getSettings().deviceId || ''
      } catch (err) {
        this.error =
          err.name === 'NotAllowedError'
            ? 'No diste permiso para usar la cámara. Actívalo en el candado de la barra de direcciones.'
            : 'No se encontró una cámara disponible.'
      }
    },
    apagar() {
      this.stream?.getTracks().forEach((t) => t.stop())
      this.stream = null
      this.encendida = false
    },
    // Foto de la cámara en vivo (la del carrito o la del celular/PC); null si no se pudo.
    // La vista también la usa para "Ir hasta el objetivo".
    async tomarFoto() {
      if (!this.usaCarrito) return fotoDeVideo(this.$refs.video)
      try {
        return await fotoDelCarrito()
      } catch (err) {
        this.error = mensajeDeError(err)
        return null
      }
    },
    async mirar() {
      const foto = await this.tomarFoto()
      if (foto) this.enviar(foto)
    },
    async usarFoto(evento) {
      const archivo = evento.target.files[0]
      evento.target.value = ''
      if (!archivo) return
      try {
        this.enviar(await fotoDeArchivo(archivo))
      } catch (err) {
        this.error = err.message
      }
    },
    enviar(imagen) {
      this.error = ''
      this.$emit('capturar', { imagen, objetivo: this.objetivo.trim(), mover: this.mover })
    }
  }
}
</script>

<style scoped>
.camara {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.estado {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--bg);
  color: var(--muted);
  border: 1px solid var(--border);
}
.estado.activa {
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
  border-color: transparent;
}
.nota {
  color: var(--muted);
  font-size: 13px;
  margin: 0;
}
.visor {
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg);
  border: 1px solid var(--border);
}
.visor video,
.visor img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.apagada {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  text-align: center;
  color: var(--muted);
}
select,
.camara > input {
  padding: 9px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 14px;
}
.mover {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.ayuda {
  color: var(--muted);
  font-size: 12px;
}
.enlace {
  border: none;
  background: none;
  color: var(--primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.foto {
  font-size: 13px;
  color: var(--primary);
  text-align: center;
  cursor: pointer;
}
.foto input {
  display: none;
}
.foto.deshabilitada {
  opacity: 0.5;
  pointer-events: none;
}
.fallo {
  color: var(--danger);
  font-size: 13px;
  margin: 0;
}
</style>
