"""Servicio Flask que recibe los recorridos de los robots y calcula estadísticas.

El backend de Node (Express) envía aquí cada recorrido justo después de guardarlo en MongoDB.
Flask los almacena en su propia base SQLite (recorridos.db) y expone:

    GET  /api/salud              -> comprobación de que el servicio está vivo
    POST /api/recorridos         -> recibe un recorrido (idempotente por "id")
    GET  /api/recorridos         -> lista recorridos (?robot=<id>&limite=50)
    GET  /api/estadisticas       -> resumen: habitaciones más transitadas, rutas más comunes, etc.
"""

import json
import os
import sqlite3
from collections import Counter
from datetime import datetime, timezone

from flask import Flask, g, jsonify, request

HABITACIONES = {1: "Cocina", 2: "Baño", 3: "Garaje", 4: "Sala", 5: "Habitación"}
DB_PATH = os.environ.get("FLASK_DB_PATH", os.path.join(os.path.dirname(__file__), "recorridos.db"))

app = Flask(__name__)
app.json.ensure_ascii = False  # tildes legibles en las respuestas JSON


# ---------- Base de datos ----------

def obtener_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def cerrar_db(_error):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def crear_tablas():
    with sqlite3.connect(DB_PATH) as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS recorridos (
                id             TEXT PRIMARY KEY,   -- _id del recorrido en MongoDB
                robot_id       TEXT NOT NULL,
                robot_nombre   TEXT,
                robot_codigo   TEXT,
                mensaje        TEXT,
                origen         INTEGER NOT NULL,
                destino        INTEGER NOT NULL,
                ruta           TEXT NOT NULL,      -- lista JSON, p. ej. "[1, 4]"
                pasos          INTEGER NOT NULL,
                interpretacion TEXT,
                fecha          TEXT NOT NULL,      -- fecha del recorrido (ISO 8601)
                recibido       TEXT NOT NULL       -- cuándo llegó a Flask
            )
            """
        )


def fila_a_dict(fila):
    datos = dict(fila)
    datos["ruta"] = json.loads(datos["ruta"])
    return datos


# ---------- Validación ----------

def validar_recorrido(datos):
    """Devuelve (recorrido_limpio, None) o (None, mensaje_de_error)."""
    if not isinstance(datos, dict):
        return None, "El cuerpo debe ser un objeto JSON"

    for campo in ("id", "robotId", "origen", "destino", "ruta", "fecha"):
        if datos.get(campo) in (None, ""):
            return None, f"Falta el campo '{campo}'"

    ruta = datos["ruta"]
    if not isinstance(ruta, list) or not ruta or any(n not in HABITACIONES for n in ruta):
        return None, "La ruta debe ser una lista de habitaciones del 1 al 5"
    if ruta[0] != datos["origen"] or ruta[-1] != datos["destino"]:
        return None, "La ruta debe empezar en el origen y terminar en el destino"

    return {
        "id": str(datos["id"]),
        "robot_id": str(datos["robotId"]),
        "robot_nombre": datos.get("robotNombre"),
        "robot_codigo": datos.get("robotCodigo"),
        "mensaje": datos.get("mensaje"),
        "origen": datos["origen"],
        "destino": datos["destino"],
        "ruta": json.dumps(ruta),
        "pasos": len(ruta) - 1,
        "interpretacion": datos.get("interpretacion"),
        "fecha": str(datos["fecha"]),
        "recibido": datetime.now(timezone.utc).isoformat(),
    }, None


# ---------- Rutas ----------

@app.get("/api/salud")
def salud():
    total = obtener_db().execute("SELECT COUNT(*) FROM recorridos").fetchone()[0]
    return jsonify(estado="ok", servicio="flask-recorridos", recorridos=total)


@app.post("/api/recorridos")
def recibir_recorrido():
    recorrido, error = validar_recorrido(request.get_json(silent=True))
    if error:
        return jsonify(error=error), 400

    db = obtener_db()
    existia = db.execute("SELECT 1 FROM recorridos WHERE id = ?", (recorrido["id"],)).fetchone()
    # INSERT OR REPLACE hace que reenviar el mismo recorrido no lo duplique
    db.execute(
        f"INSERT OR REPLACE INTO recorridos ({', '.join(recorrido)}) VALUES ({', '.join('?' * len(recorrido))})",
        tuple(recorrido.values()),
    )
    db.commit()
    guardado = db.execute("SELECT * FROM recorridos WHERE id = ?", (recorrido["id"],)).fetchone()
    return jsonify(fila_a_dict(guardado)), 200 if existia else 201


@app.get("/api/recorridos")
def listar_recorridos():
    limite = min(request.args.get("limite", 50, type=int), 500)
    robot = request.args.get("robot")
    consulta = "SELECT * FROM recorridos"
    parametros = []
    if robot:
        consulta += " WHERE robot_id = ?"
        parametros.append(robot)
    consulta += " ORDER BY fecha DESC LIMIT ?"
    parametros.append(limite)
    filas = obtener_db().execute(consulta, parametros).fetchall()
    return jsonify([fila_a_dict(f) for f in filas])


@app.get("/api/estadisticas")
def estadisticas():
    filas = [fila_a_dict(f) for f in obtener_db().execute("SELECT * FROM recorridos").fetchall()]

    # Cuántas veces se pasa por cada habitación (contando origen, intermedias y destino)
    visitas = Counter(n for f in filas for n in f["ruta"])
    destinos = Counter(f["destino"] for f in filas)
    rutas = Counter(" → ".join(map(str, f["ruta"])) for f in filas if f["pasos"] > 0)
    por_robot = Counter((f["robot_nombre"] or f["robot_id"]) for f in filas)
    interpretacion = Counter(f["interpretacion"] or "desconocida" for f in filas)

    def por_habitacion(contador):
        return [
            {"numero": n, "nombre": nombre, "total": contador.get(n, 0)}
            for n, nombre in HABITACIONES.items()
        ]

    return jsonify(
        total_recorridos=len(filas),
        pasos_promedio=round(sum(f["pasos"] for f in filas) / len(filas), 2) if filas else 0,
        visitas_por_habitacion=por_habitacion(visitas),
        destinos_por_habitacion=por_habitacion(destinos),
        rutas_mas_comunes=[{"ruta": r, "total": t} for r, t in rutas.most_common(5)],
        recorridos_por_robot=[{"robot": r, "total": t} for r, t in por_robot.most_common()],
        interpretacion=dict(interpretacion),
    )


crear_tablas()

if __name__ == "__main__":
    puerto = int(os.environ.get("FLASK_PORT", 5000))
    print(f"Base de datos SQLite: {DB_PATH}")
    # En Docker se usa FLASK_HOST=0.0.0.0 y FLASK_DEBUG=0; en el PC, solo local y con recarga automática
    app.run(
        host=os.environ.get("FLASK_HOST", "127.0.0.1"),
        port=puerto,
        debug=os.environ.get("FLASK_DEBUG", "1") == "1",
    )
