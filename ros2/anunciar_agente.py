"""Anuncia el agente micro-ROS en la red local para que los ESP32 lo encuentren sin escribir la IP.

El hotspot del celular cambia la IP del PC. Este script envía cada 2 s un broadcast UDP
"microros-agente 8888" al puerto 8889 desde cada red del PC; el carrito usa la IP de donde
llegó el anuncio. Corre en Windows (no en Docker), porque el contenedor no puede emitir
broadcasts a la red del hotspot. Solo usa la librería estándar.

    py -3.11 ros2\\anunciar_agente.py
"""
import re
import socket
import subprocess
import time

PUERTO_ANUNCIOS = 8889
PUERTO_AGENTE = 8888
INTERVALO = 2.0
MENSAJE = f'microros-agente {PUERTO_AGENTE}'.encode()


def direcciones_locales():
    """IPv4 de las redes del PC, sin loopback ni direcciones automáticas 169.254.
    Se leen de ipconfig: socket.getaddrinfo no lista todas las redes en Windows (omitía el WiFi)."""
    salida = subprocess.run(['ipconfig'], capture_output=True, text=True, errors='ignore').stdout
    ips = set(re.findall(r'IPv4[^:\n]*:\s*(\d+\.\d+\.\d+\.\d+)', salida))
    return sorted(ip for ip in ips if not ip.startswith(('127.', '169.254.')))


def anunciar(ip):
    # Enviar desde cada IP hace que el broadcast salga por esa red (WiFi, cable, etc.)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.bind((ip, 0))
        s.sendto(MENSAJE, ('255.255.255.255', PUERTO_ANUNCIOS))


def main():
    print(f'Anunciando el agente micro-ROS en el puerto UDP {PUERTO_ANUNCIOS} (Ctrl+C para detener)')
    anteriores = None
    while True:
        ips = direcciones_locales()
        if ips != anteriores:
            print('Redes del PC:', ', '.join(ips))
            anteriores = ips
        for ip in ips:
            try:
                anunciar(ip)
            except OSError:
                pass  # la red pudo desaparecer (cable desconectado, cambio de WiFi)
        time.sleep(INTERVALO)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
