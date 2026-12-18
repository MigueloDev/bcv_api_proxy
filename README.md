# BCV API

API en Node que lee la tasa de USD y EUR de la página oficial del Banco Central de Venezuela. El certificado del BCV se acepta igual que en el proxy de Render. Guarda las respuestas válidas en caché durante una hora.

## Despliegue en Vercel

Importa el repositorio. Deja **Root Directory** vacío, **Build Command** vacío y **Output Directory** vacío. Vercel detecta Express en `server.js`.

En **Settings → Environment Variables**, agrega `ALLOWED_DEVICES`. Su valor es un objeto JSON que asigna cada identificador de dispositivo a su clave de API. Usa las mismas claves de los clientes existentes. La variable local `.env` queda fuera de Git.

## Contabo

En el VPS, con Node.js 22 o superior:

```sh
npm ci
npm start
```

`PORT` y `ALLOWED_DEVICES` van en el entorno. El proceso escucha en el puerto 3999 si `PORT` no está definido.

## Desarrollo

Usa `npm run dev` con un `.env` local que contenga `ALLOWED_DEVICES`. Ejecuta `npm test` para probar autenticación, tasas y caché con una página de ejemplo del BCV.

`CACHE_TTL_SECONDS` vale 3600 por defecto. El límite es 60 solicitudes por minuto por dispositivo e IP. `BCV_URL` permite configurar otra URL que sirva el mismo HTML.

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
