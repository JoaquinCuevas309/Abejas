# Simulador

Las seis etapas del robot con física, para probar la lógica antes de construir.

## En los lentes (Meta Quest 2)

1. En la computadora, instala Python 3.10 o más nuevo, descarga este repositorio y abre una terminal en su carpeta.
2. Ejecuta:

       python -m pip install -r control/requisitos.txt
       python control/servidor.py

3. Si Windows pregunta, permite el acceso solo en redes **privadas**.
4. En los lentes, conectados a la misma red WiFi, abre en el navegador la dirección que aparece, por ejemplo `https://192.168.1.20:8443`.
   Avisará que el certificado no es conocido: es el que creó tu computadora. Elige avanzado y continuar.
5. Pulsa **Entrar en RV** y deja los controles sobre la mesa para usar tus manos.

## Cómo se maneja en RV

- **Mano izquierda:** junta pulgar e índice y mantenlos así para dar permiso. Si los separas, el robot se detiene.
- **Mano derecha:** el robot copia cuánto doblas los dedos y cuánto mueves la mano desde que diste permiso.
- **Panel:** apunta y junta los dedos para cambiar de etapa, calibrar tu mano, cortar la señal o ver solo por la cámara.
- **Con controles:** gatillo izquierdo para dar permiso, gatillo derecho para cerrar la mano.

Si te quedas sin espacio, suelta el permiso, acomoda la mano y vuelve a darlo: el robot no salta.

## Qué es supuesto

Masas, fricción (0.6), pérdida del hilo (40 %) y servos del brazo. Las falanges chocan como cajas simples y los dedos no chocan entre sí, salvo las puntas.
El programa espera el pulgar siempre frente a la palma. Sirve para probar la lógica, no para garantizar que el robot real aguante.

## Pruebas

    node simulador/pruebas/manos.mjs     # lectura de la mano y cinemática
    node simulador/pruebas/compara.mjs   # misma lógica en JavaScript y en el ESP32 (necesita g++)
    node simulador/pruebas/fisica.mjs    # demostración completa de cada etapa
    python control/prueba_servidor.py    # servidor con un ESP32 inventado
