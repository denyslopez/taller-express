/** Configuración server-side del puente CARVIS → plataforma operativa / AXOM Engage. */

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, "");

export const PLATFORM_BASE_URL = trimTrailingSlash(
  process.env.TALLER_EXPRESS_BASE_URL ?? "https://app.tallerexpress.one",
);

export const TENANT_ID = (process.env.TALLER_EXPRESS_TENANT_ID ?? "").trim();

export const HMAC_SECRET = (process.env.TALLER_EXPRESS_HMAC_SECRET ?? "").trim();

export const ENGAGE_BASE_URL = trimTrailingSlash(
  process.env.NEXT_PUBLIC_AXOM_ENGAGE_URL ?? "",
);

/** Endpoints de la plataforma operativa. */
export const SERVICE_REQUESTS_PATH = "/api/v1/agent/tools/service-requests";
export const CARVIS_TURN_PATH = "/api/v1/public/carvis/turn";
export const PLATFORM_HEALTH_PATH = "/api/health";

export const UPSTREAM_TIMEOUT_MS = 12_000;

/** Versión del aviso de privacidad operativo que viaja en el consentimiento. */
export const PRIVACY_POLICY_VERSION = "2026-11";

/** Canal que registra la plataforma en la solicitud creada desde el website. */
export const SOURCE_CHANNEL = "CARVIS_WEB";

export const CARVIS_APP_URL = trimTrailingSlash(
  process.env.NEXT_PUBLIC_CARVIS_APP_URL ?? "https://app.tallerexpress.one",
);

export function hasSigningConfig(): boolean {
  return TENANT_ID.length > 0 && HMAC_SECRET.length > 0;
}
