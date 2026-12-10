<template>
  <main class="page">
    <section class="card contacto">
      <transition name="fade" mode="out-in">
        <div v-if="enviadoPor" key="gracias" class="gracias">
          <div class="check">✓</div>
          <h2>¡Gracias, {{ enviadoPor }}!</h2>
          <p>Recibimos tu mensaje y te responderemos pronto al correo que nos dejaste.</p>
          <button class="btn btn-ghost" @click="enviadoPor = ''">Enviar otro mensaje</button>
        </div>

        <form v-else key="form" novalidate @submit.prevent="enviar">
          <h2 class="card-title">Escríbenos</h2>
          <p class="card-subtitle">Todos los campos marcados con * son obligatorios</p>

          <label class="field" :class="{ invalido: errores.nombre }">
            <span>Nombre *</span>
            <input v-model.trim="form.nombre" placeholder="Tu nombre" @blur="validarCampo('nombre')" />
            <small v-if="errores.nombre">{{ errores.nombre }}</small>
          </label>

          <label class="field" :class="{ invalido: errores.email }">
            <span>Correo electrónico *</span>
            <input v-model.trim="form.email" type="email" placeholder="tu@correo.com" @blur="validarCampo('email')" />
            <small v-if="errores.email">{{ errores.email }}</small>
          </label>

          <label class="field" :class="{ invalido: errores.mensaje }">
            <span>Mensaje</span>
            <textarea v-model.trim="form.mensaje" rows="4" placeholder="¿En qué podemos ayudarte?" @blur="validarCampo('mensaje')"></textarea>
            <small v-if="errores.mensaje">{{ errores.mensaje }}</small>
            <small v-else class="contador">{{ form.mensaje.length }}/1000</small>
          </label>

          <p v-if="errorServidor" class="alert">{{ errorServidor }}</p>

          <button type="submit" class="btn btn-primary" :disabled="enviando">
            {{ enviando ? 'Enviando…' : 'Enviar mensaje' }}
          </button>
        </form>
      </transition>
    </section>
  </main>
</template>

<script>
import { enviarContacto } from '@/services/contactos'
import { mensajeDeError } from '@/services/api'

const REGLAS = {
  nombre: (v) => (!v ? 'El nombre es obligatorio' : v.length < 2 ? 'El nombre es demasiado corto' : ''),
  email: (v) => (!v ? 'El correo es obligatorio' : !/^\S+@\S+\.\S+$/.test(v) ? 'El correo no es válido' : ''),
  mensaje: (v) => (v.length > 1000 ? 'El mensaje no puede superar 1000 caracteres' : '')
}

export default {
  name: 'ContactoView',
  data() {
    return {
      form: { nombre: '', email: '', mensaje: '' },
      errores: { nombre: '', email: '', mensaje: '' },
      enviando: false,
      errorServidor: '',
      enviadoPor: ''
    }
  },
  methods: {
    validarCampo(campo) {
      this.errores[campo] = REGLAS[campo](this.form[campo])
      return !this.errores[campo]
    },
    async enviar() {
      const valido = Object.keys(REGLAS).map(this.validarCampo).every(Boolean)
      if (!valido) return

      this.enviando = true
      this.errorServidor = ''
      try {
        await enviarContacto(this.form)
        this.enviadoPor = this.form.nombre
        this.form = { nombre: '', email: '', mensaje: '' }
      } catch (err) {
        this.errorServidor = mensajeDeError(err)
      } finally {
        this.enviando = false
      }
    }
  }
}
</script>

<style scoped>
.page {
  max-width: 620px;
}
form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.card-subtitle {
  margin-bottom: 4px;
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
input,
textarea {
  padding: 11px 12px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 15px;
  resize: vertical;
}
input:focus,
textarea:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
.invalido input,
.invalido textarea {
  border-color: var(--danger);
}
small {
  color: var(--danger);
  font-size: 13px;
}
small.contador {
  color: var(--muted);
  text-align: right;
}
.alert {
  margin: 0;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(239, 68, 68, 0.1);
  color: var(--danger);
}
.gracias {
  text-align: center;
  padding: 20px 0;
}
.check {
  width: 64px;
  height: 64px;
  margin: 0 auto 14px;
  border-radius: 50%;
  background: rgba(16, 185, 129, 0.15);
  color: var(--success);
  font-size: 30px;
  font-weight: 800;
  display: grid;
  place-items: center;
}
.gracias h2 {
  margin: 0 0 8px;
}
.gracias p {
  margin: 0 0 20px;
  color: var(--muted);
}
</style>
