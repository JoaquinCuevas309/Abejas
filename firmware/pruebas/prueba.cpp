// Comprueba la firma de los mensajes y el protocolo de los servos con un bus inventado.
#include <cassert>
#include <cstdio>
#include <deque>
#include <map>
#include "../mano/paquete.h"
#include "../mano/sts.h"
static uint32_t reloj = 0; uint32_t ms() { static int n = 0; if (++n % 50 == 0) reloj++; return reloj; }
struct Bus { // un servo con número 1
  std::deque<uint8_t> in; std::map<int, uint8_t> r; int danar = 0; bool mudo = false;
  int available() { return in.size(); } int read() { uint8_t x = in.front(); in.pop_front(); return x; }
  size_t write(const uint8_t *b, size_t n) {
    uint8_t s = 0; for (size_t i = 2; i < n - 1; i++) s += b[i]; assert(b[0] == 255 && b[1] == 255 && b[3] == n - 4 && uint8_t(~s) == b[n - 1]);
    if (mudo || b[2] != 1) return n;
    std::deque<uint8_t> d;
    if (b[4] == 3) for (size_t i = 6; i < n - 1; i++) r[b[5] + i - 6] = b[i];
    if (b[4] == 2) for (int i = 0; i < b[6]; i++) d.push_back(r[b[5] + i]);
    uint8_t h[5] = {255, 255, 1, uint8_t(d.size() + 2), 0}; s = 0; for (uint8_t x : h) in.push_back(x); s = 1 + d.size() + 2; for (uint8_t x : d) { in.push_back(x); s += x; } in.push_back(uint8_t(~s) + danar); return n;
  }
};
int main() {
  // HMAC-SHA256 con el caso 2 de la norma RFC 4231
  uint8_t f[16]; firma("Jefe", (const uint8_t *)"what do ya want for nothing?", 28, f); const uint8_t bien[16] = {0x5b,0xdc,0xc1,0x46,0xbf,0x60,0x75,0x4e,0x6a,0x04,0x24,0x26,0x08,0x95,0x75,0xc7}; assert(!memcmp(f, bien, 16));
  uint8_t b[64] = {'A', 'B', 'J', '1'}; pon32(b + 4, 77); pon32(b + 8, 5); b[12] = F_PERMISO | F_MANO; const int16_t v = 5000, g = -1234; memcpy(b + 18, &v, 2); memcpy(b + 16 + 20, &g, 2); firma("clave", b, 48, b + 48); Orden o;
  assert(leeOrden("clave", b, 64, 77, 4, o) && o.numero == 5 && o.banderas == 3 && o.objetivo[1] == .5f && o.objetivo[10] > -12.35f && o.objetivo[10] < -12.33f);
  assert(!leeOrden("clave", b, 64, 77, 5, o)); assert(!leeOrden("clave", b, 64, 78, 4, o)); assert(!leeOrden("otra", b, 64, 77, 4, o)); assert(!leeOrden("clave", b, 63, 77, 4, o)); b[18] ^= 1; assert(!leeOrden("clave", b, 64, 77, 4, o));
  Bus bus; Sts<Bus> s(bus, ms); assert(s.ping(1)); assert(!s.ping(2)); assert(s.mueve(1, 2100, 2400) && bus.r[42] == (2100 & 255) && bus.r[43] == 2100 >> 8 && bus.r[46] == (2400 & 255));
  bus.r[56] = 0x34; bus.r[57] = 0x08; bus.r[60] = 200; bus.r[61] = 4; bus.r[62] = 121; bus.r[63] = 41; Lectura l; assert(s.mide(1, l) && l.posicion == 0x834 && l.carga == -200 && l.temperatura == 41 && l.tension > 12);
  bus.danar = 1; assert(!s.mide(1, l)); bus.danar = 0; bus.mudo = true; assert(!s.ping(1)); std::puts("mensajes y bus de servos: bien");
}
