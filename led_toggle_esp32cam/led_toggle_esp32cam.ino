// Nodo micro-ROS para ESP32-CAM (AI Thinker) sobre WiFi/UDP
// Basado en el ejemplo del curso (sp32ros.pptx / recursos.txt), adaptado a Arduino IDE
// con la libreria micro_ros_arduino v2.0.7-humble y el core ESP32 2.0.17.
//
//  - Suscriptor  /led_toggle        (std_msgs/Char): indica la habitacion a la que va el usuario
//      'h' Habitacion -> LED de arriba (flash) encendido
//      's' Sala       -> LED de abajo (rojo) encendido
//      'b' Bano       -> LED de arriba parpadea dos veces
//      'x' Otra       -> todo apagado
//      'r' / 'a'      -> alternan el flash / el rojo (pruebas manuales)
//  - Publicador  /arduino_response  (std_msgs/Char): responde con la letra que ejecuto

#include <micro_ros_arduino.h>
#include <WiFi.h>
#include <rcl/rcl.h>
#include <rclc/rclc.h>
#include <rclc/executor.h>
#include <std_msgs/msg/char.h>

// Credenciales WiFi (red de 2.4 GHz, la misma a la que esta conectado el PC)
// Red WiFi: copia wifi_secreto.h.example como wifi_secreto.h y pon tu red (ese archivo no se sube a git)
#include "wifi_secreto.h"

// IP del PC donde corre el agente micro-ROS (Docker) y puerto UDP
char agent_ip[] = "192.168.137.90";
size_t agent_port = 8888;

// LED de arriba: flash blanco en GPIO 4, enciende en alto
#define FLASH_PIN 4
#define FLASH_ON  HIGH
#define FLASH_OFF LOW
bool flash_state = false;

// LED de abajo: rojo en GPIO 33, enciende en bajo
#define RED_PIN 33
#define RED_ON  LOW
#define RED_OFF HIGH
bool red_state = false;

// Parpadeo sin bloquear el loop (para no detener micro-ROS)
#define BLINK_MS 300
int blink_pasos = 0;        // cambios de estado pendientes (2 parpadeos = 4 pasos)
uint32_t blink_siguiente = 0;

// Macro para manejo de errores
#define RCSOFTCHECK(fn) { \
    rcl_ret_t temp_rc = fn; \
    if((temp_rc != RCL_RET_OK)){ \
        Serial.printf("Failed status on line %d: %d. Continuing.\n", __LINE__, (int)temp_rc); \
    } \
}

// instanciación de objetos micro-ROS
rcl_node_t node;
rcl_subscription_t sub_led;
rcl_publisher_t pub_response;
rcl_allocator_t allocator;
rclc_support_t support;
rclc_executor_t executor;

std_msgs__msg__Char msg;          // mensaje recibido
std_msgs__msg__Char response_msg; // mensaje de respuesta

void set_flash(bool on) {
  flash_state = on;
  digitalWrite(FLASH_PIN, on ? FLASH_ON : FLASH_OFF);
}

void set_red(bool on) {
  red_state = on;
  digitalWrite(RED_PIN, on ? RED_ON : RED_OFF);
}

// Avanza el parpadeo pendiente; se llama en cada vuelta del loop
void update_blink() {
  if (blink_pasos > 0 && (int32_t)(millis() - blink_siguiente) >= 0) {
    set_flash(!flash_state);
    blink_pasos--;
    blink_siguiente = millis() + BLINK_MS;
  }
}

// Callback asociada al suscriptor sub_led
void led_toggle_CBK(const void *msg_in) {
  const std_msgs__msg__Char *msg = (const std_msgs__msg__Char *)msg_in;
  Serial.printf("Recibido: '%c' (%d)\n", msg->data, msg->data);

  switch (msg->data) {
    case 'h': // Habitacion: LED de arriba
      blink_pasos = 0;
      set_red(false);
      set_flash(true);
      Serial.println("Habitacion -> LED de arriba ENCENDIDO");
      break;
    case 's': // Sala: LED de abajo
      blink_pasos = 0;
      set_flash(false);
      set_red(true);
      Serial.println("Sala -> LED de abajo ENCENDIDO");
      break;
    case 'b': // Bano: LED de arriba dos veces
      set_red(false);
      set_flash(false);
      blink_pasos = 4;
      blink_siguiente = millis();
      Serial.println("Bano -> LED de arriba parpadea dos veces");
      break;
    case 'x': // Otra habitacion: todo apagado
      blink_pasos = 0;
      set_flash(false);
      set_red(false);
      Serial.println("LEDs APAGADOS");
      break;
    case 'r':
      set_flash(!flash_state);
      Serial.printf("Flash %s\n", flash_state ? "ENCENDIDO" : "APAGADO");
      break;
    case 'a':
      set_red(!red_state);
      Serial.printf("LED rojo %s\n", red_state ? "ENCENDIDO" : "APAGADO");
      break;
    default:
      return; // otras letras se ignoran
  }

  // Retorna los datos
  response_msg.data = msg->data;
  RCSOFTCHECK(rcl_publish(&pub_response, &response_msg, NULL));
}

// Función de inicialización de los LEDs
void setup_led() {
  pinMode(FLASH_PIN, OUTPUT);
  pinMode(RED_PIN, OUTPUT);
  set_flash(false); // Apagar al inicio
  set_red(false);
}

// Función para la conectividad WiFi
void setup_wifi() {
  Serial.printf("Conectando a WiFi '%s'", ssid);
  // micro-ROS sobre WiFi con protocolo UDP (internamente hace WiFi.begin y espera conexion)
  set_microros_wifi_transports(ssid, password, agent_ip, agent_port);
  WiFi.setSleep(false); // sin ahorro de energia: evita perder paquetes UDP del agente
  Serial.printf("\nWiFi conectado. IP del ESP32: %s\n", WiFi.localIP().toString().c_str());

  digitalWrite(RED_PIN, RED_ON);  // enciende led rojo por ...
  delay(1000);                    // un segundo para indicar ...
  digitalWrite(RED_PIN, RED_OFF); // conectividad Wifi ...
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
  if (rclc_node_init_default(&node, "led_toggle_node", "", &support) != RCL_RET_OK) return false;
  if (rclc_subscription_init_default(&sub_led, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, Char), "led_toggle") != RCL_RET_OK) return false;
  if (rclc_publisher_init_default(&pub_response, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, Char), "arduino_response") != RCL_RET_OK) return false;
  executor = rclc_executor_get_zero_initialized_executor();
  if (rclc_executor_init(&executor, &support.context, 1, &allocator) != RCL_RET_OK) return false;
  if (rclc_executor_add_subscription(&executor, &sub_led, &msg, &led_toggle_CBK,
        ON_NEW_DATA) != RCL_RET_OK) return false;

  Serial.println("Nodo led_toggle_node listo. Suscrito a /led_toggle");
  return true;
}

// Libera las entidades cuando se pierde el agente (sin esperar respuesta de este)
void destroy_entities() {
  rmw_context_t *rmw_context = rcl_context_get_rmw_context(&support.context);
  (void) rmw_uros_set_context_entity_destroy_session_timeout(rmw_context, 0);

  RCSOFTCHECK(rcl_publisher_fini(&pub_response, &node));
  RCSOFTCHECK(rcl_subscription_fini(&sub_led, &node));
  RCSOFTCHECK(rclc_executor_fini(&executor));
  RCSOFTCHECK(rcl_node_fini(&node));
  RCSOFTCHECK(rclc_support_fini(&support));
}

void setup() {
  Serial.begin(115200);
  delay(500);
  setup_led();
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
        // espera publicación en led_toggle
        rclc_executor_spin_some(&executor, RCL_MS_TO_NS(100));
      }
      break;
    case AGENT_DISCONNECTED:
      Serial.println("Agente perdido, reconectando...");
      destroy_entities();
      state = WAITING_AGENT;
      break;
  }
  update_blink();
  delay(10); // pequeño retardo requerido
}
