<template>
  <main class="page carrito">
    <section class="card">
      <div class="head">
        <div>
          <h2 class="card-title">Dale una orden</h2>
          <p class="card-subtitle">Escribe lo que debe hacer; la IA lo convierte en movimientos.</p>
        </div>
        <span class="conexion" :class="{ activa: conexion.conectado }">
          {{ conexion.conectado ? 'Carrito conectado' : conexion.puente ? 'Carrito desconectado' : 'Agente apagado' }}
        </span>
      </div>

      <!-- El servidor de video del ESP32-CAM atiende a un solo cliente: el video se muestra solo aquí -->
      <div v-if="conexion.conectado && conexion.stream" class="en-vivo">
        <VideoCarrito :src="conexion.stream" />
      </div>

      <form class="entrada" @submit.prevent="ordenar(texto)">
        <input
          v-model="texto"
          placeholder="Ej: avanza 2 segundos y luego gira a la derecha"
          :disabled="ocupado"
          maxlength="500"
        />
        <button type="submit" class="btn btn-primary" :disabled="ocupado || !texto.trim()">
          {{ ocupado ? 'Moviendo…' : 'Enviar' }}
        </button>
      </form>

      <div class="sugerencias">
        <button v-for="s in sugerencias" :key="s" class="sugerencia" :disabled="ocupado" @click="ordenar(s)">
          {{ s }}
        </button>
      </div>

      <div v-if="historial.length" ref="mensajes" class="mensajes">
        <div v-for="m in historial" :key="m.id" class="orden">
          <div class="orden-texto">
            <strong>{{ m.mensaje }}</strong>
            <small v-if="m.interpretacion">{{ origen(m) }}</small>
          </div>
          <div v-if="m.foto" class="vista">
            <img :src="m.foto" alt="Foto analizada" />
            <div>
              <p v-if="m.descripcion">👁️ {{ m.descripcion }}</p>
              <small v-if="m.razon">{{ m.razon }}</small>
            </div>
          </div>
          <p v-if="m.error" class="fallo">{{ m.error }}</p>
          <p v-else-if="m.llegue" class="llegue">🎯 Llegó al objetivo.</p>
          <p v-else-if="m.pasos && !m.pasos.length" class="sin-mover">Decidió no moverse.</p>
          <ol v-else class="pasos">
            <li v-for="(p, i) in m.pasos" :key="i" :class="claseResultado(m.resultados[i])">
              <span class="icono">{{ ICONOS[p.accion] }}</span>
              {{ NOMBRES[p.accion] }}<template v-if="p.ms"> · {{ (p.ms / 1000).toFixed(1) }} s</template>
              <em>{{ textoResultado(m.resultados[i]) }}</em>
            </li>
          </ol>
        </div>
      </div>
    </section>

    <aside class="lateral">
    <section class="card control">
      <h2 class="card-title">Control manual</h2>
      <div class="cruceta">
        <button class="dir arriba" :disabled="ocupado" title="Adelante" @click="mover('adelante')">▲</button>
        <button class="dir izquierda" :disabled="ocupado" title="Izquierda" @click="mover('izquierda')">◀</button>
        <button class="dir detener" title="Detener" @click="mover('detener')">■</button>
        <button class="dir derecha" :disabled="ocupado" title="Derecha" @click="mover('derecha')">▶</button>
        <button class="dir abajo" :disabled="ocupado" title="Atrás" @click="mover('atras')">▼</button>
      </div>
      <p class="nota">
        Cada botón mueve el carrito un momento y se detiene solo.
        {{ conexion.camara ? 'Este carrito no tiene sensor de obstáculos: vigílalo mientras se mueve.' : 'Al avanzar frena si hay un obstáculo a menos de 20 cm.' }}
      </p>
    </section>

    <CamaraCarrito
      ref="camara"
      :ocupado="ocupado"
      :buscando="buscando"
      :stream-carrito="conexion.conectado ? conexion.stream : null"
      @capturar="ver"
      @buscar="buscar"
      @detener="detenerBusqueda"
    />
    </aside>
  </main>
</template>

<script>
import { estadoCarrito, ordenarCarrito, moverCarrito, verConCarrito } from '@/services/carrito'
import { mensajeDeError } from '@/services/api'
import CamaraCarrito from '@/components/CamaraCarrito.vue'
import VideoCarrito from '@/components/VideoCarrito.vue'

const NOMBRES = { adelante: 'Avanzar', atras: 'Retroceder', izquierda: 'Girar a la izquierda', derecha: 'Girar a la derecha', detener: 'Detener' }
const ICONOS = { adelante: '⬆️', atras: '⬇️', izquierda: '↩️', derecha: '↪️', detener: '⏹️' }
const RESULTADOS = {
  ok: '✔',
  obstaculo: 'obstáculo, se detuvo',
  interrumpido: 'interrumpido',
  error: 'orden rechazada',
  'sin-respuesta': 'sin respuesta del carrito',
  'no-disponible': 'carrito no conectado'
}

let siguienteId = 0
// Máximo de ciclos de "Ir hasta el objetivo", por si la IA nunca dice que llegó
const CICLOS_BUSQUEDA = 10

export default {
  name: 'CarritoView',
  components: { CamaraCarrito, VideoCarrito },
  data() {
    return {
      NOMBRES,
      ICONOS,
      texto: '',
      ocupado: false,
      buscando: false,
      historial: [],
      conexion: { puente: false, conectado: false },
      sugerencias: ['Avanza', 'Gira a la derecha', 'Gira a la izquierda', 'Avanza 2 segundos y luego da media vuelta']
    }
  },
  created() {
    this.revisarConexion()
    this.temporizador = setInterval(this.revisarConexion, 5000)
  },
  beforeUnmount() {
    clearInterval(this.temporizador)
  },
  methods: {
    async revisarConexion() {
      try {
        this.conexion = await estadoCarrito()
      } catch {
        this.conexion = { puente: false, conectado: false }
      }
    },
    origen(m) {
      if (m.interpretacion === 'ia') return `IA (${m.modeloIA})`
      if (m.interpretacion === 'vision') return `Visión (${m.modeloIA}${m.segundos ? `, ${m.segundos} s` : ''})`
      return m.interpretacion === 'manual' ? 'Control manual' : 'Intérprete local'
    },
    claseResultado(r) {
      if (!r) return 'pendiente'
      return r.resultado === 'ok' ? 'ok' : 'fallo'
    },
    textoResultado(r) {
      if (!r) return 'no se ejecutó'
      const texto = RESULTADOS[r.resultado] || r.resultado
      return r.resultado === 'obstaculo' && r.detalle ? `obstáculo a ${r.detalle} cm, se detuvo` : texto
    },
    ordenar(mensaje) {
      const contenido = (mensaje || '').trim()
      if (!contenido) return
      this.texto = ''
      return this.ejecutar(contenido, () => ordenarCarrito(contenido))
    },
    mover(accion) {
      // Detener siempre se envía, aunque haya un movimiento en curso
      return this.ejecutar(NOMBRES[accion], () => moverCarrito(accion), accion === 'detener')
    },
    ver({ imagen, objetivo, mover, etiqueta = '' }) {
      const mensaje = (objetivo ? `Mirar: ${objetivo}` : 'Mirar y decidir') + etiqueta
      const peticion = async () => ({ ...(await verConCarrito({ imagen, objetivo, mover })), interpretacion: 'vision' })
      return this.ejecutar(mensaje, peticion, false, { foto: imagen })
    },
    // Lazo cerrado con la visión: mirar → decidir → moverse, hasta que la IA diga que llegó
    async buscar({ objetivo }) {
      this.buscando = true
      for (let ciclo = 1; this.buscando && ciclo <= CICLOS_BUSQUEDA; ciclo++) {
        const imagen = await this.$refs.camara.tomarFoto()
        if (!imagen) break
        const r = await this.ver({ imagen, objetivo, mover: true, etiqueta: ` (${ciclo}/${CICLOS_BUSQUEDA})` })
        // Se detiene si llegó, si hubo un error, si decidió no moverse o si un paso no terminó bien
        if (!r || r.error || r.llegue || !r.pasos?.length || r.resultados.some((x) => x.resultado !== 'ok')) break
      }
      this.buscando = false
    },
    detenerBusqueda() {
      this.buscando = false
      moverCarrito('detener').catch(() => {})
    },
    // Devuelve la entrada agregada al historial (la usa buscar para decidir si sigue)
    async ejecutar(mensaje, peticion, urgente = false, extra = {}) {
      if (this.ocupado && !urgente) return null
      this.ocupado = true
      const entrada = { id: ++siguienteId, mensaje, ...extra }
      try {
        this.historial.push({ ...entrada, ...(await peticion()) })
      } catch (err) {
        this.historial.push({ ...entrada, error: mensajeDeError(err) })
      } finally {
        this.ocupado = false
        this.$nextTick(() => {
          const el = this.$refs.mensajes
          if (el) el.scrollTop = el.scrollHeight
        })
      }
      return this.historial[this.historial.length - 1]
    }
  }
}
</script>

<style scoped>
.carrito {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 24px;
  align-items: start;
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
}
.conexion {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--bg);
  color: var(--muted);
  border: 1px solid var(--border);
  height: fit-content;
}
.conexion.activa {
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
  border-color: transparent;
}
.en-vivo {
  position: relative;
  margin: 4px 0 16px;
  border-radius: 12px;
  overflow: hidden;
  background: #000;
  aspect-ratio: 4 / 3;
  max-height: 420px;
}
.entrada {
  display: flex;
  gap: 10px;
}
.entrada input {
  flex: 1;
  min-width: 0;
  padding: 11px 14px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
.entrada input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.sugerencias {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 4px;
}
.sugerencia {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  padding: 6px 12px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.sugerencia:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}
.mensajes {
  max-height: 380px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}
.orden {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 14px;
  background: var(--bg);
}
.orden-texto {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.orden-texto small {
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
}
.pasos {
  margin: 8px 0 0;
  padding-left: 20px;
  font-size: 14px;
}
.pasos li {
  margin: 2px 0;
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
.pasos li.pendiente {
  opacity: 0.5;
}
.pasos li.pendiente em {
  color: var(--muted);
}
.icono {
  margin-right: 4px;
}
.fallo {
  color: var(--danger);
  margin: 6px 0 0;
}
.lateral {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.vista {
  display: flex;
  gap: 12px;
  margin-top: 8px;
  font-size: 14px;
}
.vista img {
  width: 96px;
  height: 72px;
  object-fit: cover;
  border-radius: 8px;
  flex-shrink: 0;
}
.vista p {
  margin: 0 0 4px;
}
.vista small,
.sin-mover {
  color: var(--muted);
  font-size: 13px;
}
.sin-mover,
.llegue {
  margin: 6px 0 0;
}
.llegue {
  color: var(--success);
  font-weight: 600;
}
.cruceta {
  display: grid;
  grid-template-columns: repeat(3, 64px);
  grid-template-rows: repeat(3, 64px);
  gap: 8px;
  justify-content: center;
  margin: 16px 0;
}
.dir {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--bg);
  color: var(--text);
  font-size: 22px;
  cursor: pointer;
  transition: transform 0.1s, border-color 0.15s;
}
.dir:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}
.dir:active:not(:disabled) {
  transform: scale(0.95);
}
.dir:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.arriba { grid-column: 2; grid-row: 1; }
.izquierda { grid-column: 1; grid-row: 2; }
.detener {
  grid-column: 2;
  grid-row: 2;
  background: rgba(239, 68, 68, 0.12);
  color: var(--danger);
  border-color: transparent;
}
.derecha { grid-column: 3; grid-row: 2; }
.abajo { grid-column: 2; grid-row: 3; }
.nota {
  color: var(--muted);
  font-size: 13px;
  margin: 0;
}
@media (max-width: 900px) {
  .carrito {
    grid-template-columns: 1fr;
  }
}
</style>
