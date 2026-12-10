<template>
  <form class="card" :class="{ editing: modoEdicion }" @submit.prevent="enviar">
    <div class="title-row">
      <h2 class="card-title">{{ modoEdicion ? 'Editar robot' : 'Nuevo robot' }}</h2>
      <span v-if="modoEdicion" class="mode-badge">Editando</span>
    </div>
    <p class="card-subtitle">
      <template v-if="modoEdicion">
        Modificando a <strong>{{ robot.nombre }}</strong>
      </template>
      <template v-else>Los campos marcados con * son obligatorios</template>
    </p>

    <div class="fields">
      <label class="field">
        <span>Nombre *</span>
        <input v-model.trim="form.nombre" placeholder="Robotín" required />
      </label>

      <div class="row">
        <label class="field">
          <span>Código *</span>
          <input v-model.trim="form.codigo" placeholder="RB-001" required />
        </label>
        <label class="field">
          <span>Modelo</span>
          <input v-model.trim="form.modelo" placeholder="Asistente X1" />
        </label>
      </div>

      <div class="field">
        <span>Ubicación actual *</span>
        <div class="habitaciones">
          <button
            v-for="h in habitaciones"
            :key="h.numero"
            type="button"
            class="hab"
            :class="{ activa: form.ubicacion === h.numero }"
            @click="form.ubicacion = h.numero"
          >
            <strong>{{ h.numero }}</strong>
            <small>{{ h.nombre }}</small>
          </button>
        </div>
      </div>
    </div>

    <transition name="fade">
      <p v-if="error" class="alert">{{ error }}</p>
    </transition>

    <div class="actions">
      <button v-if="modoEdicion" type="button" class="btn btn-ghost" :disabled="enviando" @click="$emit('cancelar')">
        Cancelar
      </button>
      <button type="submit" class="btn btn-primary submit" :disabled="enviando">
        <span v-if="enviando" class="spinner"></span>
        {{ textoBoton }}
      </button>
    </div>
  </form>
</template>

<script>
import { registrarRobot, actualizarRobot } from '@/services/robots'
import { mensajeDeError } from '@/services/api'

const formVacio = () => ({ nombre: '', codigo: '', modelo: '', ubicacion: 4 })

const formDesde = (r) => ({
  nombre: r.nombre || '',
  codigo: r.codigo || '',
  modelo: r.modelo || '',
  ubicacion: r.ubicacion ?? 4
})

export default {
  name: 'RegistroRobot',
  props: {
    // Robot a editar; null para registrar uno nuevo
    robot: { type: Object, default: null },
    habitaciones: { type: Array, required: true }
  },
  emits: ['registrado', 'actualizado', 'cancelar'],
  data() {
    return { form: formVacio(), enviando: false, error: '' }
  },
  computed: {
    modoEdicion() {
      return !!this.robot
    },
    textoBoton() {
      if (this.enviando) return 'Guardando…'
      return this.modoEdicion ? 'Guardar cambios' : 'Registrar robot'
    }
  },
  watch: {
    robot: {
      immediate: true,
      handler(r) {
        this.error = ''
        this.form = r ? formDesde(r) : formVacio()
      }
    }
  },
  methods: {
    async enviar() {
      this.error = ''
      this.enviando = true
      try {
        if (this.modoEdicion) {
          this.$emit('actualizado', await actualizarRobot(this.robot._id, this.form))
        } else {
          const robot = await registrarRobot(this.form)
          this.form = formVacio()
          this.$emit('registrado', robot)
        }
      } catch (err) {
        this.error = mensajeDeError(err)
      } finally {
        this.enviando = false
      }
    }
  }
}
</script>

<style scoped>
.editing {
  border-color: rgba(245, 158, 11, 0.6);
  box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.12), var(--shadow);
}
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.mode-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.15);
  color: #d97706;
}
.fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 18px;
}
.row {
  display: flex;
  gap: 12px;
}
.row > .field {
  flex: 1;
  min-width: 0;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field > span {
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
}
input {
  width: 100%;
  padding: 11px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 15px;
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
input::placeholder {
  color: var(--muted);
  opacity: 0.6;
}
input:focus {
  outline: none;
  border-color: var(--primary);
  background: var(--surface);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.habitaciones {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}
.hab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 2px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.hab strong {
  font-size: 18px;
}
.hab small {
  font-size: 11px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.hab:hover {
  border-color: var(--primary);
}
.hab.activa {
  border-color: var(--primary);
  background: rgba(99, 102, 241, 0.12);
  color: var(--primary);
}
.alert {
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(239, 68, 68, 0.1);
  color: var(--danger);
  font-size: 14px;
  font-weight: 500;
}
.actions {
  display: flex;
  gap: 10px;
}
.submit {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
