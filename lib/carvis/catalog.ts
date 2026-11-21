/** Catálogo y zonas del piloto Taller Express (deben existir en la plataforma operativa). */

export const CARVIS_ZONES = [
  { code: "SANTA_TECLA", label: "Santa Tecla" },
  { code: "ANTIGUO_CUSCATLAN", label: "Antiguo Cuscatlán" },
  { code: "SAN_SALVADOR", label: "San Salvador" },
] as const;

export const CARVIS_CATALOG = [
  { code: "OIL_CHANGE", label: "Cambio de aceite" },
  { code: "BRAKES_SUSPENSION", label: "Frenos y suspensión" },
  { code: "DIAGNOSTIC_SCAN", label: "Diagnóstico / escáner" },
  { code: "TIRES_ALIGNMENT", label: "Llantas y alineado" },
] as const;

export type CarvisZoneCode = (typeof CARVIS_ZONES)[number]["code"];
export type CarvisCatalogCode = (typeof CARVIS_CATALOG)[number]["code"];

export const isZoneCode = (value: string): value is CarvisZoneCode =>
  CARVIS_ZONES.some((zone) => zone.code === value);

export const isCatalogCode = (value: string): value is CarvisCatalogCode =>
  CARVIS_CATALOG.some((item) => item.code === value);
