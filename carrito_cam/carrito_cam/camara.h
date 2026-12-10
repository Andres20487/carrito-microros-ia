// Cámara del ESP32-CAM (AI Thinker, sensor OV3660 del kit LAFVIN) y su servidor HTTP en la red WiFi
//   http://<ip>/        página con la imagen en vivo
//   http://<ip>/foto    una foto JPEG (la usan la visión con VML y OmniVLA)
//   http://<ip>/estado  JSON con IP, señal WiFi y estado del carrito
//   http://<ip>:81/stream  video MJPEG
#pragma once

bool iniciar_camara();
void iniciar_servidor_camara();
// Llamar desde loop(): apaga la cámara tras un rato sin fotos ni video, para que no se caliente
void apagar_camara_si_inactiva();

// Los define carrito_cam.ino para /estado
extern volatile bool agente_conectado;
extern volatile char accion_actual;
