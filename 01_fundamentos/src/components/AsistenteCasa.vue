<template>
  <section class="card asistente">
    <div class="head">
      <div>
        <h2 class="card-title">Asistente de la casa</h2>
        <p class="card-subtitle">
          Dime qué vas a hacer y el ESP32 encenderá la luz de esa habitación. Di “me voy” para apagarlas.
        </p>
      </div>
      <div class="leds" aria-label="Estado de los LEDs del ESP32">
        <div class="led-estado" :class="{ on: leds.arriba !== 'off', parpadeo: leds.arriba === 'parpadeo' }">
          <!-- la clave cambia en cada señal para que la animación de parpadeo se repita -->
          <span :key="pulso" class="foco arriba"></span>
          <div>
            <strong>LED de arriba</strong>
            <small>{{ textoArriba }}</small>
          </div>
        </div>
        <div class="led-estado" :class="{ on: leds.abajo }">
          <span class="foco abajo"></span>
          <div>
            <strong>LED de abajo</strong>
            <small>{{ leds.abajo ? 'Sala' : 'Apagado' }}</small>
          </div>
        </div>
      </div>
    </div>

    <div v-if="historial.length" ref="mensajes" class="mensajes">
      <template v-for="m in historial" :key="m.id">
        <div class="burbuja user">{{ m.mensaje }}</div>
        <div class="burbuja casa" :class="{ fallo: m.error }">
          <template v-if="m.error">{{ m.error }}</template>
          <template v-else>
            {{ m.respuesta }}
            <span class="senal" :class="m.esp32.estado">
              💡 {{ m.esp32.descripcion }} · {{ estadosLed[m.esp32.estado] }}
            </span>
          </template>
        </div>
      </template>
    </div>

    <div class="sugerencias">
      <button v-for="s in sugerencias" :key="s" class="sugerencia" :disabled="enviando" @click="enviar(s)">
        {{ s }}
      </button>
    </div>

    <form class="entrada" @submit.prevent="enviar(texto)">
      <input v-model="texto" placeholder="Ej: quiero dormir · me voy a cepillar los dientes · me voy" :disabled="enviando" maxlength="500" />
      <button type="submit" class="btn btn-primary" :disabled="enviando || !texto.trim()">
        {{ enviando ? 'Enviando…' : 'Enviar' }}
      </button>
    </form>
  </section>
</template>

<script>
import { indicarEnCasa } from '@/services/casa'
import { mensajeDeError } from '@/services/api'

// Estado de cada LED según la última letra que confirmó el ESP32
const LEDS_POR_LETRA = {
  h: { arriba: 'on', abajo: false },
  s: { arriba: 'off', abajo: true },
  b: { arriba: 'parpadeo', abajo: false },
  x: { arriba: 'off', abajo: false }
}

let siguienteId = 0

export default {
  name: 'AsistenteCasa',
  data() {
    return {
      texto: '',
      enviando: false,
      historial: [],
      leds: { arriba: 'off', abajo: false },
      pulso: 0,
      sugerencias: ['Quiero dormir', 'Me voy a cepillar los dientes', 'Voy a ver televisión', 'Me voy'],
      estadosLed: {
        confirmado: 'confirmado',
        'sin-confirmar': 'enviado sin confirmación',
        'no-disponible': 'ESP32 no conectado'
      }
    }
  },
  computed: {
    textoArriba() {
      return { on: 'Habitación', parpadeo: 'Baño (parpadeó 2 veces)', off: 'Apagado' }[this.leds.arriba]
    }
  },
  methods: {
    async enviar(mensaje) {
      const contenido = (mensaje || '').trim()
      if (!contenido || this.enviando) return
      this.texto = ''
      this.enviando = true
      const entrada = { id: ++siguienteId, mensaje: contenido }
      try {
        const datos = await indicarEnCasa(contenido)
        this.historial.push({ ...entrada, ...datos })
        if (datos.esp32.estado !== 'no-disponible') {
          this.leds = { ...LEDS_POR_LETRA[datos.esp32.letra] }
          this.pulso++
        }
      } catch (err) {
        this.historial.push({ ...entrada, error: mensajeDeError(err) })
      } finally {
        this.enviando = false
        this.$nextTick(() => {
          const el = this.$refs.mensajes
          if (el) el.scrollTop = el.scrollHeight
        })
      }
    }
  }
}
</script>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px 24px;
}
.head .card-subtitle {
  margin-bottom: 12px;
}
.leds {
  display: flex;
  gap: 12px;
}
.led-estado {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  min-width: 150px;
}
.led-estado strong {
  display: block;
  font-size: 13px;
}
.led-estado small {
  color: var(--muted);
  font-size: 12px;
}
.foco {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--border);
  flex-shrink: 0;
  transition: background 0.2s, box-shadow 0.2s;
}
.led-estado.on .foco.arriba {
  background: #fde68a;
  box-shadow: 0 0 12px 3px rgba(253, 230, 138, 0.9);
}
.led-estado.on .foco.abajo {
  background: var(--danger);
  box-shadow: 0 0 12px 3px rgba(239, 68, 68, 0.6);
}
.led-estado.parpadeo .foco.arriba {
  animation: parpadeo 0.6s steps(1) 2 forwards;
}
@keyframes parpadeo {
  50% {
    background: var(--border);
    box-shadow: none;
  }
  100% {
    background: var(--border);
    box-shadow: none;
  }
}
.mensajes {
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 2px 12px;
}
.burbuja {
  max-width: 85%;
  padding: 8px 14px;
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
.burbuja.casa {
  align-self: flex-start;
  background: var(--bg);
  border: 1px solid var(--border);
  border-bottom-left-radius: 4px;
}
.burbuja.casa.fallo {
  border-color: rgba(239, 68, 68, 0.4);
  color: var(--danger);
}
.senal {
  display: block;
  width: fit-content;
  margin-top: 4px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: rgba(16, 185, 129, 0.12);
  color: var(--success);
}
.senal.sin-confirmar,
.senal.no-disponible {
  background: var(--surface);
  color: var(--muted);
  border: 1px solid var(--border);
}
.sugerencias {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.sugerencia {
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  padding: 6px 12px;
  border-radius: 999px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.sugerencia:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}
.entrada {
  display: flex;
  gap: 10px;
}
.entrada input {
  flex: 1;
  min-width: 0;
  padding: 11px 14px;
  border: 1.5px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
.entrada input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.15);
}
@media (max-width: 600px) {
  .leds {
    width: 100%;
  }
  .led-estado {
    flex: 1;
    min-width: 0;
  }
}
</style>
