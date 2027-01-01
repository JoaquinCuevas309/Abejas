#!/usr/bin/env python3
"""Sirve el simulador por HTTPS a los lentes y pasa las órdenes al ESP32.

Uso:  python control/servidor.py            solo tu red local
      python control/servidor.py --camara 0 agrega una cámara USB (necesita: pip install opencv-python)
La primera vez crea un certificado, un PIN y la clave del robot en control/.local/, que no se sube al repositorio.
"""
import argparse, asyncio, hmac, ipaddress, json, math, mimetypes, secrets, socket, ssl, struct, time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from aiohttp import WSMsgType, web

AQUI = Path(__file__).parent
for t, x in (("text/javascript", ".js"), ("application/wasm", ".wasm"), ("application/json", ".json")):
    mimetypes.add_type(t, x)  # en algunas computadoras Windows vienen mal y la página no carga
LOCAL = AQUI / ".local"
ESTADOS = ["Arranque", "Listo", "Acercamiento", "Activo", "Pausa", "Paro"]
DETALLES = {1: "Un servo no responde.", 2: "Servo demasiado caliente.", 3: "Tensión fuera de rango.", 4: "Un servo informó un error.",
            5: "Un servo no aceptó la configuración.", 20: "Calibrando.", 21: "Falta calibrar los dedos."}
P_PERMISO, P_MANO, P_PARO, P_REINICIO = 1, 2, 4, 8


def mi_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.168.255.255", 1))  # no manda nada: solo pregunta qué red usaría
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def secretos():
    LOCAL.mkdir(mode=0o700, exist_ok=True)
    f = LOCAL / "secretos.json"
    if not f.exists():
        f.touch(mode=0o600)
        f.write_text(json.dumps({"pin": f"{secrets.randbelow(10**6):06}", "clave": secrets.token_hex(16)}))
    return json.loads(f.read_text())


def certificado(ip):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID
    c, k = LOCAL / f"{ip}.crt", LOCAL / f"{ip}.key"
    if not (c.exists() and k.exists()):
        llave, n = ec.generate_private_key(ec.SECP256R1()), x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "brazo-local")])
        hoy = datetime.now(timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(n).issuer_name(n).public_key(llave.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(hoy - timedelta(days=1)).not_valid_after(hoy + timedelta(days=365))
                .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address(ip))]), False).sign(llave, hashes.SHA256()))
        k.touch(mode=0o600)
        k.write_bytes(llave.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        c.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    s = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    s.load_cert_chain(c, k)
    return s


def firma(clave, d):
    return hmac.digest(clave.encode(), d, "sha256")[:16]


class Robot(asyncio.DatagramProtocol):
    """Habla con el ESP32. Solo cree en los estados firmados con la misma clave."""

    def __init__(self, clave):
        self.clave, self.dir, self.sesion, self.numero, self.visto, self.ultimo, self.estado = clave, None, None, 0, 0.0, 0, {}

    def connection_made(self, t):
        self.t = t

    def datagram_received(self, d, dir):
        if len(d) != 64 or d[:4] != b"ABJ2" or not hmac.compare_digest(firma(self.clave, d[:48]), d[48:]):
            return
        sesion, numero = struct.unpack_from("<II", d, 4)
        if sesion == self.sesion and numero <= self.ultimo:
            return
        if sesion != self.sesion:
            self.sesion, self.numero = sesion, 0
        self.ultimo, self.dir, self.visto = numero, dir, time.monotonic()
        pos, temp, carga = d[16:23], d[23:30], d[31:38]
        self.estado = {"estado": ESTADOS[d[12]] if d[12] < 6 else "?", "detalle": DETALLES.get(d[13], ""), "tension": d[30] / 10,
                       "dedos": [None if p == 255 else {"cierre": p / 250, "temperatura": t, "carga": c} for p, t, c in zip(pos, temp, carga)]}

    @property
    def vivo(self):
        return self.dir is not None and time.monotonic() - self.visto < 1

    def manda(self, m):
        o = m.get("objetivo")
        if not self.vivo or not isinstance(o, list) or len(o) != 13 or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in o):
            return False
        b = P_PERMISO * (m.get("permiso") is True) | P_MANO * (m.get("mano") is True) | P_PARO * (m.get("paro") is True) | P_REINICIO * (m.get("reinicio") is True)
        v = [max(-32000, min(32000, round(x * (10000 if i < 7 else 100)))) for i, x in enumerate(o)]
        self.numero += 1
        d = struct.pack("<4sIIB3x13h", b"ABJ1", self.sesion, self.numero, b, *v).ljust(48, b"\0")
        self.t.sendto(d + firma(self.clave, d), self.dir)
        return True


class Camara:
    def __init__(self, n):
        import cv2
        self.cv, self.c, self.cuadro, self.n = cv2, cv2.VideoCapture(n), None, 0
        self.c.set(cv2.CAP_PROP_FRAME_WIDTH, 640); self.c.set(cv2.CAP_PROP_FRAME_HEIGHT, 480); self.c.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        if not self.c.isOpened():
            raise SystemExit(f"No se pudo abrir la cámara {n}.")

    def lee(self):
        while True:
            ok, f = self.c.read()
            if ok:
                ok, j = self.cv.imencode(".jpg", f, [self.cv.IMWRITE_JPEG_QUALITY, 70])
                self.cuadro, self.n = j.tobytes(), self.n + 1
            else:
                time.sleep(.1)


def crea_app(pin, robot, camara=None):
    app, e = web.Application(), {"dueno": None, "fallos": 0, "espera": 0.0}

    @web.middleware
    async def cabeceras(r, handler):  # aiohttp exige este nombre
        x = await handler(r)
        if not x.prepared:
            x.headers["Cache-Control"] = "no-cache"
            x.headers["X-Content-Type-Options"] = "nosniff"
        return x
    app.middlewares.append(cabeceras)

    async def hola(_):
        return web.json_response({"servidor": "abejas"})

    async def ws(r):
        if r.headers.get("Origin") != f"https://{r.host}":  # otra página no puede usar tu navegador para mover el robot
            raise web.HTTPForbidden()
        w = web.WebSocketResponse(max_msg_size=4096, heartbeat=5)
        await w.prepare(r)

        async def fuera(t):
            await w.send_json({"error": t}); await w.close(); return w
        try:
            m = await w.receive_json(timeout=5)
        except (TypeError, ValueError, asyncio.TimeoutError):
            return await fuera("No llegó el PIN.")
        if time.monotonic() < e["espera"]:
            return await fuera("Demasiados intentos. Espera medio minuto.")
        if not isinstance(m, dict) or not hmac.compare_digest(str(m.get("pin", "")).encode(), pin.encode()):
            e["fallos"] += 1
            if e["fallos"] >= 5:
                e["fallos"], e["espera"] = 0, time.monotonic() + 30
            return await fuera("PIN incorrecto.")
        e["fallos"] = 0
        if e["dueno"] is not None:
            return await fuera("Otro dispositivo ya está controlando el robot.")
        e["dueno"] = w

        async def informa():
            n = -1; t = 0
            while not w.closed:
                if time.monotonic() - t > .1:
                    t = time.monotonic(); await w.send_json({"robot": robot.vivo, **(robot.estado if robot.vivo else {})})
                if camara and camara.n != n:
                    n = camara.n; await w.send_bytes(camara.cuadro)
                await asyncio.sleep(.015)
        tarea, ultimo = asyncio.create_task(informa()), 0
        try:
            async for x in w:
                if x.type != WSMsgType.TEXT:
                    continue
                try:
                    m = json.loads(x.data)
                except ValueError:
                    continue
                if isinstance(m, dict) and isinstance(m.get("n"), int) and m["n"] > ultimo:
                    ultimo = m["n"]; robot.manda(m)
        finally:  # al irse, nadie manda órdenes y el ESP32 se pausa solo a los 200 ms
            e["dueno"] = None; tarea.cancel()
        return w

    async def inicio(_):
        raise web.HTTPFound("/index.html")
    app.router.add_get("/", inicio); app.router.add_get("/api/hola", hola); app.router.add_get("/ws", ws)
    app.router.add_static("/", AQUI.parent / "simulador")
    return app


async def principal(a):
    ip, s = a.ip or mi_ip(), secretos()
    robot = Robot(s["clave"])
    await asyncio.get_running_loop().create_datagram_endpoint(lambda: robot, local_addr=("0.0.0.0", a.udp))
    cam = Camara(a.camara) if a.camara is not None else None
    if cam:
        import threading
        threading.Thread(target=cam.lee, daemon=True).start()
    c = web.AppRunner(crea_app(s["pin"], robot, cam), access_log=None); await c.setup()
    await web.TCPSite(c, "0.0.0.0", a.puerto, ssl_context=certificado(ip)).start()
    print(f"\nAbre en los lentes:  https://{ip}:{a.puerto}\nPIN para el robot:   {s['pin']}\nClave para config.h: {s['clave']}\n\nLos lentes avisarán que el certificado no es conocido: es el tuyo. Ctrl+C para salir.", flush=True)
    await asyncio.Event().wait()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Servidor local del brazo teleoperado")
    p.add_argument("--camara", type=int, metavar="N", help="número de la cámara USB, normalmente 0")
    p.add_argument("--puerto", type=int, default=8443); p.add_argument("--udp", type=int, default=4211); p.add_argument("--ip", help="dirección de esta computadora, si no la detecta bien")
    try:
        asyncio.run(principal(p.parse_args()))
    except KeyboardInterrupt:
        pass
