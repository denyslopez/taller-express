import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildSignedHeaders } from "@/lib/carvis/axom-signature";
import {
  HMAC_SECRET,
  PLATFORM_BASE_URL,
  SERVICE_REQUESTS_PATH,
  TENANT_ID,
  UPSTREAM_TIMEOUT_MS,
  hasSigningConfig,
} from "@/lib/carvis/config";
import { clientIp, rateLimit } from "@/lib/carvis/rate-limit";
import { isValidIdempotencyKey, validateServiceRequest } from "@/lib/carvis/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PlatformSuccess {
  data?: {
    request_id?: string;
    reference_code?: string;
    state?: string;
    replayed?: boolean;
  };
}

interface PlatformError {
  error?: { code?: string; message?: string };
}

const MAX_SUBMITS = 6;
const SUBMIT_WINDOW_MS = 10 * 60 * 1000;

/**
 * POST /api/carvis/requests
 *
 * Confirma una solicitud creada en CARVIS y la envía al Agent Tool Gateway de la plataforma
 * operativa (`/api/v1/agent/tools/service-requests`) con firma HMAC-SHA256 e Idempotency-Key.
 */
export async function POST(req: NextRequest) {
  if (!rateLimit("carvis-submit", clientIp(req.headers), MAX_SUBMITS, SUBMIT_WINDOW_MS)) {
    return NextResponse.json(
      { error: "Recibimos varias solicitudes seguidas. Esperá unos minutos o escribinos por WhatsApp." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const parsed = validateServiceRequest(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: "Revisá los datos de la solicitud.", issues: parsed.issues },
      { status: 400 },
    );
  }

  if (!hasSigningConfig()) {
    console.error("[carvis/requests] Falta TALLER_EXPRESS_TENANT_ID o TALLER_EXPRESS_HMAC_SECRET");
    return NextResponse.json(
      { error: "CARVIS no está disponible en este momento. Intentá más tarde." },
      { status: 503 },
    );
  }

  const providedKey = (body as { idempotency_key?: unknown }).idempotency_key;
  const idempotencyKey = isValidIdempotencyKey(providedKey) ? providedKey : randomUUID();

  const payload = JSON.stringify(parsed.value);
  const headers = buildSignedHeaders({
    secret: HMAC_SECRET,
    tenantId: TENANT_ID,
    method: "POST",
    pathWithQuery: SERVICE_REQUESTS_PATH,
    body: payload,
    idempotencyKey,
  });

  let upstream: Response;
  try {
    upstream = await fetch(`${PLATFORM_BASE_URL}${SERVICE_REQUESTS_PATH}`, {
      method: "POST",
      headers,
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("[carvis/requests] Plataforma inalcanzable:", error);
    return NextResponse.json(
      { error: "No pudimos conectar con la plataforma. Intentá de nuevo en un momento." },
      { status: 502 },
    );
  }

  const raw = await upstream.text();
  let json: PlatformSuccess & PlatformError = {};
  try {
    json = raw ? (JSON.parse(raw) as PlatformSuccess & PlatformError) : {};
  } catch {
    json = {};
  }

  if (!upstream.ok) {
    console.error("[carvis/requests] Respuesta de plataforma", upstream.status, json.error?.code ?? raw.slice(0, 200));
    const retryable = upstream.status >= 500 || upstream.status === 429;
    return NextResponse.json(
      {
        error: retryable
          ? "La plataforma está ocupada. Intentá de nuevo en un momento."
          : "No pudimos registrar la solicitud. Revisá los datos e intentá de nuevo.",
        code: json.error?.code ?? "UPSTREAM_ERROR",
      },
      { status: retryable ? 503 : 422 },
    );
  }

  const data = json.data ?? {};
  return NextResponse.json({
    ok: true,
    requestId: data.request_id ?? null,
    referenceCode: data.reference_code ?? null,
    state: data.state ?? null,
    replayed: Boolean(data.replayed),
    idempotencyKey,
  });
}
