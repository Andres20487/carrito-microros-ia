"""Carrito simulado: se comporta como el firmware carrito_cam, pero dentro de una casa virtual.

Corre dentro del contenedor del agente (iniciar_agente.ps1 -Simulado) y habla el mismo protocolo ROS 2:
  /carrito/cmd    "<id> <accion> <ms>"  ->  /carrito/estado "<id> ok" | "<id> obstaculo <cm>" | "<id> interrumpido" | "<id> error"
  /carrito/info   cada 5 s, con la dirección de su cámara virtual
La casa (simulador/casa.json) es la de las 5 habitaciones del proyecto. El carrito avanza y gira con
velocidades parecidas al kit 4WD, choca con paredes y muebles, y frena ante un obstáculo a menos de 20 cm
(como el sensor ultrasónico del carrito anterior). Su cámara virtual dibuja lo que vería, en
http://localhost:8766/foto y /stream, así que la visión con IA y OmniVLA funcionan igual que con el real.

Además expone para la vista "Simulador" de la app:
  GET /estado          posición, rumbo, habitación, movimiento y recorrido
  GET /mundo           plano de la casa (habitaciones, paredes, puertas, objetos)
  GET /reiniciar[?habitacion=4]   vuelve al punto de partida o al centro de una habitación

No lo uses con el carrito real conectado: los dos responderían a las mismas órdenes.
"""
import json
import math
import os
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import rclpy
from rclpy.node import Node
from std_msgs.msg import String

sys.path.insert(0, str(Path(__file__).parent / 'simulador'))
from mundo import Mundo  # noqa: E402

PUERTO_CAMARA = int(os.environ.get('SIMULADOR_PUERTO', '8766'))
ACCIONES = set('fblrs')
MS_MAXIMO = 10000
# Mismas velocidades que supone el backend (carrito.js): 5 ms por grado y 2000 ms por metro
METROS_POR_S = 0.5
GRADOS_POR_S = 200
DISTANCIA_MINIMA = 0.20   # m: el "sensor ultrasónico" frena antes de esto
PASO_S = 0.02             # física a 50 Hz
CUADROS_POR_S = 8


class CarritoSimulado(Node):
    def __init__(self):
        super().__init__('carrito_node')
        self.mundo = Mundo()
        self.pub_estado = self.create_publisher(String, 'carrito/estado', 10)
        self.pub_info = self.create_publisher(String, 'carrito/info', 10)
        self.create_subscription(String, 'carrito/cmd', self.al_recibir, 10)
        self.create_timer(5.0, self.publicar_info)
        self.lock = threading.Lock()
        self.movimiento = None  # {'id', 'accion', 'fin'}
        self.reiniciar()
        threading.Thread(target=self.fisica, daemon=True).start()
        self.publicar_info()
        self.get_logger().info(f'Carrito simulado en la casa virtual; cámara en http://localhost:{PUERTO_CAMARA}')

    # ---------- Protocolo ROS 2 ----------

    def publicar_info(self):
        base = f'http://localhost:{PUERTO_CAMARA}'
        self.pub_info.publish(String(data=f'ip=simulado camara=1 reinicio=simulado foto={base} stream={base}/stream'))

    def responder(self, texto):
        self.pub_estado.publish(String(data=texto))
        self.get_logger().info(f'Estado: {texto}')

    def terminar(self, resultado):
        """Cierra el movimiento en curso (con el lock tomado)."""
        id_txt = self.movimiento['id']
        self.movimiento = None
        self.responder(f'{id_txt} {resultado}')

    def al_recibir(self, msg):
        partes = msg.data.split()
        id_txt = partes[0] if partes else '0'
        try:
            accion, ms = partes[1], int(partes[2]) if len(partes) > 2 else 0
        except (IndexError, ValueError):
            accion, ms = '', 0
        with self.lock:
            if accion not in ACCIONES:
                return self.responder(f'{id_txt} error')
            if self.movimiento:
                self.terminar('interrumpido')
            if accion == 's':
                return self.responder(f'{id_txt} ok')
            # Como el firmware: no arranca hacia adelante si ya tiene algo muy cerca
            if accion == 'f':
                cerca = self.mundo.distancia_adelante(self.x, self.y, math.radians(self.rumbo))
                if cerca < DISTANCIA_MINIMA:
                    return self.responder(f'{id_txt} obstaculo {cerca * 100:.1f}')
            segundos = min(max(ms, 100), MS_MAXIMO) / 1000
            self.movimiento = {'id': id_txt, 'accion': accion, 'fin': time.monotonic() + segundos}

    # ---------- Física ----------

    def fisica(self):
        while True:
            time.sleep(PASO_S)
            with self.lock:
                if not self.movimiento:
                    continue
                accion = self.movimiento['accion']
                if accion in 'lr':
                    self.rumbo = (self.rumbo + GRADOS_POR_S * PASO_S * (1 if accion == 'l' else -1)) % 360
                else:
                    rad = math.radians(self.rumbo)
                    if accion == 'f':
                        cerca = self.mundo.distancia_adelante(self.x, self.y, rad)
                        if cerca < DISTANCIA_MINIMA:
                            self.terminar(f'obstaculo {cerca * 100:.1f}')
                            continue
                    signo = 1 if accion == 'f' else -1
                    nx = self.x + signo * METROS_POR_S * PASO_S * math.cos(rad)
                    ny = self.y + signo * METROS_POR_S * PASO_S * math.sin(rad)
                    if self.mundo.choca(nx, ny):
                        self.terminar('obstaculo 0.0')
                        continue
                    self.x, self.y = nx, ny
                    ultimo = self.recorrido[-1]
                    if math.hypot(self.x - ultimo[0], self.y - ultimo[1]) > 0.05:
                        self.recorrido.append((round(self.x, 2), round(self.y, 2)))
                if time.monotonic() >= self.movimiento['fin']:
                    self.terminar('ok')

    def reiniciar(self, numero=None):
        inicio = self.mundo.datos['inicio']
        x, y, rumbo = inicio['x'], inicio['y'], inicio['rumbo']
        h = next((h for h in self.mundo.habitaciones if h['numero'] == numero), None)
        if h:
            x, y = self._punto_libre(h)
        with self.lock:
            if self.movimiento:
                self.terminar('interrumpido')
            self.x, self.y, self.rumbo = x, y, rumbo
            self.recorrido = deque([(x, y)], maxlen=500)

    def _punto_libre(self, h):
        """El centro de la habitación o, si hay un mueble ahí (el carro del Garaje), el punto libre más cercano."""
        cx, cy = (h['x0'] + h['x1']) / 2, (h['y0'] + h['y1']) / 2
        candidatos = [
            (h['x0'] + i * 0.1, h['y0'] + j * 0.1)
            for i in range(int((h['x1'] - h['x0']) / 0.1) + 1)
            for j in range(int((h['y1'] - h['y0']) / 0.1) + 1)
        ]
        libres = [(x, y) for x, y in candidatos if not self.mundo.choca(x, y)]
        # Con margen extra para que pueda girar sin rozar nada
        holgados = [(x, y) for x, y in libres if all(not self.mundo.choca(x + dx, y + dy) for dx, dy in ((0.15, 0), (-0.15, 0), (0, 0.15), (0, -0.15)))]
        opciones = holgados or libres or [(cx, cy)]
        return min(opciones, key=lambda p: math.hypot(p[0] - cx, p[1] - cy))

    # ---------- Consultas ----------

    def pose(self):
        with self.lock:
            return self.x, self.y, self.rumbo

    def estado(self):
        with self.lock:
            h = self.mundo.habitacion_en(self.x, self.y)
            return {
                'ip': 'simulado',
                'agente': True,
                'simulado': True,
                'accion': self.movimiento['accion'] if self.movimiento else 's',
                'x': round(self.x, 3),
                'y': round(self.y, 3),
                'rumbo': round(self.rumbo, 1),
                'habitacion': {'numero': h['numero'], 'nombre': h['nombre']} if h else None,
                'recorrido': list(self.recorrido)
            }

    def foto(self):
        x, y, rumbo = self.pose()
        return self.mundo.foto(x, y, rumbo)


def crear_handler(carrito):
    class Camara(BaseHTTPRequestHandler):
        def cabeceras(self, tipo, largo=None):
            self.send_response(200)
            self.send_header('Content-Type', tipo)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Cache-Control', 'no-store')
            if largo is not None:
                self.send_header('Content-Length', str(largo))
            self.end_headers()

        def json(self, datos):
            cuerpo = json.dumps(datos, ensure_ascii=False).encode()
            self.cabeceras('application/json; charset=utf-8', len(cuerpo))
            self.wfile.write(cuerpo)

        def do_GET(self):
            url = urlparse(self.path)
            if url.path == '/foto':
                datos = carrito.foto()
                self.cabeceras('image/jpeg', len(datos))
                return self.wfile.write(datos)
            if url.path == '/estado':
                return self.json(carrito.estado())
            if url.path == '/mundo':
                return self.json({**carrito.mundo.plano(), 'estado': carrito.estado()})
            if url.path == '/reiniciar':
                numero = parse_qs(url.query).get('habitacion', [None])[0]
                carrito.reiniciar(int(numero) if numero and numero.isdigit() else None)
                return self.json(carrito.estado())
            if url.path == '/stream':
                limite = 'simulador'
                self.cabeceras(f'multipart/x-mixed-replace;boundary={limite}')
                try:
                    while True:
                        datos = carrito.foto()
                        self.wfile.write(f'--{limite}\r\nContent-Type: image/jpeg\r\nContent-Length: {len(datos)}\r\n\r\n'.encode())
                        self.wfile.write(datos + b'\r\n')
                        time.sleep(1 / CUADROS_POR_S)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    return  # el navegador cerró la página
            self.send_response(404)
            self.end_headers()

        def log_message(self, formato, *args):
            pass

    return Camara


def main():
    rclpy.init()
    carrito = CarritoSimulado()
    servidor = ThreadingHTTPServer(('0.0.0.0', PUERTO_CAMARA), crear_handler(carrito))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    try:
        rclpy.spin(carrito)
    except KeyboardInterrupt:
        pass
    finally:
        servidor.shutdown()
        carrito.destroy_node()
        rclpy.shutdown()


if __name__ == '__main__':
    main()
