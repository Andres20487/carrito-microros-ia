<template>
  <main class="page api">
    <!-- En vivo: llega por suscripciones GraphQL (WebSocket), sin preguntar cada cierto tiempo -->
    <section class="card vivo">
      <div class="vivo-estado">
        <div class="head">
          <h2 class="card-title">En vivo</h2>
          <span class="chip" :class="{ ok: canal === 'conectado' }">Suscripción: {{ canal }}</span>
        </div>
        <div class="chips">
          <span class="chip" :class="{ ok: carrito.conectado, mal: !carrito.conectado }">
            {{ carrito.conectado ? 'Carrito conectado' : carrito.puente ? 'Carrito desconectado' : 'Agente apagado' }}
          </span>
          <span v-if="carrito.simulado" class="chip aviso">Simulado</span>
          <span v-if="carrito.reinicio" class="chip" :class="{ mal: carrito.reinicio === 'bajo-voltaje' }">
            Último reinicio: {{ carrito.reinicio }}
          </span>
        </div>
        <div class="camara">
          <VideoCarrito v-if="stream" :src="stream" />
          <p v-else class="nota">Sin cámara: el carrito no está conectado.</p>
        </div>
        <p v-if="avisoGraphql" class="fallo">{{ avisoGraphql }}</p>
      </div>
      <div class="vivo-eventos">
        <h3>Actividad</h3>
        <p class="nota">Todo lo que se ejecuta por GraphQL, desde cualquier pantalla.</p>
        <ol class="eventos">
          <li v-for="e in eventos" :key="e.clave" :class="e.tipo">
            <time>{{ hora(e.fecha) }}</time>
            <strong>{{ e.operacion }}</strong> {{ e.tipo }}
            <small v-if="e.detalle">{{ e.detalle }}</small>
          </li>
          <li v-if="!eventos.length" class="vacio">Todavía no hay actividad.</li>
        </ol>
      </div>
    </section>

    <nav class="card lista">
      <h2 class="card-title">Operaciones</h2>
      <button class="op libre" :class="{ activa: libre }" @click="elegirLibre">✨ Lenguaje natural</button>
      <button v-for="op in OPERACIONES" :key="op.id" class="op" :class="{ activa: !libre && op.id === actual.id }" @click="elegir(op)">
        {{ op.nombre }}
      </button>
    </nav>

    <section class="card detalle">
      <div class="head">
        <div>
          <h2 class="card-title">{{ libre ? 'Lenguaje natural' : actual.nombre }}</h2>
          <p class="card-subtitle">
            {{ libre ? 'Escribe lo que quieras: la IA elige la operación, llena sus datos y la ejecuta.' : actual.descripcion }}
          </p>
        </div>
        <div class="protocolos" role="group" aria-label="Protocolo">
          <button :class="{ activo: protocolo === 'rest' }" @click="protocolo = 'rest'">REST</button>
          <button :class="{ activo: protocolo === 'graphql' }" @click="protocolo = 'graphql'">GraphQL</button>
        </div>
      </div>

      <!-- Pedido en lenguaje natural: en "Lenguaje natural" la IA elige la operación; en las demás, solo llena sus campos -->
      <form class="natural" @submit.prevent="pedir(pedido)">
        <input
          v-model="pedido"
          :placeholder="libre ? 'Ej: busca la botella, pero no te muevas' : `Pídelo en palabras. Ej: ${EJEMPLOS[actual.id][0]}`"
          maxlength="500"
          :disabled="ocupado"
        />
        <button type="submit" class="btn btn-primary" :disabled="ocupado || !pedido.trim()">
          {{ ocupado ? 'Trabajando…' : 'Entender y ejecutar' }}
        </button>
      </form>
      <div class="ejemplos">
        <button v-for="e in ejemplos" :key="e" class="ejemplo" :disabled="ocupado" @click="pedir(e)">{{ e }}</button>
      </div>
      <p v-if="entendido" class="entendido">
        🧠 Entendí: <strong>{{ nombreDe(entendido.operacion) }}</strong>
        <template v-if="Object.keys(entendido.valores).length"> · {{ resumirValores(entendido.valores) }}</template>
        <template v-if="entendido.explicacion"> — {{ entendido.explicacion }}</template>
        <small>{{ entendido.interpretacion === 'ia' ? `IA (${entendido.modelo})` : 'intérprete local' }}</small>
      </p>
      <p v-if="libre && !entendido" class="nota">Cuando la IA elija una operación, sus datos aparecerán abajo para que puedas ajustarlos y volver a ejecutarla.</p>

      <form v-if="!libre || entendido" class="campos" @submit.prevent="correr">
        <label v-for="c in actual.campos" :key="c.nombre" :class="c.tipo">
          <template v-if="c.tipo === 'casilla'">
            <input v-model="valores[c.nombre]" type="checkbox" /> {{ c.etiqueta }}
          </template>
          <template v-else>
            <span>{{ c.etiqueta }}</span>
            <select v-if="c.tipo === 'opciones'" v-model="valores[c.nombre]">
              <option v-for="o in c.opciones" :key="o" :value="o">{{ o }}</option>
            </select>
            <input v-else-if="c.tipo === 'numero'" v-model.number="valores[c.nombre]" type="number" step="0.5" />
            <input v-else v-model="valores[c.nombre]" maxlength="300" />
          </template>
        </label>
        <button type="submit" class="btn btn-primary" :disabled="ocupado">
          {{ ocupado ? 'Ejecutando…' : `Ejecutar por ${protocolo === 'rest' ? 'REST' : 'GraphQL'}` }}
        </button>
        <button v-if="ocupado && actual.largo" type="button" class="btn btn-danger" @click="detenerBusqueda">Detener búsqueda</button>
      </form>

      <h3>Petición</h3>
      <pre class="codigo">{{ peticion }}</pre>

      <template v-if="salida">
        <h3>
          Resultado
          <small>{{ salida.ms }} ms · {{ salida.registro.length }} petición(es) HTTP</small>
        </h3>
        <p v-if="salida.error" class="fallo">{{ salida.error }}</p>
        <div v-else class="resultado">
          <div v-if="r.busqueda" class="busqueda">
            <p class="estado-busqueda" :class="r.busqueda.estado">{{ ICONOS[r.busqueda.estado] }} {{ r.busqueda.mensaje }}</p>
            <p v-if="r.busqueda.verificacion" class="nota">
              📏 Comprobación con el mapa del simulador: {{ r.busqueda.verificacion.objeto }} a {{ r.busqueda.verificacion.metros }} m del carrito.
            </p>
            <ol class="intentos">
              <li v-for="i in [...r.busqueda.intentos].reverse()" :key="i.numero">
                <img :src="i.foto" alt="Foto del intento" />
                <div class="texto">
                  <p>
                    <strong>Intento {{ i.numero }}</strong>
                    <span v-if="i.confirmacion" class="chip">confirmación</span>
                    <span v-if="i.llegue" class="chip ok">llegué</span>
                  </p>
                  <p v-if="i.descripcion">👁️ {{ i.descripcion }}</p>
                  <small v-if="i.razon">{{ i.razon }}</small>
                  <p v-if="i.nota" class="nota">{{ i.nota }}</p>
                  <ol v-if="i.pasos.length" class="pasos">
                    <li v-for="(p, k) in i.pasos" :key="k" :class="p.resultado === 'ok' ? 'ok' : p.resultado ? 'mal' : ''">
                      {{ NOMBRES[p.accion] }} · {{ (p.ms / 1000).toFixed(2) }} s <em>{{ p.resultado ?? 'sin mover' }}</em>
                    </li>
                  </ol>
                  <small v-if="i.modelo">Modelo: {{ i.modelo }} · {{ i.segundos }} s</small>
                </div>
              </li>
            </ol>
            <p v-if="r.busqueda.estado === 'buscando' && !r.busqueda.intentos.length" class="nota">Tomando la primera foto…</p>
          </div>
          <div v-if="r.estado" class="chips">
            <span class="chip" :class="{ ok: r.estado.conectado, mal: !r.estado.conectado }">conectado: {{ r.estado.conectado }}</span>
            <span class="chip">simulado: {{ r.estado.simulado }}</span>
            <span class="chip">reinicio: {{ r.estado.reinicio ?? '—' }}</span>
            <span class="chip">video: {{ r.estado.stream ?? '—' }}</span>
          </div>
          <ul v-if="r.servicios" class="servicios">
            <li v-for="s in r.servicios" :key="s.nombre">
              <span class="punto" :class="{ ok: s.disponible }"></span>
              <strong>{{ s.nombre }}</strong> <small>{{ s.detalle }}</small>
            </li>
          </ul>
          <div class="visual">
            <img v-if="r.foto" :src="r.foto" class="foto" alt="Foto de la cámara del carrito" />
            <TrayectoriaSvg v-if="r.trayectoria" :puntos="r.trayectoria.puntos" :objetivo="r.trayectoria.objetivo" />
            <div v-if="r.vision || r.pasos || r.viaje" class="texto">
              <p v-if="r.viaje" :class="{ llegue: r.viaje.llego }">
                🗺️ {{ r.viaje.ruta.join(' → ') }}:
                {{ r.viaje.llego ? 'llegó' : `se detuvo en ${r.viaje.habitacion || 'el camino'}` }}
              </p>
              <template v-if="r.vision">
                <p v-if="r.vision.descripcion">👁️ {{ r.vision.descripcion }}</p>
                <small v-if="r.vision.razon">{{ r.vision.razon }}</small>
                <p v-if="r.vision.llegue" class="llegue">🎯 Llegó al objetivo.</p>
              </template>
              <ol v-if="r.pasos && r.pasos.length" class="pasos">
                <li v-for="(p, i) in r.pasos" :key="i" :class="p.resultado === 'ok' ? 'ok' : p.resultado ? 'mal' : ''">
                  {{ NOMBRES[p.accion] }} · {{ (p.ms / 1000).toFixed(2) }} s
                  <em>{{ p.resultado ?? 'sin mover' }}</em>
                </li>
              </ol>
              <p v-else-if="r.pasos" class="nota">Sin movimiento.</p>
              <small v-if="r.modelo">Modelo: {{ r.modelo }}</small>
            </div>
          </div>
        </div>
        <details>
          <summary>Respuesta completa (JSON)</summary>
          <pre class="codigo">{{ json(salida.crudo) }}</pre>
        </details>
      </template>
    </section>
  </main>
</template>

<script>
import TrayectoriaSvg from '@/components/TrayectoriaSvg.vue'
import VideoCarrito from '@/components/VideoCarrito.vue'
import { OPERACIONES, detenerBusqueda, ejecutar, interpretar, variablesDe } from '@/services/operacionesCarrito'
import { graphql, suscribir } from '@/services/graphql'
import { estadoCarrito } from '@/services/carrito'
import { mensajeDeError } from '@/services/api'

const NOMBRES = { adelante: 'Avanzar', atras: 'Retroceder', izquierda: 'Girar a la izquierda', derecha: 'Girar a la derecha', detener: 'Detener' }
const SUSCRIPCION_CARRITO = 'subscription { carritoCambio { puente conectado simulado reinicio camara { stream } } }'
const SUSCRIPCION_ACTIVIDAD = 'subscription { actividad { tipo operacion detalle fecha } }'

// Las fotos en base64 harían ilegible el JSON: se recortan solo para mostrarlo
const recortar = (_, v) => (typeof v === 'string' && v.length > 120 ? `${v.slice(0, 60)}… (${v.length} caracteres)` : v)
const valoresIniciales = (op) => Object.fromEntries(op.campos.map((c) => [c.nombre, c.valor]))

// Ejemplos de pedidos en lenguaje natural, por operación (el primero se usa de texto de ayuda)
const EJEMPLOS = {
  estado: ['¿estás conectado?', '¿por qué te reiniciaste?'],
  servicios: ['¿qué está funcionando?', '¿la visión está lista?'],
  foto: ['muéstrame qué ve la cámara', 'toma una foto'],
  mover: ['échate un poco para atrás', 'gira a la izquierda'],
  ordenar: ['avanza 2 segundos y luego da media vuelta', 'gira 45 grados a la derecha y avanza'],
  mirar: ['busca la botella pero no te muevas', '¿qué tienes delante?', 'da un paso hacia la puerta'],
  buscar: ['busca la botella', 've hasta la pelota roja', 'encuentra la planta en 15 intentos'],
  omnivla: ['con OmniVLA ve hacia la puerta, solo muéstrame la trayectoria', 'navega 2 metros adelante'],
  ir: ['ve a la cocina', 'llévame al baño', 'quiero ir al cuarto'],
  detener: ['¡para ya!', 'detente']
}
const EJEMPLOS_LIBRES = ['ve a la cocina', '¿estás conectado?', 'toma una foto', 'avanza 1 segundo y gira a la derecha', 'busca la botella', 'para']
const ICONOS = { buscando: '🔎', llego: '🎯', no_llego: '🤷', detenida: '⏹️', error: '⚠️' }
const resumirValores = (valores) =>
  Object.entries(valores)
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? `"${v}"` : v}`)
    .join(', ')

let siguienteEvento = 0

export default {
  name: 'CarritoApiView',
  components: { TrayectoriaSvg, VideoCarrito },
  data() {
    return {
      OPERACIONES,
      NOMBRES,
      ICONOS,
      EJEMPLOS,
      // Modo "Lenguaje natural": la IA elige la operación
      libre: true,
      pedido: '',
      entendido: null,
      actual: OPERACIONES[0],
      valores: valoresIniciales(OPERACIONES[0]),
      protocolo: 'graphql',
      ocupado: false,
      salida: null,
      carrito: { puente: false, conectado: false, simulado: false, reinicio: null, camara: null },
      canal: 'conectando',
      avisoGraphql: '',
      eventos: []
    }
  },
  computed: {
    r() {
      return this.salida?.resultado || {}
    },
    stream() {
      return this.carrito.conectado ? this.carrito.camara?.stream || this.carrito.stream : null
    },
    ejemplos() {
      return this.libre ? EJEMPLOS_LIBRES : EJEMPLOS[this.actual.id]
    },
    // Las peticiones hechas (tras ejecutar) o la que se va a enviar, para comparar REST y GraphQL
    peticion() {
      if (this.salida?.registro.length && this.salida.operacion === this.actual.id) {
        return this.salida.registro
          .map((p) => {
            const nota = p.nota ? `\n# ${p.nota}` : ''
            if (p.ruta === '/graphql') {
              return `POST /graphql${nota}\n\n${p.cuerpo.query}\n\nvariables: ${this.json(p.cuerpo.variables)}`
            }
            return `${p.metodo} /api${p.ruta}${nota}` + (p.cuerpo ? `\n${this.json(p.cuerpo)}` : '')
          })
          .join('\n\n────────\n\n')
      }
      if (this.libre && !this.entendido) return 'Escribe un pedido: primero se envía a interpretar y luego se ejecuta la operación elegida.'
      if (this.protocolo === 'graphql') {
        const variables = variablesDe(this.actual, this.valores)
        return `POST /graphql\n\n${this.actual.graphql.query}` + (Object.keys(variables).length ? `\n\nvariables: ${JSON.stringify(variables, null, 2)}` : '')
      }
      return 'REST: ejecuta para ver las peticiones que se hacen (algunas operaciones necesitan dos).'
    }
  },
  async created() {
    try {
      const { data } = await graphql('{ carrito { puente conectado simulado reinicio camara { stream } } }')
      if (data) this.carrito = data.carrito
    } catch (err) {
      // Sin GraphQL, el estado inicial sale por REST; las suscripciones seguirán intentando conectarse
      this.avisoGraphql = `${err.message}. La página funciona por REST, pero sin datos en vivo.`
      this.carrito = await estadoCarrito().catch(() => this.carrito)
    }
    this.cerrarCarrito = suscribir(
      SUSCRIPCION_CARRITO,
      ({ data }) => data && (this.carrito = data.carritoCambio),
      (estado) => {
        this.canal = estado
        if (estado === 'conectado') this.avisoGraphql = ''
      }
    )
    this.cerrarActividad = suscribir(SUSCRIPCION_ACTIVIDAD, ({ data }) => {
      if (!data) return
      this.eventos.unshift({ ...data.actividad, clave: ++siguienteEvento })
      this.eventos.splice(30)
    })
  },
  beforeUnmount() {
    this.cerrarCarrito?.()
    this.cerrarActividad?.()
  },
  methods: {
    elegir(op) {
      this.libre = false
      this.actual = op
      this.valores = valoresIniciales(op)
      this.salida = null
      this.entendido = null
    },
    elegirLibre() {
      this.libre = true
      this.salida = null
      this.entendido = null
    },
    nombreDe(id) {
      return OPERACIONES.find((o) => o.id === id)?.nombre || id
    },
    resumirValores,
    // Pedido en lenguaje natural: 1) la IA lo interpreta (en modo libre también elige la operación)
    // 2) se llenan los campos y 3) se ejecuta, todo por el protocolo elegido
    async pedir(texto) {
      const mensaje = (texto || '').trim()
      if (!mensaje || this.ocupado) return
      this.pedido = mensaje
      this.ocupado = true
      const inicio = performance.now()
      let registro = []
      try {
        const i = await interpretar(mensaje, this.libre ? null : this.actual.id, this.protocolo)
        registro = i.registro
        this.entendido = i.interpretacion
        this.actual = OPERACIONES.find((o) => o.id === i.interpretacion.operacion)
        this.valores = { ...valoresIniciales(this.actual), ...i.interpretacion.valores }
      } catch (err) {
        this.entendido = null
        this.salida = this.salidaConError(err, registro, inicio)
        this.ocupado = false
        return
      }
      this.ocupado = false
      await this.correr(registro, inicio)
    },
    // registroPrevio e inicio: si viene de un pedido en palabras, se suman la interpretación y su tiempo
    async correr(registroPrevio = [], inicio = performance.now()) {
      if (!Array.isArray(registroPrevio)) registroPrevio = [] // al enviar el formulario llega el evento
      this.ocupado = true
      try {
        // Las operaciones largas (buscar) avisan cada avance para dibujarlo en vivo
        const alAvanzar = (busqueda) => {
          this.salida = {
            protocolo: this.protocolo,
            operacion: this.actual.id,
            registro: registroPrevio,
            crudo: null,
            resultado: { busqueda },
            ms: Math.round(performance.now() - inicio)
          }
        }
        const r = await ejecutar(this.actual, this.valores, this.protocolo, alAvanzar)
        this.salida = {
          protocolo: this.protocolo,
          operacion: this.actual.id,
          ...r,
          registro: [...registroPrevio, ...r.registro],
          ms: Math.round(performance.now() - inicio)
        }
      } catch (err) {
        this.salida = this.salidaConError(err, registroPrevio, inicio)
      } finally {
        this.ocupado = false
      }
    },
    async detenerBusqueda() {
      try {
        await detenerBusqueda(this.protocolo)
      } catch (err) {
        this.avisoGraphql = mensajeDeError(err)
      }
    },
    salidaConError(err, registro, inicio) {
      return {
        protocolo: this.protocolo,
        operacion: this.actual.id,
        ms: Math.round(performance.now() - inicio),
        registro,
        crudo: err.respuesta || err.response?.data || null,
        error: err.respuesta ? err.message : mensajeDeError(err)
      }
    },
    json(valor) {
      return JSON.stringify(valor, recortar, 2)
    },
    hora(fecha) {
      return new Date(fecha).toLocaleTimeString()
    }
  }
}
</script>

<style scoped>
.api {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 24px;
  align-items: start;
}
.vivo {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
}
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px 16px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0;
}
.chip {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--bg);
  color: var(--muted);
  border: 1px solid var(--border);
  overflow-wrap: anywhere;
}
.chip.ok {
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
  border-color: transparent;
}
.chip.mal {
  background: rgba(239, 68, 68, 0.1);
  color: var(--danger);
  border-color: transparent;
}
.chip.aviso {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
  border-color: transparent;
}
.camara {
  border-radius: 12px;
  overflow: hidden;
  background: #000;
  aspect-ratio: 4 / 3;
  max-height: 360px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.camara img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.camara .nota {
  color: #aaa;
}
.vivo-eventos h3,
.detalle h3 {
  font-size: 15px;
  margin: 16px 0 6px;
}
.vivo-eventos h3 {
  margin-top: 0;
}
.detalle h3 small {
  font-weight: 400;
  color: var(--muted);
  font-size: 12px;
  margin-left: 6px;
}
.eventos {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  max-height: 380px;
  overflow-y: auto;
  font-size: 13px;
}
.eventos li {
  padding: 6px 0;
  border-top: 1px solid var(--border);
}
.eventos time {
  color: var(--muted);
  margin-right: 6px;
  font-size: 12px;
}
.eventos small {
  display: block;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.eventos .error strong {
  color: var(--danger);
}
.eventos .fin strong {
  color: var(--success);
}
.eventos .vacio {
  color: var(--muted);
  border: none;
}
.lista {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.op {
  text-align: left;
  border: 1px solid transparent;
  background: none;
  color: var(--text);
  padding: 9px 12px;
  border-radius: 10px;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.op:hover {
  background: var(--bg);
}
.op.activa {
  background: var(--bg);
  border-color: var(--primary);
  color: var(--primary);
  font-weight: 600;
}
.op.libre {
  font-weight: 600;
  border-color: var(--border);
  margin-bottom: 6px;
}
.natural {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
.natural input {
  flex: 1;
  min-width: 0;
  padding: 11px 14px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
.natural input:focus {
  outline: none;
  border-color: var(--primary);
}
.ejemplos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 4px;
}
.ejemplo {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  padding: 5px 11px;
  border-radius: 999px;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.ejemplo:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}
.entendido {
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.08);
  font-size: 14px;
}
.entendido small {
  display: block;
  color: var(--muted);
  margin-top: 2px;
}
.protocolos {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 999px;
  overflow: hidden;
}
.protocolos button {
  border: none;
  background: var(--bg);
  color: var(--text);
  padding: 7px 16px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.protocolos button.activo {
  background: var(--primary);
  color: #fff;
}
.campos {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  margin: 14px 0 4px;
}
.campos label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: var(--muted);
}
.campos label.casilla {
  flex-direction: row;
  align-items: center;
  color: var(--text);
}
.campos input:not([type='checkbox']),
.campos select {
  padding: 9px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  min-width: 0;
}
.campos label.texto {
  flex: 1 1 240px;
}
.campos label.numero input {
  width: 100px;
}
.codigo {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre;
  margin: 0;
}
details {
  margin-top: 12px;
}
summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--primary);
  margin-bottom: 6px;
}
.servicios {
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 14px;
}
.servicios li {
  padding: 4px 0;
}
.servicios small {
  color: var(--muted);
}
.punto {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--danger);
  margin-right: 8px;
}
.punto.ok {
  background: var(--success);
}
.visual {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-start;
}
.foto {
  width: 260px;
  max-width: 100%;
  border-radius: 12px;
}
.texto {
  flex: 1;
  min-width: 200px;
  font-size: 14px;
}
.texto p {
  margin: 0 0 6px;
}
.texto small {
  color: var(--muted);
  display: block;
}
.pasos {
  margin: 6px 0;
  padding-left: 20px;
}
.pasos em {
  font-style: normal;
  font-size: 12px;
  margin-left: 6px;
  color: var(--muted);
}
.pasos .ok em {
  color: var(--success);
}
.pasos .mal em {
  color: var(--danger);
}
.llegue {
  color: var(--success);
  font-weight: 600;
}
.nota {
  color: var(--muted);
  font-size: 13px;
  margin: 0;
}
.busqueda {
  width: 100%;
}
.estado-busqueda {
  font-weight: 600;
  margin: 0 0 6px;
}
.estado-busqueda.llego {
  color: var(--success);
}
.estado-busqueda.error,
.estado-busqueda.no_llego {
  color: var(--danger);
}
.intentos {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  display: grid;
  gap: 10px;
  max-height: 560px;
  overflow-y: auto;
}
.intentos > li {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  border-top: 1px solid var(--border, rgba(255, 255, 255, 0.08));
  padding-top: 10px;
}
.intentos img {
  width: 160px;
  border-radius: 10px;
}
.fallo {
  color: var(--danger);
  margin: 6px 0 0;
}
@media (max-width: 900px) {
  .api,
  .vivo {
    grid-template-columns: 1fr;
  }
  .lista {
    flex-direction: row;
    flex-wrap: wrap;
  }
}
</style>
