const DEFAULT_BCV_URL = "https://www.bcv.org.ve/";
const DEFAULT_CACHE_TTL_SECONDS = 3600;

function readAllowedDevices(secret) {
  try {
    const devices = JSON.parse(secret);
    return devices && typeof devices === "object" && !Array.isArray(devices) ? devices : null;
  } catch {
    return null;
  }
}

function normalizeRate(rawRate) {
  const value = rawRate.trim();
  if (!/^[0-9.,]+$/.test(value)) return undefined;
  const rate = Number(value.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(rate) ? rate : null;
}

async function readBcvRates(response) {
  let dollar = "";
  let euro = "";
  let date = null;
  await new HTMLRewriter()
    .on("#dolar strong", { text(chunk) { dollar += chunk.text; } })
    .on("#euro strong", { text(chunk) { euro += chunk.text; } })
    .on("span.date-display-single", { element(span) { date ??= span.getAttribute("content"); } })
    .transform(response)
    .text();

  // The BCV's date is expressed in local time. Preserve its calendar day.
  return {
    usd: normalizeRate(dollar),
    eur: normalizeRate(euro) ?? null,
    valueDate: date && Number.isFinite(Date.parse(date)) ? date.slice(0, 10) : null,
  };
}

function reply(request, payload, status = 200, headers = {}) {
  const options = {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      ...headers,
    },
  };
  return request.method === "HEAD" ? new Response(null, options) : Response.json(payload, options);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method) || !/^\/(?:rate\/?)?$/i.test(url.pathname)) {
      return reply(request, { error: "not_found" }, 404);
    }

    const devices = readAllowedDevices(env.ALLOWED_DEVICES);
    if (!devices) return reply(request, { error: "server_not_configured" }, 500);

    const deviceId = request.headers.get("x-device-id");
    const apiKey = request.headers.get("x-api-key");
    const authorized = deviceId && apiKey && Object.hasOwn(devices, deviceId) && devices[deviceId] === apiKey;
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const key = JSON.stringify([ip, authorized ? deviceId : null]);
    const { success } = await env.RATE_LIMITER.limit({ key });
    if (!success) return reply(request, { error: "rate_limited" }, 429, { "retry-after": "60" });
    if (!authorized) return reply(request, { error: "unauthorized" }, 401);

    const cacheKey = new Request(new URL("/__bcv_rate_cache", url));
    const cached = await caches.default.match(cacheKey);
    if (cached) return reply(request, await cached.json(), 200, { "x-cache": "HIT" });

    let rates;
    try {
      const origin = new URL(env.BCV_URL || DEFAULT_BCV_URL);
      if (origin.protocol !== "https:") throw new Error("BCV_URL requires HTTPS");
      const response = await fetch(origin, {
        headers: { "user-agent": "bcv-proxy/1.0" },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`BCV returned HTTP ${response.status}`);
      rates = await readBcvRates(response);
    } catch (error) {
      console.warn("BCV fetch failed", error.message);
      return reply(request, { error: "bcv_unavailable" }, 502);
    }

    const { usd, eur, valueDate } = rates;
    if (usd === undefined) return reply(request, { error: "rate_not_found" }, 404);
    if (usd === null) return reply(request, { error: "rate_invalid" }, 400);

    const payload = {
      current: {
        usd,
        eur,
        date: valueDate ?? new Date().toISOString().slice(0, 10),
        valueDate,
      },
    };

    const configuredTtl = Number(env.CACHE_TTL_SECONDS);
    const ttl = Number.isInteger(configuredTtl) && configuredTtl > 0 ? configuredTtl : DEFAULT_CACHE_TTL_SECONDS;
    ctx.waitUntil(caches.default.put(cacheKey, Response.json(payload, {
      headers: { "cache-control": `public, max-age=${ttl}` },
    })));
    return reply(request, payload, 200, { "x-cache": "MISS" });
  },
};
