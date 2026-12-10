<template>
  <main class="page simulador">
    <section class="card mapa">
      <div class="head">
        <div>
          <h2 class="card-title">Casa virtual</h2>
          <p class="card-subtitle">
            El carrito simulado en la casa de las 5 habitaciones. Responde a todas las operaciones como el real.
          </p>
        </div>
        <span class="chip" :class="{ ok: estado }">{{ estado ? 'Simulador conectado' : 'Simulador apagado' }}</span>
      </div>

      <p v-if="error" class="fallo">{{ error }}</p>

      <svg v-if="mundo" :viewBox="vista" class="plano" role="img" aria-label="Plano de la casa con la posición del carrito">
        <g v-for="h in mundo.habitaciones" :key="h.numero">
          <rect
            :x="h.x0"
            :y="Y(h.y1)"
            :width="h.x1 - h.x0"
            :height="h.y1 - h.y0"
            :fill="rgb(h.color, 0.35)"
            :class="{ actual: estado?.habitacion?.numero === h.numero }"
          />
          <text :x="(h.x0 + h.x1) / 2" :y="Y(h.y0) - 0.25" class="nombre">{{ h.numero }} {{ h.nombre }}</text>
        </g>
        <line v-for="(p, i) in mundo.paredes" :key="`p${i}`" :x1="p[0]" :y1="Y(p[1])" :x2="p[2]" :y2="Y(p[3])" class="pared" />
        <g v-for="o in mundo.objetos" :key="o.nombre">
          <circle :cx="o.x" :cy="Y(o.y)" :r="o.radio" class="objeto" />
          <text :x="o.x" :y="Y(o.y) + 0.07" class="etiqueta">{{ o.nombre }}</text>
        </g>
        <polyline v-if="estado" :points="recorrido" class="recorrido" />
        <g v-if="estado" :transform="`translate(${estado.x} ${Y(estado.y)}) rotate(${-estado.rumbo})`">
          <circle :r="mundo.radioCarrito" class="carrito" />
          <polygon points="0.28,0 0.05,0.11 0.05,-0.11" class="frente" />
        </g>
      </svg>

      <div v-if="estado" class="datos">
        <span>📍 {{ estado.habitacion ? `${estado.habitacion.numero} ${estado.habitacion.nombre}` : 'Entre habitaciones' }}</span>
        <span>x {{ estado.x.toFixed(2) }} m · y {{ estado.y.toFixed(2) }} m</span>
        <span>rumbo {{ Math.round(estado.rumbo) }}° ({{ puntoCardinal }})</span>
        <span>{{ estado.accion === 's' ? 'Detenido' : `Moviéndose: ${NOMBRES[estado.accion]}` }}</span>
      </div>
    </section>

    <aside class="lateral">
      <section class="card">
        <h2 class="card-title">Cámara virtual</h2>
        <div class="camara">
          <VideoCarrito v-if="estado" src="/api/simulador/stream" />
        </div>
      </section>

      <section class="card">
        <h2 class="card-title">Mover</h2>
        <div class="cruceta">
          <button class="dir arriba" :disabled="ocupado" title="Adelante" @click="mover('adelante')">▲</button>
          <button class="dir izquierda" :disabled="ocupado" title="Izquierda" @click="mover('izquierda')">◀</button>
          <button class="dir detener" title="Detener" @click="mover('detener')">■</button>
          <button class="dir derecha" :disabled="ocupado" title="Derecha" @click="mover('derecha')">▶</button>
          <button class="dir abajo" :disabled="ocupado" title="Atrás" @click="mover('atras')">▼</button>
        </div>
        <p v-if="ultimo" class="nota">{{ ultimo }}</p>
        <label class="llevar">
          Ir manejando a
          <select :disabled="ocupado" @change="ir($event)">
            <option value="">elige…</option>
            <option v-for="h in mundo?.habitaciones || []" :key="h.numero" :value="h.numero">{{ h.numero }} {{ h.nombre }}</option>
          </select>
        </label>
        <label class="llevar">
          Llevar al instante a
          <select :disabled="ocupado" @change="llevar($event)">
            <option value="">elige…</option>
            <option value="inicio">Punto de partida</option>
            <option v-for="h in mundo?.habitaciones || []" :key="h.numero" :value="h.numero">{{ h.numero }} {{ h.nombre }}</option>
          </select>
        </label>
        <p class="nota">
          También puedes escribir "ve a la cocina" en la API del carrito. Para órdenes con IA, visión y OmniVLA usa
          <router-link to="/carrito">Carrito</router-link>, <router-link to="/carrito-api">API del carrito</router-link>
          u <router-link to="/omnivla">OmniVLA</router-link>: el mapa se actualiza solo.
        </p>
      </section>
    </aside>
  </main>
</template>

<script>
import VideoCarrito from '@/components/VideoCarrito.vue'
import { mundoSimulado, estadoSimulado, reiniciarSimulado, irAHabitacion } from '@/services/simulador'
import { moverCarrito } from '@/services/carrito'
import { mensajeDeError } from '@/services/api'

const NOMBRES = { f: 'adelante', b: 'atrás', l: 'izquierda', r: 'derecha', adelante: 'Avanzar', atras: 'Retroceder', izquierda: 'Girar a la izquierda', derecha: 'Girar a la derecha', detener: 'Detener' }
const RESULTADOS = { ok: '✔', obstaculo: 'se detuvo por un obstáculo', interrumpido: 'interrumpido', 'no-disponible': 'carrito no conectado', 'sin-respuesta': 'sin respuesta' }
const ACTUALIZAR_MS = 300

export default {
  name: 'SimuladorView',
  components: { VideoCarrito },
  data: () => ({ NOMBRES, mundo: null, estado: null, error: '', ocupado: false, ultimo: '' }),
  computed: {
    // Coordenadas del plano en metros, con y hacia arriba (en SVG crece hacia abajo)
    limites() {
      const xs = this.mundo.habitaciones.flatMap((h) => [h.x0, h.x1])
      const ys = this.mundo.habitaciones.flatMap((h) => [h.y0, h.y1])
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
    },
    vista() {
      const { x0, x1, y0, y1 } = this.limites
      return `${x0 - 0.3} -0.3 ${x1 - x0 + 0.6} ${y1 - y0 + 0.6}`
    },
    recorrido() {
      return this.estado.recorrido.map(([x, y]) => `${x},${this.Y(y)}`).join(' ')
    },
    puntoCardinal() {
      const nombres = ['este', 'noreste', 'norte', 'noroeste', 'oeste', 'suroeste', 'sur', 'sureste']
      return nombres[Math.round((((this.estado.rumbo % 360) + 360) % 360) / 45) % 8]
    }
  },
  async created() {
    try {
      this.mundo = await mundoSimulado()
      this.estado = this.mundo.estado
    } catch (err) {
      this.error = mensajeDeError(err)
    }
    this.temporizador = setInterval(this.actualizar, ACTUALIZAR_MS)
  },
  beforeUnmount() {
    clearInterval(this.temporizador)
  },
  methods: {
    Y(y) {
      return this.limites.y1 - y
    },
    rgb(color, alfa) {
      return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alfa})`
    },
    async actualizar() {
      try {
        this.estado = await estadoSimulado()
        if (!this.mundo) this.mundo = await mundoSimulado()
        this.error = ''
      } catch (err) {
        this.estado = null
        this.error = mensajeDeError(err)
      }
    },
    async mover(accion) {
      if (this.ocupado && accion !== 'detener') return
      this.ocupado = true
      try {
        const { resultados } = await moverCarrito(accion)
        const r = resultados[0]
        this.ultimo = `${NOMBRES[accion]}: ${RESULTADOS[r.resultado] || r.resultado}${r.detalle ? ` (a ${r.detalle} cm)` : ''}`
      } catch (err) {
        this.ultimo = mensajeDeError(err)
      } finally {
        this.ocupado = false
      }
    },
    // Recorre el plano hasta la habitación; el mapa muestra el viaje en vivo mientras tanto
    async ir(evento) {
      const numero = Number(evento.target.value)
      evento.target.value = ''
      if (!numero || this.ocupado) return
      this.ocupado = true
      this.ultimo = 'En camino…'
      try {
        const v = await irAHabitacion(numero)
        this.ultimo = `${v.rutaNombres.join(' → ')}: ${v.llego ? 'llegó ✔' : `se detuvo en ${v.habitacion || 'el camino'}`}`
      } catch (err) {
        this.ultimo = mensajeDeError(err)
      } finally {
        this.ocupado = false
      }
    },
    async llevar(evento) {
      const valor = evento.target.value
      evento.target.value = ''
      if (!valor) return
      this.estado = await reiniciarSimulado(valor === 'inicio' ? null : Number(valor)).catch(() => this.estado)
    }
  }
}
</script>

<style scoped>
.simulador {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 24px;
  align-items: start;
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 16px;
}
.chip {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(239, 68, 68, 0.1);
  color: var(--danger);
  height: fit-content;
}
.chip.ok {
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
}
.plano {
  width: 100%;
  margin-top: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.plano rect.actual {
  stroke: var(--primary);
  stroke-width: 0.06;
}
.pared {
  stroke: var(--text);
  stroke-width: 0.08;
  stroke-linecap: round;
}
.nombre {
  font-size: 0.32px;
  font-weight: 700;
  text-anchor: middle;
  fill: var(--text);
}
.objeto {
  fill: rgba(100, 100, 110, 0.35);
  stroke: var(--muted);
  stroke-width: 0.02;
}
.etiqueta {
  font-size: 0.2px;
  text-anchor: middle;
  fill: var(--text);
}
.recorrido {
  fill: none;
  stroke: var(--primary);
  stroke-width: 0.04;
  stroke-dasharray: 0.08 0.06;
}
.carrito {
  fill: var(--primary);
  stroke: #fff;
  stroke-width: 0.03;
}
.frente {
  fill: #fff;
}
.datos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 10px;
  font-size: 14px;
}
.lateral {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.camara {
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  background: #000;
  margin-top: 10px;
}
.cruceta {
  display: grid;
  grid-template-columns: repeat(3, 56px);
  grid-template-rows: repeat(3, 56px);
  gap: 8px;
  justify-content: center;
  margin: 14px 0;
}
.dir {
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--bg);
  color: var(--text);
  font-size: 20px;
  cursor: pointer;
}
.dir:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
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
.llevar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 14px;
  margin: 12px 0;
}
.llevar select {
  padding: 9px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
.nota {
  color: var(--muted);
  font-size: 13px;
  margin: 0;
}
.fallo {
  color: var(--danger);
}
@media (max-width: 900px) {
  .simulador {
    grid-template-columns: 1fr;
  }
}
</style>
