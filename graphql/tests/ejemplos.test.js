// Pruebas sin red: las APIs externas y el backend del proyecto se simulan
const { test, describe, before, after, mock } = require('node:test')
const assert = require('node:assert/strict')
const axios = require('axios')

// Ejecuta una operación en un ApolloServer sin abrir un puerto
async function consultar(server, query, variables) {
  const { body } = await server.executeOperation({ query, variables }, { contextValue: {} })
  // graphql-js crea objetos sin prototipo; JSON los deja como objetos normales para comparar
  return JSON.parse(JSON.stringify(body.singleResult))
}

describe('01 hola (Express + graphql-http)', () => {
  let servidor, url
  before(async () => {
    const { app } = require('../01_hola')
    servidor = app.listen(0)
    await new Promise((r) => servidor.once('listening', r))
    url = `http://127.0.0.1:${servidor.address().port}/graphql`
  })
  after(() => servidor.close())

  test('responde hello', async () => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ hello }' }) })
    assert.deepEqual(await res.json(), { data: { hello: 'Hello world!' } })
  })

  test('el navegador recibe GraphiQL', async () => {
    const res = await fetch(url, { headers: { Accept: 'text/html' } })
    assert.match(await res.text(), /graphiql/i)
  })
})

describe('02 estudiantes', () => {
  const { server } = require('../02_estudiantes')

  test('lista estudiantes con campos anidados y promedio calculado', async () => {
    const { data } = await consultar(server, '{ estudiantes { nombre direccion { ciudad } informeNotas { nota2 promedio } } }')
    assert.equal(data.estudiantes.length, 2)
    assert.deepEqual(data.estudiantes[1], { nombre: 'Josue', direccion: { ciudad: 'Bogota' }, informeNotas: { nota2: 4, promedio: 4.67 } })
  })

  test('busca por id y devuelve null si no existe', async () => {
    const q = 'query ($id: ID!) { estudiante(id: $id) { nombre } }'
    assert.equal((await consultar(server, q, { id: '619c3be28047776ab5118588' })).data.estudiante.nombre, 'Josue')
    assert.equal((await consultar(server, q, { id: 'no-existe' })).data.estudiante, null)
  })
})

describe('03 libros', () => {
  const { server } = require('../03_libros')

  test('books y booksByAuthor', async () => {
    const { data } = await consultar(server, '{ books { title } booksByAuthor(author: "crichton") { title } }')
    assert.equal(data.books.length, 2)
    assert.deepEqual(data.booksByAuthor, [{ title: 'Jurassic Park' }])
  })

  test('un campo inexistente es un error de validación', async () => {
    const { errors } = await consultar(server, '{ books { isbn } }')
    assert.match(errors[0].message, /isbn/)
  })
})

describe('04 Rick and Morty (REST simulado)', () => {
  const { server } = require('../04_rick_morty')
  const rick = { id: 1, name: 'Rick Sanchez', status: 'Alive', species: 'Human', origin: { name: 'Earth (C-137)', url: '' } }
  before(() =>
    mock.method(globalThis, 'fetch', async (url) => {
      if (url.endsWith('/character/1')) return Response.json(rick)
      if (url.includes('?page=1')) return Response.json({ results: [rick] })
      return new Response('{}', { status: 404 })
    })
  )
  after(() => mock.restoreAll())

  test('characters, character(id) y origin aplanado', async () => {
    const { data } = await consultar(server, '{ characters { name } character(id: 1) { name origin } nada: character(id: 9999) { name } }')
    assert.deepEqual(data, { characters: [{ name: 'Rick Sanchez' }], character: { name: 'Rick Sanchez', origin: 'Earth (C-137)' }, nada: null })
  })
})

describe('05 anime (Jikan simulado)', () => {
  const { server } = require('../05_anime')
  after(() => mock.restoreAll())

  test('arma el anime con sus géneros (los datos vienen de animeData, no de genre)', async () => {
    mock.method(axios, 'get', async (url) => {
      assert.equal(url, 'https://api.jikan.moe/v4/anime/1/full')
      return { data: { data: { mal_id: 1, title: 'Cowboy Bebop', episodes: 26, score: 8.75, year: 1998, genres: [{ mal_id: 1, name: 'Action', type: 'anime' }] } } }
    })
    const { data } = await consultar(server, '{ anime(id: 1) { mal_id title episodes genres { name } } }')
    assert.deepEqual(data.anime, { mal_id: 1, title: 'Cowboy Bebop', episodes: 26, genres: [{ name: 'Action' }] })
  })

  test('un id inexistente devuelve null', async () => {
    mock.method(axios, 'get', async () => Promise.reject(Object.assign(new Error('404'), { response: { status: 404 } })))
    const { data } = await consultar(server, '{ anime(id: 999999) { title } }')
    assert.equal(data.anime, null)
  })
})

describe('06 casa (backend REST simulado)', () => {
  const { server } = require('../06_casa')
  const habitaciones = [
    { numero: 1, nombre: 'Cocina', conexiones: [3, 4] },
    { numero: 2, nombre: 'Baño', conexiones: [4] },
    { numero: 3, nombre: 'Garaje', conexiones: [1] },
    { numero: 4, nombre: 'Sala', conexiones: [1, 2, 5] },
    { numero: 5, nombre: 'Habitación', conexiones: [4] }
  ]
  const robot = { _id: 'r1', nombre: 'Robi', codigo: 'R-1', ubicacion: 5 }
  const recorrido = { _id: 'x1', mensaje: 'quiero dormir', origen: 1, destino: 5, ruta: [1, 4, 5], createdAt: '2026-11-26T10:00:00Z' }
  const llamadas = []

  before(() =>
    mock.method(globalThis, 'fetch', async (url, opciones = {}) => {
      const ruta = url.replace('http://127.0.0.1:3000/api', '')
      llamadas.push(`${opciones.method || 'GET'} ${ruta}`)
      const cuerpo = opciones.body ? JSON.parse(opciones.body) : null
      if (ruta === '/habitaciones') return Response.json(habitaciones)
      if (ruta === '/robots') return Response.json([robot])
      if (ruta === '/robots/r1') return Response.json(robot)
      if (ruta === '/robots/r1/recorridos') return Response.json([recorrido, recorrido])
      if (ruta === '/robots/r1/navegar') {
        return cuerpo.mensaje ? Response.json({ recorrido, robot }) : Response.json({ error: 'Escribe a dónde quieres ir' }, { status: 400 })
      }
      if (ruta === '/carrito/estado') return Response.json({ puente: true, conectado: true })
      if (ruta === '/carrito/mover') return Response.json({ pasos: [{ accion: cuerpo.accion, ms: 1000 }], resultados: [{ resultado: 'ok' }], interpretacion: 'manual' })
      return Response.json({ error: 'Robot no encontrado' }, { status: 404 })
    })
  )
  after(() => mock.restoreAll())

  test('una consulta anidada reemplaza varias peticiones REST', async () => {
    llamadas.length = 0
    const { data, errors } = await consultar(
      server,
      `{ robots { nombre ubicacion { nombre conexiones { nombre } }
                  recorridos(limite: 1) { mensaje ruta { nombre } destino { nombre } } }
         carrito { conectado } }`
    )
    assert.equal(errors, undefined)
    assert.deepEqual(data.robots[0].ubicacion, { nombre: 'Habitación', conexiones: [{ nombre: 'Sala' }] })
    assert.deepEqual(data.robots[0].recorridos, [{ mensaje: 'quiero dormir', ruta: [{ nombre: 'Cocina' }, { nombre: 'Sala' }, { nombre: 'Habitación' }], destino: { nombre: 'Habitación' } }])
    assert.equal(data.carrito.conectado, true)
    // El plano se pidió una sola vez aunque muchos campos lo usan
    assert.equal(llamadas.filter((l) => l === 'GET /habitaciones').length, 1)
  })

  test('los recorridos solo se piden si el cliente los incluye', async () => {
    llamadas.length = 0
    await consultar(server, '{ robots { nombre } }')
    assert.deepEqual(llamadas, ['GET /robots'])
  })

  test('mutaciones moverCarrito y navegar', async () => {
    const { data } = await consultar(server, 'mutation { moverCarrito(accion: adelante) { accion ms resultado } navegar(robotId: "r1", mensaje: "quiero dormir") { destino { nombre } } }')
    assert.deepEqual(data, { moverCarrito: { accion: 'adelante', ms: 1000, resultado: 'ok' }, navegar: { destino: { nombre: 'Habitación' } } })
  })

  test('los errores del REST llegan como errores de GraphQL', async () => {
    const { errors } = await consultar(server, 'mutation { navegar(robotId: "r1", mensaje: "") { id } }')
    assert.equal(errors[0].message, 'Escribe a dónde quieres ir')
    assert.equal(errors[0].extensions.code, 'BAD_USER_INPUT')
  })

  test('un robot inexistente devuelve null', async () => {
    const { data } = await consultar(server, '{ robot(id: "nadie") { nombre } }')
    assert.equal(data.robot, null)
  })
})
