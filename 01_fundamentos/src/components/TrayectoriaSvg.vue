<template>
  <svg :viewBox="`0 0 ${ANCHO} ${ALTO}`" class="grafica" role="img" aria-label="Trayectoria calculada por OmniVLA">
    <line :x1="ANCHO / 2" y1="0" :x2="ANCHO / 2" :y2="ALTO" class="eje" />
    <polyline :points="trazo.linea" class="trayectoria" />
    <circle v-for="(p, i) in trazo.puntos" :key="i" :cx="p.x" :cy="p.y" :r="i === objetivo ? 6 : 3.5" :class="{ objetivo: i === objetivo }" />
    <polygon :points="`${ANCHO / 2 - 9},${ALTO - 6} ${ANCHO / 2 + 9},${ALTO - 6} ${ANCHO / 2},${ALTO - 24}`" class="carro" />
    <text x="8" y="16" class="escala">{{ trazo.metros }} m hasta arriba</text>
  </svg>
</template>

<script>
const ANCHO = 260
const ALTO = 220

// Carrito abajo al centro, adelante hacia arriba, izquierda a la izquierda
export default {
  name: 'TrayectoriaSvg',
  props: {
    puntos: { type: Array, required: true },
    objetivo: { type: Number, default: -1 }
  },
  data: () => ({ ANCHO, ALTO }),
  computed: {
    trazo() {
      const alcance = Math.max(1, ...this.puntos.map((p) => Math.max(p.adelante, Math.abs(p.izquierda) * 1.5)))
      const escala = (ALTO - 40) / alcance
      const enSvg = this.puntos.map((p) => ({ x: ANCHO / 2 - p.izquierda * escala, y: ALTO - 15 - p.adelante * escala }))
      return {
        puntos: enSvg,
        linea: [{ x: ANCHO / 2, y: ALTO - 15 }, ...enSvg].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
        metros: alcance.toFixed(1)
      }
    }
  }
}
</script>

<style scoped>
.grafica {
  width: 260px;
  max-width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.eje {
  stroke: var(--border);
  stroke-dasharray: 4 4;
}
.trayectoria {
  fill: none;
  stroke: var(--primary);
  stroke-width: 2.5;
}
circle {
  fill: var(--primary);
}
circle.objetivo {
  fill: var(--danger);
}
.carro {
  fill: var(--text);
}
.escala {
  fill: var(--muted);
  font-size: 11px;
}
</style>
