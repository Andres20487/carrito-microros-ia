<template>
  <section class="card">
    <div class="head">
      <div>
        <h2 class="card-title">Robots registrados</h2>
        <p class="card-subtitle">
          {{ filtrados.length }} de {{ robots.length }} {{ robots.length === 1 ? 'robot' : 'robots' }}
        </p>
      </div>
      <div class="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input v-model="busqueda" type="search" placeholder="Buscar por nombre, código o modelo…" />
      </div>
    </div>

    <div v-if="cargando" class="list">
      <div v-for="n in 3" :key="n" class="item skeleton">
        <div class="avatar"></div>
        <div class="sk-lines"><span></span><span></span></div>
      </div>
    </div>

    <div v-else-if="error" class="empty">
      <div class="empty-icon error">!</div>
      <h3>No se pudieron cargar los robots</h3>
      <p>{{ error }}</p>
    </div>

    <div v-else-if="!robots.length" class="empty">
      <div class="empty-icon">🤖</div>
      <h3>Aún no hay robots</h3>
      <p>Registra el primero con el formulario.</p>
    </div>

    <div v-else-if="!filtrados.length" class="empty">
      <h3>Sin resultados</h3>
      <p>Ningún robot coincide con “{{ busqueda }}”.</p>
    </div>

    <transition-group v-else name="list" tag="div" class="list">
      <article v-for="r in filtrados" :key="r._id" class="item" :class="{ selected: r._id === seleccionadoId }">
        <div class="avatar" :style="{ background: colorDe(r) }">🤖</div>

        <div class="info">
          <div class="name-row">
            <h3>
              <router-link :to="{ name: 'robot-detalle', params: { id: r._id } }" class="nombre-link">
                {{ r.nombre }}
              </router-link>
            </h3>
            <span class="badge">{{ r.codigo }}</span>
          </div>
          <div class="meta">
            <span class="ubicacion">📍 {{ r.ubicacion }} · {{ nombreHabitacion(r.ubicacion) }}</span>
            <span v-if="r.modelo">{{ r.modelo }}</span>
          </div>
        </div>

        <div class="item-actions">
          <router-link
            :to="{ name: 'robot-detalle', params: { id: r._id } }"
            class="btn btn-primary btn-sm"
            title="Hablar con el robot"
          >
            Navegar
          </router-link>
          <button class="icon-btn edit" title="Editar" @click="$emit('editar', r)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>
          <button class="icon-btn delete" title="Eliminar" @click="$emit('eliminar', r)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
            </svg>
          </button>
        </div>
      </article>
    </transition-group>
  </section>
</template>

<script>
import { nombreHabitacion } from '@/store'

const COLORES = [
  'linear-gradient(135deg, #6366f1, #a855f7)',
  'linear-gradient(135deg, #0ea5e9, #6366f1)',
  'linear-gradient(135deg, #10b981, #0ea5e9)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #ec4899, #8b5cf6)',
  'linear-gradient(135deg, #14b8a6, #22c55e)'
]

export default {
  name: 'ListaRobots',
  props: {
    robots: { type: Array, required: true },
    cargando: Boolean,
    error: String,
    seleccionadoId: { type: String, default: null }
  },
  emits: ['editar', 'eliminar'],
  data() {
    return { busqueda: '' }
  },
  computed: {
    filtrados() {
      const q = this.busqueda.trim().toLowerCase()
      if (!q) return this.robots
      return this.robots.filter((r) =>
        [r.nombre, r.codigo, r.modelo]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q))
      )
    }
  },
  methods: {
    nombreHabitacion,
    colorDe(r) {
      let hash = 0
      for (const c of r.codigo || r._id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
      return COLORES[hash % COLORES.length]
    }
  }
}
</script>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px 20px;
  margin-bottom: 4px;
}
.search {
  position: relative;
  flex: 1 1 240px;
  max-width: 340px;
}
.search svg {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  color: var(--muted);
}
.search input {
  width: 100%;
  padding: 10px 12px 10px 38px;
  border: 1.5px solid var(--border);
  border-radius: 999px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 14px;
}
.search input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: relative;
}
.item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.item:hover {
  border-color: rgba(99, 102, 241, 0.4);
  box-shadow: 0 6px 18px rgba(99, 102, 241, 0.08);
}
.item.selected {
  border-color: rgba(245, 158, 11, 0.7);
  background: rgba(245, 158, 11, 0.06);
}
.avatar {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  font-size: 22px;
  flex-shrink: 0;
  background: var(--border);
}
.info {
  flex: 1;
  min-width: 0;
}
.name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-bottom: 4px;
}
.name-row h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.nombre-link {
  color: inherit;
  text-decoration: none;
}
.nombre-link:hover {
  color: var(--primary);
  text-decoration: underline;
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
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: 13px;
  color: var(--muted);
}
.ubicacion {
  font-weight: 600;
  color: var(--text);
}
.item-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.btn-sm {
  padding: 7px 14px;
  font-size: 13px;
  text-decoration: none;
  margin-right: 4px;
}
.icon-btn {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: all 0.15s;
}
.icon-btn svg {
  width: 18px;
  height: 18px;
}
.edit:hover {
  color: var(--primary);
  background: rgba(99, 102, 241, 0.1);
  border-color: rgba(99, 102, 241, 0.25);
}
.delete:hover {
  color: var(--danger);
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(239, 68, 68, 0.25);
}
.empty {
  text-align: center;
  padding: 40px 16px;
  color: var(--muted);
}
.empty h3 {
  margin: 0 0 6px;
  color: var(--text);
  font-size: 17px;
}
.empty p {
  margin: 0;
}
.empty-icon {
  width: 64px;
  height: 64px;
  margin: 0 auto 14px;
  border-radius: 20px;
  background: rgba(99, 102, 241, 0.12);
  color: var(--primary);
  display: grid;
  place-items: center;
  font-size: 28px;
  font-weight: 800;
}
.empty-icon.error {
  background: rgba(239, 68, 68, 0.12);
  color: var(--danger);
}
.skeleton .avatar,
.sk-lines span {
  background: linear-gradient(90deg, var(--border) 25%, var(--bg) 50%, var(--border) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite;
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sk-lines span {
  height: 12px;
  border-radius: 6px;
  width: 45%;
}
.sk-lines span:last-child {
  width: 70%;
}
@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}
.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}
.list-leave-active {
  position: absolute;
  width: 100%;
}
.list-move {
  transition: transform 0.3s ease;
}
@media (max-width: 560px) {
  .item {
    flex-wrap: wrap;
  }
  .item-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .search {
    max-width: none;
  }
}
</style>
