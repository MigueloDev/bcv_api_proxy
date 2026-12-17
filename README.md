# BCV API Worker

API en Cloudflare Workers que lee la tasa de USD y EUR de la página oficial del Banco Central de Venezuela. Guarda las respuestas válidas en caché durante una hora por ubicación de Cloudflare.

## Despliegue

En Cloudflare Workers Builds, selecciona la raíz del repositorio, deja vacío el comando de compilación y usa `npx wrangler deploy` como comando de despliegue. El nombre del Worker debe coincidir con `bcv-api-worker` en [wrangler.toml](wrangler.toml).

En **Settings → Variables and Secrets**, agrega `ALLOWED_DEVICES` con tipo **Secret**. Su valor es un objeto JSON que asigna cada identificador de dispositivo a su clave de API. Usa las mismas claves de los clientes existentes. La variable local `.env` queda fuera de Git.

También puedes desplegar desde la terminal con Node.js 22 o superior:

```sh
npm ci
npx wrangler login
npm run deploy
npx wrangler secret put ALLOWED_DEVICES
```

Pega el objeto JSON cuando Wrangler solicite el secreto. El despliegue inicial responderá con `server_not_configured` hasta que agregues el secreto.

## Desarrollo

Usa `npm run dev` con un `.env` local que contenga `ALLOWED_DEVICES`. Ejecuta `npm test` para probar autenticación, tasas y caché con el runtime local y una respuesta de ejemplo del BCV.

`CACHE_TTL_SECONDS` se configura en `wrangler.toml` y vale 3600 por defecto. El binding `RATE_LIMITER` permite 60 solicitudes por minuto por IP y dispositivo autorizado en cada ubicación de Cloudflare. Los intentos con credenciales inválidas se agrupan por IP. `BCV_URL` permite configurar otra URL HTTPS que sirva el mismo HTML.

## API

`GET /` y `GET /rate` requieren los encabezados `x-device-id` y `x-api-key`. `x-cache` indica `HIT` o `MISS`.

```json
{
  "current": {
    "usd": 361.4906,
    "eur": null,
    "date": "2026-01-28",
    "valueDate": "2026-01-28"
  }
}
```
