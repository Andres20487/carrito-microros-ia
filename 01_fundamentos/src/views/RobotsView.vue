<template>
  <main class="layout">
    <AsistenteCasa class="ancho-completo" />
    <RegistroRobot
      ref="formulario"
      class="form-col"
      :robot="enEdicion"
      :habitaciones="store.habitaciones"
      @registrado="agregar"
      @actualizado="actualizado"
      @cancelar="cancelarEdicion"
    />
    <ListaRobots
      :robots="store.robots"
      :cargando="store.cargando"
      :error="store.error"
      :seleccionado-id="enEdicion && enEdicion._id"
      @editar="editar"
      @eliminar="porEliminar = $event"
    />
  </main>

  <transition name="fade">
    <div v-if="porEliminar" class="modal-backdrop" @click.self="porEliminar = null">
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
        </div>
        <h3>¿Eliminar robot?</h3>
        <p>
          Se eliminará a <strong>{{ porEliminar.nombre }}</strong> ({{ porEliminar.codigo }}) junto con su historial de
          recorridos. Esta acción no se puede deshacer.
        </p>
        <div class="modal-actions">
          <button class="btn btn-ghost" @click="porEliminar = null">Cancelar</button>
          <button class="btn btn-danger" :disabled="eliminando" @click="eliminar">
            {{ eliminando ? 'Eliminando…' : 'Eliminar' }}
          </button>
        </div>
      </div>
    </div>
  </transition>
</template>

<script>
import RegistroRobot from '@/components/RegistroRobot.vue'
import ListaRobots from '@/components/ListaRobots.vue'
import AsistenteCasa from '@/components/AsistenteCasa.vue'
import { eliminarRobot } from '@/services/robots'
import { mensajeDeError } from '@/services/api'
import { store, cargarRobots, cargarHabitaciones, reemplazarRobot, notificar } from '@/store'

export default {
  name: 'RobotsView',
  components: { RegistroRobot, ListaRobots, AsistenteCasa },
  data() {
    return { store, enEdicion: null, porEliminar: null, eliminando: false }
  },
  watch: {
    // Permite llegar en modo edición desde el detalle: /robots?editar=<id>
    '$route.query.editar': {
      immediate: true,
      async handler(id) {
        if (!id) return
        await cargarRobots()
        const robot = store.robots.find((r) => r._id === id)
        if (robot) this.editar(robot)
      }
    }
  },
  created() {
    cargarRobots()
    cargarHabitaciones()
  },
  methods: {
    editar(robot) {
      this.enEdicion = robot
      if (window.matchMedia('(max-width: 900px)').matches) {
        this.$nextTick(() => this.$refs.formulario.$el.scrollIntoView({ behavior: 'smooth', block: 'start' }))
      }
    },
    cancelarEdicion() {
      this.enEdicion = null
      if (this.$route.query.editar) this.$router.replace({ query: {} })
    },
    agregar(robot) {
      store.robots.unshift(robot)
      notificar(`${robot.nombre} fue registrado`)
    },
    actualizado(robot) {
      reemplazarRobot(robot)
      this.cancelarEdicion()
      notificar(`${robot.nombre} fue actualizado`)
    },
    async eliminar() {
      const robot = this.porEliminar
      this.eliminando = true
      try {
        await eliminarRobot(robot._id)
        store.robots = store.robots.filter((r) => r._id !== robot._id)
        if (this.enEdicion && this.enEdicion._id === robot._id) this.cancelarEdicion()
        notificar(`${robot.nombre} fue eliminado`)
      } catch (err) {
        notificar(mensajeDeError(err), 'error')
      } finally {
        this.eliminando = false
        this.porEliminar = null
      }
    }
  }
}
</script>

<style scoped>
.ancho-completo {
  grid-column: 1 / -1;
}
</style>
