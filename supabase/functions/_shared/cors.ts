const DEFAULT_ALLOWED_ORIGINS = [
  "https://pulodogato-erp.g-autopecaseacessorios.workers.dev",
  "http://localhost:8080",
  "http://localhost:5173",
  "http://127.0.0.1:8080",
];

function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]));
}

export function getCorsHeaders(
  req: Request,
  extraHeaders = "authorization, x-client-info, apikey, content-type",
  methods = "POST, OPTIONS",
): Record<string, string> {
  const allowed = getAllowedOrigins();
  const reqOrigin = (req.headers.get("Origin") ?? "").trim().replace(/\/+$/, "");
  const allowOrigin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0];

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": extraHeaders,
    "Access-Control-Allow-Methods": methods,
    "Vary": "Origin",
  };
}
