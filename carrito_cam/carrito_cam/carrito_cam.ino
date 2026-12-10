// Nodo micro-ROS para el kit LAFVIN "ESP32 Camera 4WD Robot Car" (ESP32-CAM + L298N + 4 motores), sobre WiFi/UDP.
// Mismo protocolo que el carrito anterior (carrito/carrito_microros), así que el backend no cambia:
//
//  - Suscriptor  /carrito/cmd     (std_msgs/String): "<id> <accion> <ms>"
//      accion: f adelante, b atras, l izquierda, r derecha, s detener
//  - Publicador  /carrito/estado  (std_msgs/String): "<id> ok", "<id> interrumpido" o "<id> error"
//  - Publicador  /carrito/info    (std_msgs/String): "ip=<ip> camara=<0|1>" cada 5 s, para que el
//      puente sepa dónde pedir las fotos
//
// La IP del agente no hace falta escribirla: el carrito la descubre con los anuncios del PC (ver setup_wifi).
//
// Diferencias con el carrito anterior: no hay sensor ultrasónico (no frena ante obstáculos) y
// la cámara se sirve por HTTP (ver camara.cpp).
// Placa: AI Thinker ESP32-CAM (esp32:esp32:esp32cam), core ESP32 2.0.17, micro_ros_arduino v2.0.7-humble.

#include <micro_ros_arduino.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include <Preferences.h>
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"
#include <rcl/rcl.h>
#include <rclc/rclc.h>
#include <rclc/executor.h>
#include <std_msgs/msg/string.h>
#include "camara.h"

// Credenciales WiFi (red de 2.4 GHz, la misma a la que está conectado el PC)
// Red WiFi: copia wifi_secreto.h.example como wifi_secreto.h y pon tu red (ese archivo no se sube a git)
#include "wifi_secreto.h"

// IP del PC donde corre el agente micro-ROS (Docker) y puerto UDP.
// Solo es la IP inicial: el hotspot cambia la IP del PC, así que el carrito escucha los anuncios
// de ros2/anunciar_agente.py (puerto 8889) y usa la IP de donde llegan. La última se guarda en memoria.
char agent_ip[] = "192.168.137.251";
size_t agent_port = 8888;
#define PUERTO_ANUNCIOS 8889

static struct micro_ros_agent_locator locator;
WiFiUDP anuncios;
Preferences preferencias;

// L298N según el diagrama del kit (ENA/ENB con jumper: velocidad máxima)
#define IN1 14 // lado izquierdo: OUT1/OUT2, motores M3 y M4 (cable naranja)
#define IN2 15 //                                             (cable azul)
#define IN3 13 // lado derecho: OUT3/OUT4, motores M1 y M2    (cable café)
#define IN4 12 //                                             (cable amarillo)

// Calibración: si un lado gira al revés, cambia su INVERTIR; si "izquierda" gira a la derecha,
// cambia INTERCAMBIAR_LADOS. Se prueba con el carrito levantado (ver README).
#define INVERTIR_IZQUIERDO false
#define INVERTIR_DERECHO false
#define INTERCAMBIAR_LADOS true // probado: con false, izquierda y derecha giraban al revés

#define LED_ROJO 33 // LED de la placa, encendido con LOW: indica que el agente está conectado
#define LED_FLASH 4 // flash de la cámara: se mantiene apagado
#define MS_MAXIMO 10000 // ningún movimiento dura más de 10 s

// El WiFi del hotspot tiene picos de latencia de ~200 ms: con un solo ping de 100 ms fallido el carrito
// se reconectaba cada 1-2 s y perdía órdenes. Ahora el agente se da por perdido tras 3 fallos seguidos (~3 s).
#define PING_TIMEOUT_MS 300
#define FALLOS_PARA_DESCONECTAR 3
int fallos_ping = 0;

// Macro para manejo de errores
#define RCSOFTCHECK(fn) { \
    rcl_ret_t temp_rc = fn; \
    if((temp_rc != RCL_RET_OK)){ \
        Serial.printf("Failed status on line %d: %d. Continuing.\n", __LINE__, (int)temp_rc); \
    } \
}

// instanciación de objetos micro-ROS
rcl_node_t node;
rcl_subscription_t sub_cmd;
rcl_publisher_t pub_estado;
rcl_publisher_t pub_info;
rcl_allocator_t allocator;
rclc_support_t support;
rclc_executor_t executor;

std_msgs__msg__String msg_cmd;    // orden recibida
std_msgs__msg__String msg_estado; // respuesta
std_msgs__msg__String msg_info;   // IP y cámara
char buffer_cmd[48];
char buffer_estado[48];
char buffer_info[64];

// Movimiento en curso (también lo lee el servidor de la cámara para /estado)
volatile char accion_actual = 's';
volatile bool agente_conectado = false;
long id_actual = 0;
uint32_t fin_movimiento = 0;
bool camara_lista = false;

// ========= MOTORES =========
// Arrancar los 4 motores de golpe bajaba el voltaje de las baterías y reiniciaba el ESP32-CAM
// ("bajo-voltaje"). Ahora los pines IN usan PWM y la potencia sube de POTENCIA_INICIAL al máximo
// en RAMPA_MS. Los canales 2 a 5 usan otros timers que la cámara (canal 0, timer 0).
#define PWM_FRECUENCIA 1000
#define PWM_BITS 8
#define POTENCIA_INICIAL 90  // por debajo de esto los motores zumban sin girar
#define POTENCIA_MAXIMA 255
#define RAMPA_MS 400
const int PINES_MOTOR[4] = {IN1, IN2, IN3, IN4};
const int CANALES_MOTOR[4] = {2, 3, 4, 5};

int sentido_izquierdo = 0, sentido_derecho = 0;
uint32_t inicio_rampa = 0;

void setup_motores() {
  for (int i = 0; i < 4; i++) {
    ledcSetup(CANALES_MOTOR[i], PWM_FRECUENCIA, PWM_BITS);
    ledcAttachPin(PINES_MOTOR[i], CANALES_MOTOR[i]);
    ledcWrite(CANALES_MOTOR[i], 0);
  }
}

// sentido: 1 adelante, -1 atrás, 0 detenido. Tabla del kit: adelante = IN1 LOW, IN2 con señal.
void lado(int canal_a, int canal_b, int sentido, bool invertir, int potencia) {
  if (invertir) sentido = -sentido;
  ledcWrite(canal_a, sentido < 0 ? potencia : 0);
  ledcWrite(canal_b, sentido > 0 ? potencia : 0);
}

void escribir_motores(int potencia) {
  lado(CANALES_MOTOR[0], CANALES_MOTOR[1], sentido_izquierdo, INVERTIR_IZQUIERDO, potencia);
  lado(CANALES_MOTOR[2], CANALES_MOTOR[3], sentido_derecho, INVERTIR_DERECHO, potencia);
}

void motores(int izquierdo, int derecho) {
  if (INTERCAMBIAR_LADOS) {
    int t = izquierdo; izquierdo = derecho; derecho = t;
  }
  sentido_izquierdo = izquierdo;
  sentido_derecho = derecho;
  inicio_rampa = millis();
  // Detenerse es inmediato; arrancar empieza con poca potencia
  escribir_motores(izquierdo == 0 && derecho == 0 ? 0 : POTENCIA_INICIAL);
}

// Sube la potencia poco a poco mientras dura la rampa
void actualizar_rampa() {
  if (sentido_izquierdo == 0 && sentido_derecho == 0) return;
  uint32_t t = millis() - inicio_rampa;
  if (t > RAMPA_MS + 50) return;
  int potencia = t >= RAMPA_MS ? POTENCIA_MAXIMA : POTENCIA_INICIAL + (POTENCIA_MAXIMA - POTENCIA_INICIAL) * t / RAMPA_MS;
  escribir_motores(potencia);
}

void aplicar(char accion) {
  switch (accion) {
    case 'f': motores(1, 1); break;   // adelante
    case 'b': motores(-1, -1); break; // atras
    case 'l': motores(-1, 1); break;  // izquierda: gira sobre su eje
    case 'r': motores(1, -1); break;  // derecha: gira sobre su eje
    default:  motores(0, 0); break;   // detener
  }
}

void publicar_estado(const char *texto) {
  snprintf(buffer_estado, sizeof(buffer_estado), "%s", texto);
  msg_estado.data.size = strlen(buffer_estado);
  RCSOFTCHECK(rcl_publish(&pub_estado, &msg_estado, NULL));
  Serial.printf("Estado: %s\n", buffer_estado);
}

// Motivo del último reinicio: "bajo-voltaje" indica que la batería no alcanzó al arrancar los motores
const char *motivo_reinicio() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "encendido";
    case ESP_RST_SW: return "software";
    case ESP_RST_PANIC: return "error";
    case ESP_RST_BROWNOUT: return "bajo-voltaje";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "watchdog";
    case ESP_RST_EXT: return "boton";
    default: return "otro";
  }
}

void publicar_info() {
  snprintf(buffer_info, sizeof(buffer_info), "ip=%s camara=%d reinicio=%s", WiFi.localIP().toString().c_str(),
           camara_lista ? 1 : 0, motivo_reinicio());
  msg_info.data.size = strlen(buffer_info);
  RCSOFTCHECK(rcl_publish(&pub_info, &msg_info, NULL));
}

void terminar(const char *resultado) {
  aplicar('s');
  accion_actual = 's';
  char texto[48];
  snprintf(texto, sizeof(texto), "%ld %s", id_actual, resultado);
  publicar_estado(texto);
}

// Callback asociada al suscriptor sub_cmd
void cmd_CBK(const void *msg_in) {
  const std_msgs__msg__String *msg = (const std_msgs__msg__String *)msg_in;
  char texto[48];
  size_t n = min(msg->data.size, sizeof(texto) - 1);
  memcpy(texto, msg->data.data, n);
  texto[n] = '\0';
  Serial.printf("Recibido: %s\n", texto);

  long id = 0, ms = 0;
  char accion = 0;
  if (sscanf(texto, "%ld %c %ld", &id, &accion, &ms) < 2 || !strchr("fblrs", accion)) {
    snprintf(texto, sizeof(texto), "%ld error", id);
    publicar_estado(texto);
    return;
  }

  // Una orden nueva reemplaza el movimiento en curso
  if (accion_actual != 's') {
    terminar("interrumpido");
  }

  id_actual = id;
  if (accion == 's') {
    terminar("ok");
    return;
  }
  accion_actual = accion;
  fin_movimiento = millis() + constrain(ms, 100, MS_MAXIMO);
  aplicar(accion);
}

// Detiene el movimiento al cumplir el tiempo
void vigilar_movimiento() {
  if (accion_actual != 's' && (int32_t)(millis() - fin_movimiento) >= 0) {
    terminar("ok");
  }
}

// Función de inicialización de pines
void setup_pines() {
  // GPIO12 decide el voltaje de la flash al arrancar: debe quedar en LOW cuanto antes
  for (int pin : PINES_MOTOR) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
  }
  setup_motores();
  aplicar('s');
  pinMode(LED_ROJO, OUTPUT); digitalWrite(LED_ROJO, HIGH);
  pinMode(LED_FLASH, OUTPUT); digitalWrite(LED_FLASH, LOW);
}

// Función para la conectividad WiFi. Equivale a set_microros_wifi_transports, pero con el locator
// propio para poder cambiar la IP del agente sin reiniciar (el transporte la lee en cada envío).
void setup_wifi() {
  Serial.printf("Conectando a WiFi '%s'", ssid);
  WiFi.begin(ssid, password);
  // Menos potencia de transmisión = picos de corriente más bajos con baterías.
  // El carrito está cerca del celular (señal de -40 a -56 dBm), así que alcanza.
  WiFi.setTxPower(WIFI_POWER_13dBm);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  WiFi.setSleep(false); // sin ahorro de energía: evita perder paquetes UDP del agente
  Serial.printf("\nWiFi conectado. IP del ESP32-CAM: %s\n", WiFi.localIP().toString().c_str());

  preferencias.begin("carrito", false);
  locator.address.fromString(preferencias.getString("agente", agent_ip));
  locator.port = agent_port;
  rmw_uros_set_custom_transport(false, (void *)&locator, arduino_wifi_transport_open, arduino_wifi_transport_close,
                                arduino_wifi_transport_write, arduino_wifi_transport_read);
  anuncios.begin(PUERTO_ANUNCIOS);
}

// Mientras busca al agente: si llega un anuncio desde otra IP, el agente está ahí
void escuchar_anuncios() {
  if (anuncios.parsePacket() == 0) return;
  char texto[32];
  int n = anuncios.read(texto, sizeof(texto) - 1);
  texto[max(n, 0)] = '\0';
  IPAddress ip = anuncios.remoteIP();
  if (strncmp(texto, "microros-agente", 15) != 0 || ip == locator.address) return;
  locator.address = ip;
  preferencias.putString("agente", ip.toString());
  Serial.printf("Agente anunciado en %s\n", ip.toString().c_str());
}

// Estados de la conexión con el agente (patrón micro-ros_reconnection_example)
enum states {
  WAITING_AGENT,
  AGENT_AVAILABLE,
  AGENT_CONNECTED,
  AGENT_DISCONNECTED
} state;

// Ejecuta X cada MS milisegundos
#define EXECUTE_EVERY_N_MS(MS, X) do { \
  static volatile int64_t init = -1; \
  if (init == -1) { init = uxr_millis(); } \
  if (uxr_millis() - init > MS) { X; init = uxr_millis(); } \
} while (0)

// Inicialización de micro-ROS: nodo, suscriptor, publicadores y executor
bool create_entities() {
  allocator = rcl_get_default_allocator();
  if (rclc_support_init(&support, 0, NULL, &allocator) != RCL_RET_OK) return false;
  if (rclc_node_init_default(&node, "carrito_node", "", &support) != RCL_RET_OK) return false;
  if (rclc_subscription_init_default(&sub_cmd, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String), "carrito/cmd") != RCL_RET_OK) return false;
  if (rclc_publisher_init_default(&pub_estado, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String), "carrito/estado") != RCL_RET_OK) return false;
  if (rclc_publisher_init_default(&pub_info, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String), "carrito/info") != RCL_RET_OK) return false;
  executor = rclc_executor_get_zero_initialized_executor();
  if (rclc_executor_init(&executor, &support.context, 1, &allocator) != RCL_RET_OK) return false;
  if (rclc_executor_add_subscription(&executor, &sub_cmd, &msg_cmd, &cmd_CBK,
        ON_NEW_DATA) != RCL_RET_OK) return false;

  Serial.println("Nodo carrito_node listo. Suscrito a /carrito/cmd");
  return true;
}

// Libera las entidades cuando se pierde el agente (sin esperar respuesta de este)
void destroy_entities() {
  rmw_context_t *rmw_context = rcl_context_get_rmw_context(&support.context);
  (void) rmw_uros_set_context_entity_destroy_session_timeout(rmw_context, 0);

  RCSOFTCHECK(rcl_publisher_fini(&pub_info, &node));
  RCSOFTCHECK(rcl_publisher_fini(&pub_estado, &node));
  RCSOFTCHECK(rcl_subscription_fini(&sub_cmd, &node));
  RCSOFTCHECK(rclc_executor_fini(&executor));
  RCSOFTCHECK(rcl_node_fini(&node));
  RCSOFTCHECK(rclc_support_fini(&support));
}

void setup() {
  // Con solo baterías, el arranque de los 4 motores baja el voltaje un instante y el detector de
  // bajo voltaje reiniciaba la placa (con USB no pasa). El programa de fábrica del kit también lo desactiva.
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);
  setup_pines();
  Serial.begin(115200);
  delay(300);

  // Los mensajes String necesitan memoria propia para el texto
  msg_cmd.data.data = buffer_cmd;
  msg_cmd.data.capacity = sizeof(buffer_cmd);
  msg_cmd.data.size = 0;
  msg_estado.data.data = buffer_estado;
  msg_estado.data.capacity = sizeof(buffer_estado);
  msg_estado.data.size = 0;
  msg_info.data.data = buffer_info;
  msg_info.data.capacity = sizeof(buffer_info);
  msg_info.data.size = 0;

  // La cámara reserva su memoria antes que el WiFi; si falla, el carrito funciona igual
  camara_lista = iniciar_camara();
  setup_wifi();
  if (camara_lista) iniciar_servidor_camara();
  Serial.printf("Esperando agente micro-ROS en %s:%d (o su anuncio en el puerto %d) ...\n",
                locator.address.toString().c_str(), agent_port, PUERTO_ANUNCIOS);
  state = WAITING_AGENT;
}

// Loop principal
void loop() {
  switch (state) {
    case WAITING_AGENT:
      escuchar_anuncios();
      EXECUTE_EVERY_N_MS(500, state = (RMW_RET_OK == rmw_uros_ping_agent(100, 1)) ? AGENT_AVAILABLE : WAITING_AGENT;);
      break;
    case AGENT_AVAILABLE:
      Serial.println("Agente detectado!");
      state = create_entities() ? AGENT_CONNECTED : WAITING_AGENT;
      if (state == WAITING_AGENT) {
        destroy_entities();
      } else {
        fallos_ping = 0;
        agente_conectado = true;
        digitalWrite(LED_ROJO, LOW);
        publicar_info();
      }
      break;
    case AGENT_CONNECTED:
      // Verifica cada segundo que el agente siga respondiendo; tolera fallos aislados
      EXECUTE_EVERY_N_MS(1000, {
        fallos_ping = (RMW_RET_OK == rmw_uros_ping_agent(PING_TIMEOUT_MS, 1)) ? 0 : fallos_ping + 1;
        if (fallos_ping >= FALLOS_PARA_DESCONECTAR) state = AGENT_DISCONNECTED;
      });
      if (state == AGENT_CONNECTED) {
        EXECUTE_EVERY_N_MS(5000, publicar_info());
        // espera órdenes en /carrito/cmd
        rclc_executor_spin_some(&executor, RCL_MS_TO_NS(20));
      }
      break;
    case AGENT_DISCONNECTED:
      Serial.println("Agente perdido, deteniendo y reconectando...");
      aplicar('s'); // nunca seguir moviéndose sin conexión
      accion_actual = 's';
      agente_conectado = false;
      digitalWrite(LED_ROJO, HIGH);
      destroy_entities();
      state = WAITING_AGENT;
      break;
  }
  actualizar_rampa();
  vigilar_movimiento();
  if (camara_lista) apagar_camara_si_inactiva();
  delay(5);
}
