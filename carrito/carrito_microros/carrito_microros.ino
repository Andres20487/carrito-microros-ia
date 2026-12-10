// Nodo micro-ROS para el carrito con ESP32 DevKit (WROOM-32) + L298N + HC-SR04, sobre WiFi/UDP
// Misma base que led_toggle_esp32cam (micro_ros_arduino v2.0.7-humble, core ESP32 2.0.17).
//
//  - Suscriptor  /carrito/cmd     (std_msgs/String): "<id> <accion> <ms>"
//      accion: f adelante, b atras, l izquierda, r derecha, s detener
//      ej: "7 f 1500" avanza 1.5 s y se detiene solo
//  - Publicador  /carrito/estado  (std_msgs/String): "<id> ok" al terminar,
//      "<id> obstaculo <cm>" si frena por un obstaculo, "<id> interrumpido" si llega otra orden,
//      "<id> error" si la orden no es valida
//
// Pines tomados del programa MicroPython que tenia el carrito (respaldo en ../respaldo).

#include <micro_ros_arduino.h>
#include <WiFi.h>
#include <rcl/rcl.h>
#include <rclc/rclc.h>
#include <rclc/executor.h>
#include <std_msgs/msg/string.h>

// Credenciales WiFi (red de 2.4 GHz, la misma a la que esta conectado el PC)
// Red WiFi: copia wifi_secreto.h.example como wifi_secreto.h y pon tu red (ese archivo no se sube a git)
#include "wifi_secreto.h"

// IP del PC donde corre el agente micro-ROS (Docker) y puerto UDP
char agent_ip[] = "192.168.137.90";
size_t agent_port = 8888;

// L298N (ENA/ENB con jumper: velocidad maxima)
#define IN1 18 // motor izquierdo
#define IN2 5
#define IN3 33 // motor derecho
#define IN4 25

// HC-SR04
#define TRIG 26
#define ECHO 27
#define DISTANCIA_MINIMA_CM 20.0
#define MS_MAXIMO 10000 // ningun movimiento dura mas de 10 s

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
rcl_allocator_t allocator;
rclc_support_t support;
rclc_executor_t executor;

std_msgs__msg__String msg_cmd;    // orden recibida
std_msgs__msg__String msg_estado; // respuesta
char buffer_cmd[48];
char buffer_estado[48];

// Movimiento en curso
char accion_actual = 's';
long id_actual = 0;
uint32_t fin_movimiento = 0;
uint32_t ultima_medicion = 0;

// ========= MOTORES =========
void motores(int in1, int in2, int in3, int in4) {
  digitalWrite(IN1, in1); digitalWrite(IN2, in2);
  digitalWrite(IN3, in3); digitalWrite(IN4, in4);
}

void aplicar(char accion) {
  switch (accion) {
    case 'f': motores(HIGH, LOW, HIGH, LOW); break; // adelante
    case 'b': motores(LOW, HIGH, LOW, HIGH); break; // atras
    case 'l': motores(LOW, HIGH, HIGH, LOW); break; // izquierda: gira sobre su eje
    case 'r': motores(HIGH, LOW, LOW, HIGH); break; // derecha: gira sobre su eje
    default:  motores(LOW, LOW, LOW, LOW);   break; // detener
  }
}

// ========= DISTANCIA =========
float medir_distancia() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long duracion = pulseIn(ECHO, HIGH, 30000);
  return duracion == 0 ? 999 : duracion * 0.0343 / 2;
}

void publicar_estado(const char *texto) {
  snprintf(buffer_estado, sizeof(buffer_estado), "%s", texto);
  msg_estado.data.size = strlen(buffer_estado);
  RCSOFTCHECK(rcl_publish(&pub_estado, &msg_estado, NULL));
  Serial.printf("Estado: %s\n", buffer_estado);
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
  if (accion == 'f' && medir_distancia() < DISTANCIA_MINIMA_CM) {
    terminar("obstaculo");
    return;
  }
  accion_actual = accion;
  fin_movimiento = millis() + constrain(ms, 100, MS_MAXIMO);
  aplicar(accion);
}

// Detiene el movimiento al cumplir el tiempo o si aparece un obstaculo al avanzar
void vigilar_movimiento() {
  if (accion_actual == 's') return;
  if (accion_actual == 'f' && millis() - ultima_medicion > 60) {
    ultima_medicion = millis();
    float cm = medir_distancia();
    if (cm < DISTANCIA_MINIMA_CM) {
      char resultado[24];
      snprintf(resultado, sizeof(resultado), "obstaculo %.1f", cm);
      terminar(resultado);
      return;
    }
  }
  if ((int32_t)(millis() - fin_movimiento) >= 0) {
    terminar("ok");
  }
}

// Función de inicialización de pines
void setup_pines() {
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT);
  aplicar('s');
}

// Función para la conectividad WiFi
void setup_wifi() {
  Serial.printf("Conectando a WiFi '%s'", ssid);
  // micro-ROS sobre WiFi con protocolo UDP (internamente hace WiFi.begin y espera conexion)
  set_microros_wifi_transports(ssid, password, agent_ip, agent_port);
  WiFi.setSleep(false); // sin ahorro de energia: evita perder paquetes UDP del agente
  Serial.printf("\nWiFi conectado. IP del ESP32: %s\n", WiFi.localIP().toString().c_str());
}

// Estados de la conexion con el agente (patron micro-ros_reconnection_example)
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

// Inicialización de micro-ROS: nodo, suscriptor, publicador y executor
bool create_entities() {
  allocator = rcl_get_default_allocator();
  if (rclc_support_init(&support, 0, NULL, &allocator) != RCL_RET_OK) return false;
  if (rclc_node_init_default(&node, "carrito_node", "", &support) != RCL_RET_OK) return false;
  if (rclc_subscription_init_default(&sub_cmd, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String), "carrito/cmd") != RCL_RET_OK) return false;
  if (rclc_publisher_init_default(&pub_estado, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String), "carrito/estado") != RCL_RET_OK) return false;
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

  RCSOFTCHECK(rcl_publisher_fini(&pub_estado, &node));
  RCSOFTCHECK(rcl_subscription_fini(&sub_cmd, &node));
  RCSOFTCHECK(rclc_executor_fini(&executor));
  RCSOFTCHECK(rcl_node_fini(&node));
  RCSOFTCHECK(rclc_support_fini(&support));
}

void setup() {
  Serial.begin(115200);
  delay(500);
  setup_pines();

  // Los mensajes String necesitan memoria propia para el texto
  msg_cmd.data.data = buffer_cmd;
  msg_cmd.data.capacity = sizeof(buffer_cmd);
  msg_cmd.data.size = 0;
  msg_estado.data.data = buffer_estado;
  msg_estado.data.capacity = sizeof(buffer_estado);
  msg_estado.data.size = 0;

  setup_wifi();
  Serial.printf("Esperando agente micro-ROS en %s:%d ...\n", agent_ip, agent_port);
  state = WAITING_AGENT;
}

// Loop principal
void loop() {
  switch (state) {
    case WAITING_AGENT:
      EXECUTE_EVERY_N_MS(500, state = (RMW_RET_OK == rmw_uros_ping_agent(100, 1)) ? AGENT_AVAILABLE : WAITING_AGENT;);
      break;
    case AGENT_AVAILABLE:
      Serial.println("Agente detectado!");
      state = create_entities() ? AGENT_CONNECTED : WAITING_AGENT;
      if (state == WAITING_AGENT) {
        destroy_entities();
      }
      break;
    case AGENT_CONNECTED:
      // Verifica cada segundo que el agente siga respondiendo
      EXECUTE_EVERY_N_MS(1000, state = (RMW_RET_OK == rmw_uros_ping_agent(100, 3)) ? AGENT_CONNECTED : AGENT_DISCONNECTED;);
      if (state == AGENT_CONNECTED) {
        // espera ordenes en /carrito/cmd
        rclc_executor_spin_some(&executor, RCL_MS_TO_NS(20));
      }
      break;
    case AGENT_DISCONNECTED:
      Serial.println("Agente perdido, deteniendo y reconectando...");
      aplicar('s'); // nunca seguir moviendose sin conexion
      accion_actual = 's';
      destroy_entities();
      state = WAITING_AGENT;
      break;
  }
  vigilar_movimiento();
  delay(5);
}
