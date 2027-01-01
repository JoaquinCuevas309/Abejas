# Programa del ESP32

Mueve los servos STS3215 de la mano. Compila con el núcleo `esp32` 3.1.1 de Arduino; **todavía no se ha probado en una placa**.

## Antes de la primera prueba

1. Monta el dedo **sin el hilo**. Atornilla la base a la mesa y usa lentes de protección.
2. Copia `mano/config.ejemplo.h` como `mano/config.h` y pon tu WiFi y la clave que muestra `control/servidor.py`.
3. Revisa los pines del bus en el esquema de tu placa: 18 y 19 salen de un ejemplo citado en un foro.
4. Abre `mano/mano.ino` en Arduino IDE, elige "ESP32 Dev Module" y cárgalo.
5. Abre el monitor serie a 115200, con fin de línea "Nueva línea". Escribe `estado`: debe mostrar posición, temperatura y cerca de 12 V.

El programa fija el par en 20 % (0.6 N·m) antes de dar fuerza. Conecta el hilo solo después de ver que `estado` responde.

## Calibrar

1. `elige 1`, y mueve con `+` y `-` hasta que el dedo esté abierto y el hilo apenas tenso. Escribe `abierto`.
2. Cierra poco a poco, de 2 en 2 grados, hasta que el dedo tope suave. Escribe `cerrado`. Más de 140° no se acepta.
3. Escribe `fin`.

Sin calibrar, el robot no acepta órdenes de los lentes. Con varios servos, conecta uno por vez y dale su número con `numero N`.

## Qué lo detiene

Soltar el permiso, perder tu mano o 200 ms sin mensajes: pausa, y sostiene la posición.
Servo que no responde, 60 °C, menos de 10 V o más de 13 V: paro, y quita la fuerza.
El botón físico corta los 12 V aunque el programa falle; es el que cuenta.

## Pruebas en la computadora

    g++ -std=c++17 -o prueba firmware/pruebas/prueba.cpp && ./prueba
