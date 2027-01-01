// Mensajes entre la computadora y el ESP32, firmados para que nadie más en la red mueva el robot.
// Orden (64 bytes): "ABJ1" | sesión u32 | número u32 | banderas u8 | 0 0 0 | 13 x i16 | 0 0 | 4 bytes 0 | firma 16
// Estado (64 bytes): "ABJ2" | sesión u32 | número u32 | estado u8 | detalle u8 | ms desde la última orden u16 |
//                    7 x posición u8 (0 a 250, 255 = sin servo) | 7 x temperatura u8 | tensión x10 u8 | 7 x carga u8 (%) | 0... | firma 16
// Los números van con el byte menos significativo primero. Firma: primeros 16 bytes de HMAC-SHA256 de lo anterior.
#pragma once
#include <cstdint>
#include <cstring>

constexpr int LARGO = 64, FIRMADO = 48;
enum Bandera : uint8_t { F_PERMISO = 1, F_MANO = 2, F_PARO = 4, F_REINICIO = 8 };

class Sha256 {
 public:
  Sha256() { static const uint32_t i[8] = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19}; memcpy(h, i, 32); }
  void mas(const uint8_t *d, size_t n) { while (n--) { b[k++] = *d++; total += 8; if (k == 64) { bloque(); k = 0; } } }
  void fin(uint8_t out[32]) {
    const uint64_t t = total; uint8_t x = 0x80; mas(&x, 1); x = 0; while (k != 56) mas(&x, 1);
    for (int i = 7; i >= 0; i--) { x = t >> (8 * i); mas(&x, 1); }
    for (int i = 0; i < 32; i++) out[i] = h[i / 4] >> (24 - 8 * (i % 4));
  }
 private:
  uint32_t h[8]; uint8_t b[64]; int k = 0; uint64_t total = 0;
  static uint32_t r(uint32_t x, int n) { return x >> n | x << (32 - n); }
  void bloque() {
    static const uint32_t K[64] = {0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
    uint32_t w[64], s[8]; for (int i = 0; i < 16; i++) w[i] = uint32_t(b[4*i]) << 24 | uint32_t(b[4*i+1]) << 16 | uint32_t(b[4*i+2]) << 8 | b[4*i+3];
    for (int i = 16; i < 64; i++) w[i] = w[i-16] + (r(w[i-15], 7) ^ r(w[i-15], 18) ^ w[i-15] >> 3) + w[i-7] + (r(w[i-2], 17) ^ r(w[i-2], 19) ^ w[i-2] >> 10);
    memcpy(s, h, 32);
    for (int i = 0; i < 64; i++) {
      const uint32_t a = s[7] + (r(s[4], 6) ^ r(s[4], 11) ^ r(s[4], 25)) + ((s[4] & s[5]) ^ (~s[4] & s[6])) + K[i] + w[i];
      const uint32_t c = (r(s[0], 2) ^ r(s[0], 13) ^ r(s[0], 22)) + ((s[0] & s[1]) ^ (s[0] & s[2]) ^ (s[1] & s[2]));
      s[7] = s[6]; s[6] = s[5]; s[5] = s[4]; s[4] = s[3] + a; s[3] = s[2]; s[2] = s[1]; s[1] = s[0]; s[0] = a + c;
    }
    for (int i = 0; i < 8; i++) h[i] += s[i];
  }
};

inline void firma(const char *clave, const uint8_t *d, size_t n, uint8_t out[16]) {
  uint8_t k[64] = {}, x[64], r[32]; size_t l = strlen(clave);
  if (l > 64) { Sha256 s; s.mas((const uint8_t *)clave, l); s.fin(r); memcpy(k, r, 32); } else memcpy(k, clave, l);
  Sha256 a, b;
  for (int i = 0; i < 64; i++) x[i] = k[i] ^ 0x36;
  a.mas(x, 64); a.mas(d, n); a.fin(r);
  for (int i = 0; i < 64; i++) x[i] = k[i] ^ 0x5c;
  b.mas(x, 64); b.mas(r, 32); b.fin(r); memcpy(out, r, 16);
}
inline uint32_t lee32(const uint8_t *p) { return p[0] | p[1] << 8 | p[2] << 16 | uint32_t(p[3]) << 24; }
inline void pon32(uint8_t *p, uint32_t v) { for (int i = 0; i < 4; i++) p[i] = v >> (8 * i); }
inline bool firmaValida(const char *clave, const uint8_t *d) { uint8_t f[16], x = 0; firma(clave, d, FIRMADO, f); for (int i = 0; i < 16; i++) x |= f[i] ^ d[FIRMADO + i]; return x == 0; }

struct Orden { uint32_t numero; uint8_t banderas; float objetivo[13]; };
// Rechaza lo que no viene firmado, lo de otra sesión y lo repetido o atrasado.
inline bool leeOrden(const char *clave, const uint8_t *d, size_t n, uint32_t sesion, uint32_t ultimo, Orden &o) {
  if (n != LARGO || memcmp(d, "ABJ1", 4) || lee32(d + 4) != sesion) return false;
  o.numero = lee32(d + 8); if (o.numero <= ultimo || !firmaValida(clave, d)) return false;
  o.banderas = d[12];
  for (int i = 0; i < 13; i++) { const int16_t v = int16_t(d[16 + 2 * i] | d[17 + 2 * i] << 8); o.objetivo[i] = i < 7 ? v / 10000.f : v / 100.f; }
  return true;
}
