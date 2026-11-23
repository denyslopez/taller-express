/**
 * Motor de conversación de CARVIS en el website.
 *
 * La plataforma operativa (`/api/v1/public/carvis/turn`) analiza solo el mensaje actual: no guarda
 * memoria entre turnos. Para no tocar la plataforma ni su firma HMAC, el website acumula los datos
 * ya capturados, los fusiona con la intención del turno y redacta una respuesta natural.
 *
 * Reglas:
 * - Un dato ya capturado nunca se borra con un `null` del turno actual.
 * - Solo se sobrescribe cuando el usuario aporta un valor nuevo (correcciones incluidas).
 * - El botón de confirmación se habilita únicamente cuando no falta ningún dato obligatorio.
 */

import { CARVIS_CATALOG, CARVIS_ZONES, isCatalogCode, isZoneCode } from "./catalog";

export type CarvisField =
  | "service"
  | "vehicle"
  | "plate"
  | "zone"
  | "address"
  | "name"
  | "phone";

/** Datos que la conversación acumula y que luego precargan la tarjeta de solicitud. */
export interface CarvisMemory {
  serviceCode: string | null;
  serviceLabel: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  vehicleYear: string | null;
  plate: string | null;
  zoneCode: string | null;
  zoneLabel: string | null;
  address: string | null;
  customerName: string | null;
  phone: string | null;
  requestSummary: string | null;
}

export interface CarvisTurnMeta {
  alreadyProvided: boolean;
  asksStatus: boolean;
  frustration: boolean;
  priceQuestion: boolean;
  timeQuestion: boolean;
}

export interface CarvisLocalParse {
  patch: Partial<CarvisMemory>;
  meta: CarvisTurnMeta;
  expectedField: CarvisField | null;
}

export interface CarvisUpstreamIntent {
  zoneCode?: string | null;
  catalogCode?: string | null;
  vehicleSummary?: string | null;
  pickupAddress?: string | null;
  intentText?: string | null;
}

export const CARVIS_REQUIRED_FIELDS: readonly CarvisField[] = [
  "service",
  "vehicle",
  "plate",
  "zone",
  "address",
  "name",
  "phone",
];

export const emptyCarvisMemory = (): CarvisMemory => ({
  serviceCode: null,
  serviceLabel: null,
  vehicleMake: null,
  vehicleModel: null,
  vehicleYear: null,
  plate: null,
  zoneCode: null,
  zoneLabel: null,
  address: null,
  customerName: null,
  phone: null,
  requestSummary: null,
});

const MAX = {
  service: 60,
  vehicle: 60,
  year: 4,
  plate: 12,
  address: 500,
  name: 120,
  phone: 30,
  summary: 2000,
} as const;

const collapse = (value: string): string => value.replace(/\s+/g, " ").trim();

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = collapse(value.replace(/[\u0000-\u001f\u007f<>]/g, " ")).slice(0, max);
  return text.length > 0 ? text : null;
};

const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const digitsOf = (value: string): string => value.replace(/\D/g, "");

const catalogItem = (code: string | null | undefined) =>
  code ? CARVIS_CATALOG.find((item) => item.code === code) ?? null : null;

const zoneItem = (code: string | null | undefined) =>
  code ? CARVIS_ZONES.find((zone) => zone.code === code) ?? null : null;

const normalizePlate = (value: unknown): string | null => {
  const raw = typeof value === "string" ? value.toUpperCase().replace(/[^A-Z0-9-]/g, "") : "";
  if (!raw) return null;
  // Conserva el guion de un sufijo con letras y normaliza el formato numérico histórico.
  const plate = /-[A-Z0-9]*[A-Z][A-Z0-9]*$/.test(raw) ? raw : raw.replace(/-/g, "");
  return plate.length >= 4 && plate.length <= MAX.plate ? plate : null;
};

const normalizeYear = (value: unknown): string | null => {
  const raw = clean(value, MAX.year);
  if (!raw) return null;
  return /^(19[5-9]\d|20[0-3]\d)$/.test(raw) ? raw : null;
};

/** Guarda el WhatsApp en formato local legible (8 dígitos) y descarta el prefijo 503. */
const normalizePhone = (value: unknown): string | null => {
  const raw = clean(value, MAX.phone);
  if (!raw) return null;
  let digits = digitsOf(raw);
  if (digits.length === 11 && digits.startsWith("503")) digits = digits.slice(3);
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
};

/** Normaliza cualquier memoria que venga del navegador antes de usarla. */
export function sanitizeCarvisMemory(input: unknown): CarvisMemory {
  const root =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const memory = emptyCarvisMemory();

  const serviceCodeRaw = clean(root.serviceCode, MAX.service)?.toUpperCase() ?? null;
  const serviceCode = serviceCodeRaw && isCatalogCode(serviceCodeRaw) ? serviceCodeRaw : null;
  memory.serviceCode = serviceCode;
  memory.serviceLabel = catalogItem(serviceCode)?.label ?? null;

  const zoneCodeRaw = clean(root.zoneCode, MAX.service)?.toUpperCase() ?? null;
  const zoneCode = zoneCodeRaw && isZoneCode(zoneCodeRaw) ? zoneCodeRaw : null;
  memory.zoneCode = zoneCode;
  memory.zoneLabel = zoneItem(zoneCode)?.label ?? null;

  memory.vehicleMake = clean(root.vehicleMake, MAX.vehicle);
  memory.vehicleModel = clean(root.vehicleModel, MAX.vehicle);
  memory.vehicleYear = normalizeYear(root.vehicleYear);
  memory.plate = normalizePlate(root.plate);
  memory.address = clean(root.address, MAX.address);
  memory.customerName = clean(root.customerName, MAX.name);
  memory.phone = normalizePhone(root.phone);
  memory.requestSummary = clean(root.requestSummary, MAX.summary);

  return memory;
}

/** Fusiona un parche sobre la memoria sin borrar datos existentes. */
export function mergeCarvisMemory(
  base: CarvisMemory,
  patch: Partial<CarvisMemory>,
): CarvisMemory {
  const merged: CarvisMemory = { ...base };

  if (patch.serviceCode !== undefined) {
    if (patch.serviceCode && isCatalogCode(patch.serviceCode)) {
      merged.serviceCode = patch.serviceCode;
      merged.serviceLabel = catalogItem(patch.serviceCode)?.label ?? null;
    }
  }
  if (patch.zoneCode !== undefined) {
    if (patch.zoneCode && isZoneCode(patch.zoneCode)) {
      merged.zoneCode = patch.zoneCode;
      merged.zoneLabel = zoneItem(patch.zoneCode)?.label ?? null;
    }
  }

  const assign = <K extends keyof CarvisMemory>(key: K, value: CarvisMemory[K] | null) => {
    if (value !== null && value !== undefined && value !== "") merged[key] = value;
  };

  assign("vehicleMake", patch.vehicleMake ?? null);
  assign("vehicleModel", patch.vehicleModel ?? null);
  assign("vehicleYear", patch.vehicleYear ?? null);
  assign("plate", patch.plate ?? null);
  assign("address", patch.address ?? null);
  assign("customerName", patch.customerName ?? null);
  assign("phone", patch.phone ?? null);
  assign("requestSummary", patch.requestSummary ?? null);

  return merged;
}

/* ─────────────────────────── Extracción local ─────────────────────────── */

const ZONE_ALIASES: Record<string, readonly string[]> = {
  SANTA_TECLA: ["santa tecla", "nueva san salvador"],
  ANTIGUO_CUSCATLAN: ["antiguo cuscatlan", "santa elena", "multiplaza"],
  SAN_SALVADOR: ["san salvador", "escalon", "san benito", "zona rosa", "colonia medica"],
};

const zoneAliases = (zone: (typeof CARVIS_ZONES)[number]): string[] => [
  fold(zone.label),
  ...(ZONE_ALIASES[zone.code] ?? []),
];

const detectZone = (folded: string): string | null => {
  let best: { code: string; at: number } | null = null;
  for (const zone of CARVIS_ZONES) {
    for (const alias of zoneAliases(zone)) {
      const at = folded.search(new RegExp(`\\b${alias}\\b`));
      if (at >= 0 && (!best || at < best.at)) best = { code: zone.code, at };
    }
  }
  return best?.code ?? null;
};

const isZoneOnly = (foldedText: string): boolean =>
  CARVIS_ZONES.some((zone) => zoneAliases(zone).includes(collapse(foldedText)));

const CATALOG_KEYWORDS: Record<string, readonly string[]> = {
  OIL_CHANGE: ["aceite", "filtro", "mantenimiento", "servicio preventivo", "afinad", "afinacion"],
  BRAKES_SUSPENSION: [
    "freno",
    "frenar",
    "frenada",
    "frenado",
    "pastilla",
    "suspension",
    "amortiguador",
    "tren delantero",
    "rotula",
    "chilla",
    "rechina",
  ],
  DIAGNOSTIC_SCAN: [
    "diagnostic",
    "escaner",
    "scanner",
    "check engine",
    "luz del motor",
    "luz de motor",
    "testigo",
    "falla",
    "no arranca",
    "obd",
  ],
  TIRES_ALIGNMENT: [
    "llanta",
    "alineado",
    "alineacion",
    "balanceo",
    "neumatico",
    "ponchad",
    "pinchad",
  ],
};

const detectService = (folded: string): string | null => {
  let best: { code: string; score: number } | null = null;
  for (const item of CARVIS_CATALOG) {
    const score = (CATALOG_KEYWORDS[item.code] ?? []).filter((keyword) =>
      new RegExp(`\\b${keyword}`).test(folded),
    ).length;
    if (score > 0 && (!best || score > best.score)) best = { code: item.code, score };
  }
  return best?.code ?? null;
};

const MAKES: Record<string, string> = {
  toyota: "Toyota",
  honda: "Honda",
  hyundai: "Hyundai",
  kia: "Kia",
  nissan: "Nissan",
  mazda: "Mazda",
  mitsubishi: "Mitsubishi",
  suzuki: "Suzuki",
  chevrolet: "Chevrolet",
  ford: "Ford",
  volkswagen: "Volkswagen",
  vw: "Volkswagen",
  isuzu: "Isuzu",
  subaru: "Subaru",
  bmw: "BMW",
  mercedes: "Mercedes-Benz",
  jeep: "Jeep",
  dodge: "Dodge",
  renault: "Renault",
  peugeot: "Peugeot",
  fiat: "Fiat",
  daihatsu: "Daihatsu",
  lexus: "Lexus",
  audi: "Audi",
  volvo: "Volvo",
};

const TWO_WORD_MODELS = new Set(["santa fe", "grand vitara", "grand i10", "land cruiser"]);

const VEHICLE_STOPWORDS = new Set([
  "de",
  "del",
  "ano",
  "modelo",
  "que",
  "y",
  "en",
  "mi",
  "para",
  "con",
  "tiene",
  "esta",
  "es",
  "un",
  "una",
  "el",
  "la",
  "color",
  "placa",
  "placas",
  "por",
  "favor",
  "lo",
  "los",
  "las",
  "al",
  "se",
  "me",
  "necesito",
  "quiero",
  "tengo",
  "blanco",
  "blanca",
  "negro",
  "negra",
  "gris",
  "rojo",
  "roja",
  "azul",
  "plateado",
  "plateada",
  "verde",
  "dorado",
  "beige",
  "carro",
  "auto",
  "vehiculo",
  "vehicle",
]);

const YEAR_RE = /(?<![A-Za-z0-9])(19[5-9]\d|20[0-3]\d)(?![0-9])/;

const detectYear = (original: string): string | null => YEAR_RE.exec(original)?.[1] ?? null;

const platePattern = (separator: string) =>
  `((?:[A-Z]{1,3}${separator}\\d{3,6}|[A-Z]{2,4}${separator}\\d{2,6})(?:-[A-Z0-9]+|[A-Z][A-Z0-9]*)?)(?![\\w-])`;
const PLATE_PREFIX_RE = new RegExp("\\bplacas?\\s*(?:es|:|-)?\\s*" + platePattern("[-\\s]?"), "i");
const PLATE_RE = new RegExp("\\b" + platePattern("-?"), "i");
const PLATE_STOP_PREFIX = new Set(["ANO", "ANOS", "KM", "KMS", "TEL", "CEL", "WHATSAPP", "MODELO"]);

const detectPlate = (original: string, expected: CarvisField | null): string | null => {
  const prefixed = PLATE_PREFIX_RE.exec(original);
  if (prefixed) {
    const plate = normalizePlate(prefixed[1] ?? "");
    if (plate) return plate;
  }

  const explicit = PLATE_RE.exec(original);
  if (explicit) {
    const raw = explicit[1] ?? "";
    const prefix = raw.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "";
    // Evita leer "año 2018" o "km 2018" como si fueran placas.
    if (!PLATE_STOP_PREFIX.has(prefix)) {
      const plate = normalizePlate(raw);
      if (plate && !/^(19|20)\d{2}$/.test(plate)) return plate;
    }
  }

  if (expected === "plate") {
    const candidate = collapse(original);
    if (/^[A-Za-z0-9-]{5,9}$/.test(candidate)) {
      return normalizePlate(candidate);
    }
  }
  return null;
};

const detectPhone = (original: string, expected: CarvisField | null): string | null => {
  const grouped = /(?:\+?503[\s.-]?)?\b(\d{4})[\s.-]?(\d{4})\b/.exec(original);
  if (grouped) {
    return normalizePhone(`${grouped[1]}${grouped[2]}`);
  }
  if (expected === "phone") {
    const digits = digitsOf(original);
    if (digits.length === 8 || (digits.length === 11 && digits.startsWith("503"))) {
      return normalizePhone(digits);
    }
  }
  return null;
};

const detectVehicle = (
  original: string,
  folded: string,
  base: CarvisMemory,
  expected: CarvisField | null,
): Partial<CarvisMemory> => {
  const makeRe = new RegExp(`\\b(${Object.keys(MAKES).join("|")})\\b`);
  const match = makeRe.exec(folded);

  if (match) {
    const make = MAKES[match[1] as string] as string;
    const tail = original.slice(match.index + match[0].length);
    const tokens = [...tail.matchAll(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu)].map((token) => token[0]);

    let model: string | null = null;
    const first = tokens[0];
    if (first && !VEHICLE_STOPWORDS.has(fold(first)) && !/^(19|20)\d{2}$/.test(first)) {
      const second = tokens[1];
      const pair = second ? fold(`${first} ${second}`) : "";
      model = TWO_WORD_MODELS.has(pair) ? `${first} ${second}` : first;
      model = model.charAt(0).toUpperCase() + model.slice(1);
    }

    return {
      vehicleMake: make,
      ...(model ? { vehicleModel: model } : {}),
    };
  }

  // El usuario responde solo con el modelo ("Corolla 2018") y ya conocemos la marca.
  if (expected === "vehicle" && base.vehicleMake) {
    const tokens = [...collapse(original).matchAll(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu)]
      .map((token) => token[0])
      .filter(
        (token) =>
          !VEHICLE_STOPWORDS.has(fold(token)) &&
          !YEAR_RE.test(token) &&
          !/^\d+$/.test(token),
      );
    if (tokens.length > 0 && tokens.length <= 3) {
      const model = tokens.slice(0, 2).join(" ");
      return { vehicleModel: model.charAt(0).toUpperCase() + model.slice(1) };
    }
  }

  return {};
};

const ADDRESS_TRIGGER =
  /(?:recog\w*|recoj\w*|pasen? (?:por|a)|vengan? (?:por|a)|busquen?|estoy en|ubicad[oa] en|vivo en|direcci[oó]n(?: de recolecci[oó]n)?(?: es)?|mi (?:casa|oficina|trabajo) (?:queda |est[aá] |es )?)\s*(?:en|por|frente a|frente al|cerca de|cerca del|a la altura de|de|:)?\s+(.+?)(?=[.;!?\n]|$)/i;

const ADDRESS_HINT =
  /\b(colonia|col\.|calle|avenida|av\.|pasaje|barrio|residencial|urbanizaci[oó]n|bulevar|blvd|km|kil[oó]metro|carretera|port[oó]n|casa|apartamento|apto|edificio|torre|frente|esquina|redondel|senda|calzada)\b/i;

const NON_DATA =
  /^(no|nada|ninguno|ninguna|no s[eé]|no se|a[uú]n no|todav[ií]a no|no tengo|omitir|saltar|despu[eé]s|luego|ahorita|tal vez|quiz[aá]s)\b/i;

const detectAddress = (
  original: string,
  folded: string,
  expected: CarvisField | null,
): string | null => {
  const match = ADDRESS_TRIGGER.exec(original);
  if (match) {
    const raw = collapse(match[1] ?? "").replace(/[\s,]*(?:por favor|gracias)\W*$/i, "");
    if (raw.length >= 6 && !isZoneOnly(fold(raw))) return raw.slice(0, MAX.address);
  }

  if (expected !== "address") return null;

  const candidate = collapse(original);
  if (
    candidate.length < 6 ||
    candidate.length > MAX.address ||
    candidate.includes("?") ||
    NON_DATA.test(fold(candidate)) ||
    isZoneOnly(folded) ||
    detectPhone(candidate, null) ||
    /^(19|20)\d{2}$/.test(candidate)
  ) {
    return null;
  }
  if (ADDRESS_HINT.test(candidate) || candidate.length <= 120) {
    return candidate;
  }
  return null;
};

const NAME_STOPWORDS = new Set([
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "un",
  "una",
  "unos",
  "unas",
  "mi",
  "mis",
  "y",
  "pero",
  "que",
  "para",
  "con",
  "en",
  "por",
  "cliente",
  "propietario",
  "dueno",
  "senor",
  "senora",
]);

const NAME_PATTERN =
  /(?:me llamo|mi nombre es|soy|a nombre de)\s+([\p{L}][\p{L}'’. -]{1,70})/iu;

const cleanName = (raw: string): string | null => {
  const tokens = collapse(raw)
    .replace(/[.,;:]+$/g, "")
    .split(" ")
    .filter(Boolean);
  const kept: string[] = [];
  for (const token of tokens) {
    if (kept.length > 0 && NAME_STOPWORDS.has(fold(token))) break;
    if (/^\d/.test(token)) break;
    kept.push(token);
    if (kept.length === 4) break;
  }
  if (kept.length === 0) return null;
  const name = kept.join(" ");
  return name.length >= 2 ? name : null;
};

const looksLikeName = (text: string): boolean => {
  const candidate = collapse(text);
  if (candidate.length < 3 || candidate.length > 80) return false;
  if (!/^[\p{L}][\p{L}'’. -]*$/u.test(candidate)) return false;
  if (candidate.split(" ").length > 4) return false;
  const folded = fold(candidate);
  if (NON_DATA.test(folded)) return false;
  if (detectService(folded)) return false;
  if (detectZone(folded)) return false;
  if (
    /\b(carro|auto|vehiculo|aceite|freno|llanta|placa|whatsapp|telefono|direccion|recoger|recogida|hola|buenas|gracias)\b/.test(
      folded,
    )
  ) {
    return false;
  }
  return true;
};

const detectName = (original: string, expected: CarvisField | null): string | null => {
  const match = NAME_PATTERN.exec(original);
  if (match) {
    const name = cleanName(match[1] ?? "");
    if (name && !detectZone(fold(name))) return name;
  }
  if (expected === "name" && looksLikeName(original)) {
    return cleanName(original);
  }
  return null;
};

/* ─────────────────────────── Metaintentos ─────────────────────────── */

const metaOf = (folded: string): CarvisTurnMeta => ({
  alreadyProvided:
    /\b(ya (?:te )?(?:lo|la|los|las)? ?(?:di|dije|puse|pase|mande|escribi|mencione|comparti)|te (?:lo|la)? ?(?:dije|pase)|ya se lo di|ya te di todo|ya esta todo|ya complete)\b/.test(
      folded,
    ),
  asksStatus:
    /\b(que (?:te )?falta|que datos|que tienes|que llevas|resumen|resumir|hasta donde|en que vamos)\b/.test(
      folded,
    ),
  frustration:
    /\b(no (?:me )?entiendes|no entiende|otra vez|no avanzas|no sirves|ya te dije)\b/.test(folded),
  priceQuestion: /\b(cuanto (?:cuesta|vale|sale)|precio|costo)\b/.test(folded),
  timeQuestion: /\b(cuanto (?:tiempo|tarda|dura)|cuando (?:esta|queda|listo))\b/.test(folded),
});

const isSubstantive = (text: string, meta: CarvisTurnMeta): boolean => {
  const folded = fold(collapse(text));
  if (meta.alreadyProvided || meta.asksStatus) return false;
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|que onda|gracias)\b/.test(folded)) {
    return false;
  }
  return folded.length >= 3;
};

/* ─────────────────────────── API local ─────────────────────────── */

export function missingCarvisFields(memory: CarvisMemory): CarvisField[] {
  const missing: CarvisField[] = [];
  if (!memory.serviceCode) missing.push("service");
  if (!memory.vehicleMake || !memory.vehicleModel) missing.push("vehicle");
  if (!memory.plate) missing.push("plate");
  if (!memory.zoneCode) missing.push("zone");
  if (!memory.address) missing.push("address");
  if (!memory.customerName) missing.push("name");
  if (!memory.phone) missing.push("phone");
  return missing;
}

export const isCarvisMemoryReady = (memory: CarvisMemory): boolean =>
  missingCarvisFields(memory).length === 0;

/** Analiza el mensaje actual y devuelve solo los datos nuevos, sin borrar nada. */
export function parseCarvisTurn(text: string, base: CarvisMemory): CarvisLocalParse {
  const original = collapse(text.normalize("NFC")).slice(0, 2000);
  const folded = fold(original);
  const meta = metaOf(folded);
  const expected = missingCarvisFields(base)[0] ?? null;
  const patch: Partial<CarvisMemory> = {};

  const serviceCode = detectService(folded);
  if (serviceCode) patch.serviceCode = serviceCode;

  const zoneCode = detectZone(folded);
  if (zoneCode) patch.zoneCode = zoneCode;

  Object.assign(patch, detectVehicle(original, folded, base, expected));

  const year = detectYear(original);
  if (year) patch.vehicleYear = year;

  const plate = detectPlate(original, expected);
  if (plate) patch.plate = plate;

  const phone = detectPhone(original, expected);
  if (phone) patch.phone = phone;

  const address = detectAddress(original, folded, expected);
  if (address) patch.address = address;

  const name = detectName(original, expected);
  if (name) patch.customerName = name;

  if (!base.requestSummary && isSubstantive(original, meta)) {
    patch.requestSummary = original.slice(0, MAX.summary);
  }

  return { patch, meta, expectedField: expected };
}

/** Convierte la intención del turno de la plataforma en un parche de memoria. */
export function patchFromUpstreamIntent(
  intent: CarvisUpstreamIntent | null | undefined,
): Partial<CarvisMemory> {
  if (!intent) return {};
  const patch: Partial<CarvisMemory> = {};

  const zoneCode = typeof intent.zoneCode === "string" ? intent.zoneCode.toUpperCase() : null;
  if (zoneCode && isZoneCode(zoneCode)) patch.zoneCode = zoneCode;

  const catalogCode =
    typeof intent.catalogCode === "string" ? intent.catalogCode.toUpperCase() : null;
  if (catalogCode && isCatalogCode(catalogCode)) patch.serviceCode = catalogCode;

  if (typeof intent.vehicleSummary === "string" && intent.vehicleSummary.trim()) {
    const split = splitVehicleSummary(intent.vehicleSummary);
    if (split.make) patch.vehicleMake = split.make;
    if (split.model) patch.vehicleModel = split.model;
    if (split.year) patch.vehicleYear = String(split.year);
  }

  const address = clean(intent.pickupAddress, MAX.address);
  if (address) patch.address = address;

  return patch;
}

/** Separa "Toyota Corolla 2018" en marca / modelo / año. */
export function splitVehicleSummary(summary: string): {
  make: string;
  model: string;
  year: number | null;
} {
  const text = collapse(summary);
  const yearMatch = YEAR_RE.exec(text);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const rest = collapse(yearMatch ? text.replace(yearMatch[0], "") : text);
  const [make = "", ...model] = rest.split(" ");
  return { make, model: model.join(" "), year };
}

/** Campos cuyo valor cambió entre dos memorias (para acusar recibo una sola vez). */
export function changedCarvisFields(
  before: CarvisMemory,
  after: CarvisMemory,
): CarvisField[] {
  const changed: CarvisField[] = [];
  if (before.serviceCode !== after.serviceCode) changed.push("service");
  if (
    before.vehicleMake !== after.vehicleMake ||
    before.vehicleModel !== after.vehicleModel ||
    before.vehicleYear !== after.vehicleYear
  ) {
    changed.push("vehicle");
  }
  if (before.plate !== after.plate) changed.push("plate");
  if (before.zoneCode !== after.zoneCode) changed.push("zone");
  if (before.address !== after.address) changed.push("address");
  if (before.customerName !== after.customerName) changed.push("name");
  if (before.phone !== after.phone) changed.push("phone");
  return changed;
}

/* ─────────────────────────── Redacción ─────────────────────────── */

const joinEs = (parts: string[]): string => {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
};

export const vehicleSummaryOf = (memory: CarvisMemory): string | null => {
  if (!memory.vehicleMake && !memory.vehicleModel) return null;
  return collapse(
    [memory.vehicleMake, memory.vehicleModel, memory.vehicleYear].filter(Boolean).join(" "),
  );
};

const capturedPieces = (memory: CarvisMemory, fields: CarvisField[]): string[] => {
  const pieces: string[] = [];
  for (const field of fields) {
    switch (field) {
      case "service":
        if (memory.serviceLabel) pieces.push(`**${memory.serviceLabel.toLowerCase()}**`);
        break;
      case "vehicle": {
        const vehicle = vehicleSummaryOf(memory);
        if (vehicle) pieces.push(`tu **${vehicle}**`);
        break;
      }
      case "plate":
        if (memory.plate) pieces.push(`placa **${memory.plate}**`);
        break;
      case "zone":
        if (memory.zoneLabel) pieces.push(`recogida en **${memory.zoneLabel}**`);
        break;
      case "address":
        if (memory.address) pieces.push(`dirección **${memory.address}**`);
        break;
      case "name":
        if (memory.customerName) pieces.push(`a nombre de **${memory.customerName}**`);
        break;
      case "phone":
        if (memory.phone) pieces.push(`WhatsApp **${memory.phone}**`);
        break;
    }
  }
  return pieces;
};

/** Resumen compacto en una frase; se usa cuando el usuario dice que ya dio los datos. */
export function summarizeCarvisMemory(memory: CarvisMemory): string {
  const pieces = capturedPieces(
    memory,
    CARVIS_REQUIRED_FIELDS.filter((field) => {
      if (field === "service") return Boolean(memory.serviceCode);
      if (field === "vehicle") return Boolean(memory.vehicleMake && memory.vehicleModel);
      if (field === "plate") return Boolean(memory.plate);
      if (field === "zone") return Boolean(memory.zoneCode);
      if (field === "address") return Boolean(memory.address);
      if (field === "name") return Boolean(memory.customerName);
      if (field === "phone") return Boolean(memory.phone);
      return false;
    }),
  );
  return pieces.length > 0 ? joinEs(pieces) : "";
}

const readySummary = (memory: CarvisMemory): string => {
  const lines: string[] = [];
  if (memory.serviceLabel) lines.push(`- **Servicio:** ${memory.serviceLabel}`);
  const vehicle = vehicleSummaryOf(memory);
  if (vehicle || memory.plate) {
    lines.push(
      `- **Vehículo:** ${[vehicle, memory.plate ? `placa ${memory.plate}` : null]
        .filter(Boolean)
        .join(" · ")}`,
    );
  }
  if (memory.zoneLabel || memory.address) {
    lines.push(
      `- **Recogida:** ${[memory.zoneLabel, memory.address].filter(Boolean).join(" · ")}`,
    );
  }
  if (memory.customerName || memory.phone) {
    lines.push(
      `- **Contacto:** ${[memory.customerName, memory.phone].filter(Boolean).join(" · ")}`,
    );
  }
  return lines.join("\n");
};

const askFor = (field: CarvisField, memory: CarvisMemory): string => {
  switch (field) {
    case "service":
      return "¿Qué necesita tu carro: cambio de aceite, frenos, llantas o una revisión con escáner?";
    case "vehicle":
      if (memory.vehicleMake && !memory.vehicleModel) {
        return `¿Qué modelo es tu ${memory.vehicleMake}? Si sabés el año, mejor.`;
      }
      if (memory.vehicleModel && !memory.vehicleMake) {
        return `¿De qué marca es tu ${memory.vehicleModel}?`;
      }
      return "¿Qué carro tenés? Decime marca, modelo y año (por ejemplo, Toyota Corolla 2018).";
    case "plate":
      return memory.vehicleModel
        ? `¿Me pasás la placa del ${memory.vehicleModel}?`
        : "¿Me pasás la placa del vehículo?";
    case "zone":
      return "¿Por dónde te lo recogemos: Santa Tecla, Antiguo Cuscatlán o San Salvador?";
    case "address":
      return memory.zoneLabel
        ? `¿En qué dirección de ${memory.zoneLabel} te lo recogemos? Con una referencia (colonia, calle, portón) me basta.`
        : "¿Cuál es la dirección de recogida? Con una referencia (colonia, calle, portón) me basta.";
    case "name":
      return "¿A nombre de quién dejo la solicitud?";
    case "phone":
      return "¿A qué número de WhatsApp te escribimos para coordinar?";
  }
};

const niceField = (field: CarvisField): string => {
  switch (field) {
    case "service":
      return "el servicio";
    case "vehicle":
      return "marca y modelo del carro";
    case "plate":
      return "la placa";
    case "zone":
      return "la zona de recogida";
    case "address":
      return "la dirección";
    case "name":
      return "tu nombre";
    case "phone":
      return "tu WhatsApp";
  }
};

export interface ComposeCarvisInput {
  memory: CarvisMemory;
  missing: CarvisField[];
  capturedNow: CarvisField[];
  meta: CarvisTurnMeta;
}

/** Redacta la respuesta del turno: cercana, breve y sin repetir la tarjeta. */
export function composeCarvisReply(input: ComposeCarvisInput): string {
  const { memory, missing, capturedNow, meta } = input;
  const ready = missing.length === 0;
  const summary = summarizeCarvisMemory(memory);
  const reviewing = meta.alreadyProvided || meta.asksStatus;

  const intro: string[] = [];
  if (meta.alreadyProvided) {
    intro.push(
      summary
        ? `Tenés razón, ya lo tengo: ${summary}.`
        : "Tenés razón. Todavía no me queda ningún dato guardado, así que empecemos de nuevo.",
    );
  } else if (meta.asksStatus) {
    intro.push(
      summary
        ? `Esto es lo que llevo: ${summary}.`
        : "Todavía no tengo datos guardados de tu solicitud.",
    );
  } else if (meta.frustration) {
    intro.push("Perdoná la vuelta. Vamos directo al grano.");
  }

  // La tarjeta se muestra una sola vez, al quedar lista. Si el usuario pide un resumen,
  // ya lo dimos en una frase y no volvemos a repetirla.
  if (ready) {
    const closing =
      "Ya está todo. Tocá **«Preparar mi solicitud de recogida»** para revisar los datos y confirmar.";
    if (reviewing) return [intro.join(" "), closing].filter(Boolean).join("\n\n");
    return [readySummary(memory), closing].filter(Boolean).join("\n\n");
  }

  if (capturedNow.length > 0 && !reviewing) {
    const pieces = capturedPieces(memory, capturedNow);
    if (pieces.length > 0) {
      intro.push(`Perfecto, ya anoté ${joinEs(pieces)}.`);
    }
  }

  const next = missing[0];
  const parts: string[] = [];
  if (intro.length > 0) parts.push(intro.join(" "));

  if (meta.alreadyProvided) {
    parts.push(`Solo me falta ${niceField(next)}. ${askFor(next, memory)}`);
  } else if (meta.asksStatus) {
    const pending = joinEs(missing.map(niceField));
    parts.push(`Me falta ${pending}.`);
    parts.push(askFor(next, memory));
  } else if (capturedNow.length === 0 && !summary) {
    parts.push(
      "Para armar la recogida necesito ubicar el servicio y el carro. " + askFor(next, memory),
    );
  } else if (missing.length === 1 && next === "phone") {
    parts.push("Casi listo: solo falta tu WhatsApp para cerrar la solicitud.");
    parts.push(askFor(next, memory));
  } else if (missing.length === 1 && next === "name") {
    parts.push("Casi listo: solo me falta tu nombre.");
    parts.push(askFor(next, memory));
  } else {
    parts.push(askFor(next, memory));
  }

  if (meta.priceQuestion) {
    parts.push(
      "El precio exacto depende del carro y del repuesto; un asesor te lo confirma al revisarlo.",
    );
  } else if (meta.timeQuestion) {
    parts.push(
      "La mayoría de servicios se entregan el mismo día o al siguiente; te confirmamos al recibir el carro.",
    );
  }

  return parts.join("\n\n");
}

/** Texto que viaja como `service_intent_text` al crear la solicitud. */
export function buildServiceIntentText(memory: CarvisMemory): string {
  const service = memory.serviceLabel ?? "Servicio automotriz";
  const vehicle = vehicleSummaryOf(memory);
  const head = `${service}${vehicle ? ` para ${vehicle}` : ""}${memory.plate ? `, placa ${memory.plate}` : ""}.`;
  const notes = memory.requestSummary?.trim();
  if (!notes) return head.slice(0, 2000);
  if (fold(notes).includes(fold(service.toLowerCase()))) return notes.slice(0, 2000);
  return `${head} ${notes}`.slice(0, 2000);
}
