import { createHash, createHmac } from "node:crypto";

/**
 * Contrato de firma AXOM (HMAC-SHA256).
 *
 * Cadena canónica: `${timestamp}.${METHOD}.${pathWithQuery}.${sha256Hex(body)}`
 * - `timestamp`: Unix en segundos.
 * - `METHOD`: en mayúsculas.
 * - `pathWithQuery`: ruta cruda con query string.
 * - `body`: bytes crudos (cuerpo vacío firma la cadena vacía).
 *
 * Debe coincidir con `packages/engage-core/src/crypto/axom-signature.ts`.
 */
export const AXOM_TIMESTAMP_HEADER = "x-axom-timestamp";
export const AXOM_SIGNATURE_HEADER = "x-axom-signature";
export const AXOM_TENANT_HEADER = "x-tenant-id";
export const AXOM_IDEMPOTENCY_HEADER = "idempotency-key";

export function sha256Hex(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

export function canonicalAxomString(
  timestamp: number | string,
  method: string,
  pathWithQuery: string,
  body: string,
): string {
  return `${String(timestamp).trim()}.${method.toUpperCase()}.${pathWithQuery}.${sha256Hex(body)}`;
}

export function signAxomRequest(input: {
  secret: string;
  timestamp: number;
  method: string;
  pathWithQuery: string;
  body: string;
}): string {
  const canonical = canonicalAxomString(
    input.timestamp,
    input.method,
    input.pathWithQuery,
    input.body,
  );
  return createHmac("sha256", input.secret).update(canonical, "utf8").digest("hex");
}

/** Cabeceras completas para una llamada firmada al Agent Tool Gateway. */
export function buildSignedHeaders(input: {
  secret: string;
  tenantId: string;
  method: string;
  pathWithQuery: string;
  body: string;
  idempotencyKey: string;
  timestamp?: number;
}): Record<string, string> {
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  return {
    "content-type": "application/json",
    accept: "application/json",
    [AXOM_TIMESTAMP_HEADER]: String(timestamp),
    [AXOM_SIGNATURE_HEADER]: signAxomRequest({
      secret: input.secret,
      timestamp,
      method: input.method,
      pathWithQuery: input.pathWithQuery,
      body: input.body,
    }),
    [AXOM_TENANT_HEADER]: input.tenantId,
    [AXOM_IDEMPOTENCY_HEADER]: input.idempotencyKey,
  };
}
