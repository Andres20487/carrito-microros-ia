# fundamentos_dist_paralela – Robots de la Casa

SPA en Vue 3 (Vue CLI + Vue Router) con backend Express/Mongoose sobre MongoDB Atlas.
Los robots guían al usuario por una casa de 5 habitaciones numeradas:

| N.º | Habitación |
|-----|------------|
| 1   | Cocina     |
| 2   | Baño       |
| 3   | Garaje     |
| 4   | Sala       |
| 5   | Habitación |

Le dices a un robot, por ejemplo, *"estoy en el baño y voy a la habitación"* y responde con los números
de las habitaciones por las que debes pasar: **2 → 4 → 5**.
También entiende lo que vas a hacer: *"quiero dormir"* → Habitación, *"me voy a cepillar los dientes"* → Baño.

Un **ESP32-CAM** con micro-ROS indica el destino con sus LEDs:

| Destino        | LED del ESP32-CAM                  | Letra en `/led_toggle` |
|----------------|------------------------------------|------------------------|
| 5 Habitación   | LED de arriba (flash) encendido    | `h` |
| 4 Sala         | LED de abajo (rojo) encendido      | `s` |
| 2 Baño         | LED de arriba parpadea dos veces   | `b` |
| Cocina, Garaje | Todo apagado                       | `x` |

## Cómo funciona
1. **Interpretar el mensaje**: [OpenRouter](https://openrouter.ai) extrae el origen y el destino de la frase.
   Si la IA no está configurada o falla, se usa un intérprete local por palabras clave.
   Si el mensaje no dice el origen, se parte de la ubicación actual del robot.
2. **Calcular la ruta**: el backend usa búsqueda en anchura (BFS) sobre el plano de la casa
   para encontrar el camino con menos pasos. La IA no decide la ruta, así que el resultado siempre es correcto.
3. El robot queda ubicado en el destino y el recorrido se guarda en MongoDB (colección `recorridos`).
4. **Node envía el destino al ESP32** por el puente HTTP → ROS 2 (`esp32/ros2/puente_http.py`, puerto 8765),
   que publica la letra en `/led_toggle` y espera la confirmación del ESP32 en `/arduino_response`.
   El resultado queda en el recorrido (`esp32.estado`: `confirmado`, `sin-confirmar` o `no-disponible`);
   si el ESP32 o el agente están apagados, la navegación funciona igual.
5. **Node envía el recorrido al servicio Python Flask**, que lo guarda en SQLite y calcula estadísticas.
   Si Flask está apagado, el recorrido queda pendiente (`enviadoAFlask: false`) y Node lo reenvía
   cada 30 s o desde el botón *Reenviar pendientes* de la vista Estadísticas.

```
Vue (8080) ──/api──▶ Node/Express (3000) ──▶ MongoDB Atlas
    │                      │
    │                      └──POST /api/recorridos──▶ Flask (5000) ──▶ SQLite
    └──/flask──────────────────────────────────────────▶ Flask (estadísticas)
```

Plano por defecto (editable en la vista **Plano**):

```
[3 Garaje] — [1 Cocina] — [4 Sala] — [5 Habitación]
                              |
                          [2 Baño]
```

## Cómo correr el proyecto

### Requisitos
- [Node.js](https://nodejs.org) 18 o superior.
- [Python](https://www.python.org) 3.10 o superior. En Windows se usa el lanzador `py`.
- Una cuenta de MongoDB Atlas y una API key de [OpenRouter](https://openrouter.ai/keys).

### 1. Clonar el repositorio (solo la primera vez)
```
git clone https://github.com/Andres20487/fundamentos_dist_paralela.git
cd fundamentos_dist_paralela
```

### 2. Crear los archivos de credenciales (solo la primera vez)
Estos archivos **no se suben a git**; cada persona crea los suyos.

**`atlas-credentials.env`** en la raíz del proyecto:
```
MONGODB_URI="mongodb+srv://usuario:contraseña@cluster0.xxxxx.mongodb.net"
```

**`backend/.env`** (copiar la plantilla y poner la clave):
```
copy backend\.env.example backend\.env
```
```
OPENROUTER_API_KEY=sk-or-v1-tu-clave
OPENROUTER_MODEL=openrouter/auto
```

### 3. Instalar dependencias (solo la primera vez)
Desde la raíz del proyecto:
```
npm install

cd backend
npm install
cd ..

cd flask_service
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd ..
```

### 4. Ejecutar (cada vez) – tres terminales, en este orden
Abre tres terminales (en VS Code: <kbd>Ctrl</kbd> + <kbd>ñ</kbd> y el botón **+**) y déjalas abiertas.

**Terminal 1 – Servicio Flask (Python)**
```
cd flask_service
.venv\Scripts\python app.py
```
Listo cuando muestra `Running on http://127.0.0.1:5000`.

**Terminal 2 – Backend (Node/Express)**
```
cd backend
npm run dev
```
Listo cuando muestra `API escuchando en http://localhost:3000`.

**Terminal 3 – Frontend (Vue)**
```
npm run serve
```
Listo cuando muestra `App running at: http://localhost:8080/`. Abre esa dirección en el navegador.

Para detener cualquier servicio: <kbd>Ctrl</kbd> + <kbd>C</kbd> en su terminal.

### 5. Probar
1. **Robots** → registra un robot → botón **Navegar**.
2. Escribe `estoy en la cocina y voy a la sala` → el robot responde **1 → 4**.
3. **Estadísticas** → aparecen los recorridos que recibió Flask.
4. Directo en Flask: <http://127.0.0.1:5000/api/recorridos> y <http://127.0.0.1:5000/api/estadisticas>.
5. En Atlas: **Browse Collections → casa_robots → recorridos** (campo `enviadoAFlask`).

### Problemas comunes
| Síntoma | Solución |
|---------|----------|
| "No se pudo conectar con el servidor" | El backend (terminal 2) no está corriendo |
| "El servicio Flask no responde" en Estadísticas | Flask (terminal 1) no está corriendo, o reinicia el frontend |
| `No se pudo iniciar el servidor` en el backend | Agrega tu IP en Atlas → **Network Access**, o revisa `atlas-credentials.env` |
| `vue-cli-service no se reconoce` / `Cannot find module` | Falta `npm install` en esa carpeta |
| `EADDRINUSE` (puerto en uso) | Ese servicio ya está abierto en otra terminal |
| VS Code no muestra cambios en Control de código fuente | `git config --global --add safe.directory <ruta-del-proyecto>` |

### ESP32-CAM (opcional)
Antes de las tres terminales, en la carpeta `esp32` (con Docker Desktop abierto):
```
.\iniciar_agente.ps1
```
Levanta el agente micro-ROS (UDP 8888) y el puente HTTP (8765). Luego enciende o reinicia el ESP32-CAM.
Ver `esp32/README.md` para cargar el firmware.

### Configuración opcional
- `FLASK_URL` en `backend/.env`: dirección de Flask (por defecto `http://127.0.0.1:5000`).
- `ESP32_URL` en `backend/.env`: dirección del puente del ESP32 (por defecto `http://127.0.0.1:8765`).
- `OMNIVLA_URL` y `OMNIVLA_MS_POR_METRO` en `backend/.env`: servicio OmniVLA (por defecto `http://127.0.0.1:7870`) y cuánto tarda el carrito en avanzar 1 m (por defecto 2000).
- `VML_URL` y `VML_MODELO` en `backend/.env`: servicio de visión (por defecto `http://127.0.0.1:7860`) y lista de modelos separada por comas; si uno falla se usa el siguiente (por defecto, cuatro modelos gratuitos con Gemma 4 primero).
- `FLASK_PORT` y `FLASK_DB_PATH`: puerto y archivo SQLite de Flask.
- El front redirige `/api` a Node y `/flask` a Flask (ver `vue.config.js`).

## Vistas (Vue Router)
| Ruta          | Vista            | Contenido                                              |
|---------------|------------------|--------------------------------------------------------|
| `/`           | InicioView       | Componente `Saludo` (props/v-bind), habitaciones, estadísticas |
| `/robots`     | RobotsView       | Asistente de la casa (LEDs del ESP32 sin elegir robot) y CRUD de robots |
| `/robots/:id` | RobotDetalleView | Ruta dinámica: chat con el robot, ruta en el plano, historial |
| `/mapa`       | MapaView         | Ver y editar las conexiones entre habitaciones         |
| `/carrito`    | CarritoView      | Órdenes en lenguaje natural (IA), control manual y visión con cámara (servicio `esp32/VML`) del carrito ESP32 |
| `/omnivla`    | OmniVlaView      | Navegación del carrito con OmniVLA-edge: foto + meta → trayectoria (ver `esp32/omnivla`) |
| `/estadisticas` | EstadisticasView | Estadísticas calculadas por Flask                    |
| `/contacto`   | ContactoView     | Formulario con validación y mensaje de agradecimiento  |

## API
| Método | Ruta                          | Descripción                                   |
|--------|-------------------------------|-----------------------------------------------|
| GET    | /api/robots                   | Lista robots                                  |
| GET    | /api/robots/:id               | Obtiene un robot                              |
| POST   | /api/robots                   | Registra un robot                             |
| PUT    | /api/robots/:id               | Actualiza un robot                            |
| DELETE | /api/robots/:id               | Elimina un robot y su historial               |
| POST   | /api/robots/:id/navegar       | `{ mensaje }` → ruta con los números a seguir |
| GET    | /api/robots/:id/recorridos    | Historial de recorridos del robot             |
| GET    | /api/habitaciones             | Plano de la casa                              |
| PUT    | /api/habitaciones             | `{ conexiones: [[1,4],[4,5],…] }` reemplaza el plano |
| POST   | /api/habitaciones/restablecer | Vuelve al plano por defecto                   |
| POST   | /api/casa/indicar             | `{ mensaje }` sin robot: enciende el LED del ESP32 según la actividad; "me voy" apaga todo |
| GET    | /api/carrito/estado           | Indica si el puente y el carrito están conectados |
| POST   | /api/carrito/ordenar          | `{ mensaje }` → la IA lo convierte en pasos y el carrito los ejecuta |
| POST   | /api/carrito/mover            | `{ accion }` (adelante, atras, izquierda, derecha, detener) |
| GET    | /api/carrito/vision/estado    | Indica si el servicio VML está corriendo y tiene clave |
| GET    | /api/omnivla/estado           | Indica si el servicio OmniVLA (esp32/omnivla) está corriendo y si el modelo cargó |
| POST   | /api/omnivla/navegar          | `{ imagen, modo, instruccion?, imagenObjetivo?, adelante?, izquierda?, reiniciar?, mover? }`: trayectoria de OmniVLA-edge y pasos del carrito |
| POST   | /api/omnivla/reiniciar        | Borra el historial de fotos de OmniVLA |
| POST   | /api/carrito/ver              | `{ imagen, objetivo?, mover? }`: VML describe la foto, decide hasta 3 pasos y el carrito los ejecuta |
| POST   | /api/contactos                | Guarda un mensaje de contacto                 |
| GET    | /api/ia/estado                | Indica si OpenRouter está configurado         |
| POST   | /api/flask/sincronizar        | Reenvía a Flask los recorridos pendientes     |

## API del servicio Flask (`flask_service/app.py`)
| Método | Ruta               | Descripción                                                  |
|--------|--------------------|--------------------------------------------------------------|
| GET    | /api/salud         | Estado del servicio                                          |
| POST   | /api/recorridos    | Recibe un recorrido (idempotente por `id`; reenviar no duplica) |
| GET    | /api/recorridos    | Lista recorridos (`?robot=<id>&limite=50`)                   |
| GET    | /api/estadisticas  | Habitaciones más transitadas, destinos, rutas más comunes, pasos promedio |

Base de datos `casa_robots`, colecciones `robots`, `habitaciones`, `recorridos` y `contactos`.
