<template>
  <main class="page mapa-page">
    <section class="card">
      <h2 class="card-title">Plano actual</h2>
      <p class="card-subtitle">
        Las líneas son las puertas entre habitaciones. Los robots solo pueden pasar por ellas.
      </p>
      <MapaCasa :habitaciones="vistaPrevia" />
    </section>

    <section class="card">
      <h2 class="card-title">Editar conexiones</h2>
      <p class="card-subtitle">Activa las habitaciones que están conectadas entre sí (se puede pasar en ambos sentidos).</p>

      <div class="pares">
        <label v-for="p in posibles" :key="p.clave" class="par" :class="{ activo: seleccion.includes(p.clave) }">
          <input v-model="seleccion" type="checkbox" :value="p.clave" />
          <span class="nums">{{ p.a }} ↔ {{ p.b }}</span>
          <span class="nombres">{{ nombreHabitacion(p.a) }} – {{ nombreHabitacion(p.b) }}</span>
        </label>
      </div>

      <p v-if="aisladas.length" class="aviso">
        Sin conexión: {{ aisladas.map((n) => `${n} (${nombreHabitacion(n)})`).join(', ') }}. Los robots no podrán
        entrar ni salir de ahí.
      </p>

      <div class="acciones">
        <button class="btn btn-ghost" :disabled="guardando" @click="restablecer">Restablecer plano por defecto</button>
        <button class="btn btn-primary" :disabled="guardando || !hayCambios" @click="guardar">
          {{ guardando ? 'Guardando…' : 'Guardar cambios' }}
        </button>
      </div>
    </section>
  </main>
</template>

<script>
import MapaCasa from '@/components/MapaCasa.vue'
import { guardarConexiones, restablecerPlano } from '@/services/habitaciones'
import { mensajeDeError } from '@/services/api'
import { store, cargarHabitaciones, nombreHabitacion, notificar } from '@/store'

const clave = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`)

export default {
  name: 'MapaView',
  components: { MapaCasa },
  data() {
    return { store, seleccion: [], guardando: false }
  },
  computed: {
    posibles() {
      const nums = store.habitaciones.map((h) => h.numero)
      const pares = []
      for (let i = 0; i < nums.length; i++) {
        for (let j = i + 1; j < nums.length; j++) pares.push({ a: nums[i], b: nums[j], clave: clave(nums[i], nums[j]) })
      }
      return pares
    },
    guardadas() {
      const set = new Set()
      for (const h of store.habitaciones) for (const o of h.conexiones) set.add(clave(h.numero, o))
      return [...set].sort()
    },
    hayCambios() {
      return [...this.seleccion].sort().join() !== this.guardadas.join()
    },
    // Plano con las conexiones marcadas, aunque todavía no se hayan guardado
    vistaPrevia() {
      return store.habitaciones.map((h) => ({
        ...h,
        conexiones: this.seleccion
          .map((c) => c.split('-').map(Number))
          .filter(([a, b]) => a === h.numero || b === h.numero)
          .map(([a, b]) => (a === h.numero ? b : a))
      }))
    },
    aisladas() {
      return this.vistaPrevia.filter((h) => !h.conexiones.length).map((h) => h.numero)
    }
  },
  watch: {
    guardadas: {
      immediate: true,
      handler(valor) {
        this.seleccion = [...valor]
      }
    }
  },
  created() {
    cargarHabitaciones({ forzar: true })
  },
  methods: {
    nombreHabitacion,
    async guardar() {
      this.guardando = true
      try {
        const pares = this.seleccion.map((c) => c.split('-').map(Number))
        store.habitaciones = await guardarConexiones(pares)
        notificar('Plano guardado')
      } catch (err) {
        notificar(mensajeDeError(err), 'error')
      } finally {
        this.guardando = false
      }
    },
    async restablecer() {
      this.guardando = true
      try {
        store.habitaciones = await restablecerPlano()
        notificar('Plano restablecido')
      } catch (err) {
        notificar(mensajeDeError(err), 'error')
      } finally {
        this.guardando = false
      }
    }
  }
}
</script>

<style scoped>
.mapa-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.pares {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
}
.par {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto auto;
  column-gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.par input {
  grid-row: span 2;
  width: 18px;
  height: 18px;
  accent-color: var(--primary);
}
.par.activo {
  border-color: var(--primary);
  background: rgba(99, 102, 241, 0.08);
}
.nums {
  font-weight: 800;
  font-size: 16px;
}
.nombres {
  font-size: 13px;
  color: var(--muted);
}
.aviso {
  margin: 16px 0 0;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.12);
  color: #b45309;
  font-size: 14px;
}
.acciones {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}
</style>
