#include "camara.h"

#include <Arduino.h>
#include <WiFi.h>
#include "esp_camera.h"
#include "esp_http_server.h"

// Pines de la cámara del ESP32-CAM AI Thinker
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22

// Si la imagen sale de cabeza o espejada, cambia estos valores
#define VOLTEAR_VERTICAL true
#define ESPEJO_HORIZONTAL false

// Cámara bajo demanda (apagarla tras CAMARA_INACTIVA_MS sin uso) DESACTIVADA: al dejar el sensor en bajo
// consumo (PWDN), el ESP32 arrancaba siempre en modo de carga ("waiting for download"): el sensor apagado
// mantiene en bajo la línea XCLK, que es el pin IO0 de arranque. Así el programa no corría y, con los pines
// IO14/IO15 en alto, las ruedas derechas giraban solas. Con false la cámara queda encendida, como antes.
#define CAMARA_BAJO_DEMANDA false
#define CAMARA_INACTIVA_MS 30000
#define FOTOS_DE_AJUSTE 3 // al encender, la exposición automática necesita unas imágenes para ajustarse

static camera_config_t config;
static bool encendida = false;
static volatile uint32_t ultimo_uso = 0;
static volatile int clientes_stream = 0;
// Los pedidos HTTP llegan en otra tarea: el mutex evita apagar la cámara mientras se toma una foto
static SemaphoreHandle_t mutex_camara = NULL;

static void preparar_configuracion() {
  config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  // 20 MHz, el valor con el que el carrito funcionó estable (la prueba con 10 MHz quedó sin verificar)
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  // VGA (640x480): suficiente para los modelos de visión y liviana para el WiFi
  config.frame_size = FRAMESIZE_VGA;
  config.jpeg_quality = 12;
  config.fb_count = 2;
  config.fb_location = CAMERA_FB_IN_PSRAM;
  // Siempre la imagen más reciente: una foto vieja haría que el modelo decida con la escena anterior
  config.grab_mode = CAMERA_GRAB_LATEST;
}

// Enciende la cámara si está apagada (con el mutex tomado)
static bool encender() {
  ultimo_uso = millis();
  if (encendida) return true;
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("No se pudo iniciar la cámara (error 0x%x)\n", err);
    return false;
  }
  sensor_t *s = esp_camera_sensor_get();
  s->set_vflip(s, VOLTEAR_VERTICAL);
  s->set_hmirror(s, ESPEJO_HORIZONTAL);
  if (s->id.PID == OV3660_PID) {
    // Ajustes del ejemplo CameraWebServer para el OV3660
    s->set_brightness(s, 1);
    s->set_saturation(s, -2);
  }
  for (int i = 0; i < FOTOS_DE_AJUSTE; i++) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (fb) esp_camera_fb_return(fb);
  }
  encendida = true;
  return true;
}

// Apaga la cámara: libera el driver y deja el sensor en bajo consumo (con el mutex tomado)
static void apagar() {
  esp_camera_deinit();
  pinMode(PWDN_GPIO_NUM, OUTPUT);
  digitalWrite(PWDN_GPIO_NUM, HIGH);
  encendida = false;
  Serial.println("Cámara apagada (se enciende al pedir una foto o el video)");
}

// Se llama desde loop(): apaga la cámara si nadie la usó en un rato
void apagar_camara_si_inactiva() {
  if (!CAMARA_BAJO_DEMANDA) return;
  if (!encendida || clientes_stream > 0 || millis() - ultimo_uso < CAMARA_INACTIVA_MS) return;
  if (xSemaphoreTake(mutex_camara, 0) != pdTRUE) return; // se está usando ahora mismo
  if (encendida && clientes_stream == 0) apagar();
  xSemaphoreGive(mutex_camara);
}

// Comprueba que la cámara funcione al arrancar y la deja apagada hasta que se pida una foto o el video.
// Importante: sin la red WiFi el carrito se queda esperándola en setup(), y si la cámara siguiera
// encendida nunca se apagaría (loop no corre): así fue como se calentó.
bool iniciar_camara() {
  preparar_configuracion();
  mutex_camara = xSemaphoreCreateMutex();
  xSemaphoreTake(mutex_camara, portMAX_DELAY);
  bool ok = encender();
  if (ok) {
    Serial.printf("Cámara lista (sensor 0x%x)\n", esp_camera_sensor_get()->id.PID);
    if (CAMARA_BAJO_DEMANDA) apagar();
  }
  xSemaphoreGive(mutex_camara);
  return ok;
}

// Toma una foto encendiendo la cámara si hace falta. Hay que devolverla con soltar_foto.
static camera_fb_t *tomar_foto() {
  xSemaphoreTake(mutex_camara, portMAX_DELAY);
  camera_fb_t *fb = encender() ? esp_camera_fb_get() : NULL;
  if (!fb) xSemaphoreGive(mutex_camara);
  return fb;
}

static void soltar_foto(camera_fb_t *fb) {
  esp_camera_fb_return(fb);
  ultimo_uso = millis();
  xSemaphoreGive(mutex_camara);
}

static const char *nombre_sensor() {
  if (!encendida) return "apagada";
  switch (esp_camera_sensor_get()->id.PID) {
    case OV2640_PID: return "OV2640";
    case OV3660_PID: return "OV3660";
    case OV5640_PID: return "OV5640";
    default: return "otro";
  }
}

// Ajusta la cámara en vivo, para probar qué se ve mejor sin cargar firmware:
//   /control?var=xclk&val=10   reloj en MHz (reinicia la cámara, sin apagar el sensor)
//   /control?var=calidad&val=10   y brillo, contraste, saturacion, nitidez, bpc, wpc, lenc, gamma, dcw,
//   awb, aec, agc, ganancia, vflip, espejo
static bool ajustar(const char *var, int val) {
  if (!strcmp(var, "xclk")) {
    if (val < 5 || val > 24) return false;
    esp_camera_deinit();
    encendida = false;
    config.xclk_freq_hz = val * 1000000;
    return encender();
  }
  if (!encender()) return false;
  sensor_t *s = esp_camera_sensor_get();
  if (!strcmp(var, "calidad")) return s->set_quality(s, val) == 0;
  if (!strcmp(var, "brillo")) return s->set_brightness(s, val) == 0;
  if (!strcmp(var, "contraste")) return s->set_contrast(s, val) == 0;
  if (!strcmp(var, "saturacion")) return s->set_saturation(s, val) == 0;
  if (!strcmp(var, "nitidez")) return s->set_sharpness(s, val) == 0;
  if (!strcmp(var, "bpc")) return s->set_bpc(s, val) == 0;        // corrige píxeles negros sueltos
  if (!strcmp(var, "wpc")) return s->set_wpc(s, val) == 0;        // corrige píxeles blancos sueltos
  if (!strcmp(var, "lenc")) return s->set_lenc(s, val) == 0;      // corrige el oscurecimiento en los bordes
  if (!strcmp(var, "gamma")) return s->set_raw_gma(s, val) == 0;
  if (!strcmp(var, "dcw")) return s->set_dcw(s, val) == 0;        // reduce la imagen promediando (menos ruido)
  if (!strcmp(var, "awb")) return s->set_whitebal(s, val) == 0;
  if (!strcmp(var, "aec")) return s->set_exposure_ctrl(s, val) == 0;
  if (!strcmp(var, "agc")) return s->set_gain_ctrl(s, val) == 0;
  if (!strcmp(var, "ganancia")) return s->set_gainceiling(s, (gainceiling_t)val) == 0;
  if (!strcmp(var, "vflip")) return s->set_vflip(s, val) == 0;
  if (!strcmp(var, "espejo")) return s->set_hmirror(s, val) == 0;
  return false;
}

static esp_err_t enviar_control(httpd_req_t *req) {
  char consulta[64], var[16], val[8];
  bool ok = httpd_req_get_url_query_str(req, consulta, sizeof(consulta)) == ESP_OK &&
            httpd_query_key_value(consulta, "var", var, sizeof(var)) == ESP_OK &&
            httpd_query_key_value(consulta, "val", val, sizeof(val)) == ESP_OK;
  if (ok) {
    xSemaphoreTake(mutex_camara, portMAX_DELAY);
    ok = ajustar(var, atoi(val));
    xSemaphoreGive(mutex_camara);
  }
  httpd_resp_set_type(req, "application/json");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, ok ? "{\"ok\":true}" : "{\"ok\":false}", HTTPD_RESP_USE_STRLEN);
}

// ---------- Servidor HTTP ----------

static esp_err_t enviar_foto(httpd_req_t *req) {
  camera_fb_t *fb = tomar_foto();
  if (!fb) {
    httpd_resp_send_500(req);
    return ESP_FAIL;
  }
  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);
  soltar_foto(fb);
  return res;
}

static esp_err_t enviar_estado(httpd_req_t *req) {
  char json[200];
  snprintf(json, sizeof(json), "{\"ip\":\"%s\",\"rssi\":%d,\"agente\":%s,\"accion\":\"%c\",\"sensor\":\"%s\",\"xclkMHz\":%d}",
           WiFi.localIP().toString().c_str(), WiFi.RSSI(), agente_conectado ? "true" : "false", accion_actual,
           nombre_sensor(), config.xclk_freq_hz / 1000000);
  httpd_resp_set_type(req, "application/json");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, json, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t enviar_inicio(httpd_req_t *req) {
  static const char html[] =
      "<!doctype html><html lang=es><meta charset=utf-8><meta name=viewport content='width=device-width'>"
      "<title>Carrito ESP32-CAM</title><body style='margin:0;background:#111;color:#eee;font-family:sans-serif;text-align:center'>"
      "<h3>Carrito ESP32-CAM</h3><img id=v style='max-width:100%'>"
      "<p><a style='color:#8af' href=/foto>Foto</a> · <a style='color:#8af' href=/estado>Estado</a></p>"
      "<script>v.src=location.protocol+'//'+location.hostname+':81/stream'</script></body></html>";
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_send(req, html, HTTPD_RESP_USE_STRLEN);
}

#define LIMITE "123456789000000000000987654321"
#define PAUSA_ENTRE_CUADROS_MS 40
static esp_err_t enviar_stream(httpd_req_t *req) {
  httpd_resp_set_type(req, "multipart/x-mixed-replace;boundary=" LIMITE);
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  char cabecera[64];
  // Mientras alguien mira el video la cámara no se apaga
  clientes_stream++;
  esp_err_t res = ESP_OK;
  while (res == ESP_OK) {
    camera_fb_t *fb = tomar_foto();
    if (!fb) {
      res = ESP_FAIL;
      break;
    }
    size_t n = snprintf(cabecera, sizeof(cabecera), "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n", fb->len);
    res = httpd_resp_send_chunk(req, "\r\n--" LIMITE "\r\n", strlen("\r\n--" LIMITE "\r\n"));
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, cabecera, n);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
    soltar_foto(fb);
    // Pausa entre cuadros: sin ella el video volvía a tomar la cámara al instante y un pedido de /foto
    // (visión, OmniVLA) esperaba para siempre ("The operation was aborted due to timeout").
    // También limita el video a unos 15 cuadros por segundo, que alcanzan y cargan menos el WiFi.
    vTaskDelay(pdMS_TO_TICKS(PAUSA_ENTRE_CUADROS_MS));
    // Si falla el envío, el cliente cerró la página
  }
  clientes_stream--;
  return res;
}

void iniciar_servidor_camara() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  httpd_handle_t servidor = NULL;
  if (httpd_start(&servidor, &config) == ESP_OK) {
    httpd_uri_t inicio = {"/", HTTP_GET, enviar_inicio, NULL};
    httpd_uri_t foto = {"/foto", HTTP_GET, enviar_foto, NULL};
    httpd_uri_t estado = {"/estado", HTTP_GET, enviar_estado, NULL};
    httpd_uri_t control = {"/control", HTTP_GET, enviar_control, NULL};
    httpd_register_uri_handler(servidor, &control);
    httpd_register_uri_handler(servidor, &inicio);
    httpd_register_uri_handler(servidor, &foto);
    httpd_register_uri_handler(servidor, &estado);
  }

  // El video va en otro puerto para que /foto responda aunque haya alguien mirando el stream
  config.server_port = 81;
  config.ctrl_port += 1;
  httpd_handle_t servidor_stream = NULL;
  if (httpd_start(&servidor_stream, &config) == ESP_OK) {
    httpd_uri_t stream = {"/stream", HTTP_GET, enviar_stream, NULL};
    httpd_register_uri_handler(servidor_stream, &stream);
  }
  Serial.printf("Cámara en http://%s/foto y http://%s:81/stream\n",
                WiFi.localIP().toString().c_str(), WiFi.localIP().toString().c_str());
}
