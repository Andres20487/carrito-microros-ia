// GraphQL del carrito (07_carrito) con el backend REST simulado
const { test, describe, before, after, mock } = require('node:test')
const assert = require('node:assert/strict')
const { graphql } = require('graphql')
const { schema } = require('../07_carrito')
const { pubsub } = require('../07_carrito/resolvers')

const FOTO = 'data:image/jpeg;base64,AAAA'
const llamadas = []

async function consultar(source, variableValues) {
  return JSON.parse(JSON.stringify(await graphql({ schema, source, variableValues, contextValue: {} })))
}

describe('07 carrito (backend REST simulado)', () => {
  before(() =>
    mock.method(globalThis, 'fetch', async (url, opciones = {}) => {
      const ruta = url.replace('http://127.0.0.1:3000/api', '')
      llamadas.push(`${opciones.method || 'GET'} ${ruta}`)
      const cuerpo = opciones.body ? JSON.parse(opciones.body) : null
      if (ruta === '/carrito/estado') {
        return Response.json({ puente: true, conectado: true, simulado: true, reinicio: 'simulado', camara: 'http://localhost:8766', stream: 'http://localhost:8766/stream' })
      }
      if (ruta === '/carrito/camara/foto') return Response.json({ imagen: FOTO })
      if (ruta === '/carrito/mover') return Response.json({ pasos: [{ accion: cuerpo.accion, ms: 1000 }], resultados: [{ resultado: 'ok' }] })
      if (ruta === '/carrito/ver') {
        assert.equal(cuerpo.imagen, FOTO)
        return Response.json({ descripcion: 'una botella', razon: 'está cerca', llegue: true, pasos: [], resultados: [], modeloIA: 'm' })
      }
      if (ruta === '/ia/estado') return Response.json({ configurado: true, modelo: 'openai/gpt-4o' })
      if (ruta === '/carrito/vision/estado') return Response.json({ disponible: false })
      if (ruta === '/omnivla/estado') throw new TypeError('fetch failed')
      return Response.json({ error: 'no' }, { status: 404 })
    })
  )
  after(() => mock.restoreAll())

  test('estado con cámara, y la foto solo se pide si la consulta la incluye', async () => {
    llamadas.length = 0
    const { data } = await consultar('{ carrito { conectado simulado camara { stream } } }')
    assert.deepEqual(data.carrito, { conectado: true, simulado: true, camara: { stream: 'http://localhost:8766/stream' } })
    assert.ok(!llamadas.includes('GET /carrito/camara/foto'))
    const conFoto = await consultar('{ carrito { camara { foto } } }')
    assert.equal(conFoto.data.carrito.camara.foto, FOTO)
  })

  test('un servicio caído no impide ver los demás', async () => {
    const { data } = await consultar('{ servicios { nombre disponible } }')
    assert.deepEqual(
      data.servicios.map((s) => s.disponible),
      [true, true, false, false]
    )
  })

  test('mirar toma la foto, la analiza y devuelve la decisión en una sola operación', async () => {
    llamadas.length = 0
    const { data } = await consultar('mutation { mirar(objetivo: "la botella", mover: false) { llegue descripcion foto pasos { accion } } }')
    assert.deepEqual(data.mirar, { llegue: true, descripcion: 'una botella', foto: FOTO, pasos: [] })
    assert.deepEqual(llamadas, ['GET /carrito/camara/foto', 'POST /carrito/ver'])
  })

  test('las mutaciones publican su actividad (inicio y fin)', async () => {
    // Se consumen los eventos uno a uno, como un cliente suscrito
    const eventos = []
    const iterador = pubsub.asyncIterableIterator('ACTIVIDAD')
    const recibidos = (async () => {
      for await (const { actividad } of iterador) {
        eventos.push(`${actividad.tipo} ${actividad.operacion}`)
        if (eventos.length === 2) break
      }
    })()
    await new Promise((r) => setTimeout(r, 20))
    const { data } = await consultar('mutation { mover(accion: derecha) { accion resultado } }')
    assert.deepEqual(data.mover, { accion: 'derecha', resultado: 'ok' })
    await recibidos
    assert.deepEqual(eventos, ['inicio mover', 'fin mover'])
  })

  test('OmniVLA en modo lenguaje sin instrucción es un error de entrada', async () => {
    const { errors } = await consultar('mutation { navegarOmniVla(modo: lenguaje) { objetivo } }')
    assert.equal(errors[0].extensions.code, 'BAD_USER_INPUT')
  })
})
