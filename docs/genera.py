#!/usr/bin/env python3
"""Genera los planos SVG (docs/planos/) y el cuaderno técnico (docs/index.html).

Uso: python3 docs/genera.py
Los números del brazo se calculan aquí: cambia BRAZO y vuelve a ejecutar.
"""
from html import escape
import json
import re
from pathlib import Path

from vistas import camino

DOCS = Path(__file__).parent
REV, FECHA = "A", "2026-12-30"
G = 9.81

# ---------- datos del brazo (preliminares) ----------
BRAZO = dict(base=180, superior=250, antebrazo=220, mano=110)  # mm
MASAS = [  # nombre, kg, distancia al hombro en mm con el brazo horizontal
    ("estructura del brazo superior", .35, 125),
    ("servo del codo", .16, 250),
    ("antebrazo con 7 servos de la mano", .635, 360),
    ("mano y muñeca", .35, 530),
]
ALCANCE = BRAZO["superior"] + BRAZO["antebrazo"] + BRAZO["mano"]


def pares(carga):
    """Par estático (N·m) en hombro y codo, brazo horizontal."""
    todo = MASAS + [("carga", carga, ALCANCE)]
    codo = BRAZO["superior"]
    h = sum(m * d for _, m, d in todo) * G / 1000
    c = sum(m * (d - codo) for _, m, d in todo if d > codo) * G / 1000
    return h, c


# ---------- dibujo ----------
CSS = """
.pl{font-family:'Barlow',Arial,sans-serif;color:var(--ink,#10203f)}
.pl text{fill:currentColor;font-size:14px}.pl .t{font-weight:600;font-size:16px}
.pl .s{font-size:13px}.pl .b{fill:var(--panel,#fff);stroke:currentColor;stroke-width:1.6}
.pl .l{fill:none;stroke:currentColor;stroke-width:1.6}.pl .g{stroke-width:3.2}
.pl .d{stroke-dasharray:7 5}.pl .e{stroke-dasharray:14 4 3 4;stroke-width:1}
.pl .c{fill:none;stroke:currentColor;stroke-width:.9}
.pl .r{stroke:var(--red,#d3271b)}.pl .rt{fill:var(--red,#d3271b)!important;font-weight:600}
.pl .z{fill:var(--zone,#e4ebfa);stroke:none}.pl .f{fill:currentColor;stroke:none}
.pl .v{fill:none;stroke:currentColor;stroke-width:1;stroke-linecap:round;stroke-linejoin:round}
.pl .k{fill:currentColor;fill-opacity:.16;fill-rule:evenodd;stroke:currentColor;stroke-width:1}
.pl .fr{fill:var(--red,#d3271b);stroke:none}
""".strip()
DEFS = """<defs>
<marker id="ID-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" style="overflow:visible" orient="auto-start-reverse"><path d="M0 1 10 5 0 9z" class="f"/></marker>
<marker id="ID-r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 1 10 5 0 9z" class="fr"/></marker></defs>"""


class Hoja:
    def __init__(s, id, titulo, claim, w, h):
        s.id, s.titulo, s.claim, s.w, s.h, s.o = id, titulo, claim, w, h, []

    def add(s, x):
        s.o.append(x)

    def text(s, x, y, t, cls="", a="start", rot=None):
        r = f' transform="rotate({rot} {x} {y})"' if rot else ""
        s.add(f'<text x="{x}" y="{y}" class="{cls}" text-anchor="{a}"{r}>{escape(t)}</text>')

    def zone(s, x, y, w, h, t):
        s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" class="z"/>')
        s.text(x + 12, y + 22, t, "t")

    def box(s, x, y, w, h, t, *lines, cls=""):
        s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" class="b {cls}"/>')
        n = 18 * len(lines)
        y0 = y + (h - n) / 2 + (5 if not lines else 2)
        s.text(x + w / 2, y0, t, "t", "middle")
        for i, l in enumerate(lines):
            s.text(x + w / 2, y0 + 19 + 18 * i, l, "s", "middle")

    def line(s, pts, cls="", ini=False, fin=True, red=False):
        m = f"url(#{s.id}-{'r' if red else 'a'})"
        a = (f' marker-end="{m}"' if fin else "") + (f' marker-start="{m}"' if ini else "")
        p = " ".join(f"{x},{y}" for x, y in pts)
        s.add(f'<polyline points="{p}" class="l {cls}{" r" if red else ""}"{a}/>')

    def cota(s, x1, y1, x2, y2, t, off=0, lado="h"):
        """cota lineal: lado h (horizontal, a y=off) o v (vertical, a x=off)"""
        m = f"url(#{s.id}-a)"
        if lado == "h":
            s.add(f'<path class="c" d="M{x1} {y1}V{off + (6 if off > y1 else -6)}M{x2} {y2}V{off + (6 if off > y2 else -6)}"/>')
            s.add(f'<path class="c" marker-start="{m}" marker-end="{m}" d="M{x1} {off}H{x2}"/>')
            s.text((x1 + x2) / 2, off - 6, t, "s", "middle")
        else:
            s.add(f'<path class="c" d="M{x1} {y1}H{off + (6 if off > x1 else -6)}M{x2} {y2}H{off + (6 if off > x2 else -6)}"/>')
            s.add(f'<path class="c" marker-start="{m}" marker-end="{m}" d="M{off} {y1}V{y2}"/>')
            s.text(off - 7, (y1 + y2) / 2, t, "s", "middle", -90)

    def svg(s, css=False):
        st = f"<style>{CSS}</style><rect width='100%' height='100%' fill='#fff'/>" if css else ""
        ns = ' xmlns="http://www.w3.org/2000/svg"' if css else ""
        return (f'<svg{ns} class="pl" viewBox="0 0 {s.w} {s.h}" role="img" aria-label="{escape(s.claim)}">'
                f'{st}{DEFS.replace("ID", s.id)}{"".join(s.o)}</svg>')


# ---------- 1 arquitectura ----------
def arquitectura():
    h = Hoja("SIS-01", "Arquitectura del sistema",
             "Los lentes mandan la pose de la mano al servidor, el servidor manda ángulos al ESP32 y la cámara devuelve video", 900, 560)
    h.zone(10, 10, 255, 540, "Donde estás tú")
    h.zone(305, 10, 270, 540, "Computadora")
    h.zone(615, 10, 275, 540, "Brazo")
    h.box(30, 60, 215, 90, "Lentes de RV", "sigue tus dos manos", "página WebXR")
    h.box(30, 400, 215, 90, "Pantalla en los lentes", "video + estado + fuerza")
    h.box(330, 60, 220, 70, "Servidor web seguro", "HTTPS y WebSocket")
    h.box(330, 175, 220, 70, "Traductor de pose", "mano humana → ángulos")
    h.box(330, 290, 220, 70, "Guardián", "límites, velocidad, permisos")
    h.box(330, 410, 220, 70, "Video", "WebRTC")
    h.box(640, 60, 225, 90, "ESP32", "control a 50 Hz", "corta si no hay señal")
    h.box(640, 190, 225, 64, "PCA9685 → servos", "16 canales")
    h.box(640, 290, 225, 64, "Mano, muñeca y brazo", "13 movimientos")
    h.box(640, 410, 225, 70, "Cámara", "mira la mano robótica")
    h.line([(245, 95), (330, 95)]); h.text(287, 86, "25 puntos", "s", "middle")
    h.line([(440, 130), (440, 175)]); h.line([(440, 245), (440, 290)])
    h.line([(550, 325), (597, 325), (597, 90), (640, 90)]); h.text(590, 210, "ángulos por WiFi (UDP)", "s", "middle", -90)
    h.line([(640, 125), (578, 125), (578, 308), (550, 308)], "d"); h.text(571, 210, "corriente, estado", "s", "middle", -90)
    h.line([(752, 150), (752, 190)]); h.line([(752, 254), (752, 290)])
    h.line([(752, 354), (752, 410)], "d"); h.text(762, 387, "la ve", "s")
    h.line([(640, 445), (550, 445)]); h.text(595, 436, "USB", "s", "middle")
    h.line([(330, 445), (245, 445)]); h.text(287, 436, "video", "s", "middle")
    h.line([(137, 400), (137, 150)], "d"); h.text(147, 270, "ves y corriges", "s")
    h.box(640, 500, 225, 38, "Paro de emergencia", cls="r")
    h.line([(865, 519), (880, 519), (880, 222), (865, 222)], red=True)
    return h


# ---------- 2 eléctrico ----------
def electrico():
    h = Hoja("ELE-01", "Conexión eléctrica del banco de un dedo",
             "La fuente de 6 V alimenta el servo a través de fusible y paro; el ESP32 se alimenta aparte y comparte tierra", 900, 640)
    # potencia
    h.box(20, 50, 130, 80, "Fuente", "6 V, 5 A")
    h.box(195, 60, 95, 60, "Fusible", "3 A")
    h.box(335, 60, 130, 60, "Paro (NC)", "corta 6 V", cls="r")
    h.box(510, 50, 150, 80, "INA219", "dirección 0x41", "VIN+ → VIN−")
    h.box(745, 50, 135, 80, "Servo", "rojo: 6 V", "café: GND")
    for a, b in ((150, 195), (290, 335), (465, 510), (660, 745)):
        h.line([(a, 90), (b, 90)], "g", red=True)
    h.text(20, 34, "Potencia, cable de 18 AWG", "t")
    # condensador
    h.line([(700, 90), (700, 150)], fin=False, red=True)
    h.add('<path class="l g" d="M682 150H718M682 159H718"/>'); h.line([(700, 159), (700, 200)], fin=False)
    h.text(674, 153, "1000 µF", "s", "end"); h.text(674, 170, "16 V", "s", "end")
    # tierra comun
    h.line([(85, 130), (85, 200), (812, 200), (812, 130)], "g", fin=False)
    h.text(100, 192, "GND común: une fuente, servo, ESP32 y PCA9685", "s")
    # divisor
    h.line([(487, 90), (487, 225)], fin=False, red=True)
    h.add('<rect x="478" y="225" width="18" height="40" class="b"/><rect x="478" y="290" width="18" height="40" class="b"/>')
    h.line([(487, 265), (487, 290)], fin=False); h.line([(487, 330), (487, 345)], fin=False)
    h.add('<path class="l" d="M474 345H500M479 350H495M484 355H490"/>')
    h.text(505, 250, "10 kΩ", "s"); h.text(505, 315, "10 kΩ", "s")
    # esp32
    h.box(70, 300, 210, 260, "")
    h.text(82, 425, "ESP32", "t"); h.text(82, 444, "USB propio", "s"); h.text(82, 462, "de 5 V", "s")
    h.line([(487, 277), (320, 277), (320, 330), (280, 330)]); h.text(330, 295, "3 V = hay potencia", "s")
    h.text(272, 335, "GPIO34", "s", "end")
    pines = [(400, "3V3", "VCC (nunca a 5 V)"), (435, "GPIO21", "SDA"), (470, "GPIO22", "SCL"), (505, "GPIO25", "OE"), (540, "GND", "GND")]
    h.box(580, 380, 200, 180, "PCA9685", "dirección 0x40")
    for y, a, b in pines:
        h.text(272, y + 5, a, "s", "end")
        h.line([(280, y), (580, y)], fin=False)
        h.text(445, y - 6, b, "s", "middle")
    # pull-up OE
    h.add('<circle cx="330" cy="400" r="3.5" class="f"/><circle cx="330" cy="505" r="3.5" class="f"/>')
    h.line([(330, 400), (330, 418)], fin=False)
    h.add('<rect x="322" y="418" width="16" height="70" class="b"/>')
    h.line([(330, 488), (330, 505)], fin=False); h.text(345, 456, "2.2 kΩ", "s")
    # señal servo
    h.line([(780, 430), (850, 430), (850, 130)]); h.text(842, 300, "señal, canal 0", "s", "middle", -90)
    # i2c del ina
    h.line([(560, 435), (560, 130)], "d", ini=False);
    h.add('<circle cx="700" cy="200" r="3.5" class="f"/>')
    h.text(570, 262, "I²C (SDA y SCL),", "s"); h.text(570, 280, "3V3 y GND al INA219", "s")
    h.add('<circle cx="85" cy="200" r="3.5" class="f"/>')
    h.line([(85, 200), (40, 200), (40, 540), (70, 540)], "g", fin=False)
    h.text(20, 600, "La resistencia de 2.2 kΩ mantiene apagadas las salidas mientras el ESP32 arranca.", "s")
    h.text(20, 620, "El borne V+ del PCA9685 queda sin conectar: el servo toma su potencia directamente.", "s")
    return h


# ---------- 3 distribución ----------
def distribucion():
    h = Hoja("ELE-02", "Distribución de potencia, brazo completo",
             "Dos fuentes separadas pasan por un mismo paro y se reparten en ramales con fusible propio", 900, 400)
    h.box(20, 50, 150, 70, "Fuente A", "6 V, 20 A")
    h.box(20, 250, 150, 70, "Fuente B", "tensión del servo", "de hombro y codo")
    h.box(235, 140, 150, 90, "Paro", "2 contactores", "un botón", cls="r")
    h.line([(170, 85), (310, 85), (310, 140)], "g", red=True)
    h.line([(170, 285), (310, 285), (310, 230)], "g", red=True)
    h.line([(385, 165), (450, 165), (450, 50)], "g", red=True, fin=False)
    h.line([(385, 205), (450, 205), (450, 330)], "g", red=True, fin=False)
    r = [(50, "10 A", "Dedos", "canales 0–4, 5 servos"), (120, "10 A", "Palma, muñeca y giro", "canales 5–9, 5 servos"),
         (260, "según servo", "Codo", "canal 10"), (330, "según servo", "Hombro y base", "canales 11 y 12")]
    for y, f, t, d in r:
        h.line([(450, y), (490, y)], "g", red=True)
        h.box(490, y - 22, 110, 44, f)
        h.line([(600, y), (650, y)], "g", red=True)
        h.box(650, y - 27, 230, 54, t, d)
    h.text(20, 385, "La potencia va por borneras, no por el PCA9685: sus pistas no soportan esta corriente.", "s")
    return h


# ---------- 4 secuencia ----------
def secuencia():
    h = Hoja("CTL-01", "Un ciclo de control",
             "Desde que mueves la mano hasta que ves el resultado, con una meta total de 150 ms", 900, 560)
    xs = [(100, "Lentes"), (300, "Servidor"), (500, "ESP32"), (680, "Servo"), (820, "Cámara")]
    for x, t in xs:
        h.box(x - 65, 15, 130, 40, t); h.line([(x, 55), (x, 530)], "d", fin=False)
    ev = [(95, 100, 300, "pose de la mano + permiso", "0 ms"), (145, 300, 300, "filtra, traduce y limita", "30 ms"),
          (215, 300, 500, "13 ángulos, número y hora", "35 ms"), (265, 500, 500, "revisa vigencia", "40 ms"),
          (335, 500, 680, "nuevo pulso", "hasta 60 ms"), (385, 680, 820, "se ve el movimiento", ""),
          (435, 820, 300, "cuadro de video", "95 ms"), (485, 300, 100, "video codificado", "110 ms")]
    for y, a, b, t, ms in ev:
        if a == b:
            h.line([(a, y), (a + 34, y), (a + 34, y + 26), (a + 2, y + 26)]); h.text(a + 42, y + 18, t, "s")
        else:
            h.line([(a, y), (b, y)], "d" if y > 380 else ""); h.text((a + b) / 2 if y != 435 else 400, y - 7, t, "s", "middle")
        if ms:
            h.text(8, y + 5, ms, "s")
    h.text(8, 550, "imagen en tus ojos: 150 ms", "rt")
    return h


# ---------- 5 estados ----------
def estados():
    h = Hoja("CTL-02", "Estados de seguridad",
             "El brazo solo se mueve en el estado activo, y toda falla lo saca de ahí", 900, 430)
    h.box(20, 60, 150, 80, "Arranque", "salidas apagadas")
    h.box(255, 60, 150, 80, "Listo", "con potencia,", "sin moverse")
    h.box(500, 60, 160, 80, "Acercamiento", "va lento hacia", "tu postura")
    h.box(740, 60, 145, 80, "Activo", "te sigue")
    h.box(500, 230, 160, 80, "Pausa", "sostiene la", "posición")
    h.box(255, 330, 150, 80, "Paro", "salidas apagadas", cls="r")
    h.line([(170, 100), (255, 100)]); h.text(212, 90, "revisión OK", "s", "middle")
    h.line([(405, 100), (500, 100)]); h.text(452, 72, "pinza", "s", "middle"); h.text(452, 90, "izquierda", "s", "middle")
    h.line([(660, 100), (740, 100)]); h.text(700, 72, "error", "s", "middle"); h.text(700, 90, "< 5°", "s", "middle")
    h.line([(812, 140), (812, 270), (660, 270)]); h.text(804, 185, "sueltas la pinza, 200 ms", "s", "end"); h.text(804, 203, "sin señal o pierde tu mano", "s", "end")
    h.line([(540, 230), (540, 140)]); h.text(530, 190, "pinza otra vez", "s", "end")
    h.line([(580, 310), (580, 370), (405, 370)], red=True); h.text(595, 350, "botón o falla grave", "rt")
    h.text(595, 368, "(desde cualquier estado)", "s")
    h.line([(255, 370), (95, 370), (95, 140)]); h.text(105, 250, "se libera el botón", "s"); h.text(105, 268, "y se reinicia a mano", "s")
    return h


# ---------- 6 brazo ----------
def brazo():
    h = Hoja("MEC-01", "Disposición general del brazo",
             "Vista lateral del brazo extendido, con alcance de 580 mm desde el hombro", 900, 520)
    e, x0, piso = .95, 175, 430  # px por mm
    y = piso - BRAZO["base"] * e
    xc = x0 + BRAZO["superior"] * e; xm = xc + BRAZO["antebrazo"] * e; xf = xm + BRAZO["mano"] * e
    h.add(f'<path class="c" d="M20 {piso}H880"/>')
    for i in range(20, 880, 22):
        h.add(f'<path class="c" d="M{i} {piso + 9}l9 -9"/>')
    h.add(f'<path class="b" d="M{x0-75} {piso}v-16h150v16z M{x0-42} {piso-16}v-26h84v26z M{x0-24} {piso-42}L{x0-20} {y}h40L{x0+24} {piso-42}z"/>')
    h.add(f'<path class="b" d="M{x0} {y-27}L{xc} {y-20}V{y+20}L{x0} {y+27}z"/>')
    h.add(f'<path class="b" d="M{xc} {y-24}H{xc+120}L{xm} {y-15}V{y+15}L{xc+120} {y+24}H{xc}z"/>')
    for i in range(4):
        h.add(f'<rect x="{xc+30+i*23}" y="{y-13}" width="18" height="26" class="b"/>')
    h.add(f'<path class="b" d="M{xm} {y-15}h30q8 0 8 6v18q0 6-8 6h-30z"/>')
    for dy in (-11, 0, 11):
        h.add(f'<path class="b" d="M{xm+36} {y+dy-5}h{xf-xm+12}q7 5 0 10h-{xf-xm+12}z"/>')
    h.add(f'<path class="b" d="M{xm+14} {y+13}l38 28q10 2 8-8l-28-24z"/>')
    for x, r in ((x0, 27), (xc, 24), (xm, 15)):
        h.add(f'<circle cx="{x}" cy="{y}" r="{r}" class="b"/><circle cx="{x}" cy="{y}" r="4" class="f"/>')
    h.add(f'<path class="c e" d="M{x0-60} {y}H{xf+75}M{x0} {y-45}V{piso-4}"/>')
    # carga
    h.line([(xf, y + 22), (xf, y + 95)], "g", red=True); h.text(xf + 8, y + 90, "carga", "rt")
    # resorte
    h.add(f'<path class="l d" d="M{x0+18} {piso-60}L{x0+110} {y+22}"/>'); h.text(x0 + 88, y + 85, "resorte que ayuda al hombro", "s")
    # camara
    h.add(f'<path class="l" d="M50 {piso}V95"/><rect x="36" y="68" width="42" height="27" class="b"/><path class="b" d="M78 74l14-6v27l-14-6z"/>')
    h.add(f'<path class="c d" d="M92 82L{xf} {y-30}"/>'); h.text(100, 70, "cámara en mástil", "s")
    # cotas
    t = y - 95 + 0
    h.cota(x0, y - 45, xc, y - 24, f'{BRAZO["superior"]}', t); h.cota(xc, y - 24, xm, y - 15, f'{BRAZO["antebrazo"]}', t)
    h.cota(xm, y - 15, xf, y - 18, f'{BRAZO["mano"]}', t); h.cota(x0, y - 45, xf, y - 18, f"alcance {ALCANCE}", t - 34)
    h.add(f'<path class="c" d="M{xf} {y}H872M{xf+10} {piso}H872"/><path class="c" marker-start="url(#MEC-01-a)" marker-end="url(#MEC-01-a)" d="M862 {y}V{piso}"/>')
    h.text(855, (y + piso) / 2, f'{BRAZO["base"]}', "s", "middle", -90)
    for x, a in ((x0, "hombro"), (xc, "codo"), (xm, "muñeca")):
        h.text(x if x != x0 else x0 - 36, y + 46, a, "s", "middle" if x != x0 else "end")
    h.text(xc + 30, y + 66, "servos de la mano, hilos por la muñeca", "s"); h.text(x0 + 90, piso - 12, "base giratoria, atornillada a la mesa", "s")
    h.text(20, 490, "Cotas en mm. Alcance hasta el centro del agarre. No medir sobre el dibujo. Preliminar: depende de los servos.", "s")
    return h


# ---------- 7 movimientos de la mano ----------
def mano():
    h = Hoja("MEC-02", "Movimientos de la mano y canales",
             "Siete servos mueven la mano: uno por dedo, uno para oponer el pulgar y uno para arquear la palma", 900, 560)
    h.add('<path class="b" d="M330 500V350Q325 300 345 290L590 290Q612 300 608 380L560 500z"/>')
    dedos = [(355, 250, 34, [40, 30, 28, 30], "Meñique", 4), (420, 235, 38, [48, 36, 34, 36], "Anular", 3), (487, 230, 40, [52, 38, 36, 38], "Medio", 2), (556, 240, 38, [46, 35, 33, 36], "Índice", 1)]
    for x, _, w, fal, n, c in dedos:
        y = 290
        for f in fal:
            h.add(f'<rect x="{x-w/2}" y="{y-f}" width="{w}" height="{f-3}" rx="7" class="b"/>'); y -= f
        h.add(f'<path class="l d r" d="M{x} {y+12}V400L450 500"/>')
        h.text(x, y - 26, n, "t", "middle"); h.text(x, y - 9, f"canal {c}", "s", "middle")
    h.add('<g transform="translate(598 415) rotate(52)"><rect x="-22" y="-74" width="44" height="72" rx="9" class="b"/><rect x="-20" y="-122" width="40" height="46" rx="8" class="b"/><rect x="-18" y="-160" width="36" height="36" rx="10" class="b"/><path class="l d r" d="M0 -148V0"/></g>')
    h.add('<path class="l d r" d="M598 415L450 500"/>')
    h.text(738, 300, "Pulgar", "t"); h.text(738, 318, "canal 0: cierra", "s"); h.text(738, 336, "canal 5: opone", "s")
    h.line([(650, 440), (672, 420), (672, 392)]); h.text(662, 458, "opone", "s")
    h.line([(300, 400), (285, 370), (300, 340)], ini=True); h.text(272, 366, "Arco de palma", "t", "end"); h.text(272, 384, "canal 6", "s", "end")
    h.add('<path class="b" d="M385 500H515V545H385z"/>')
    h.text(535, 520, "Muñeca", "t"); h.text(535, 538, "canales 7 y 8", "s")
    h.line([(40, 60), (80, 60)], "d", red=True, fin=False); h.text(90, 65, "hilo", "s")
    h.text(20, 520, "Cada hilo cierra; un", "s"); h.text(20, 538, "elástico abre el dedo.", "s")
    return h


# ---------- 8 a 10 dedo, desde la geometría real ----------
V = json.loads((DOCS / "vistas.json").read_text())


def dibuja(h, lineas, e, x0, y0, cls="v", cerrar=False):
    h.add(f'<path class="{cls}" d="{camino(lineas, e, x0, y0, cerrar)}"/>')


def dedo():
    h = Hoja("MEC-03", "Dedo v2, conjunto", "Tres vistas acotadas del dedo recto sobre su base, de 188 mm de alto", 1040, 640)
    e, p = 2.6, 560
    xf, xl, xc = 200, 520, 850  # x = 0 o y = 0 de cada vista
    dibuja(h, V["recto_frente"], e, xf, p); dibuja(h, V["recto_lado"], e, xl, p)
    dibuja(h, V["recto_corte"], e, xc, p, "k", True)
    for x, t in ((xf, "Frente (palma)"), (xl, "Costado"), (xc, "Corte por el centro")):
        h.text(x + 9 * e, 40, t, "t", "middle")
        h.add(f'<path class="c e" d="M{x} {p-194*e}V{p+4}"/>')
    # frente: anchos y pie
    y = lambda z: p - z * e
    h.cota(xf - 36 * e, y(0), xf + 54 * e, y(0), "90", p + 34)
    for z, w, zz in ((99, "20", 99), (126, "18", 126), (149, "17.6", 149), (178, "16", 172)):
        h.add(f'<path class="c" d="M{xf+float(w)/2*e} {y(zz)}H{xf+58}"/>'); h.text(xf + 62, y(zz) + 5, f"ancho {w}", "s")
    h.add(f'<path class="c" d="M{xf+14*e} {y(64)}H{xf+58}"/>'); h.text(xf + 62, y(64) + 5, "ancho 28", "s")
    # costado: alturas
    r = xl - 36 * e
    h.cota(r, y(0), xl - 14, y(82), "82", r - 24, "v"); h.cota(xl - 14, y(82), xl - 14, y(114), "32", r - 24, "v")
    h.cota(xl - 14, y(114), xl - 14, y(138), "24", r - 24, "v"); h.cota(xl - 14, y(138), xl - 14, y(160), "22", r - 24, "v")
    h.cota(xl - 14, y(160), xl - 4, y(188), "28", r - 24, "v")
    h.cota(r, y(0), xl - 4, y(188), "188", r - 52, "v")
    h.cota(xl - 36 * e, y(0), xl + 54 * e, y(0), "90", p + 34)
    # corte: rutas
    h.add(f'<path class="l r d" d="M{xc-3.7*e} {y(167)}V{y(138)}L{xc-5*e} {y(114)}L{xc-6.6*e} {y(82)}V{y(52)}"/>')
    h.add(f'<path class="l d" d="M{xc+5.9*e} {y(170)}V{y(62)}"/>')
    h.text(xc - 60, y(98), "tendón", "rt", "end"); h.add(f'<path class="c r" d="M{xc-56} {y(98)-4}H{xc-6*e}"/>')
    h.text(xc + 62, y(98), "elástico", "s"); h.add(f'<path class="c" d="M{xc+58} {y(98)-4}H{xc+6*e}"/>')
    for z, a in ((160, "3.7"), (138, "3.7"), (114, "5.0"), (82, "6.6")):
        h.text(xc - 60, y(z) + 5, f"brazo {a}", "s", "end"); h.add(f'<path class="c" d="M{xc-56} {y(z)}H{xc}"/><circle cx="{xc}" cy="{y(z)}" r="3" class="f"/>')
    h.text(20, 625, "Cotas en mm. Material: PETG, yema de TPU 95A. Servo y plato con medidas de catálogo: mide los tuyos antes de imprimir.", "s")
    return h


def dedo2():
    h = Hoja("MEC-04", "Dedo v2, planta, agarre y cierre", "Las cuatro falanges rodean un tubo de 32 mm", 1040, 640)
    e = 2.2
    dibuja(h, V["recto_arriba"], e, 140, 330)
    h.text(160, 40, "Planta", "t", "middle"); h.text(540, 40, "Rodeando un tubo de 32 mm", "t", "middle"); h.text(880, 40, "Cerrado, sin objeto", "t", "middle")
    h.cota(140 - 36 * e, 330 + 36 * e, 140 + 54 * e, 330 + 36 * e, "90", 450)
    h.cota(140 - 36 * e, 330 + 36 * e, 140 - 36 * e, 330 - 54 * e, "90", 34, "v")
    p = 440
    h.add(f'<circle cx="{530-31*e}" cy="{p-78*e}" r="{16*e}" class="b r"/>')
    dibuja(h, V["tubo_lado"], e, 530, p); dibuja(h, V["cerrado_lado"], e, 860, p)
    h.text(530 - 31 * e, p - 78 * e + 5, "tubo", "rt", "middle")
    h.text(60, 510, "Giro máximo de cada junta", "t"); h.text(60, 532, "nudillo 68°, segunda 60°,", "s"); h.text(60, 552, "tercera 52°, punta 47°", "s")
    h.text(400, 510, "Agarre simulado", "t"); h.text(400, 532, "juntas a 45°, 53°, 52° y 47°", "s"); h.text(400, 552, "4 contactos en un arco de 152°", "s")
    h.text(740, 510, "Carrete y servo", "t"); h.text(740, 532, "radio 11, hilo 24.4", "s"); h.text(740, 552, "cierra a unos 127°; nunca más de 140°", "s")
    h.text(60, 610, "Cotas en mm. Posturas calculadas; falta comprobarlas en la pieza real.", "s")
    return h


def piezas():
    h = Hoja("MEC-05", "Dedo v2, piezas impresas", "Las nueve piezas impresas, de frente y de costado, con su tamaño total", 1040, 760)
    n = [("base", "Base", 1.55), ("nudillo", "Nudillo", 2.6), ("proximal", "Falange proximal", 2.6), ("media", "Falange media", 2.6), ("intermedia", "Falange intermedia", 2.6),
         ("distal", "Falange distal", 2.6), ("yema", "Yema (TPU)", 2.6), ("carrete", "Carrete", 2.6), ("tapa", "Tapa del carrete", 2.1)]
    for i, (k, t, e) in enumerate(n):
        x, y = 110 + 205 * (i % 5), 185 + 360 * (i // 5)
        a, b, c = V[k]["caja"]
        v2 = "arriba" if k in ("carrete", "tapa", "base") else "lado"
        v1 = "frente"
        h.text(x, y - 145, t, "t", "middle")
        if k in ("base", "tapa"):  # una sobre otra
            f2 = b
            tot = (c + f2) * e + 24
            y1 = y - 125 + c * e / 2 + 10; y2 = y1 + c * e / 2 + 24 + f2 * e / 2
            dibuja(h, V[k][v1], e, x, y1); dibuja(h, V[k][v2], e, x, y2)
        else:
            w2, hh = (a if v2 == "arriba" else b), 0
            sep = a * e / 2 + w2 * e / 2 + 22
            dibuja(h, V[k][v1], e, x - sep / 2 + (w2 - a) * e / 4, y); dibuja(h, V[k][v2], e, x + sep / 2 + (w2 - a) * e / 4, y)
        h.text(x, y + 165, f"{a:g} × {b:g} × {c:g}", "s", "middle")
    h.text(20, 745, "Ancho × fondo × alto en mm. Las escalas varían entre piezas: para fabricar usa los archivos STEP o 3MF.", "s")
    return h


# ---------- cuaderno ----------
def fila(cs, tag="td"):
    return "<tr>" + "".join(f"<{tag}>{escape(c)}</{tag}>" for c in cs) + "</tr>"


def tabla(cab, filas):
    return f'<table class="stack"><thead>{fila(cab, "th")}</thead><tbody>{"".join(map(fila, filas))}</tbody></table>'


def lam(h, nota):
    return (f'<figure id="{h.id.lower()}"><div class="scroll">{h.svg()}</div><figcaption><b>{h.id} · {h.titulo}</b> '
            f'{nota} <a href="planos/{h.id}.svg">Abrir SVG</a></figcaption></figure>')


def main():
    hojas = {f.__name__: f() for f in (arquitectura, electrico, distribucion, secuencia, estados, brazo, mano, dedo, dedo2, piezas)}
    (DOCS / "planos").mkdir(exist_ok=True)
    for h in hojas.values():
        (DOCS / "planos" / f"{h.id}.svg").write_text(h.svg(css=True), encoding="utf-8")
    filas = []
    for c in (0, .25, .5, 1):
        a, b = pares(c)
        filas.append([f"{c*1000:.0f} g", f"{a:.1f} N·m", f"{a*2*10.197:.0f} kg·cm", f"{b:.1f} N·m", f"{b*2*10.197:.0f} kg·cm"])
    t = (DOCS / "plantilla.html").read_text(encoding="utf-8")
    rep = {"CSS_PLANOS": CSS, "TABLA_PAR": tabla(["Carga", "Par en el hombro", "Servo de hombro", "Par en el codo", "Servo de codo"], filas)}
    rep["TABLA_DEDO"] = tabla(["Golpe o tirón de 50 N en la punta", "Factor calculado", "Factor pedido"], [
        ["De lado, en el nudillo", "2.16", "2"], ["De lado, en la falange proximal", "2.29", "1.5"], ["De lado, en la media", "2.23", "1.5"], ["De lado, en la intermedia", "3.2", "1.5"], ["Hacia atrás", "1.59", "1.5"]])
    rep["TABLA_ETAPAS"] = tabla(["Etapa", "Qué se construye", "Se aprueba si"], [
        ["1. Dedo", "Un dedo con su servo en la base de pruebas", "Cierra y abre 500 veces sin roturas; se miden fricción del hilo y fuerza en la yema"],
        ["2. Dedo desde RV", "Lentes, servidor y ESP32 mueven ese dedo", "Sigue tu índice; se detiene en menos de 250 ms al apagar el WiFi"],
        ["3. Cámara", "Video en los lentes", "150 ms o menos, medidos grabando tu mano y la pantalla juntas"],
        ["4. Pinza", "Pulgar con oposición", "Levanta y suelta un objeto de 100 g, 18 de 20 veces"],
        ["5. Mano", "Cinco dedos y palma que se arquea", "Sostiene una botella de 500 g durante 1 minuto"],
        ["6. Brazo", "Hombro, codo, muñeca y base", "Mueve 500 g de un punto a otro sin que un servo pase de 60 °C"],
    ])
    rep["TABLA_COMPRAS"] = tabla(["Pieza", "Cantidad", "Detalle"], [
        ["ESP32 DevKit", "1", "Con cable USB"], ["PCA9685", "1", "Módulo de 16 canales"], ["INA219", "1", "Módulo con resistencia de 0.1 Ω"],
        ["Servo metálico", "1", "Tamaño estándar, tipo MG996R"], ["Fuente", "1", "6 V, 5 A, regulada"],
        ["Botón de paro", "1", "Contacto normalmente cerrado, 5 A DC o más"], ["Fusible y portafusible", "1", "3 A"],
        ["Condensador", "1", "1000 µF, 16 V"], ["Resistencias", "3", "Dos de 10 kΩ y una de 2.2 kΩ"],
        ["Hilo trenzado de pesca", "2 m", "PE o Dyneema, 45 kg o más, de 0.5 a 0.8 mm"], ["Cable", "2 m", "18 AWG para potencia, 26 AWG para señal"],
        ["Filamento PETG", "126 g", "Más un poco para pruebas"], ["Filamento TPU 95A", "3 g", "Para la yema"],
        ["Cordón elástico redondo", "1 m", "2 mm"], ["Tornillos M3", "22", "1 de 20 mm, 7 de 16, 4 de 12, 9 de 10 y 1 de 8"],
    ])
    for k, h in hojas.items():
        rep["SVG_" + k] = h
    t = re.sub(r"\{\{(\w+)(?:\|([^}]*))?\}\}", lambda m: lam(rep[m[1]], m[2]) if isinstance(rep[m[1]], Hoja) else rep[m[1]], t)
    (DOCS / "index.html").write_text(t, encoding="utf-8")
    for f in filas: print(f)


if __name__ == "__main__":
    main()
