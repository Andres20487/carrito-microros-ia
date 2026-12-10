# GraphQL y Apollo Server

Parte práctica de la presentación [7 Graphql y apollo.pdf](../7%20Graphql%20y%20apollo.pdf), con el código actualizado donde el original usa librerías discontinuadas o falla. El ejemplo 6 conecta GraphQL con este proyecto.

| Ejemplo | Diapositivas | Qué muestra | Puerto | Comando |
|---------|--------------|-------------|--------|---------|
| [01_hola](01_hola/index.js) | 3 | GraphQL mínimo con Express y `buildSchema` | 4000 (`/graphql`) | `npm run hola` |
| [02_estudiantes](02_estudiantes/index.js) | 4 | Apollo Server con tipos anidados y un campo calculado (`promedio`) | 4001 | `npm run estudiantes` |
| [03_libros](03_libros/index.js) | 5 | Apollo Server básico y una consulta con argumento | 4002 | `npm run libros` |
| [04_rick_morty](04_rick_morty/index.js) | 6 | Convertir una API REST pública en GraphQL | 4003 | `npm run personajes` |
| [05_anime](05_anime/) | 7–11 | REST → GraphQL separado en `schema.js`, `resolver.js` e `index.js` (API Jikan) | 4004 | `npm run anime` |
| [06_casa](06_casa/) | 2 | Capa GraphQL sobre la API REST del proyecto: robots, plano y carrito | 4005 | `npm run casa` |
| [07_carrito](07_carrito/) | 2 | Todo el carrito (movimiento, IA, cámara, visión, OmniVLA) con **suscripciones en vivo** por WebSocket | 4006 (`/graphql`) | `npm run carrito` |

## Instalación y uso
Requiere Node.js 18 o superior. Desde esta carpeta:

```powershell
npm install
npm run libros
```
Abre la dirección que muestra la terminal (por ejemplo <http://localhost:4002>):
- En los ejemplos de Apollo (2 a 6) se abre **Apollo Sandbox**, un editor de consultas con autocompletado.
- En el ejemplo 1 se abre **GraphiQL**.
- Para cerrar el servidor: <kbd>Ctrl</kbd> + <kbd>C</kbd>.

**Extensión de VS Code** (la diapositiva 3 pide instalarla): busca *GraphQL: Syntax Highlighting* (GraphQL Foundation). Colorea los esquemas marcados con `#graphql` dentro de los archivos `.js`.

## Consultas de ejemplo
```graphql
# 02 estudiantes
{ estudiantes { nombre apellido direccion { ciudad } informeNotas { nota1 nota2 nota3 promedio } } }

# 04 Rick and Morty
{ character(id: 1) { name status origin } characters(page: 2) { name image } }

# 05 anime
{ anime(id: 1) { title episodes score genres { name } } }
```

### 06 casa: GraphQL sobre el proyecto
Necesita el backend de `01_fundamentos` corriendo (`npm run dev` en `01_fundamentos/backend`, puerto 3000). Se puede apuntar a otro backend con la variable `BACKEND_URL`.

En REST, obtener esto necesita varias peticiones (robots, plano y una por robot para sus recorridos). En GraphQL es una sola consulta, que además convierte los números de habitación en objetos:

```graphql
{
  robots {
    nombre
    ubicacion { nombre conexiones { nombre } }
    recorridos(limite: 1) { mensaje ruta { nombre } esp32 { estado } }
  }
  carrito { puente conectado }
}
```

Mutaciones (usan los mismos endpoints REST, así que el carrito y los LEDs se mueven de verdad):
```graphql
mutation { moverCarrito(accion: adelante) { accion ms resultado } }
mutation { ordenarCarrito(mensaje: "avanza 2 segundos y gira a la derecha") { pasos { accion ms resultado } } }
mutation { navegar(robotId: "<id>", mensaje: "quiero dormir") { ruta { nombre } esp32 { descripcion estado } } }
```

```
Cliente ─▶ Apollo (4005) ─▶ API REST del proyecto (3000) ─▶ MongoDB / puente ROS 2 / ESP32
```
- **Una sola petición del plano:** si una consulta usa muchas habitaciones, el plano se pide al REST una sola vez y se reutiliza.
- **Recorridos bajo demanda:** solo se piden si la consulta incluye ese campo.

### 07 carrito: consultas, mutaciones y suscripciones
Usa el backend (puerto 3000). La página **API del carrito** de la app (`/carrito-api`) lo usa para:
- ejecutar cada operación por REST o por GraphQL y comparar las dos peticiones;
- mostrar el estado y la actividad en vivo.

```graphql
query { carrito { conectado simulado reinicio camara { stream foto } } servicios { nombre disponible detalle } }

mutation { mover(accion: adelante) { accion ms resultado } }
mutation { ordenar(mensaje: "avanza 1 segundo y gira a la derecha") { pasos { accion ms resultado } } }
mutation { mirar(objetivo: "la botella", mover: false) { descripcion llegue pasos { accion } } }
mutation { navegarOmniVla(modo: lenguaje, instruccion: "la puerta", mover: false) { puntos { adelante izquierda } pasos { accion ms } } }

# Lenguaje natural → operación (no ejecuta nada; la página luego ejecuta la operación elegida)
query { interpretar(mensaje: "busca la botella pero no te muevas") { operacion valores explicacion } }
query { interpretar(mensaje: "échate para atrás", operacion: "mover") { valores } }

subscription { carritoCambio { conectado reinicio } }   # se conecta, se desconecta, se reinicia...
subscription { actividad { tipo operacion detalle } }   # cada operación que alguien ejecuta
```
- **Mutaciones de una sola operación:** `mirar` y `navegarOmniVla` toman la foto y la analizan en una sola mutación. En REST son dos peticiones.
- **Foto bajo demanda:** la foto (`camara { foto }`) solo se toma si la consulta la pide.
- **Cómo funciona `carritoCambio`:** el backend no avisa los cambios. El servidor lo consulta cada 1.5 s y publica solo cuando algo cambió; para el cliente, es una suscripción como cualquier otra.
- **Suscripciones en Apollo Sandbox:** en <http://localhost:4006/graphql> se pueden ejecutar desde el mismo editor.

Para probarlo **sin el carrito**, inicia el agente con el carrito simulado: `.\iniciar_agente.ps1 -Simulado` (ver [COMO_CORRER.md](../COMO_CORRER.md)).

## Pruebas
```powershell
npm test
```
19 pruebas, sin red (incluye 5 del GraphQL del carrito). Las APIs externas y el backend del proyecto se simulan. Los seis servidores también se probaron con peticiones HTTP reales:
- Rick and Morty respondió.
- El ejemplo 6 trajo los robots y recorridos reales de MongoDB.
- Jikan no se pudo confirmar en vivo: no respondía desde la red de prueba. El error se muestra de forma legible.

## Diferencias con el PDF
| Diapositiva | En el PDF | Problema | En este módulo |
|-------------|-----------|----------|----------------|
| 3 | `express-graphql` con `graphiql: true` | Ya no se mantiene | `graphql-http` (su reemplazo oficial) y GraphiQL desde un CDN |
| 3 | `npm install apollo-server-express apollo-server-core ...` pero el código usa `express-graphql` | Instala paquetes que el código no usa y le falta el que sí usa | Dependencias que corresponden al código |
| 4–6 | `apollo-server` y `server.listen()` | Apollo Server 3 llegó a fin de soporte en octubre de 2024 | `@apollo/server` 5 y `startStandaloneServer` |
| 4–6 | `require("node-fetch")` | Innecesario desde Node 18, que trae `fetch` | `fetch` nativo |
| 4 | El esquema solo tiene `nombre` | Los datos traen dirección, notas y carné que no se pueden consultar | Esquema completo, `estudiante(id)` y `promedio` calculado |
| 6 | `fetchCharacterById` definido pero sin usar | No hay forma de pedir un personaje | Consulta `character(id)` |
| 11 | URL `api/jikan.moe/anime/${id}/full` | Sin `https://` ni versión: la petición falla | `https://api.jikan.moe/v4/anime/${id}/full` |
| 11 | `return { mal_id: genre.mal_id, title: genre.title, ... }` | `genre` solo existe dentro del `map`: da error | Los datos salen de `animeData` |
| 12 | `graphql-fetch` | Su última versión es de diciembre de 2016 | No hace falta: un cliente puede usar `fetch` con `POST` |
