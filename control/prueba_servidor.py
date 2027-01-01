"""Prueba el servidor completo con un ESP32 inventado. Uso: python control/prueba_servidor.py"""
import asyncio, struct, tempfile, time
from pathlib import Path
import aiohttp
from aiohttp import web
import servidor as s


class Esp(asyncio.DatagramProtocol):
    def __init__(self): self.llego = []
    def connection_made(self, t): self.t = t
    def datagram_received(self, d, _): self.llego.append(d)
    def estado(self, puerto, n, clave="clave", sesion=77, e=1):
        d = struct.pack("<4sIIBBH", b"ABJ2", sesion, n, e, 0, 20) + bytes([255, 125, 255, 255, 255, 255, 255] + [0, 41] + [0] * 5 + [121] + [0, 12] + [0] * 5)
        d = d.ljust(48, b"\0"); self.t.sendto(d + s.firma(clave, d), ("127.0.0.1", puerto))


async def main():
    s.LOCAL = Path(tempfile.mkdtemp()); lazo = asyncio.get_running_loop(); robot = s.Robot("clave")
    t, _ = await lazo.create_datagram_endpoint(lambda: robot, local_addr=("127.0.0.1", 0)); up = t.get_extra_info("sockname")[1]
    _, esp = await lazo.create_datagram_endpoint(Esp, local_addr=("127.0.0.1", 0))
    c = web.AppRunner(s.crea_app("123456", robot)); await c.setup(); sitio = web.TCPSite(c, "127.0.0.1", 0, ssl_context=s.certificado("127.0.0.1")); await sitio.start()
    u = f"https://127.0.0.1:{sitio._server.sockets[0].getsockname()[1]}"; o = {"Origin": u}
    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(ssl=False)) as h:
        assert (await (await h.get(u + "/api/hola")).json())["servidor"] == "abejas"
        for f in ("/index.html", "/lib/mujoco.wasm"): r = await h.get(u + f); assert r.status == 200 and len(await r.read()) > 1000
        assert (await h.get(u + "/../control/.local/secretos.json")).status == 404
        try: await h.ws_connect(u + "/ws", headers={"Origin": "https://malo.example"}); assert False
        except aiohttp.WSServerHandshakeError as e: assert e.status == 403

        async def entra(pin):
            w = await h.ws_connect(u + "/ws", headers=o); await w.send_json({"pin": pin}); return w, await w.receive_json()
        assert "incorrecto" in (await entra("000000"))[1]["error"]
        esp.estado(up, 1, clave="otra"); await asyncio.sleep(.05); assert not robot.vivo  # firma falsa
        esp.estado(up, 1); await asyncio.sleep(.05); assert robot.vivo
        w, m = await entra("123456"); assert m["robot"] and m["estado"] == "Listo" and m["dedos"][1]["cierre"] == .5 and m["dedos"][0] is None
        assert "Otro" in (await entra("123456"))[1]["error"]
        bien = {"permiso": True, "mano": True, "objetivo": [0, .5] + [0] * 11}
        for k in ({"n": 1, **bien}, {"n": 1, **bien}, {"n": 2, **bien, "objetivo": [1]}, {"n": 3, **bien, "objetivo": ["x"] * 13}, {"n": 4, **bien, "paro": True}): await w.send_json(k)
        await w.send_str("basura"); await w.send_str('{"n":5,"objetivo":[NaN,0,0,0,0,0,0,0,0,0,0,0,0]}'); await asyncio.sleep(.1)
        assert len(esp.llego) == 2, len(esp.llego); d = esp.llego[0]; assert d[:4] == b"ABJ1" and struct.unpack_from("<IIB", d, 4) == (77, 1, 3) and struct.unpack_from("<h", d, 18)[0] == 5000 and d[48:] == s.firma("clave", d[:48]) and esp.llego[1][12] == 7
        await w.close(); await asyncio.sleep(.05); assert "error" not in (await entra("123456"))[1]  # queda libre para el siguiente
        for _ in range(5): await entra("1")
        assert "Demasiados" in (await entra("123456"))[1]["error"]
    await c.cleanup(); print("servidor: bien")
asyncio.run(main())
