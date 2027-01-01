#!/usr/bin/env python3
"""Junta los STL del dedo en simulador/mallas.bin y mallas.json. Uso: python3 simulador/extrae_mallas.py RECTO.stl

RECTO.stl es el conjunto exportado con el dedo abierto. Las falanges se guardan en su propio marco;
la base (con el nudillo), el servo, el carrete y la tapa, ya colocados.
"""
import json, sys
from pathlib import Path
import numpy as np

RAIZ = Path(__file__).parent.parent
D = RAIZ / "modelo" / "dedo-v3"


def leer(f):
    b = f.read_bytes()
    t = np.frombuffer(b[84:], dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]))["v"]
    return t.astype(np.float64)


def normales(T, limite=np.cos(np.radians(32))):
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); a = np.linalg.norm(n, axis=1); T, n, a = T[a > 1e-9], n[a > 1e-9], a[a > 1e-9]
    u = n / a[:, None]
    _, ids = np.unique(np.round(T.reshape(-1, 3), 3), axis=0, return_inverse=True); ids = ids.ravel()
    orden = np.argsort(ids); corte = np.flatnonzero(np.diff(ids[orden])) + 1; N = np.zeros((len(ids), 3))
    for g in np.split(orden, corte):
        c = g // 3; W = (u[c] @ u[c].T > limite) * a[c][None, :]; N[g] = W @ u[c]
    return T, N / np.linalg.norm(N, axis=1)[:, None]


def banco(f):
    """Separa el conjunto abierto en grupos de triángulos unidos y los reparte por pieza."""
    T = leer(f); _, ids = np.unique(np.round(T.reshape(-1, 3), 3), axis=0, return_inverse=True); ids = ids.reshape(-1, 3); p = np.arange(ids.max() + 1)
    while True:
        m, q = p[ids].min(1), p.copy()
        for k in range(3): np.minimum.at(q, ids[:, k], m)
        q = q[q]
        if (q == p).all(): break
        p = q
    c, out = p[ids[:, 0]], {}
    for k in np.unique(c):
        t = T[c == k]; a, b = t.reshape(-1, 3).min(0), t.reshape(-1, 3).max(0); d = sorted(b - a)
        if b[2] > 91 or len(t) > 1400 and d[2] < 20: continue  # falanges (se mueven aparte) y tornillos (pesan mucho y casi no se ven)
        n = "base" if b[2] > 85 and d[2] > 80 else "servo" if d[0] > 20 and d[2] > 40 and a[0] > 0 else "tapa" if d[0] < 4 and d[2] > 35 else "carrete" if d[1] > 25 else "servo"
        out.setdefault(n, []).append(t)
    return {k: np.concatenate(v) for k, v in out.items()}


out, idx = bytearray(), {}
piezas = {k: leer(D / f"{k}.stl") for k in ("proximal", "media", "intermedia", "distal", "yema")} | banco(Path(sys.argv[1]))
for k, t in piezas.items():
    T, N = normales(t)
    V = T.reshape(-1, 3) / 1000
    idx[k] = {"desde": len(out), "vertices": len(V)}
    out += V.astype("<f4").tobytes() + np.round(N * 127).astype("i1").tobytes()
    out += b"\0" * (-len(out) % 4)
(RAIZ / "simulador" / "mallas.bin").write_bytes(out)
(RAIZ / "simulador" / "mallas.json").write_text(json.dumps(idx))
print({k: v["vertices"] // 3 for k, v in idx.items()}, len(out) // 1024, "KB")
