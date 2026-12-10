"""Puente HTTP -> ROS 2 para el ESP32-CAM y el carrito.

Corre dentro del contenedor del agente micro-ROS y permite que el backend Node
(01_fundamentos) hable con los ESP32 con un POST, sin instalar ROS 2 en Windows.

  GET  /salud    -> {"ok": true, "esp32Conectado": bool, "carritoConectado": bool,
                     "carritoCamara": "http://<ip>" | null, "carritoStream": url | null,
                     "carritoSimulado": bool, "carritoReinicio": str | null}
  POST /comando  {"letra": "h"} -> {"ok": true, "letra": "h", "confirmado": bool}
  POST /carrito  {"accion": "f", "ms": 1500}
                 -> {"ok": true, "resultado": "ok" | "obstaculo" | "error" | "sin-respuesta", "detalle": str}

"confirmado" es true cuando el ESP32-CAM devolvio la misma letra por /arduino_response.
/carrito publica "<id> <accion> <ms>" en /carrito/cmd y espera "<id> ..." en /carrito/estado,
que el carrito envia cuando termina el movimiento.
El carrito con camara (kit LAFVIN) publica "ip=<ip> camara=1" en /carrito/info cada 5 s:
de ahi sale carritoCamara, y si deja de llegar el carrito se da por desconectado.
"""
import itertools
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import rclpy
from rclpy.node import Node
from std_msgs.msg import Char, String

PUERTO = int(os.environ.get('PUENTE_PUERTO', '8765'))
ESPERA_CONFIRMACION = 2.0  # segundos
LETRAS_VALIDAS = set('hsbxra')
ACCIONES_CARRITO = set('fblrs')
MS_MAXIMO = 10000
INFO_VENCIDA = 15  # segundos sin /carrito/info para dar el carrito por desconectado


class PuenteNode(Node):
    def __init__(self):
        super().__init__('puente_http')
        self.publisher_ = self.create_publisher(Char, 'led_toggle', 10)
        self.create_subscription(Char, 'arduino_response', self.al_responder, 10)
        self.lock = threading.Lock()
        self.esperando = {}  # letra -> threading.Event

        self.pub_carrito = self.create_publisher(String, 'carrito/cmd', 10)
        self.create_subscription(String, 'carrito/estado', self.al_estado_carrito, 10)
        self.ids = itertools.count(1)
        self.esperando_carrito = {}  # id -> [threading.Event, respuesta]

        self.create_subscription(String, 'carrito/info', self.al_info_carrito, 10)
        self.info_carrito = None  # {'ip': str, 'camara': bool, 'hora': float}

    def al_info_carrito(self, msg):
        campos = dict(par.split('=', 1) for par in msg.data.split() if '=' in par)
        # foto y stream son opcionales: el carrito real no los envía (se arman con su IP);
        # el simulado sí, porque su cámara falsa está en otro puerto
        self.info_carrito = {'ip': campos.get('ip'), 'camara': campos.get('camara') == '1',
                             'reinicio': campos.get('reinicio'), 'foto': campos.get('foto'),
                             'stream': campos.get('stream'), 'hora': time.monotonic()}

    def info_vigente(self):
        info = self.info_carrito
        return info if info and time.monotonic() - info['hora'] < INFO_VENCIDA else None

    def camara_carrito(self):
        """(dirección base de la cámara, dirección del video) o (None, None)."""
        info = self.info_vigente()
        if not (info and info['camara'] and (info['foto'] or info['ip'])):
            return None, None
        base = info['foto'] or f"http://{info['ip']}"
        return base, info['stream'] or f'{base}:81/stream'

    def al_estado_carrito(self, msg):
        id_txt, _, resto = msg.data.partition(' ')
        with self.lock:
            espera = self.esperando_carrito.get(id_txt)
        if espera:
            espera[1] = resto
            espera[0].set()

    def carrito_conectado(self):
        # El agente puede conservar suscriptores de sesiones viejas; si el carrito alguna vez
        # envio /carrito/info, su vigencia es la prueba de que sigue conectado
        if self.info_carrito and not self.info_vigente():
            return False
        return self.count_subscribers('carrito/cmd') > 0

    def mover_carrito(self, accion, ms):
        id_txt = str(next(self.ids))
        espera = [threading.Event(), None]
        with self.lock:
            self.esperando_carrito[id_txt] = espera
        self.pub_carrito.publish(String(data=f'{id_txt} {accion} {ms}'))
        self.get_logger().info(f'Carrito: {id_txt} {accion} {ms}')
        # El carrito responde al terminar el movimiento
        espera[0].wait(ms / 1000 + 3)
        with self.lock:
            self.esperando_carrito.pop(id_txt, None)
        if espera[1] is None:
            return 'sin-respuesta', ''
        resultado, _, detalle = espera[1].partition(' ')
        return resultado, detalle

    def al_responder(self, msg):
        letra = chr(msg.data)
        with self.lock:
            evento = self.esperando.pop(letra, None)
        if evento:
            evento.set()

    def esp32_conectado(self):
        return self.count_subscribers('led_toggle') > 0

    def enviar(self, letra):
        evento = threading.Event()
        with self.lock:
            self.esperando[letra] = evento
        self.publisher_.publish(Char(data=ord(letra)))
        self.get_logger().info(f'Publicado: {letra}')
        confirmado = evento.wait(ESPERA_CONFIRMACION)
        with self.lock:
            self.esperando.pop(letra, None)
        return confirmado


def crear_handler(node):
    class Handler(BaseHTTPRequestHandler):
        def responder(self, status, datos):
            cuerpo = json.dumps(datos).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(cuerpo)))
            self.end_headers()
            self.wfile.write(cuerpo)

        def do_GET(self):
            if self.path == '/salud':
                camara, stream = node.camara_carrito()
                return self.responder(200, {
                    'ok': True,
                    'esp32Conectado': node.esp32_conectado(),
                    'carritoConectado': node.carrito_conectado(),
                    'carritoCamara': camara,
                    'carritoStream': stream,
                    'carritoSimulado': (node.info_vigente() or {}).get('ip') == 'simulado',
                    # Motivo del último reinicio del carrito con cámara (p. ej. "bajo-voltaje")
                    'carritoReinicio': (node.info_vigente() or {}).get('reinicio')
                })
            self.responder(404, {'error': 'Ruta no encontrada'})

        def do_POST(self):
            if self.path not in ('/comando', '/carrito'):
                return self.responder(404, {'error': 'Ruta no encontrada'})
            try:
                largo = int(self.headers.get('Content-Length', 0))
                datos = json.loads(self.rfile.read(largo) or b'{}')
                if not isinstance(datos, dict):
                    raise ValueError
            except ValueError:
                return self.responder(400, {'error': 'JSON no valido'})

            if self.path == '/carrito':
                accion = datos.get('accion', '')
                ms = datos.get('ms', 0)
                if accion not in ACCIONES_CARRITO or not isinstance(ms, int) or not 0 <= ms <= MS_MAXIMO:
                    return self.responder(400, {'error': 'Envia accion (f, b, l, r, s) y ms entre 0 y 10000'})
                resultado, detalle = node.mover_carrito(accion, ms)
                return self.responder(200, {'ok': True, 'resultado': resultado, 'detalle': detalle})

            letra = datos.get('letra', '')
            if letra not in LETRAS_VALIDAS:
                return self.responder(400, {'error': f'Letra no valida: {letra!r}'})
            confirmado = node.enviar(letra)
            self.responder(200, {'ok': True, 'letra': letra, 'confirmado': confirmado})

        def log_message(self, formato, *args):
            pass  # el nodo ya registra cada publicacion

    return Handler


def main():
    rclpy.init()
    node = PuenteNode()
    threading.Thread(target=rclpy.spin, args=(node,), daemon=True).start()

    servidor = ThreadingHTTPServer(('0.0.0.0', PUERTO), crear_handler(node))
    node.get_logger().info(f'Puente HTTP escuchando en el puerto {PUERTO}')
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()
        node.destroy_node()
        rclpy.shutdown()


if __name__ == '__main__':
    main()
