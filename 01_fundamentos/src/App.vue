<template>
  <header class="hero">
    <div class="hero-inner">
      <nav class="navbar">
        <router-link to="/" class="brand">
          <span class="brand-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="4" y="8" width="16" height="12" rx="3" />
              <path d="M12 8V4M9 14h.01M15 14h.01M2 13v3M22 13v3" />
            </svg>
          </span>
          Robots de la Casa
        </router-link>

        <div class="nav-links">
          <router-link
            v-for="link in enlaces"
            :key="link.to"
            :to="link.to"
            :class="{ 'router-link-active': link.to === '/robots' && $route.name === 'robot-detalle' }"
          >
            {{ link.texto }}
          </router-link>
        </div>
      </nav>

      <div class="page-title">
        <h1>{{ encabezado.titulo }}</h1>
        <p>{{ encabezado.subtitulo }}</p>
      </div>
    </div>
  </header>

  <router-view />

  <div class="toasts">
    <transition-group name="toast">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.tipo">
        <span class="toast-dot"></span>{{ t.mensaje }}
      </div>
    </transition-group>
  </div>
</template>

<script>
import { store } from './store'

const ENCABEZADOS = {
  inicio: ['Bienvenido', 'Robots que te guían por la casa: 1 Cocina · 2 Baño · 3 Garaje · 4 Sala · 5 Habitación'],
  robots: ['Robots', 'Registra, edita y elimina los robots de la casa'],
  'robot-detalle': ['Navegar con el robot', 'Dile dónde estás y a dónde vas; te responde con los números de la ruta'],
  mapa: ['Plano de la casa', 'Define qué habitaciones están conectadas entre sí'],
  carrito: ['Carrito', 'Dile al carrito que avance o gire; la IA traduce tu orden en movimientos'],
  simulador: ['Simulador', 'El carrito en una casa virtual: mapa en vivo, cámara virtual y las mismas operaciones que el carrito real'],
  'carrito-api': ['API del carrito', 'Cada operación del carrito por REST o por GraphQL, con su petición, su respuesta y el estado en vivo'],
  omnivla: ['OmniVLA', 'Navegación con un modelo visión-lenguaje-acción: la foto y la meta se convierten en una trayectoria'],
  estadisticas: ['Estadísticas', 'Recorridos procesados por el servicio Python Flask'],
  contacto: ['Contacto', '¿Tienes dudas o sugerencias? Escríbenos']
}

export default {
  name: 'App',
  data() {
    return {
      store,
      enlaces: [
        { to: '/', texto: 'Inicio' },
        { to: '/robots', texto: 'Robots' },
        { to: '/mapa', texto: 'Plano' },
        { to: '/carrito', texto: 'Carrito' },
        { to: '/omnivla', texto: 'OmniVLA' },
        { to: '/carrito-api', texto: 'API del carrito' },
        { to: '/simulador', texto: 'Simulador' },
        { to: '/estadisticas', texto: 'Estadísticas' },
        { to: '/contacto', texto: 'Contacto' }
      ]
    }
  },
  computed: {
    encabezado() {
      const [titulo, subtitulo] = ENCABEZADOS[this.$route.name] || ['', '']
      return { titulo, subtitulo }
    }
  }
}
</script>

<style>
:root {
  --primary: #6366f1;
  --primary-dark: #4f46e5;
  --accent: #a855f7;
  --bg: #f4f5fb;
  --surface: #ffffff;
  --border: #e5e7f0;
  --text: #1e1b3a;
  --muted: #6b7093;
  --danger: #ef4444;
  --success: #10b981;
  --radius: 16px;
  --shadow: 0 1px 2px rgba(30, 27, 58, 0.04), 0 8px 24px rgba(30, 27, 58, 0.06);
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f0e1a;
    --surface: #1a1930;
    --border: #2c2a48;
    --text: #ecebff;
    --muted: #9d9bc2;
    --shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 8px 24px rgba(0, 0, 0, 0.35);
  }
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ---------- Encabezado y navegación ---------- */
.hero {
  background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #c026d3 100%);
  color: #fff;
  padding: 18px 16px 110px;
  position: relative;
  overflow: hidden;
}
.hero::before,
.hero::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}
.hero::before {
  width: 420px;
  height: 420px;
  top: -200px;
  right: -120px;
}
.hero::after {
  width: 260px;
  height: 260px;
  bottom: -140px;
  left: -60px;
}
.hero-inner {
  max-width: 1180px;
  margin: 0 auto;
  position: relative;
  z-index: 1;
}
.navbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 34px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #fff;
  text-decoration: none;
  font-weight: 800;
  font-size: 17px;
  letter-spacing: -0.01em;
}
.brand-icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(6px);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.brand-icon svg {
  width: 22px;
  height: 22px;
}
.nav-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.18);
  padding: 4px;
  border-radius: 12px;
}
.nav-links a {
  color: rgba(255, 255, 255, 0.85);
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  padding: 7px 14px;
  border-radius: 9px;
  transition: background 0.15s, color 0.15s;
}
.nav-links a:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.nav-links a.router-link-active {
  background: #fff;
  color: var(--primary-dark);
}
.page-title h1 {
  margin: 0;
  font-size: clamp(24px, 4vw, 32px);
  font-weight: 800;
  letter-spacing: -0.02em;
}
.page-title p {
  margin: 6px 0 0;
  opacity: 0.85;
  font-size: 15px;
}

/* ---------- Layout ---------- */
.layout {
  max-width: 1180px;
  margin: -72px auto 48px;
  padding: 0 16px;
  display: grid;
  grid-template-columns: 380px 1fr;
  gap: 24px;
  align-items: start;
  position: relative;
  z-index: 2;
}
.form-col {
  position: sticky;
  top: 24px;
}
.page {
  max-width: 1180px;
  margin: -72px auto 48px;
  padding: 0 16px;
  position: relative;
  z-index: 2;
}
@media (max-width: 900px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .form-col {
    position: static;
  }
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 24px;
}
.card-title {
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 700;
}
.card-subtitle {
  margin: 0 0 20px;
  color: var(--muted);
  font-size: 14px;
}

/* ---------- Botones ---------- */
.btn {
  border: none;
  border-radius: 10px;
  padding: 11px 20px;
  font: inherit;
  font-weight: 600;
  font-size: 15px;
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.15s, background 0.15s, opacity 0.15s;
}
.btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.btn-primary {
  background: linear-gradient(135deg, var(--primary), var(--accent));
  color: #fff;
  box-shadow: 0 6px 16px rgba(99, 102, 241, 0.35);
}
.btn-primary:not(:disabled):hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 22px rgba(99, 102, 241, 0.45);
}
.btn-ghost {
  background: transparent;
  color: var(--text);
  border: 1px solid var(--border);
}
.btn-ghost:hover {
  background: var(--bg);
}
.btn-danger {
  background: var(--danger);
  color: #fff;
}
.btn-danger:not(:disabled):hover {
  background: #dc2626;
}

/* ---------- Modal ---------- */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 14, 26, 0.55);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
  z-index: 50;
}
.modal {
  background: var(--surface);
  border-radius: var(--radius);
  padding: 28px;
  max-width: 400px;
  width: 100%;
  text-align: center;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
}
.modal-icon {
  width: 52px;
  height: 52px;
  margin: 0 auto 12px;
  border-radius: 50%;
  background: rgba(239, 68, 68, 0.12);
  color: var(--danger);
  display: grid;
  place-items: center;
}
.modal-icon svg {
  width: 24px;
  height: 24px;
}
.modal h3 {
  margin: 0 0 8px;
}
.modal p {
  margin: 0 0 22px;
  color: var(--muted);
  line-height: 1.5;
}
.modal-actions {
  display: flex;
  gap: 10px;
  justify-content: center;
}

/* ---------- Toasts ---------- */
.toasts {
  position: fixed;
  bottom: 20px;
  right: 20px;
  left: 20px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  z-index: 60;
  pointer-events: none;
}
.toast {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #1e1b3a;
  color: #fff;
  padding: 12px 18px;
  border-radius: 12px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  font-size: 14px;
  font-weight: 500;
  max-width: 100%;
}
.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--success);
  flex-shrink: 0;
}
.toast.error .toast-dot {
  background: var(--danger);
}

/* ---------- Transiciones ---------- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
</style>
