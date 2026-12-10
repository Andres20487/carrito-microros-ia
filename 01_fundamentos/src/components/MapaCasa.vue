<template>
  <svg class="mapa" viewBox="0 0 640 300" role="img" :aria-label="descripcion">
    <defs>
      <linearGradient id="grad-ruta" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#6366f1" />
        <stop offset="100%" stop-color="#a855f7" />
      </linearGradient>
    </defs>

    <!-- Conexiones (puertas) entre habitaciones -->
    <path
      v-for="c in conexiones"
      :key="c.clave"
      :d="c.trazo"
      class="conexion"
      :class="{ activa: c.enRuta }"
    />

    <!-- Habitaciones -->
    <g
      v-for="h in nodos"
      :key="h.numero"
      class="nodo"
      :class="{ 'en-ruta': h.paso != null, origen: h.paso === 0, destino: h.esDestino }"
      :transform="`translate(${h.x - 60}, ${h.y - 34})`"
    >
      <rect width="120" height="68" rx="16" />
      <text x="60" y="34" class="numero">{{ h.numero }}</text>
      <text x="60" y="54" class="nombre">{{ h.nombre }}</text>
      <g v-if="h.paso != null" :transform="'translate(108, -6)'">
        <circle r="13" class="paso" />
        <text y="5" class="paso-txt">{{ h.paso + 1 }}</text>
      </g>
      <text v-if="h.numero === ubicacion" x="-4" y="2" class="robot">🤖</text>
    </g>
  </svg>
</template>

<script>
// Posición fija de cada habitación en el dibujo
const POSICIONES = {
  3: { x: 80, y: 90 },
  1: { x: 240, y: 90 },
  4: { x: 400, y: 90 },
  5: { x: 560, y: 90 },
  2: { x: 400, y: 236 }
}

export default {
  name: 'MapaCasa',
  props: {
    habitaciones: { type: Array, required: true },
    ruta: { type: Array, default: () => [] },
    ubicacion: { type: Number, default: null }
  },
  computed: {
    nodos() {
      return this.habitaciones.map((h) => {
        const paso = this.ruta.indexOf(h.numero)
        return {
          ...h,
          ...POSICIONES[h.numero],
          paso: paso >= 0 ? paso : null,
          esDestino: this.ruta.length > 1 && this.ruta[this.ruta.length - 1] === h.numero
        }
      })
    },
    tramosRuta() {
      const tramos = new Set()
      for (let i = 1; i < this.ruta.length; i++) tramos.add(this.clave(this.ruta[i - 1], this.ruta[i]))
      return tramos
    },
    conexiones() {
      const vistas = new Map()
      for (const h of this.habitaciones) {
        for (const otra of h.conexiones) {
          const clave = this.clave(h.numero, otra)
          if (!vistas.has(clave) && POSICIONES[otra]) {
            vistas.set(clave, { clave, trazo: this.trazo(h.numero, otra), enRuta: this.tramosRuta.has(clave) })
          }
        }
      }
      return [...vistas.values()]
    },
    descripcion() {
      const puertas = this.conexiones.map((c) => c.clave).join(', ')
      return `Plano de la casa. Conexiones: ${puertas || 'ninguna'}`
    }
  },
  methods: {
    clave(a, b) {
      return a < b ? `${a}-${b}` : `${b}-${a}`
    },
    // Línea recta entre vecinos; curva si el tramo salta por encima de otra habitación
    trazo(a, b) {
      const p = POSICIONES[a]
      const q = POSICIONES[b]
      const salta = p.y === q.y && Math.abs(p.x - q.x) > 200
      if (!salta) return `M ${p.x} ${p.y} L ${q.x} ${q.y}`
      const curva = p.y - 40 - Math.abs(p.x - q.x) / 8
      return `M ${p.x} ${p.y - 34} Q ${(p.x + q.x) / 2} ${curva} ${q.x} ${q.y - 34}`
    }
  }
}
</script>

<style scoped>
.mapa {
  width: 100%;
  height: auto;
  display: block;
}
.conexion {
  fill: none;
  stroke: var(--border);
  stroke-width: 6;
  stroke-linecap: round;
  transition: stroke 0.3s;
}
.conexion.activa {
  stroke: url(#grad-ruta);
  stroke-width: 8;
  stroke-dasharray: 14 8;
  animation: avanzar 0.8s linear infinite;
}
@keyframes avanzar {
  to {
    stroke-dashoffset: -22;
  }
}
.nodo rect {
  fill: var(--surface);
  stroke: var(--border);
  stroke-width: 2;
  transition: fill 0.3s, stroke 0.3s;
}
.nodo.en-ruta rect {
  stroke: var(--primary);
  fill: color-mix(in srgb, var(--primary) 10%, var(--surface));
}
.nodo.origen rect {
  stroke: #f59e0b;
}
.nodo.destino rect {
  stroke: var(--success);
  fill: color-mix(in srgb, var(--success) 12%, var(--surface));
}
.numero {
  font-size: 24px;
  font-weight: 800;
  text-anchor: middle;
  fill: var(--text);
}
.nombre {
  font-size: 13px;
  font-weight: 600;
  text-anchor: middle;
  fill: var(--muted);
}
.paso {
  fill: var(--primary);
}
.paso-txt {
  font-size: 13px;
  font-weight: 700;
  text-anchor: middle;
  fill: #fff;
}
.robot {
  font-size: 24px;
}
</style>
