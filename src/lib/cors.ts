export function allowedFrontendOrigin(origin: string | null): string | null {
  if (!origin || origin === "null") return null;
  const configured = (process.env.FRONTEND_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
  return configured.includes(origin) ? origin : null;
}

export function wantsSessionToken(request: Request): boolean {
  return request.headers.get("X-Client-Auth") === "token" &&
    Boolean(allowedFrontendOrigin(request.headers.get("Origin")));
}
