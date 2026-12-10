"""Casa virtual del carrito simulado: plano, choques y la cámara en primera persona.

La cámara usa raycasting (como los videojuegos en 2.5D): por cada columna de la imagen se lanza un rayo
desde el carrito y se dibuja la pared más cercana con la altura que corresponde a su distancia. Encima se
dibujan los muebles y los letreros como figuras planas que siempre miran a la cámara. Todo corre en CPU
con numpy y Pillow (~50 ms por imagen de 640x480), sin GPU.
"""
import io
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ANCHO, ALTO = 640, 480
CAMPO_VISION = math.radians(62)          # como la cámara del ESP32-CAM
ALTURA_CAMARA = 0.12                     # m: la cámara va baja, sobre el carrito
HORIZONTE = int(ALTO * 0.42)             # la cámara mira un poco hacia arriba
FOCAL = (ANCHO / 2) / math.tan(CAMPO_VISION / 2)
RADIO_CARRITO = 0.15
DISTANCIA_MAXIMA = 30.0
COLOR_TECHO = (232, 232, 228)
COLOR_PISO = (150, 112, 80)


def _fuente(tamano):
    for nombre in ('DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'arialbd.ttf'):
        try:
            return ImageFont.truetype(nombre, tamano)
        except OSError:
            pass
    return ImageFont.load_default()


def _dibujar_objeto(tipo, color, nombre):
    """Figura del mueble u objeto (RGBA), vista de frente, con su nombre debajo para que la IA lo reconozca."""
    img = Image.new('RGBA', (160, 200), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = tuple(color)
    oscuro = tuple(max(0, v - 60) for v in color)
    if tipo == 'botella':
        d.rectangle([62, 70, 98, 180], fill=c, outline=oscuro, width=3)
        d.rectangle([72, 35, 88, 72], fill=c, outline=oscuro, width=3)
        d.rectangle([70, 25, 90, 38], fill=(240, 240, 240))
    elif tipo == 'pelota':
        d.ellipse([30, 60, 130, 160], fill=c, outline=oscuro, width=4)
        d.arc([45, 75, 115, 145], 200, 290, fill=(255, 255, 255), width=5)
    elif tipo == 'cubo':
        d.rectangle([30, 60, 130, 160], fill=c, outline=oscuro, width=4)
        d.polygon([(30, 60), (55, 35), (155, 35), (130, 60)], fill=tuple(min(255, v + 30) for v in color), outline=oscuro)
    elif tipo == 'cama':
        d.rectangle([5, 95, 155, 160], fill=c, outline=oscuro, width=3)
        d.rectangle([10, 75, 70, 100], fill=(250, 250, 250), outline=oscuro, width=2)
        d.rectangle([0, 60, 8, 175], fill=(110, 80, 50))
    elif tipo == 'sofa':
        d.rectangle([10, 70, 150, 120], fill=c, outline=oscuro, width=3)
        d.rectangle([10, 110, 150, 160], fill=oscuro)
        d.rectangle([0, 90, 20, 165], fill=c)
        d.rectangle([140, 90, 160, 165], fill=c)
    elif tipo == 'nevera':
        d.rectangle([35, 5, 125, 190], fill=c, outline=(120, 120, 120), width=3)
        d.line([35, 70, 125, 70], fill=(120, 120, 120), width=3)
        d.rectangle([110, 25, 116, 55], fill=(90, 90, 90))
        d.rectangle([110, 85, 116, 130], fill=(90, 90, 90))
    elif tipo == 'mesa':
        d.rectangle([10, 70, 150, 85], fill=c)
        d.rectangle([20, 85, 32, 175], fill=oscuro)
        d.rectangle([128, 85, 140, 175], fill=oscuro)
    elif tipo == 'planta':
        d.rectangle([60, 130, 100, 185], fill=(170, 90, 50))
        for cx, cy in ((80, 70), (55, 95), (105, 95), (80, 110), (65, 50), (95, 50)):
            d.ellipse([cx - 25, cy - 25, cx + 25, cy + 25], fill=c)
    elif tipo == 'lampara':
        d.polygon([(50, 50), (110, 50), (95, 15), (65, 15)], fill=c, outline=oscuro)
        d.rectangle([77, 50, 83, 175], fill=(80, 80, 80))
        d.rectangle([60, 172, 100, 185], fill=(80, 80, 80))
    elif tipo == 'inodoro':
        d.rectangle([45, 30, 115, 95], fill=c, outline=(150, 150, 150), width=3)
        d.ellipse([30, 95, 130, 150], fill=c, outline=(150, 150, 150), width=3)
        d.rectangle([60, 140, 100, 185], fill=c, outline=(150, 150, 150), width=2)
    elif tipo == 'lavamanos':
        d.ellipse([20, 60, 140, 110], fill=c, outline=(150, 150, 150), width=3)
        d.rectangle([70, 105, 90, 185], fill=c, outline=(150, 150, 150), width=2)
        d.rectangle([76, 40, 84, 65], fill=(160, 160, 170))
    elif tipo == 'carro':
        d.rectangle([5, 90, 155, 150], fill=c, outline=oscuro, width=3)
        d.polygon([(35, 90), (55, 55), (115, 55), (135, 90)], fill=c, outline=oscuro)
        d.polygon([(45, 88), (60, 62), (110, 62), (125, 88)], fill=(170, 210, 240))
        d.ellipse([20, 130, 55, 165], fill=(30, 30, 30))
        d.ellipse([105, 130, 140, 165], fill=(30, 30, 30))
    else:
        d.rectangle([30, 60, 130, 180], fill=c)
    # Nombre en una etiqueta, para que el modelo de visión sepa qué es cada figura
    fuente = _fuente(18)
    ancho_texto = d.textlength(nombre.upper(), font=fuente)
    d.rectangle([80 - ancho_texto / 2 - 4, 186, 80 + ancho_texto / 2 + 4, 199], fill=(255, 255, 255, 230))
    d.text((80 - ancho_texto / 2, 183), nombre.upper(), fill=(20, 20, 20), font=fuente)
    return img


def _dibujar_letrero(texto):
    fuente = _fuente(40)
    ancho = int(ImageDraw.Draw(Image.new('RGB', (1, 1))).textlength(texto, font=fuente)) + 40
    img = Image.new('RGBA', (ancho, 70), (255, 255, 255, 255))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, ancho - 1, 69], outline=(40, 40, 40), width=4)
    d.text((20, 10), texto, fill=(30, 30, 30), font=fuente)
    return img


class Mundo:
    def __init__(self, ruta=Path(__file__).with_name('casa.json')):
        self.datos = json.loads(Path(ruta).read_text(encoding='utf-8'))
        self.alto_paredes = self.datos['alto_paredes']
        self.habitaciones = self.datos['habitaciones']
        self.paredes = np.array(self.datos['paredes'], dtype=float)  # (S, 4): x0, y0, x1, y1
        self.objetos = self.datos['objetos']
        self.sprites = [_dibujar_objeto(o['tipo'], o['color'], o['nombre']) for o in self.objetos]
        self.letreros = [(l, _dibujar_letrero(l['texto'])) for l in self.datos['letreros']]

    # ---------- Geometría ----------

    def habitacion_en(self, x, y):
        for h in self.habitaciones:
            if h['x0'] <= x <= h['x1'] and h['y0'] <= y <= h['y1']:
                return h
        return None

    def _rayos(self, x, y, angulos):
        """Distancia a la pared más cercana y punto de choque para cada ángulo (vectorizado con numpy)."""
        dx, dy = np.cos(angulos)[:, None], np.sin(angulos)[:, None]       # (R, 1)
        x0, y0, x1, y1 = (self.paredes[:, i][None, :] for i in range(4))   # (1, S)
        ex, ey = x1 - x0, y1 - y0
        denominador = dx * ey - dy * ex
        with np.errstate(divide='ignore', invalid='ignore'):
            t = ((x0 - x) * ey - (y0 - y) * ex) / denominador   # distancia sobre el rayo
            u = ((x0 - x) * dy - (y0 - y) * dx) / denominador   # posición sobre la pared (0 a 1)
        valido = (np.abs(denominador) > 1e-9) & (t > 1e-6) & (u >= 0) & (u <= 1)
        t = np.where(valido, t, np.inf)
        cercana = np.argmin(t, axis=1)
        distancia = np.minimum(t[np.arange(len(angulos)), cercana], DISTANCIA_MAXIMA)
        return distancia

    def distancia_adelante(self, x, y, rumbo_rad):
        """Lo que mediría un sensor ultrasónico: pared u objeto más cercano en línea recta, en metros."""
        d = float(self._rayos(x, y, np.array([rumbo_rad]))[0])
        for o in self.objetos:
            # Distancia al objeto si está delante, en un cono estrecho
            vx, vy = o['x'] - x, o['y'] - y
            adelante = vx * math.cos(rumbo_rad) + vy * math.sin(rumbo_rad)
            lateral = abs(-vx * math.sin(rumbo_rad) + vy * math.cos(rumbo_rad))
            if adelante > 0 and lateral < o['radio'] + RADIO_CARRITO:
                d = min(d, adelante - o['radio'])
        return d

    def choca(self, x, y):
        """True si el carrito, en (x, y), toca una pared o un objeto."""
        for x0, y0, x1, y1 in self.paredes:
            ex, ey = x1 - x0, y1 - y0
            largo2 = ex * ex + ey * ey
            u = 0.0 if largo2 == 0 else max(0.0, min(1.0, ((x - x0) * ex + (y - y0) * ey) / largo2))
            if math.hypot(x - (x0 + u * ex), y - (y0 + u * ey)) < RADIO_CARRITO:
                return True
        return any(math.hypot(x - o['x'], y - o['y']) < o['radio'] + RADIO_CARRITO for o in self.objetos)

    # ---------- Cámara ----------

    def foto(self, x, y, rumbo_grados, calidad=80):
        rumbo = math.radians(rumbo_grados)
        columnas = np.arange(ANCHO)
        # Ángulo de cada columna: la columna 0 es la izquierda de la imagen (rumbo + mitad del campo)
        desvio = np.arctan((ANCHO / 2 - columnas - 0.5) / FOCAL)
        angulos = rumbo + desvio
        distancia = self._rayos(x, y, angulos)
        perpendicular = distancia * np.cos(desvio)  # sin efecto ojo de pez
        zbuffer = perpendicular

        img = np.empty((ALTO, ANCHO, 3), dtype=np.uint8)
        img[:HORIZONTE] = COLOR_TECHO
        img[HORIZONTE:] = COLOR_PISO
        # Degradado del piso: más oscuro lejos (cerca del horizonte)
        filas = np.arange(HORIZONTE, ALTO)
        luz = (0.55 + 0.45 * (filas - HORIZONTE) / (ALTO - HORIZONTE))[:, None]
        img[HORIZONTE:] = (np.array(COLOR_PISO)[None, :] * luz).astype(np.uint8)[:, None, :]

        arriba = (HORIZONTE - (self.alto_paredes - ALTURA_CAMARA) * FOCAL / perpendicular).astype(int).clip(0, ALTO)
        abajo = (HORIZONTE + ALTURA_CAMARA * FOCAL / perpendicular).astype(int).clip(0, ALTO)
        # Color de la pared: el de la habitación desde la que se la mira
        for c in range(ANCHO):
            px = x + (distancia[c] - 0.05) * math.cos(angulos[c])
            py = y + (distancia[c] - 0.05) * math.sin(angulos[c])
            h = self.habitacion_en(px, py) or self.habitacion_en(x, y)
            base = np.array(h['color'] if h else (200, 200, 200), dtype=float)
            sombra = max(0.35, 1.0 - distancia[c] / 14)
            img[arriba[c]:abajo[c], c] = (base * sombra).astype(np.uint8)
            # Zócalo oscuro al pie de la pared
            zocalo = max(arriba[c], abajo[c] - max(1, int(0.08 * FOCAL / perpendicular[c])))
            img[zocalo:abajo[c], c] = (base * sombra * 0.55).astype(np.uint8)

        imagen = Image.fromarray(img)
        self._dibujar_figuras(imagen, x, y, rumbo, zbuffer)
        salida = io.BytesIO()
        imagen.save(salida, 'JPEG', quality=calidad)
        return salida.getvalue()

    def _dibujar_figuras(self, imagen, x, y, rumbo, zbuffer):
        """Muebles y letreros, del más lejano al más cercano, tapados por las paredes que tengan delante."""
        figuras = [(o['x'], o['y'], o['alto'], o['radio'] * 2, s, 0.0) for o, s in zip(self.objetos, self.sprites)]
        for l, s in self.letreros:
            # Los letreros van colgados en la pared, a 1.1 m del piso
            figuras.append((l['x'], l['y'], 0.35, 0.35 * s.width / s.height, s, 1.1))
        visibles = []
        for fx, fy, alto, ancho, sprite, elevacion in figuras:
            vx, vy = fx - x, fy - y
            profundidad = vx * math.cos(rumbo) + vy * math.sin(rumbo)
            if profundidad < 0.15:
                continue
            lateral = -vx * math.sin(rumbo) + vy * math.cos(rumbo)
            centro = ANCHO / 2 - lateral * FOCAL / profundidad
            visibles.append((profundidad, centro, alto, ancho, sprite, elevacion))
        for profundidad, centro, alto, ancho, sprite, elevacion in sorted(visibles, reverse=True):
            alto_px = int(alto * FOCAL / profundidad)
            ancho_px = int(ancho * FOCAL / profundidad)
            if alto_px < 3 or ancho_px < 3 or alto_px > 4 * ALTO:
                continue
            base_y = HORIZONTE + (ALTURA_CAMARA - elevacion) * FOCAL / profundidad
            x0 = int(centro - ancho_px / 2)
            y0 = int(base_y - alto_px)
            escalado = sprite.resize((ancho_px, alto_px))
            # Solo las columnas donde la figura está más cerca que la pared
            visible = [c for c in range(max(0, x0), min(ANCHO, x0 + ancho_px)) if zbuffer[c] > profundidad]
            if not visible:
                continue
            # Se pega por tramos continuos de columnas visibles
            inicio = previo = visible[0]
            for c in visible[1:] + [None]:
                if c is not None and c == previo + 1:
                    previo = c
                    continue
                recorte = escalado.crop((inicio - x0, 0, previo - x0 + 1, alto_px))
                imagen.paste(recorte, (inicio, y0), recorte)
                if c is not None:
                    inicio = previo = c

    def plano(self):
        """Datos para dibujar el mapa en la app."""
        return {
            'habitaciones': self.habitaciones,
            'paredes': self.datos['paredes'],
            'puertas': self.datos['puertas'],
            'objetos': [{k: o[k] for k in ('tipo', 'nombre', 'x', 'y', 'radio')} for o in self.objetos],
            'radioCarrito': RADIO_CARRITO
        }
