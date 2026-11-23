import assert from "node:assert/strict";
import test from "node:test";
import {
  buildServiceIntentText,
  changedCarvisFields,
  composeCarvisReply,
  emptyCarvisMemory,
  isCarvisMemoryReady,
  mergeCarvisMemory,
  missingCarvisFields,
  parseCarvisTurn,
  patchFromUpstreamIntent,
  sanitizeCarvisMemory,
  summarizeCarvisMemory,
  vehicleSummaryOf,
  type CarvisMemory,
} from "../lib/carvis/conversation";

/** Simula un turno completo: extracción local + fusión, como hace la ruta del website. */
function turn(text: string, memory: CarvisMemory = emptyCarvisMemory()) {
  const local = parseCarvisTurn(text, memory);
  const merged = mergeCarvisMemory(memory, local.patch);
  const missing = missingCarvisFields(merged);
  const capturedNow = changedCarvisFields(memory, merged);
  const reply = composeCarvisReply({ memory: merged, missing, capturedNow, meta: local.meta });
  return { memory: merged, missing, capturedNow, reply, meta: local.meta };
}

test("acumula datos entre turnos sin volver a pedirlos", () => {
  const first = turn(
    "Necesito un cambio de aceite para mi Toyota Corolla 2018, placa P123456, en Santa Tecla",
  );

  assert.equal(first.memory.serviceCode, "OIL_CHANGE");
  assert.equal(first.memory.serviceLabel, "Cambio de aceite");
  assert.equal(first.memory.vehicleMake, "Toyota");
  assert.equal(first.memory.vehicleModel, "Corolla");
  assert.equal(first.memory.vehicleYear, "2018");
  assert.equal(first.memory.plate, "P123456");
  assert.equal(first.memory.zoneCode, "SANTA_TECLA");
  assert.deepEqual(first.missing, ["address", "name", "phone"]);
  assert.match(first.reply, /dirección/i);
  assert.doesNotMatch(first.reply, /¿Me pasás la placa|¿Qué carro tenés|¿Qué necesita tu carro/i);
  assert.match(first.reply, /ya anoté/i);

  const second = turn("Colonia San Rafael, calle La Mascota 245", first.memory);
  assert.equal(second.memory.address, "Colonia San Rafael, calle La Mascota 245");
  assert.equal(second.memory.serviceCode, "OIL_CHANGE");
  assert.equal(second.memory.vehicleYear, "2018");
  assert.equal(second.memory.plate, "P123456");
  assert.equal(second.memory.zoneCode, "SANTA_TECLA");
  assert.deepEqual(second.missing, ["name", "phone"]);

  const third = turn("Ana Martínez", second.memory);
  assert.equal(third.memory.customerName, "Ana Martínez");
  assert.equal(third.memory.address, "Colonia San Rafael, calle La Mascota 245");
  assert.deepEqual(third.missing, ["phone"]);

  const fourth = turn("7777 7777", third.memory);
  assert.equal(fourth.memory.phone, "7777 7777");
  assert.deepEqual(fourth.missing, []);
  assert.equal(isCarvisMemoryReady(fourth.memory), true);
  assert.match(fourth.reply, /Preparar mi solicitud de recogida/);
  assert.match(fourth.reply, /\*\*Servicio:\*\* Cambio de aceite/);
});

test("un dato capturado nunca se borra con un turno sin datos", () => {
  const base = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    vehicleYear: "2018",
    plate: "P123456",
    zoneCode: "SANTA_TECLA",
    address: "Colonia San Rafael, calle La Mascota 245",
    customerName: "Ana Martínez",
    phone: "7777 7777",
    requestSummary: "Cambio de aceite para mi Corolla.",
  });

  const silent = turn("hola", base);
  assert.deepEqual(silent.memory, base);

  const merged = mergeCarvisMemory(
    base,
    patchFromUpstreamIntent({
      zoneCode: null,
      catalogCode: null,
      vehicleSummary: null,
      pickupAddress: null,
    }),
  );
  assert.deepEqual(merged, base);
});

test("si el usuario dice que ya dio la info, resume y pide solo lo que falta", () => {
  const memory = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    vehicleYear: "2018",
    plate: "P123456",
    zoneCode: "SANTA_TECLA",
    address: "Colonia San Rafael, calle La Mascota 245",
  });

  const result = turn("Ya te dije todo, ¿qué te falta?", memory);

  assert.equal(result.meta.alreadyProvided, true);
  assert.equal(result.meta.asksStatus, true);
  assert.match(result.reply, /ya lo tengo/i);
  assert.match(result.reply, /Cambio de aceite/i);
  assert.match(result.reply, /Solo me falta tu nombre/i);
  assert.doesNotMatch(result.reply, /tu WhatsApp/i);
  assert.doesNotMatch(result.reply, /Entendí en|Te escucho\. Para continuar/i);
});

test("no repite la tarjeta cuando el usuario pide un resumen", () => {
  const ready = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    vehicleYear: "2018",
    plate: "P123456",
    zoneCode: "SANTA_TECLA",
    address: "Colonia San Rafael, calle La Mascota 245",
    customerName: "Ana Martínez",
    phone: "7777 7777",
  });

  const result = turn("Ya te dije todo, ¿qué te falta?", ready);
  assert.match(result.reply, /ya lo tengo/i);
  assert.match(result.reply, /Preparar mi solicitud de recogida/);
  assert.doesNotMatch(result.reply, /\*\*Servicio:\*\*/);
  assert.equal((result.reply.match(/Preparar mi solicitud de recogida/g) ?? []).length, 1);
});

test("el botón de recogida solo aparece cuando no falta ningún dato", () => {
  const partial = turn("Necesito un cambio de aceite para mi Toyota Corolla 2018");
  assert.equal(isCarvisMemoryReady(partial.memory), false);
  assert.doesNotMatch(partial.reply, /Preparar mi solicitud de recogida/);

  const ready = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    vehicleYear: "2018",
    plate: "P123456",
    zoneCode: "SANTA_TECLA",
    address: "Colonia San Rafael, calle La Mascota 245",
    customerName: "Ana Martínez",
    phone: "7777 7777",
  });
  const result = turn("¿Ya está lista mi solicitud?", ready);
  assert.equal(isCarvisMemoryReady(result.memory), true);
  assert.match(result.reply, /Preparar mi solicitud de recogida/);
});

test("normaliza y valida la memoria que llega del navegador", () => {
  const memory = sanitizeCarvisMemory({
    serviceCode: "oil_change",
    vehicleMake: "  Toyota ",
    vehicleModel: "Corolla",
    vehicleYear: "1800",
    plate: "p 123-456",
    zoneCode: "santa_tecla",
    phone: "+503 7777-7777",
    customerName: " Ana   Martínez ",
    address: " Colonia San Rafael, calle La Mascota 245 ",
  });

  assert.equal(memory.serviceCode, "OIL_CHANGE");
  assert.equal(memory.serviceLabel, "Cambio de aceite");
  assert.equal(memory.zoneCode, "SANTA_TECLA");
  assert.equal(memory.zoneLabel, "Santa Tecla");
  assert.equal(memory.vehicleYear, null);
  assert.equal(memory.plate, "P123456");
  assert.equal(memory.phone, "7777 7777");
  assert.equal(memory.customerName, "Ana Martínez");
  assert.equal(memory.address, "Colonia San Rafael, calle La Mascota 245");

  const invalid = sanitizeCarvisMemory({ serviceCode: "HACK", zoneCode: "MARTE" });
  assert.equal(invalid.serviceCode, null);
  assert.equal(invalid.zoneCode, null);
});

test("entiende el modelo cuando la marca ya estaba capturada", () => {
  const first = turn("Necesito revisar los frenos de mi Toyota");
  assert.equal(first.memory.vehicleMake, "Toyota");
  assert.equal(first.memory.vehicleModel, null);

  const second = turn("Corolla 2019", first.memory);
  assert.equal(second.memory.vehicleMake, "Toyota");
  assert.equal(second.memory.vehicleModel, "Corolla");
  assert.equal(second.memory.vehicleYear, "2019");
});

test("no confunde zona, año ni placa con nombre o teléfono", () => {
  const base = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    plate: "P123456",
    address: "Colonia San Rafael, calle La Mascota 245",
  });

  const zone = turn("Soy de Santa Tecla", base);
  assert.equal(zone.memory.zoneCode, "SANTA_TECLA");
  assert.equal(zone.memory.customerName, null);

  const vehicle = turn("Es un Toyota Corolla 2018");
  assert.equal(vehicle.memory.vehicleYear, "2018");
  assert.equal(vehicle.memory.phone, null);
  assert.equal(vehicle.memory.plate, null);

  const year = turn("Es un Toyota Corolla del año 2018");
  assert.equal(year.memory.vehicleYear, "2018");
  assert.equal(year.memory.plate, null);

  const prefixed = turn("La placa es P 123456");
  assert.equal(prefixed.memory.plate, "P123456");
});

test("conserva el sufijo alfanumérico de la placa entre turnos, en el resumen y en la solicitud", () => {
  for (const [message, plate] of [
    ["La placa es p999-e2e, en Santa Tecla", "P999-E2E"],
    ["Mi Toyota Corolla 2018 lleva P999-E2E.", "P999-E2E"],
    ["P999E2E", "P999E2E"],
    ["placa AB 12-2B", "AB12-2B"],
  ]) {
    const first = turn(message);
    assert.equal(first.memory.plate, plate);
    const next = turn("¿Qué te falta?", sanitizeCarvisMemory(first.memory));
    assert.equal(next.memory.plate, plate);
    assert.ok(summarizeCarvisMemory(next.memory).includes(`placa **${plate}**`));
    assert.ok(buildServiceIntentText(next.memory).includes(`placa ${plate}.`));
  }
});

test("fusiona la intención de la plataforma sin pisar la memoria", () => {
  const base = sanitizeCarvisMemory({ serviceCode: "OIL_CHANGE" });
  const merged = mergeCarvisMemory(
    base,
    patchFromUpstreamIntent({
      zoneCode: "SAN_SALVADOR",
      catalogCode: "BRAKES_SUSPENSION",
      vehicleSummary: "Honda Civic 2021",
      pickupAddress: "Colonia Escalón, calle La Mascota 245",
    }),
  );

  assert.equal(merged.serviceCode, "BRAKES_SUSPENSION");
  assert.equal(merged.zoneCode, "SAN_SALVADOR");
  assert.equal(merged.vehicleMake, "Honda");
  assert.equal(merged.vehicleModel, "Civic");
  assert.equal(merged.vehicleYear, "2021");
  assert.equal(vehicleSummaryOf(merged), "Honda Civic 2021");
});

test("el resumen y el texto de intención usan la memoria acumulada", () => {
  const memory = sanitizeCarvisMemory({
    serviceCode: "OIL_CHANGE",
    vehicleMake: "Toyota",
    vehicleModel: "Corolla",
    vehicleYear: "2018",
    plate: "P123456",
    zoneCode: "SANTA_TECLA",
    address: "Colonia San Rafael, calle La Mascota 245",
    customerName: "Ana Martínez",
    phone: "7777 7777",
    requestSummary: "El carro tiene 80 mil kilómetros.",
  });

  const summary = summarizeCarvisMemory(memory);
  assert.match(summary, /cambio de aceite/i);
  assert.match(summary, /Toyota Corolla 2018/);
  assert.match(summary, /P123456/);
  assert.match(summary, /Ana Martínez/);

  const intent = buildServiceIntentText(memory);
  assert.match(intent, /Cambio de aceite para Toyota Corolla 2018, placa P123456/);
  assert.match(intent, /80 mil kilómetros/);
});
