"""Vistas ortográficas con líneas ocultas removidas y cortes, desde mallas STL."""
import numpy as np

# eje de pantalla u, eje vertical v, dirección hacia quien mira
VISTAS = {"frente": ((1, 0, 0), (0, 0, 1), (0, -1, 0)),
          "lado": ((0, 1, 0), (0, 0, 1), (1, 0, 0)),
          "arriba": ((1, 0, 0), (0, 1, 0), (0, 0, 1))}


def leer(ruta):
    b = open(ruta, "rb").read()
    n = int.from_bytes(b[80:84], "little")
    t = np.dtype([("n", "<3f4"), ("v", "<9f4"), ("a", "<u2")])
    return np.frombuffer(b[84:], t, n)["v"].reshape(-1, 3, 3).astype(float)


def aristas(tri, w, ang=28):
    """Aristas vivas y de contorno, vistas desde w."""
    q = np.round(tri.reshape(-1, 3) * 200).astype(np.int64)
    pts, idx = np.unique(q, axis=0, return_inverse=True)
    f = idx.reshape(-1, 3)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    a = np.linalg.norm(n, axis=1)
    ok = a > 1e-7
    f, n = f[ok], n[ok] / a[ok, None]
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    cara = np.tile(np.arange(len(f)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, cara = e[o], cara[o]
    out, i = [], 0
    c, d = np.cos(np.radians(ang)), n @ w
    while i < len(e):
        j = i + 1
        while j < len(e) and (e[j] == e[i]).all():
            j += 1
        cs = cara[i:j]
        if len(cs) == 2:
            p, r = cs
            if n[p] @ n[r] < c or (d[p] > 1e-4) != (d[r] > 1e-4) and n[p] @ n[r] < .9999999:
                out.append(e[i])
        i = j
    return pts[np.array(out)] / 200.0


def vista(tri, nombre, res=.12):
    """Devuelve segmentos visibles [(u1, v1, u2, v2)] en mm."""
    u, v, w = (np.array(x, float) for x in VISTAS[nombre])
    P = np.stack([tri @ u, tri @ v, tri @ w], -1)
    lo = P[..., :2].min((0, 1)) - 1
    tam = np.ceil((P[..., :2].max((0, 1)) + 1 - lo) / res).astype(int)
    Z = np.full((tam[1], tam[0]), -1e9)
    for T in P:
        a, b, c = T
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        i0, j0 = np.floor((T[:, :2].min(0) - lo) / res).astype(int)
        i1, j1 = np.ceil((T[:, :2].max(0) - lo) / res).astype(int) + 1
        x = lo[0] + (np.arange(i0, i1) + .5) * res
        y = (lo[1] + (np.arange(j0, j1) + .5) * res)[:, None]
        l1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
        l2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
        z = np.where((l1 >= -1e-6) & (l2 >= -1e-6) & (l1 + l2 <= 1 + 1e-6), a[2] + l1 * (b[2] - a[2]) + l2 * (c[2] - a[2]), -1e9)
        s = Z[j0:j1, i0:i1]
        np.maximum(s, z[:s.shape[0], :s.shape[1]], out=s)
    segs = []
    for A, B in aristas(tri, w):
        p, q = (np.array([X @ u, X @ v, X @ w]) for X in (A, B))
        L = np.hypot(*(q - p)[:2])
        if L < .02:
            continue
        k = max(2, int(L / .3) + 1)
        t = (np.arange(k) + .5) / k
        S = p + t[:, None] * (q - p)
        ij = np.floor((S[:, :2] - lo) / res).astype(int)
        # basta que un vecino quede detrás: la arista está en el borde
        vis = np.zeros(k, bool)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                vis |= Z[np.clip(ij[:, 1] + dj, 0, tam[1] - 1), np.clip(ij[:, 0] + di, 0, tam[0] - 1)] <= S[:, 2] + .12
        i = 0
        while i < k:
            if vis[i]:
                j = i
                while j + 1 < k and vis[j + 1]:
                    j += 1
                a, b = p + i / k * (q - p), p + (j + 1) / k * (q - p)
                segs.append((a[0], a[1], b[0], b[1]))
                i = j
            i += 1
    return segs + silueta(Z > -1e8, lo, res)


def silueta(m, lo, res):
    """Contorno exterior de la máscara; cierra los huecos que dejan las mallas."""
    out = []
    for m2, giro in ((m, False), (m.T, True)):
        for i, j in zip(*np.nonzero(m2[:, 1:] != m2[:, :-1])):
            x, y0, y1 = (j + 1) * res, i * res, (i + 1) * res
            a, b = ((x, y0), (x, y1)) if not giro else ((y0, x), (y1, x))
            out.append((a[0] + lo[0], a[1] + lo[1], b[0] + lo[0], b[1] + lo[1]))
    return [("s", encadenar(out, res / 2))]


def corte(tri, x=0.013):
    """Contorno del corte por el plano X = x, en (Y, Z)."""
    d = tri[..., 0] - x
    out = []
    for T, s in zip(tri[(d.min(1) < 0) & (d.max(1) > 0)], d[(d.min(1) < 0) & (d.max(1) > 0)]):
        p = []
        for i in range(3):
            j = (i + 1) % 3
            if (s[i] < 0) != (s[j] < 0):
                r = T[i] + s[i] / (s[i] - s[j]) * (T[j] - T[i])
                p.append((r[1], r[2]))
        out.append((*p[0], *p[1]))
    return out


def encadenar(segs, tol=.05):
    """Une segmentos en polilíneas para que el SVG pese menos."""
    clave = lambda x, y: (round(x / tol), round(y / tol))
    segs = list({tuple(sorted((clave(a, b), clave(c, d)))): (a, b, c, d) for a, b, c, d in segs if clave(a, b) != clave(c, d)}.values())
    de = {}
    for i, (a, b, c, d) in enumerate(segs):
        de.setdefault(clave(a, b), []).append(i); de.setdefault(clave(c, d), []).append(i)
    libre, out = set(range(len(segs))), []

    def sigue(l):
        while True:
            k = clave(*l[-1])
            i = next((i for i in de[k] if i in libre), None)
            if i is None:
                return l
            libre.discard(i)
            a, b, c, d = segs[i]
            l.append((c, d) if clave(a, b) == k else (a, b))
    for i in range(len(segs)):
        if i in libre:
            libre.discard(i)
            a, b, c, d = segs[i]
            l = sigue([(a, b), (c, d)])
            out.append(sigue(l[::-1]))
    return out


def recta(l, tol=.04):
    """Douglas-Peucker."""
    if len(l) < 3:
        return l
    A = np.array(l); d = A[-1] - A[0]; L = np.hypot(*d)
    r = A - A[0]
    h = np.abs(r[:, 0] * d[1] - r[:, 1] * d[0]) / L if L > 1e-6 else np.hypot(*r.T)
    i = int(h.argmax())
    return [l[0], l[-1]] if h[i] < tol else recta(l[:i + 1], tol)[:-1] + recta(l[i:], tol)


def camino(lineas, e, x0, y0, cerrar=False):
    """Atributo d de SVG: escala e, origen (x0, y0), eje vertical hacia arriba."""
    return "".join("M" + "L".join(f"{x0+x*e:.1f} {y0-y*e:.1f}" for x, y in recta(l)) + ("z" if cerrar else "") for l in lineas)
