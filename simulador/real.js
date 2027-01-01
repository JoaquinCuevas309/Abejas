// Conexión con control/servidor.py para mover el robot real. Sin ese servidor no aparece en la página.
export class Real {
  constructor(alCuadro) { this.ws = null; this.tel = null; this.n = 0; this.alCuadro = alCuadro; }
  static async hay() { try { const r = await fetch('/api/hola', { cache: 'no-store' }); return r.ok && (await r.json()).servidor === 'abejas'; } catch { return false; } }
  conecta(pin, aviso) {
    this.cierra(); const ws = this.ws = new WebSocket(`wss://${location.host}/ws`); ws.binaryType = 'blob';
    ws.onopen = () => ws.send(JSON.stringify({ pin }));
    ws.onmessage = async e => {
      if (typeof e.data !== 'string') { try { this.alCuadro(await createImageBitmap(e.data)); } catch { /* cuadro dañado: se ignora */ } return; }
      const m = JSON.parse(e.data); if (m.error) aviso(m.error); else { this.tel = m; aviso(m.robot ? `${m.estado}. ${m.detalle || ''}` : 'Conectado al servidor. El ESP32 no responde.'); }
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.tel = null; aviso('Desconectado.'); } };
  }
  get listo() { return this.ws?.readyState === 1 && this.tel; }
  // Si la red se atora, es mejor perder una orden que acumular órdenes viejas.
  manda(m) { if (this.listo && this.ws.bufferedAmount < 2000) this.ws.send(JSON.stringify({ n: ++this.n, ...m })); }
  cierra() { const w = this.ws; this.ws = null; w?.close(); }
}
