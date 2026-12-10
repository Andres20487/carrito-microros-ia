import time
import rclpy
from rclpy.node import Node
from std_msgs.msg import Char

# Prueba de diagnostico: publica 'r' con pausas crecientes y cuenta respuestas de /arduino_response
rclpy.init()
node = Node('prueba_pausas')
pub = node.create_publisher(Char, 'led_toggle', 10)
respuestas = []
node.create_subscription(Char, 'arduino_response', lambda m: respuestas.append(time.time()), 10)

def esperar(seg):
    fin = time.time() + seg
    while time.time() < fin:
        rclpy.spin_once(node, timeout_sec=0.1)

esperar(3)
for pausa in [5, 30, 60, 5]:
    antes = len(respuestas)
    pub.publish(Char(data=114))
    esperar(3)
    print(f'envio tras pausa previa -> respuesta: {"SI" if len(respuestas) > antes else "NO"}', flush=True)
    print(f'esperando {pausa}s...', flush=True)
    esperar(pausa)
node.destroy_node()
rclpy.shutdown()
