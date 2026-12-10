<template>
  <main class="page estadisticas">
    <div v-if="cargando" class="card">Consultando el servicio Flask…</div>

    <div v-else-if="error" class="card vacio">
      <div class="vacio-icon">🐍</div>
      <h3>El servicio Flask no responde</h3>
      <p>
        Inícialo en otra terminal con
        <code>cd flask_service</code> y <code>.venv\Scripts\python app.py</code>, y vuelve a intentarlo.
      </p>
      <button class="btn btn-primary" @click="cargar">Reintentar</button>
    </div>

    <template v-else>
      <section class="tiles">
        <div class="card tile">
          <span class="tile-num">{{ stats.total_recorridos }}</span>
          <span class="tile-lbl">Recorridos recibidos</span>
        </div>
        <div class="card tile">
          <span class="tile-num">{{ stats.pasos_promedio }}</span>
          <span class="tile-lbl">Pasos promedio por ruta</span>
        </div>
        <div class="card tile">
          <span class="tile-num">{{ habitacionTop }}</span>
          <span class="tile-lbl">Habitación más transitada</span>
        </div>
        <div class="card tile accion">
          <span class="tile-lbl">¿Faltan recorridos?</span>
          <button class="btn btn-ghost" :disabled="sincronizando" @click="sincronizar">
            {{ sincronizando ? 'Sincronizando…' : 'Reenviar pendientes' }}
          </button>
        </div>
      </section>

      <div v-if="!stats.total_recorridos" class="card vacio">
        <h3>Flask todavía no ha recibido recorridos</h3>
        <p>Habla con un robot en <router-link to="/robots">Robots</router-link> y vuelve aquí.</p>
      </div>

      <div v-else class="graficas">
        <section v-for="g in graficas" :key="g.titulo" class="card">
          <h2 class="card-title">{{ g.titulo }}</h2>
          <p class="card-subtitle">{{ g.subtitulo }}</p>
          <ul class="barras">
            <li
              v-for="h in g.datos"
              :key="h.numero"
              class="barra"
              :title="`${h.numero} · ${h.nombre}: ${h.total} ${g.unidad}`"
            >
              <span class="etiqueta"><strong>{{ h.numero }}</strong> {{ h.nombre }}</span>
              <span class="pista">
                <span class="relleno" :style="{ width: porcentaje(h.total, g.datos) }"></span>
              </span>
              <span class="valor">{{ h.total }}</span>
            </li>
          </ul>
        </section>

        <section class="card">
          <h2 class="card-title">Rutas más comunes</h2>
          <p class="card-subtitle">Las 5 rutas que más se han pedido</p>
          <table class="tabla">
            <thead>
              <tr>
                <th>Ruta</th>
                <th class="num">Veces</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in stats.rutas_mas_comunes" :key="r.ruta">
                <td class="ruta">{{ r.ruta }}</td>
                <td class="num">{{ r.total }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="card">
          <h2 class="card-title">Últimos recorridos en Flask</h2>
          <p class="card-subtitle">Lo que Node le envió más recientemente</p>
          <table class="tabla">
            <thead>
              <tr>
                <th>Robot</th>
                <th>Ruta</th>
                <th class="num">Pasos</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in recientes" :key="r.id" :title="r.mensaje">
                <td>{{ r.robot_nombre }}</td>
                <td class="ruta">{{ r.ruta.join(' → ') }}</td>
                <td class="num">{{ r.pasos }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </template>
  </main>
</template>

<script>
import { obtenerEstadisticas, listarRecorridosFlask, sincronizarConFlask } from '@/services/flask'
import { mensajeDeError } from '@/services/api'
import { notificar } from '@/store'

export default {
  name: 'EstadisticasView',
  data() {
    return { stats: null, recientes: [], cargando: true, error: '', sincronizando: false }
  },
  computed: {
    graficas() {
      return [
        {
          titulo: 'Habitaciones más transitadas',
          subtitulo: 'Veces que una ruta pasa por cada habitación (incluye origen y destino)',
          datos: this.stats.visitas_por_habitacion,
          unidad: 'pasos'
        },
        {
          titulo: 'Destinos más pedidos',
          subtitulo: 'A qué habitación quiere ir la gente',
          datos: this.stats.destinos_por_habitacion,
          unidad: 'veces'
        }
      ]
    },
    habitacionTop() {
      const lista = this.stats.visitas_por_habitacion
      const top = lista.reduce((a, b) => (b.total > a.total ? b : a), lista[0])
      return top && top.total ? `${top.numero} · ${top.nombre}` : '—'
    }
  },
  created() {
    this.cargar()
  },
  methods: {
    porcentaje(valor, datos) {
      const max = Math.max(...datos.map((d) => d.total), 1)
      return `${(valor / max) * 100}%`
    },
    async cargar() {
      this.cargando = true
      this.error = ''
      try {
        const [stats, recientes] = await Promise.all([obtenerEstadisticas(), listarRecorridosFlask(8)])
        this.stats = stats
        this.recientes = recientes
      } catch (err) {
        this.error = mensajeDeError(err)
      } finally {
        this.cargando = false
      }
    },
    async sincronizar() {
      this.sincronizando = true
      try {
        const { enviados, pendientes } = await sincronizarConFlask()
        notificar(
          pendientes
            ? `Se reenviaron ${enviados}; quedan ${pendientes} pendientes`
            : `Todo sincronizado (${enviados} reenviados)`,
          pendientes ? 'error' : 'ok'
        )
        await this.cargar()
      } catch (err) {
        notificar(mensajeDeError(err), 'error')
      } finally {
        this.sincronizando = false
      }
    }
  }
}
</script>

<style scoped>
.estadisticas {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 16px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tile-num {
  font-size: 28px;
  font-weight: 800;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.tile-lbl {
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
}
.tile.accion {
  justify-content: space-between;
  gap: 10px;
}
.graficas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 24px;
}
.barras {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.barra {
  display: grid;
  grid-template-columns: 120px 1fr 36px;
  align-items: center;
  gap: 10px;
  padding: 2px 0;
  border-radius: 6px;
}
.etiqueta {
  font-size: 14px;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.etiqueta strong {
  color: var(--muted);
  margin-right: 4px;
}
.pista {
  height: 14px;
}
.relleno {
  display: block;
  height: 100%;
  min-width: 2px;
  background: var(--primary);
  border-radius: 0 4px 4px 0;
  transition: width 0.4s ease, opacity 0.15s;
}
.barra:hover .relleno {
  opacity: 0.75;
}
.valor {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.tabla {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
.tabla th,
.tabla td {
  padding: 8px 6px;
  border-bottom: 1px solid var(--border);
  text-align: left;
}
.tabla th {
  color: var(--muted);
  font-weight: 600;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.tabla .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.ruta {
  font-weight: 700;
  color: var(--primary);
}
.vacio {
  text-align: center;
}
.vacio-icon {
  font-size: 40px;
}
.vacio h3 {
  margin: 8px 0 6px;
}
.vacio p {
  color: var(--muted);
  margin: 0 0 16px;
}
.vacio a {
  color: var(--primary);
}
code {
  background: var(--bg);
  padding: 2px 6px;
  border-radius: 4px;
}
</style>
