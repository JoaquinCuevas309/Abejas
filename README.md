# Brazo y mano robóticos teleoperados con realidad virtual

Una mano robótica movida por hilos, montada en un brazo, que copia los
movimientos de tu mano a través de unos lentes de RV. Una cámara devuelve la
imagen a los lentes.

**Estado:** diseño preliminar, revisión A. Nada se ha construido ni medido.

## Planos

| Lámina | Contenido |
|---|---|
| [MEC-01](docs/planos/MEC-01.svg) | Disposición general del brazo |
| [MEC-02](docs/planos/MEC-02.svg) | Movimientos de la mano y canales |
| [SIS-01](docs/planos/SIS-01.svg) | Arquitectura del sistema |
| [ELE-01](docs/planos/ELE-01.svg) | Conexión eléctrica del banco de un dedo |
| [ELE-02](docs/planos/ELE-02.svg) | Distribución de potencia del brazo completo |
| [CTL-01](docs/planos/CTL-01.svg) | Ciclo de control y metas de retraso |
| [CTL-02](docs/planos/CTL-02.svg) | Estados de seguridad |

El cuaderno completo está en `docs/index.html`. Para regenerarlo después de
cambiar medidas en `docs/genera.py` o textos en `docs/plantilla.html`:

    python3 docs/genera.py

## Etapas

Dedo → dedo desde RV → cámara → pinza → mano completa → brazo.
