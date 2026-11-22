import { CARVIS_CATALOG, CARVIS_ZONES, isCatalogCode, isZoneCode } from "./catalog";
import { PRIVACY_POLICY_VERSION, SOURCE_CHANNEL } from "./config";
import { sanitizeCarvisMemory, type CarvisMemory } from "./conversation";

export interface ServiceRequestPayload {
  customer: {
    display_name: string;
    phone: string;
    email: string | null;
  };
  vehicle: {
    plate_number: string;
    make: string;
    model: string;
    year: number | null;
    color: string | null;
  };
  zone_code: string;
  catalog_code: string;
  service_intent_text: string;
  pickup_address_reference: string;
  preferred_window_notes: string | null;
  consent: {
    policy_version: string;
    channel: string;
    accepted: true;
  };
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; value: ServiceRequestPayload }
  | { ok: false; issues: ValidationIssue[] };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Quita controles y ángulos, colapsa espacios y recorta a `max`. */
const clean = (value: unknown, max: number): string => {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
};

const digitsOf = (value: string): string => value.replace(/\D/g, "");

const normalizePhone = (value: unknown): string => {
  const raw = clean(value, 30);
  const digits = digitsOf(raw);
  if (!digits) return "";
  return raw.startsWith("+") ? `+${digits}` : digits;
};

const optional = (value: unknown, max: number): string | null => {
  const cleaned = clean(value, max);
  return cleaned.length > 0 ? cleaned : null;
};

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const asYear = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

/**
 * Valida y normaliza el formulario que confirma la solicitud desde CARVIS.
 * Las reglas espejan `agentSubmitSchema` de la plataforma para fallar aquí (400) y no allá.
 */
export function validateServiceRequest(input: unknown): ValidationResult {
  const root = asObject(input);
  const customer = asObject(root.customer);
  const vehicle = asObject(root.vehicle);
  const consent = asObject(root.consent);
  const issues: ValidationIssue[] = [];

  const displayName = clean(customer.display_name, 120);
  if (displayName.length < 2) {
    issues.push({ path: "customer.display_name", message: "Escribí tu nombre (mínimo 2 caracteres)." });
  }

  const phone = normalizePhone(customer.phone);
  if (digitsOf(phone).length < 8 || phone.length > 30) {
    issues.push({ path: "customer.phone", message: "Escribí un teléfono válido (mínimo 8 dígitos)." });
  }

  const emailRaw = clean(customer.email, 200);
  if (emailRaw && !EMAIL_RE.test(emailRaw)) {
    issues.push({ path: "customer.email", message: "El correo no parece válido." });
  }

  const plate = clean(vehicle.plate_number, 12).toUpperCase();
  if (plate.length < 2) {
    issues.push({ path: "vehicle.plate_number", message: "Ingresá la placa del vehículo." });
  }

  const make = clean(vehicle.make, 60);
  if (make.length < 2) {
    issues.push({ path: "vehicle.make", message: "Ingresá la marca (Toyota, Hyundai, Honda…)." });
  }

  const model = clean(vehicle.model, 60);
  if (model.length < 1) {
    issues.push({ path: "vehicle.model", message: "Ingresá el modelo." });
  }

  const year = asYear(vehicle.year);
  if (year !== null && (year < 1950 || year > 2100)) {
    issues.push({ path: "vehicle.year", message: "El año debe estar entre 1950 y 2100." });
  }

  const zoneCode = clean(root.zone_code, 60).toUpperCase();
  if (!isZoneCode(zoneCode)) {
    issues.push({ path: "zone_code", message: "Elegí la zona de recogida." });
  }

  const catalogCode = clean(root.catalog_code, 60).toUpperCase();
  if (!isCatalogCode(catalogCode)) {
    issues.push({ path: "catalog_code", message: "Elegí el servicio que necesita tu vehículo." });
  }

  const intent = clean(root.service_intent_text, 2000);
  if (intent.length < 3) {
    issues.push({ path: "service_intent_text", message: "Contanos qué necesita tu vehículo." });
  }

  const pickup = clean(root.pickup_address_reference, 500);
  if (pickup.length < 3) {
    issues.push({ path: "pickup_address_reference", message: "Agregá una referencia de recogida." });
  }

  if (consent.accepted !== true) {
    issues.push({ path: "consent.accepted", message: "Necesitamos tu aceptación del aviso de privacidad." });
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      customer: {
        display_name: displayName,
        phone,
        email: emailRaw ? emailRaw.toLowerCase() : null,
      },
      vehicle: {
        plate_number: plate,
        make,
        model,
        year,
        color: optional(vehicle.color, 40),
      },
      zone_code: zoneCode,
      catalog_code: catalogCode,
      service_intent_text: intent,
      pickup_address_reference: pickup,
      preferred_window_notes: optional(root.preferred_window_notes, 500),
      consent: {
        policy_version: PRIVACY_POLICY_VERSION,
        channel: SOURCE_CHANNEL,
        accepted: true,
      },
    },
  };
}

export const isValidIdempotencyKey = (value: unknown): value is string =>
  typeof value === "string" && /^[\x21-\x7e]{8,128}$/.test(value);

export function validateTurnInput(
  input: unknown,
):
  | { ok: true; text: string; memory: CarvisMemory }
  | { ok: false; message: string } {
  const root = asObject(input);
  const text = clean(root.text, 1000);
  if (text.length < 1) return { ok: false, message: "Escribí tu pregunta para CARVIS." };

  // Compatibilidad con clientes anteriores que mandaban la selección de la tarjeta.
  const zone = clean(root.zone_code, 60).toUpperCase();
  const catalog = clean(root.catalog_code, 60).toUpperCase();
  const memory = sanitizeCarvisMemory(root.memory);
  if (!memory.zoneCode && isZoneCode(zone)) {
    memory.zoneCode = zone;
    memory.zoneLabel = CARVIS_ZONES.find((item) => item.code === zone)?.label ?? null;
  }
  if (!memory.serviceCode && isCatalogCode(catalog)) {
    memory.serviceCode = catalog;
    memory.serviceLabel = CARVIS_CATALOG.find((item) => item.code === catalog)?.label ?? null;
  }

  return { ok: true, text, memory };
}
