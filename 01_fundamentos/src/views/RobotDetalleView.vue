<template>
  <main class="page">
    <router-link to="/robots" class="volver">← Volver a robots</router-link>

    <div v-if="cargando" class="card">Cargando…</div>

    <div v-else-if="error" class="card vacio">
      <h3>{{ error }}</h3>
      <router-link to="/robots" class="btn btn-primary">Ver todos los robots</router-link>
    </div>

    <div v-else-if="robot" class="detalle">
      <aside class="lateral">
        <section class="card perfil">
          <div class="cabecera">
            <div class="avatar">🤖</div>
            <div>
              <h2>{{ robot.nombre }}</h2>
              <span class="badge">{{ robot.codigo }}</span>
            </div>
          </div>

          <dl class="campos">
            <div v-for="(valor, clave) in campos" :key="clave" class="campo">
              <dt>{{ clave }}</dt>
              <dd>{{ valor }}</dd>
            </div>
          </dl>

          <router-link :to="{ name: 'robots', query: { editar: robot._id } }" class="btn btn-ghost">
            Editar robot
          </router-link>
        </section>

        <section class="card leyenda">
          <h3>Habitaciones</h3>
          <ul>
            <li v-for="h in store.habitaciones" :key="h.numero">
              <span class="num">{{ h.numero }}</span>{{ h.nombre }}
            </li>
          </ul>
        </section>
      </aside>

      <div class="principal">
        <section class="card">
          <div class="mapa-head">
            <h2 class="card-title">Plano de la casa</h2>
            <span v-if="rutaActual.length > 1" class="ruta-txt">Ruta: {{ rutaActual.join(' → ') }}</span>
          </div>
          <MapaCasa :habitaciones="store.habitaciones" :ruta="rutaActual" :ubicacion="robot.ubicacion" />
        </section>

        <section class="card chat">
          <div class="chat-head">
            <h2 class="card-title">Habla con {{ robot.nombre }}</h2>
            <span class="ia-estado" :class="{ activa: ia && ia.configurado }">
              {{ ia && ia.configurado ? `IA: ${ia.modelo}` : 'Intérprete local' }}
            </span>
          </div>

          <div ref="mensajes" class="mensajes">
            <div v-if="!conversacion.length" class="bienvenida">
              <p>
                Dile a dónde quieres ir o qué vas a hacer. Te responderé con los números de las habitaciones por las que
                debes pasar y el ESP32 lo indicará con sus LEDs.
              </p>
              <div class="sugerencias">
                <button v-for="s in sugerencias" :key="s" class="sugerencia" @click="enviar(s)">{{ s }}</button>
              </div>
            </div>

            <template v-for="m in conversacion" :key="m.id">
              <div class="burbuja user">{{ m.mensaje }}</div>
              <div class="burbuja robot" :class="{ fallo: m.error }">
                <template v-if="m.error">{{ m.error }}</template>
                <template v-else>
                  <div class="numeros">
                    <template v-for="(n, i) in m.ruta" :key="i">
                      <span v-if="i" class="flecha">→</span>
                      <span class="chip" :class="{ ini: i === 0, fin: i === m.ruta.length - 1 && i > 0 }">{{ n }}</span>
                    </template>
                  </div>
                  <p>{{ m.respuesta }}</p>
                  <div v-if="m.esp32" class="led" :class="m.esp32.estado">
                    💡 ESP32: {{ m.esp32.descripcion }} · {{ estadosLed[m.esp32.estado] }}
                  </div>
                  <small>{{ m.interpretacion === 'ia' ? `Interpretado con IA (${m.modeloIA})` : 'Interpretado localmente' }}</small>
                </template>
              </div>
            </template>

            <div v-if="pensando" class="burbuja robot">
              <div class="pensando"><span></span><span></span><span></span></div>
            </div>
          </div>

          <form class="entrada" @submit.prevent="enviar(texto)">
            <input
              v-model="texto"
              placeholder="Ej: quiero dormir · me voy a cepillar los dientes"
              :disabled="pensando"
              maxlength="500"
            />
            <button type="submit" class="btn btn-primary" :disabled="pensando || !texto.trim()">Enviar</button>
          </form>
        </section>
      </div>
    </div>
  </main>
</template>

<script>
import MapaCasa from '@/components/MapaCasa.vue'
import { obtenerRobot, listarRecorridos, navegar } from '@/services/robots'
import { estadoIA } from '@/services/ia'
import { mensajeDeError } from '@/services/api'
import { store, cargarHabitaciones, reemplazarRobot, nombreHabitacion } from '@/store'

const fecha = (iso) => new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })

export default {
  name: 'RobotDetalleView',
  components: { MapaCasa },
  props: {
    id: { type: String, required: true }
  },
  data() {
    return {
      store,
      robot: null,
      cargando: true,
      error: '',
      ia: null,
      conversacion: [],
      texto: '',
      pensando: false,
      sugerencias: [
        'Quiero dormir',
        'Me voy a cepillar los dientes',
        'Voy a ver televisión',
        'Estoy en el baño y voy a la habitación'
      ],
      estadosLed: {
        confirmado: 'confirmado',
        'sin-confirmar': 'enviado sin confirmación',
        'no-disponible': 'no conectado'
      }
    }
  },
  computed: {
    campos() {
      const r = this.robot
      return {
        'Ubicación actual': `${r.ubicacion} · ${nombreHabitacion(r.ubicacion)}`,
        Modelo: r.modelo || '—',
        Recorridos: this.conversacion.filter((m) => !m.error).length,
        Registrado: fecha(r.createdAt)
      }
    },
    rutaActual() {
      const ultimo = [...this.conversacion].reverse().find((m) => !m.error)
      return ultimo ? ultimo.ruta : []
    }
  },
  watch: {
    id: { immediate: true, handler: 'cargar' }
  },
  async created() {
    cargarHabitaciones()
    try {
      this.ia = await estadoIA()
    } catch {
      this.ia = null
    }
  },
  methods: {
    async cargar() {
      this.cargando = true
      this.error = ''
      this.conversacion = []
      try {
        const [robot, recorridos] = await Promise.all([obtenerRobot(this.id), listarRecorridos(this.id)])
        this.robot = robot
        this.conversacion = recorridos.reverse().map((r) => ({ ...r, id: r._id }))
      } catch (err) {
        this.error = mensajeDeError(err)
      } finally {
        this.cargando = false
        this.bajar()
      }
    },
    bajar() {
      this.$nextTick(() => {
        const el = this.$refs.mensajes
        if (el) el.scrollTop = el.scrollHeight
      })
    },
    async enviar(mensaje) {
      const contenido = (mensaje || '').trim()
      if (!contenido || this.pensando) return
      this.texto = ''
      this.pensando = true
      this.bajar()
      try {
        const { recorrido, robot } = await navegar(this.id, contenido)
        this.conversacion.push({ ...recorrido, id: recorrido._id })
        this.robot = robot
        reemplazarRobot(robot)
      } catch (err) {
        this.conversacion.push({ id: `error-${Date.now()}`, mensaje: contenido, error: mensajeDeError(err) })
      } finally {
        this.pensando = false
        this.bajar()
      }
    }
  }
}
</script>

<style scoped>
.volver {
  display: inline-block;
  margin-bottom: 14px;
  color: #fff;
  text-decoration: none;
  font-weight: 600;
  font-size: 14px;
  opacity: 0.9;
}
.volver:hover {
  opacity: 1;
  text-decoration: underline;
}
.detalle {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 24px;
  align-items: start;
}
@media (max-width: 900px) {
  .detalle {
    grid-template-columns: 1fr;
  }
}
.lateral,
.principal {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}
.cabecera {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}
.cabecera h2 {
  margin: 0 0 6px;
  font-size: 21px;
}
.avatar {
  width: 60px;
  height: 60px;
  border-radius: 18px;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  font-size: 30px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.badge {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(99, 102, 241, 0.12);
  color: var(--primary);
  font-family: ui-monospace, monospace;
}
.campos {
  margin: 0 0 18px;
}
.campo {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--border);
}
.campo dt {
  color: var(--muted);
  font-size: 14px;
}
.campo dd {
  margin: 0;
  font-weight: 600;
  text-align: right;
}
.perfil .btn {
  display: block;
  text-align: center;
  text-decoration: none;
}
.leyenda h3 {
  margin: 0 0 10px;
  font-size: 15px;
}
.leyenda ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.leyenda li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 500;
}
.num {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgba(99, 102, 241, 0.12);
  color: var(--primary);
  font-weight: 800;
  display: grid;
  place-items: center;
}
.mapa-head,
.chat-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.mapa-head .card-title,
.chat-head .card-title {
  margin: 0;
}
.ruta-txt {
  font-weight: 700;
  color: var(--primary);
}
.ia-estado {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--bg);
  color: var(--muted);
  border: 1px solid var(--border);
}
.ia-estado.activa {
  background: rgba(168, 85, 247, 0.12);
  color: var(--accent);
  border-color: transparent;
}
.chat {
  display: flex;
  flex-direction: column;
}
.mensajes {
  height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 2px 12px;
}
.bienvenida {
  margin: auto;
  text-align: center;
  color: var(--muted);
  max-width: 480px;
}
.sugerencias {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.sugerencia {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  padding: 8px 14px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.sugerencia:hover {
  border-color: var(--primary);
  color: var(--primary);
}
.burbuja {
  max-width: 85%;
  padding: 10px 14px;
  border-radius: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.burbuja.user {
  align-self: flex-end;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: #fff;
  border-bottom-right-radius: 4px;
}
.burbuja.robot {
  align-self: flex-start;
  background: var(--bg);
  border: 1px solid var(--border);
  border-bottom-left-radius: 4px;
}
.burbuja.robot.fallo {
  border-color: rgba(239, 68, 68, 0.4);
  color: var(--danger);
}
.burbuja p {
  margin: 8px 0 4px;
}
.burbuja small {
  color: var(--muted);
  font-size: 11px;
}
.led {
  display: inline-block;
  margin: 2px 0 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
}
.led.sin-confirmar,
.led.no-disponible {
  background: var(--surface);
  color: var(--muted);
  border: 1px solid var(--border);
}
.numeros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.chip {
  min-width: 38px;
  height: 38px;
  padding: 0 8px;
  border-radius: 10px;
  background: var(--primary);
  color: #fff;
  font-size: 20px;
  font-weight: 800;
  display: grid;
  place-items: center;
}
.chip.ini {
  background: #f59e0b;
}
.chip.fin {
  background: var(--success);
}
.flecha {
  color: var(--muted);
  font-weight: 700;
}
.entrada {
  display: flex;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.entrada input {
  flex: 1;
  min-width: 0;
  padding: 11px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 15px;
}
.entrada input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.vacio {
  text-align: center;
}
.vacio .btn {
  display: inline-block;
  text-decoration: none;
}
.pensando {
  display: flex;
  gap: 5px;
  padding: 4px 0;
}
.pensando span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--primary);
  animation: rebote 1s infinite ease-in-out;
}
.pensando span:nth-child(2) {
  animation-delay: 0.15s;
}
.pensando span:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes rebote {
  0%,
  80%,
  100% {
    opacity: 0.3;
    transform: translateY(0);
  }
  40% {
    opacity: 1;
    transform: translateY(-5px);
  }
}
</style>
