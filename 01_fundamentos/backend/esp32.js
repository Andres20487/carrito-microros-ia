// Envío del destino al ESP32-CAM a través del puente HTTP → ROS 2 (esp32/ros2/puente_http.py)
// El puente publica la letra en /led_toggle y el ESP32 la confirma por /arduino_response.
const ESP32_URL = () => (process.env.ESP32_URL || 'http://127.0.0.1:8765').replace(/\/$/, '')

// Qué hace el ESP32 según la habitación de destino
const SENALES = {
  5: { letra: 'h', descripcion: 'LED de arriba encendido' },
  4: { letra: 's', descripcion: 'LED de abajo encendido' },
  2: { letra: 'b', descripcion: 'LED de arriba parpadea dos veces' }
}
const SIN_SENAL = { letra: 'x', descripcion: 'LEDs apagados (esta habitación no tiene LED)' }
const APAGADO = { letra: 'x', descripcion: 'LEDs apagados' }

const senalPara = (destino) => SENALES[destino] || SIN_SENAL

const indicarDestino = (destino) => enviar(senalPara(destino))
const apagarTodo = () => enviar(APAGADO)

// Devuelve { letra, descripcion, estado } con estado 'confirmado' | 'sin-confirmar' | 'no-disponible'; nunca lanza error
async function enviar({ letra, descripcion }) {
  try {
    const res = await fetch(`${ESP32_URL()}/comando`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ letra }),
      signal: AbortSignal.timeout(5000)
    })
    if (!res.ok) {
      console.warn(`El puente del ESP32 rechazó la letra ${letra}: HTTP ${res.status}`)
      return { letra, descripcion, estado: 'no-disponible' }
    }
    const { confirmado } = await res.json()
    return { letra, descripcion, estado: confirmado ? 'confirmado' : 'sin-confirmar' }
  } catch {
    return { letra, descripcion, estado: 'no-disponible' }
  }
}

module.exports = { indicarDestino, apagarTodo, senalPara, ESP32_URL }
