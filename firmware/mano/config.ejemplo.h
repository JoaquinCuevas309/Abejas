// Copia este archivo como config.h y cambia los valores. config.h no se sube al repositorio.
#pragma once
#define WIFI_RED "nombre-de-tu-red"
#define WIFI_CLAVE "clave-de-tu-red"
#define CLAVE_ROBOT "pega-aqui-la-clave-que-muestra-servidor.py"

// Qué servo mueve cada canal: pulgar, índice, medio, anular, meñique, oposición, arco. 0 = no instalado.
// Para el primer dedo solo está el índice, con el servo número 1.
constexpr uint8_t ID_SERVO[7] = {0, 1, 0, 0, 0, 0, 0};

// Pines del bus en la placa Waveshare Bus Servo Driver HAT (A).
// Salen de un ejemplo citado en un foro: confírmalos en el esquema de tu placa.
constexpr int PIN_RX = 18, PIN_TX = 19;
// Entrada opcional para saber que el botón de paro está pulsado (a tierra = todo bien). -1 = sin conectar.
constexpr int PIN_PARO = -1;
