<template>
  <div class="saludo" :style="{ '--saludo-color': color }">
    <span class="emoji" aria-hidden="true">{{ emoji }}</span>
    <div>
      <h2>{{ momentoDelDia }}, {{ nombre || 'visitante' }}</h2>
      <p>{{ mensaje }}</p>
    </div>
  </div>
</template>

<script>
export default {
  // El nombre "Saludo" lo pide la actividad 2 del PDF
  // eslint-disable-next-line vue/multi-word-component-names
  name: 'Saludo',
  props: {
    nombre: { type: String, default: '' },
    mensaje: { type: String, default: 'Te damos la bienvenida al sistema de robots de la casa.' },
    color: { type: String, default: '#6366f1' }
  },
  computed: {
    hora() {
      return new Date().getHours()
    },
    momentoDelDia() {
      if (this.hora < 12) return 'Buenos días'
      if (this.hora < 19) return 'Buenas tardes'
      return 'Buenas noches'
    },
    emoji() {
      if (this.hora < 12) return '☀️'
      if (this.hora < 19) return '🌤️'
      return '🌙'
    }
  }
}
</script>

<style scoped>
.saludo {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 20px;
  border-radius: 14px;
  border-left: 5px solid var(--saludo-color);
  background: color-mix(in srgb, var(--saludo-color) 10%, transparent);
  transition: border-color 0.2s, background 0.2s;
}
.emoji {
  font-size: 34px;
  line-height: 1;
}
h2 {
  margin: 0 0 4px;
  font-size: 20px;
  color: var(--saludo-color);
}
p {
  margin: 0;
  color: var(--muted);
}
</style>
