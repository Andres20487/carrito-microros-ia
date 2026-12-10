// Envío de los recorridos al servicio Python Flask (flask_service/app.py)
const FLASK_URL = () => (process.env.FLASK_URL || 'http://127.0.0.1:5000').replace(/\/$/, '')

const aPayload = (recorrido, robot) => ({
  id: String(recorrido._id),
  robotId: String(robot._id),
  robotNombre: robot.nombre,
  robotCodigo: robot.codigo,
  mensaje: recorrido.mensaje,
  origen: recorrido.origen,
  destino: recorrido.destino,
  ruta: recorrido.ruta,
  interpretacion: recorrido.interpretacion,
  fecha: recorrido.createdAt.toISOString()
})

// Devuelve true si Flask confirmó la recepción; nunca lanza error
async function enviarRecorrido(recorrido, robot) {
  try {
    const res = await fetch(`${FLASK_URL()}/api/recorridos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(aPayload(recorrido, robot)),
      signal: AbortSignal.timeout(5000)
    })
    if (!res.ok) {
      console.warn(`Flask rechazó el recorrido ${recorrido._id}: HTTP ${res.status}`)
      return false
    }
    return true
  } catch {
    return false
  }
}

module.exports = { enviarRecorrido, FLASK_URL }
