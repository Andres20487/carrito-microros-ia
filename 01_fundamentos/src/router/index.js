import { createRouter, createWebHistory } from 'vue-router'
import InicioView from '@/views/InicioView.vue'
import RobotsView from '@/views/RobotsView.vue'
import RobotDetalleView from '@/views/RobotDetalleView.vue'
import MapaView from '@/views/MapaView.vue'
import ContactoView from '@/views/ContactoView.vue'
import EstadisticasView from '@/views/EstadisticasView.vue'
import CarritoView from '@/views/CarritoView.vue'
import OmniVlaView from '@/views/OmniVlaView.vue'
import CarritoApiView from '@/views/CarritoApiView.vue'
import SimuladorView from '@/views/SimuladorView.vue'

const routes = [
  {
    path: '/',
    name: 'inicio',
    component: InicioView,
    meta: { titulo: 'Inicio' }
  },
  {
    path: '/robots',
    name: 'robots',
    component: RobotsView,
    meta: { titulo: 'Robots' }
  },
  {
    // Ruta dinámica: el :id llega a la vista como prop
    path: '/robots/:id',
    name: 'robot-detalle',
    component: RobotDetalleView,
    props: true,
    meta: { titulo: 'Navegar con el robot' }
  },
  {
    path: '/mapa',
    name: 'mapa',
    component: MapaView,
    meta: { titulo: 'Plano de la casa' }
  },
  {
    path: '/carrito',
    name: 'carrito',
    component: CarritoView,
    meta: { titulo: 'Carrito' }
  },
  {
    path: '/omnivla',
    name: 'omnivla',
    component: OmniVlaView,
    meta: { titulo: 'OmniVLA' }
  },
  {
    path: '/carrito-api',
    name: 'carrito-api',
    component: CarritoApiView,
    meta: { titulo: 'API del carrito' }
  },
  {
    path: '/simulador',
    name: 'simulador',
    component: SimuladorView,
    meta: { titulo: 'Simulador' }
  },
  {
    path: '/estadisticas',
    name: 'estadisticas',
    component: EstadisticasView,
    meta: { titulo: 'Estadísticas' }
  },
  {
    path: '/contacto',
    name: 'contacto',
    component: ContactoView,
    meta: { titulo: 'Contacto' }
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHistory(process.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.afterEach((to) => {
  document.title = `${to.meta.titulo} · Robots de la Casa`
})

export default router
