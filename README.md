# Brazo y mano robóticos teleoperados con realidad virtual

Una mano robótica movida por hilos, montada en un brazo, que copia los
movimientos de tu mano a través de unos lentes de RV. Una cámara devuelve la
imagen a los lentes.

**Estado:** diseño preliminar, revisión B. Nada se ha construido ni medido.

| Carpeta | Contenido |
|---|---|
| [simulador/](simulador/LEEME.md) | Las seis etapas con física, en pantalla o con Meta Quest 2 |
| [control/](control/servidor.py) | Servidor local para los lentes, la cámara y el robot |
| [firmware/](firmware/LEEME.md) | Programa del ESP32 para servos STS3215 |
| modelo/ | Dedo para imprimir |
| docs/ | Planos y cuaderno técnico |

## Planos

| Lámina | Contenido |
|---|---|
| [MEC-01](docs/planos/MEC-01.svg) | Disposición general del brazo |
| [MEC-02](docs/planos/MEC-02.svg) | Movimientos de la mano y canales |
| [MEC-03](docs/planos/MEC-03.svg) | Dedo v3: conjunto acotado y corte |
| [MEC-04](docs/planos/MEC-04.svg) | Dedo v3: planta, agarre y cierre |
| [MEC-05](docs/planos/MEC-05.svg) | Dedo v3: piezas impresas |
| [SIS-01](docs/planos/SIS-01.svg) | Arquitectura del sistema |
| [ELE-01](docs/planos/ELE-01.svg) | Conexión eléctrica del banco de un dedo |
| [ELE-02](docs/planos/ELE-02.svg) | Distribución de potencia del brazo completo |
| [CTL-01](docs/planos/CTL-01.svg) | Ciclo de control y metas de retraso |
| [CTL-02](docs/planos/CTL-02.svg) | Estados de seguridad |

El cuaderno completo está en `docs/index.html`. Para regenerarlo después de
cambiar medidas en `docs/genera.py` o textos en `docs/plantilla.html`:

    python3 docs/genera.py

Las vistas del dedo salen de los STL. Si cambia el modelo, exporta el ensamble
abierto, cerrado y rodeando el tubo, y ejecuta (necesita `numpy`):

    python3 docs/extrae_vistas.py recto.stl cerrado.stl tubo.stl
    python3 simulador/extrae_mallas.py recto.stl

## Archivos del dedo

`modelo/dedo-v3/` tiene un STEP y un STL por pieza, el ensamble en STEP y dos
3MF listos para imprimir: placa 1 en PETG y placa 2 en TPU. Mide tu servo y su
plato antes de imprimir, y prueba primero las juntas.

## Etapas

Dedo → dedo desde RV → cámara → pinza → mano completa → brazo.
