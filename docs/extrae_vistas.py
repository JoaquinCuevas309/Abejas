"""Calcula las vistas de los STL y las guarda en docs/vistas.json.

Uso: python3 docs/extrae_vistas.py RECTO.stl CERRADO.stl TUBO.stl
Son el ensamble del dedo exportado abierto, cerrado y rodeando un tubo de 32 mm.
"""
import json, sys
from pathlib import Path
from vistas import corte, encadenar, leer, recta, vista

DOCS = Path(__file__).parent
PIEZAS = ["base", "nudillo", "proximal", "media", "intermedia", "distal", "yema", "carrete", "tapa"]


def lin(segs):
    if segs and segs[-1][0] == "s":  # silueta trazada en píxeles: se alisa más
        sil = [[[round(x, 2), round(y, 2)] for x, y in recta(l[:len(l) // 2 + 1], .13)[:-1] + recta(l[len(l) // 2:], .13)] for l in segs[-1][1]]
        return lin(segs[:-1]) + sil
    return [[[round(x, 2), round(y, 2)] for x, y in recta(l)] for l in encadenar(segs)]


out = {}
recto, cerrado, tubo = map(leer, sys.argv[1:4])
for v in ("frente", "lado", "arriba"):
    out["recto_" + v] = lin(vista(recto, v))
out["cerrado_lado"] = lin(vista(cerrado, "lado"))
out["tubo_lado"] = lin(vista(tubo, "lado"))
out["recto_corte"] = lin(corte(recto))
for p in PIEZAS:
    t = leer(DOCS.parent / "modelo/dedo-v3" / f"{p}.stl")
    c = (t.min((0, 1)) + t.max((0, 1))) / 2
    out[p] = {"caja": [round(float(x), 1) for x in t.max((0, 1)) - t.min((0, 1))],
              **{v: lin(vista(t - c, v, .08)) for v in ("frente", "lado", "arriba")}}
(DOCS / "vistas.json").write_text(json.dumps(out, separators=(",", ":")))
print({k: v["caja"] if isinstance(v, dict) else len(v) for k, v in out.items()})
