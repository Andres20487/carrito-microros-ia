<template>
  <main class="page inicio">
    <section class="card">
      <Saludo :nombre="nombre" :mensaje="mensaje" :color="color" />

      <div class="personalizar">
        <label>
          <span>Tu nombre</span>
          <input v-model.trim="nombre" placeholder="Escribe tu nombre" />
        </label>
        <label>
          <span>Color del saludo</span>
          <div class="colores">
            <button
              v-for="c in colores"
              :key="c"
              type="button"
              class="color"
              :class="{ activo: c === color }"
              :style="{ background: c }"
              :aria-label="`Color ${c}`"
              @click="color = c"
            ></button>
          </div>
        </label>
      </div>
    </section>

    <section class="card">
      <h2 class="card-title">Habitaciones de la casa</h2>
      <p class="card-subtitle">Cada habitación tiene un número; los robots responden con estos números</p>
      <div class="habitaciones">
        <div v-for="h in store.habitaciones" :key="h.numero" class="hab">
          <span class="hab-num">{{ h.numero }}</span>
          <span class="hab-nombre">{{ h.nombre }}</span>
        </div>
      </div>
    </section>

    <section class="stats-grid">
      <div v-for="s in estadisticas" :key="s.etiqueta" class="card stat-card">
        <span class="stat-num">{{ s.valor }}</span>
        <span class="stat-lbl">{{ s.etiqueta }}</span>
      </div>
    </section>

    <section class="accesos">
      <router-link v-for="a in accesos" :key="a.to" :to="a.to" class="card acceso">
        <span class="acceso-icon" :style="{ background: a.fondo }">{{ a.icono }}</span>
        <div>
          <h3>{{ a.titulo }}</h3>
          <p>{{ a.texto }}</p>
        </div>
        <span class="flecha">→</span>
      </router-link>
    </section>

    <section class="card">
      <h2 class="card-title">Robots</h2>
      <p class="card-subtitle">Elige un robot para decirle a dónde quieres ir</p>

      <p v-if="store.cargando" class="muted">Cargando…</p>
      <p v-else-if="store.error" class="muted">{{ store.error }}</p>
      <p v-else-if="!store.robots.length" class="muted">
        Aún no hay robots. <router-link to="/robots">Registra el primero</router-link>.
      </p>
      <ul v-else class="recientes">
        <li v-for="r in store.robots.slice(0, 5)" :key="r._id">
          <router-link :to="{ name: 'robot-detalle', params: { id: r._id } }">
            <strong>🤖 {{ r.nombre }}</strong>
            <span>📍 {{ r.ubicacion }} · {{ nombreHabitacion(r.ubicacion) }}</span>
          </router-link>
        </li>
      </ul>
    </section>
  </main>
</template>

<script>
import Saludo from '@/components/Saludo.vue'
import { store, cargarRobots, cargarHabitaciones, nombreHabitacion } from '@/store'

export default {
  name: 'InicioView',
  components: { Saludo },
  data() {
    return {
      store,
      nombre: '',
      color: '#6366f1',
      colores: ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899']
    }
  },
  computed: {
    mensaje() {
      const total = store.robots.length
      if (!total) return 'Te damos la bienvenida. Todavía no hay robots registrados.'
      return `Te damos la bienvenida. Hay ${total} ${total === 1 ? 'robot listo' : 'robots listos'} para guiarte por la casa.`
    },
    estadisticas() {
      const puertas = store.habitaciones.reduce((n, h) => n + h.conexiones.length, 0) / 2
      return [
        { etiqueta: 'Robots', valor: store.robots.length },
        { etiqueta: 'Habitaciones', valor: store.habitaciones.length },
        { etiqueta: 'Conexiones', valor: puertas }
      ]
    },
    accesos() {
      return [
        {
          to: '/robots',
          icono: '🤖',
          fondo: 'rgba(99, 102, 241, 0.14)',
          titulo: 'Gestionar robots',
          texto: 'Registrar, editar y eliminar'
        },
        {
          to: '/mapa',
          icono: '🗺️',
          fondo: 'rgba(168, 85, 247, 0.14)',
          titulo: 'Plano de la casa',
          texto: 'Ver y editar las conexiones'
        },
        {
          to: '/contacto',
          icono: '✉️',
          fondo: 'rgba(16, 185, 129, 0.14)',
          titulo: 'Contacto',
          texto: 'Envíanos tus comentarios'
        }
      ]
    }
  },
  created() {
    cargarRobots()
    cargarHabitaciones()
  },
  methods: {
    nombreHabitacion
  }
}
</script>

<style scoped>
.inicio {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.personalizar {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 24px;
  margin-top: 18px;
}
.personalizar label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
}
.personalizar input {
  padding: 10px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  min-width: 240px;
}
.personalizar input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.colores {
  display: flex;
  gap: 8px;
  height: 42px;
  align-items: center;
}
.color {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid transparent;
  cursor: pointer;
  box-shadow: 0 0 0 1px var(--border);
}
.color.activo {
  border-color: var(--surface);
  box-shadow: 0 0 0 2px var(--text);
}
.habitaciones {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 12px;
}
.hab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 16px 8px;
  border-radius: 14px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.hab-num {
  font-size: 30px;
  font-weight: 800;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.hab-nombre {
  font-weight: 600;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 16px;
}
.stat-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stat-num {
  font-size: 32px;
  font-weight: 800;
  background: linear-gradient(135deg, var(--primary), var(--accent));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.stat-lbl {
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  font-weight: 600;
}
.accesos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}
.acceso {
  display: flex;
  align-items: center;
  gap: 14px;
  text-decoration: none;
  color: inherit;
  transition: transform 0.15s, border-color 0.15s;
}
.acceso:hover {
  transform: translateY(-2px);
  border-color: rgba(99, 102, 241, 0.45);
}
.acceso-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  font-size: 22px;
  flex-shrink: 0;
}
.acceso h3 {
  margin: 0 0 2px;
  font-size: 16px;
}
.acceso p {
  margin: 0;
  font-size: 14px;
  color: var(--muted);
}
.flecha {
  margin-left: auto;
  color: var(--muted);
  font-size: 18px;
}
.muted {
  color: var(--muted);
}
.muted a {
  color: var(--primary);
}
.recientes {
  list-style: none;
  margin: 0;
  padding: 0;
}
.recientes li + li {
  border-top: 1px solid var(--border);
}
.recientes a {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 4px;
  color: inherit;
  text-decoration: none;
}
.recientes a:hover strong {
  color: var(--primary);
}
.recientes span {
  color: var(--muted);
  font-size: 14px;
}
</style>
