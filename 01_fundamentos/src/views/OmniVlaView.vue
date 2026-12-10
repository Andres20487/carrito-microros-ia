<template>
  <main class="page omnivla">
    <section class="card">
      <div class="head">
        <div>
          <h2 class="card-title">Meta</h2>
          <p class="card-subtitle">OmniVLA-edge mira la foto, calcula una trayectoria hacia la meta y el carrito la sigue un tramo.</p>
        </div>
        <div class="estados">
          <span class="estado" :class="{ activa: servicio.listo }">{{ textoServicio }}</span>
          <span class="estado" :class="{ activa: conexion.conectado }">{{ conexion.conectado ? 'Carrito conectado' : 'Carrito desconectado' }}</span>
        </div>
      </div>

      <div class="modos">
        <button v-for="m in MODOS" :key="m.id" class="modo" :class="{ activo: modo === m.id }" :disabled="ocupado" @click="modo = m.id">
          {{ m.nombre }}
        </button>
      </div>

      <input
        v-if="usaTexto"
        v-model="instruccion"
        class="campo"
        placeholder="¿A dónde va? Ej: la puerta, la silla roja, el bote de basura"
        maxlength="200"
        :disabled="ocupado"
      />
      <div v-if="usaPosicion" class="posicion">
        <label>Adelante (m) <input v-model.number="adelante" type="number" step="0.5" min="-10" max="10" :disabled="ocupado" /></label>
        <label>Izquierda (m) <input v-model.number="izquierda" type="number" step="0.5" min="-10" max="10" :disabled="ocupado" /></label>
      </div>
      <div v-if="modo === 'imagen'" class="destino">
        <img v-if="imagenObjetivo" :src="imagenObjetivo" alt="Foto del destino" />
        <label class="btn btn-ghost" :class="{ deshabilitada: ocupado }">
          {{ imagenObjetivo ? 'Cambiar foto del destino' : 'Tomar foto del destino' }}
          <input type="file" accept="image/*" capture="environment" @change="elegirDestino" />
        </label>
        <small>Párate donde quieres que llegue el carrito y toma la foto mirando hacia adelante.</small>
      </div>

      <label class="mover">
        <input v-model="mover" type="checkbox" />
        Mover el carrito (desmárcalo para ver solo la trayectoria)
      </label>

      <div v-if="ultimo" class="resultado">
        <svg :viewBox="`0 0 ${ANCHO} ${ALTO}`" class="grafica" role="img" aria-label="Trayectoria calculada">
          <line :x1="ANCHO / 2" y1="0" :x2="ANCHO / 2" :y2="ALTO" class="eje" />
          <polyline :points="trazo.linea" class="trayectoria" />
          <circle v-for="(p, i) in trazo.puntos" :key="i" :cx="p.x" :cy="p.y" :r="i === ultimo.objetivo ? 6 : 3.5" :class="{ objetivo: i === ultimo.objetivo }" />
          <polygon :points="`${ANCHO / 2 - 9},${ALTO - 6} ${ANCHO / 2 + 9},${ALTO - 6} ${ANCHO / 2},${ALTO - 24}`" class="carro" />
          <text x="8" y="16" class="escala">{{ trazo.metros }} m hasta arriba</text>
        </svg>
        <div class="detalle">
          <p><strong>Punto elegido:</strong> {{ puntoElegido }}</p>
          <ol v-if="ultimo.pasos.length" class="pasos">
            <li v-for="(p, i) in ultimo.pasos" :key="i" :class="claseResultado(ultimo.resultados[i])">
              {{ NOMBRES[p.accion] }} · {{ (p.ms / 1000).toFixed(2) }} s
              <em>{{ textoResultado(ultimo.resultados[i]) }}</em>
            </li>
          </ol>
          <p v-else class="nota">El punto está muy cerca: no hace falta moverse.</p>
          <small>
            {{ ultimo.segundos }} s de inferencia · {{ ultimo.historial }} foto(s) en el historial
            <template v-if="ultimo.instruccionIngles"> · el modelo recibió "{{ ultimo.instruccionIngles }}"</template>
          </small>
        </div>
      </div>
      <p v-if="error" class="fallo">{{ error }}</p>

      <div v-if="historial.length" class="historial">
        <h3>Pasos anteriores</h3>
        <div v-for="h in historial" :key="h.id" class="fila">
          <img :src="h.foto" alt="" />
          <span>{{ h.resumen }}</span>
        </div>
      </div>
    </section>

    <section class="card camara">
      <h2 class="card-title">Cámara del carrito</h2>
      <p class="nota">
        {{ usaCarrito ? 'Imagen en vivo de la cámara del carrito. Cada paso toma una foto.' : 'Pon el celular sobre el carrito, mirando hacia adelante. Cada foto es un paso.' }}
      </p>

      <div class="visor">
        <VideoCarrito v-if="usaCarrito" :src="conexion.stream" />
        <video v-show="!usaCarrito && encendida" ref="video" autoplay playsinline muted></video>
        <div v-if="!usaCarrito && !encendida" class="apagada">
          <button v-if="soportaCamara" class="btn btn-ghost" @click="encender">Encender cámara en vivo</button>
          <small v-else>La cámara en vivo necesita https o localhost (ver COMO_CORRER.md). Usa "Tomar foto y dar un paso".</small>
        </div>
      </div>

      <label v-if="!usaCarrito" class="btn btn-primary" :class="{ deshabilitada: ocupado }">
        {{ ocupado && !auto ? 'Calculando…' : 'Tomar foto y dar un paso' }}
        <input type="file" accept="image/*" capture="environment" @change="pasoConArchivo" />
      </label>
      <template v-if="usaCarrito || encendida">
        <button :class="usaCarrito ? 'btn btn-primary' : 'btn btn-ghost'" :disabled="ocupado" @click="pasoEnVivo">
          {{ ocupado && !auto ? 'Calculando…' : 'Dar un paso con la cámara en vivo' }}
        </button>
        <div class="auto">
          <label>Ciclos <input v-model.number="ciclos" type="number" min="1" max="30" :disabled="auto" /></label>
          <button v-if="!auto" class="btn btn-primary" :disabled="ocupado" @click="navegarSola">Navegar sola</button>
          <button v-else class="btn btn-danger" @click="detener">Detener</button>
        </div>
        <small v-if="auto" class="nota">Ciclo {{ cicloActual }} de {{ ciclos }}</small>
      </template>
      <button v-if="conexion.conectado && conexion.stream" class="enlace" :disabled="ocupado || auto" @click="preferirCarrito = !preferirCarrito">
        {{ usaCarrito ? 'Usar la cámara del celular o del PC' : 'Usar la cámara del carrito' }}
      </button>
      <button class="enlace" :disabled="ocupado" @click="reiniciar">Reiniciar historial de fotos</button>
    </section>
  </main>
</template>

<script>
import { estadoOmniVla, navegarOmniVla, reiniciarOmniVla } from '@/services/omnivla'
import { estadoCarrito, fotoDelCarrito, moverCarrito } from '@/services/carrito'
import { fotoDeArchivo, fotoDeVideo } from '@/services/imagen'
import { mensajeDeError } from '@/services/api'
import VideoCarrito from '@/components/VideoCarrito.vue'

const MODOS = [
  { id: 'lenguaje', nombre: 'Instrucción' },
  { id: 'imagen', nombre: 'Foto del destino' },
  { id: 'posicion', nombre: 'Posición' },
  { id: 'lenguaje_posicion', nombre: 'Instrucción + posición' }
]
const NOMBRES = { adelante: 'Avanzar', atras: 'Retroceder', izquierda: 'Girar a la izquierda', derecha: 'Girar a la derecha', detener: 'Detener' }
const RESULTADOS = {
  ok: '✔',
  obstaculo: 'obstáculo, se detuvo',
  interrumpido: 'interrumpido',
  error: 'orden rechazada',
  'sin-respuesta': 'sin respuesta del carrito',
  'no-disponible': 'carrito no conectado'
}
const ANCHO = 260
const ALTO = 220

let siguienteId = 0

export default {
  name: 'OmniVlaView',
  components: { VideoCarrito },
  data() {
    return {
      MODOS,
      NOMBRES,
      ANCHO,
      ALTO,
      modo: 'lenguaje',
      instruccion: '',
      adelante: 2,
      izquierda: 0,
      imagenObjetivo: null,
      mover: true,
      ocupado: false,
      error: '',
      ultimo: null,
      historial: [],
      // Una meta nueva empieza un recorrido nuevo: el historial de fotos anterior ya no sirve
      reiniciarSiguiente: true,
      servicio: { disponible: false, listo: false },
      conexion: { conectado: false },
      soportaCamara: Boolean(navigator.mediaDevices?.getUserMedia),
      encendida: false,
      preferirCarrito: true,
      auto: false,
      ciclos: 5,
      cicloActual: 0
    }
  },
  computed: {
    // La cámara del carrito (kit ESP32-CAM) se usa si está conectada, salvo que se elija la del celular
    usaCarrito() {
      return Boolean(this.conexion.conectado && this.conexion.stream) && this.preferirCarrito
    },
    usaTexto() {
      return this.modo === 'lenguaje' || this.modo === 'lenguaje_posicion'
    },
    usaPosicion() {
      return this.modo === 'posicion' || this.modo === 'lenguaje_posicion'
    },
    textoServicio() {
      if (!this.servicio.disponible) return 'OmniVLA apagado'
      if (this.servicio.error) return 'OmniVLA con error'
      return this.servicio.listo ? `OmniVLA listo (${this.servicio.dispositivo})` : 'OmniVLA cargando…'
    },
    // Puntos en la gráfica: el carrito abajo al centro, adelante hacia arriba, izquierda a la izquierda
    trazo() {
      const puntos = this.ultimo.puntos
      const alcance = Math.max(1, ...puntos.map((p) => Math.max(p.adelante, Math.abs(p.izquierda) * 1.5)))
      const escala = (ALTO - 40) / alcance
      const enSvg = puntos.map((p) => ({ x: ANCHO / 2 - p.izquierda * escala, y: ALTO - 15 - p.adelante * escala }))
      return {
        puntos: enSvg,
        linea: [{ x: ANCHO / 2, y: ALTO - 15 }, ...enSvg].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
        metros: alcance.toFixed(1)
      }
    },
    puntoElegido() {
      const p = this.ultimo.puntos[this.ultimo.objetivo]
      const lado = p.izquierda >= 0 ? 'a la izquierda' : 'a la derecha'
      return `${p.adelante.toFixed(2)} m adelante, ${Math.abs(p.izquierda).toFixed(2)} m ${lado}`
    }
  },
  watch: {
    modo() {
      this.reiniciarSiguiente = true
    },
    instruccion() {
      this.reiniciarSiguiente = true
    },
    imagenObjetivo() {
      this.reiniciarSiguiente = true
    }
  },
  created() {
    this.revisarEstado()
    this.temporizador = setInterval(this.revisarEstado, 5000)
  },
  beforeUnmount() {
    clearInterval(this.temporizador)
    this.auto = false
    this.stream?.getTracks().forEach((t) => t.stop())
  },
  methods: {
    async revisarEstado() {
      const [servicio, conexion] = await Promise.allSettled([estadoOmniVla(), estadoCarrito()])
      this.servicio = servicio.status === 'fulfilled' ? servicio.value : { disponible: false, listo: false }
      this.conexion = conexion.status === 'fulfilled' ? conexion.value : { conectado: false }
    },
    claseResultado(r) {
      if (!r) return 'pendiente'
      return r.resultado === 'ok' ? 'ok' : 'fallo'
    },
    textoResultado(r) {
      if (!r) return this.ultimo.movio ? 'no se ejecutó' : 'sin mover'
      return r.resultado === 'obstaculo' && r.detalle ? `obstáculo a ${r.detalle} cm, se detuvo` : RESULTADOS[r.resultado] || r.resultado
    },
    async elegirDestino(evento) {
      const archivo = evento.target.files[0]
      evento.target.value = ''
      if (!archivo) return
      try {
        this.imagenObjetivo = await fotoDeArchivo(archivo)
      } catch (err) {
        this.error = err.message
      }
    },
    async encender() {
      this.error = ''
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        this.$refs.video.srcObject = this.stream
        this.encendida = true
      } catch (err) {
        this.error = err.name === 'NotAllowedError' ? 'No diste permiso para usar la cámara.' : 'No se encontró una cámara disponible.'
      }
    },
    async pasoConArchivo(evento) {
      const archivo = evento.target.files[0]
      evento.target.value = ''
      if (!archivo || this.ocupado) return
      try {
        await this.paso(await fotoDeArchivo(archivo))
      } catch (err) {
        this.error = err.message
      }
    },
    // Foto de la cámara en vivo: la del carrito o la del celular/PC
    async fotoEnVivo() {
      if (!this.usaCarrito) return fotoDeVideo(this.$refs.video)
      try {
        return await fotoDelCarrito()
      } catch (err) {
        this.error = mensajeDeError(err)
        return null
      }
    },
    async pasoEnVivo() {
      const foto = await this.fotoEnVivo()
      if (foto) return this.paso(foto)
    },
    // Un ciclo: foto → OmniVLA → pasos del carrito. Devuelve true si el carrito puede seguir.
    async paso(foto) {
      this.ocupado = true
      this.error = ''
      try {
        const datos = await navegarOmniVla({
          imagen: foto,
          modo: this.modo,
          instruccion: this.instruccion,
          imagenObjetivo: this.imagenObjetivo,
          adelante: this.adelante,
          izquierda: this.izquierda,
          reiniciar: this.reiniciarSiguiente,
          mover: this.mover
        })
        this.reiniciarSiguiente = false
        this.ultimo = datos
        const acciones = datos.pasos.map((p, i) => `${NOMBRES[p.accion]} ${(p.ms / 1000).toFixed(1)} s ${this.textoResultadoDe(datos, i)}`)
        this.historial.unshift({ id: ++siguienteId, foto, resumen: acciones.join(' → ') || 'Sin movimiento' })
        this.historial.splice(10)
        return datos.resultados.every((r) => r.resultado === 'ok')
      } catch (err) {
        this.error = mensajeDeError(err)
        return false
      } finally {
        this.ocupado = false
      }
    },
    textoResultadoDe(datos, i) {
      const r = datos.resultados[i]
      return r ? (r.resultado === 'ok' ? '✔' : `(${RESULTADOS[r.resultado] || r.resultado})`) : ''
    },
    // Lazo cerrado: repite foto → trayectoria → movimiento hasta completar los ciclos o detenerse
    async navegarSola() {
      this.auto = true
      for (this.cicloActual = 1; this.auto && this.cicloActual <= this.ciclos; this.cicloActual++) {
        const foto = await this.fotoEnVivo()
        if (!foto || !(await this.paso(foto))) break
        // Pausa corta para que la cámara capture la escena ya quieta
        await new Promise((r) => setTimeout(r, 400))
      }
      this.auto = false
    },
    detener() {
      this.auto = false
      moverCarrito('detener').catch(() => {})
    },
    async reiniciar() {
      await reiniciarOmniVla().catch(() => {})
      this.reiniciarSiguiente = true
      this.historial = []
      this.ultimo = null
    }
  }
}
</script>

<style scoped>
.omnivla {
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: 24px;
  align-items: start;
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
}
.estados {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  height: fit-content;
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
.modos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.modo {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  padding: 7px 14px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.modo.activo {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}
.campo,
.posicion input,
.auto input {
  padding: 10px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
.campo {
  width: 100%;
  box-sizing: border-box;
}
.posicion {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 10px;
}
.posicion label,
.auto label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.posicion input {
  width: 90px;
}
.destino {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.destino img {
  width: 96px;
  height: 72px;
  object-fit: cover;
  border-radius: 8px;
}
.destino small {
  color: var(--muted);
  flex-basis: 100%;
}
.mover {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 4px;
  font-size: 14px;
}
.resultado {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 16px;
}
.grafica {
  width: 260px;
  max-width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.eje {
  stroke: var(--border);
  stroke-dasharray: 4 4;
}
.trayectoria {
  fill: none;
  stroke: var(--primary);
  stroke-width: 2.5;
}
.grafica circle {
  fill: var(--primary);
}
.grafica circle.objetivo {
  fill: var(--danger);
}
.carro {
  fill: var(--text);
}
.escala {
  fill: var(--muted);
  font-size: 11px;
}
.detalle {
  flex: 1;
  min-width: 200px;
  font-size: 14px;
}
.detalle p {
  margin: 0 0 6px;
}
.detalle small {
  color: var(--muted);
}
.pasos {
  margin: 6px 0;
  padding-left: 20px;
}
.pasos em {
  font-style: normal;
  font-size: 12px;
  margin-left: 6px;
  color: var(--success);
}
.pasos li.fallo em {
  color: var(--danger);
}
.pasos li.pendiente em {
  color: var(--muted);
}
.historial {
  margin-top: 18px;
}
.historial h3 {
  font-size: 14px;
  margin: 0 0 8px;
}
.fila {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  padding: 4px 0;
  border-top: 1px solid var(--border);
}
.fila img {
  width: 48px;
  height: 36px;
  object-fit: cover;
  border-radius: 6px;
}
.camara {
  display: flex;
  flex-direction: column;
  gap: 10px;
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
label.btn {
  text-align: center;
  cursor: pointer;
}
label.btn input {
  display: none;
}
.deshabilitada {
  opacity: 0.5;
  pointer-events: none;
}
.auto {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.auto input {
  width: 64px;
}
.nota {
  color: var(--muted);
  font-size: 13px;
  margin: 0;
}
.enlace {
  border: none;
  background: none;
  color: var(--primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.enlace:disabled {
  opacity: 0.5;
}
.fallo {
  color: var(--danger);
  margin: 10px 0 0;
}
@media (max-width: 900px) {
  .omnivla {
    grid-template-columns: 1fr;
  }
}
</style>
