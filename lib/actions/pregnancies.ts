"use server";

import { backend, combine, id, orEmpty } from "@/lib/api/server";
import type {
  ApiResult,
  AuditLog,
  HealthFacility,
  Locations,
  MinsaRow,
  MinsaView,
  Page,
  Pregnancy,
  PregnancyFilters,
  PregnancyInput,
  PrenatalControl,
  PrenatalControlInput,
  Stats,
} from "@/lib/api/types";

/** Solo los filtros con valor: el back valida estado y riesgo contra una lista cerrada. */
function searchBody(filters: PregnancyFilters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));
}

/**
 * La búsqueda va por POST (ASVS V14): el DNI o el nombre viajan en el cuerpo y no quedan en la URL,
 * es decir, ni en el log de accesos del back ni en el historial o los proxies.
 */
async function pregnancyPage(filters: PregnancyFilters): Promise<ApiResult<Page<Pregnancy>>> {
  const result = await backend<Pregnancy[]>("/pregnancies/search", { method: "POST", body: searchBody(filters) });
  if (!result.ok) return result;
  return {
    ok: true,
    msg: result.msg,
    data: {
      items: result.data,
      total: Number(result.meta?.total ?? result.data.length),
      limit: Number(result.meta?.limit ?? filters.limit ?? 25),
      offset: Number(result.meta?.offset ?? 0),
    },
  };
}

export async function loadRecords(filters: PregnancyFilters) {
  const [page, stats, facilities, networks] = await Promise.all([
    pregnancyPage(filters),
    backend<Stats>("/pregnancies/stats"),
    backend<HealthFacility[]>("/health-facilities", { query: { active: true } }),
    backend<{ id: string; name: string }[]>("/micro-networks", { query: { active: true } }),
  ]);
  return combine({ page, stats, facilities, networks: orEmpty(networks) });
}

/** Provincias y distritos que existen en los registros (para los filtros). */
export async function loadLocations() {
  return backend<Locations>("/pregnancies/locations");
}

export async function loadStats() {
  return backend<Stats>("/pregnancies/stats");
}

export async function loadFacilities() {
  return backend<HealthFacility[]>("/health-facilities", { query: { active: true } });
}

export async function loadPregnancyDetail(pregnancyId: string) {
  const [pregnancy, controls] = await Promise.all([
    backend<Pregnancy>(`/pregnancies/${id(pregnancyId)}`),
    backend<PrenatalControl[]>("/prenatal-controls", { query: { pregnancy_id: pregnancyId } }),
  ]);
  return combine({ pregnancy, controls });
}

export async function createPregnancy(input: PregnancyInput) {
  return backend<Pregnancy>("/pregnancies", { method: "POST", body: input });
}

/** Trae a este EE.SS. el registro abierto de una gestante que se atendía en otro. */
export async function transferPregnancy(input: { dni: string; birth_date: string; health_facility_id?: string }) {
  return backend<Pregnancy>("/pregnancies/transfer", { method: "POST", body: input });
}

export async function updatePregnancy(pregnancyId: string, input: Partial<PregnancyInput>) {
  return backend<Pregnancy>(`/pregnancies/${id(pregnancyId)}`, { method: "PUT", body: input });
}

export async function deletePregnancy(pregnancyId: string) {
  return backend<null>(`/pregnancies/${id(pregnancyId)}`, { method: "DELETE" });
}

export async function createControl(pregnancyId: string, input: PrenatalControlInput) {
  return backend<PrenatalControl>("/prenatal-controls", {
    method: "POST",
    body: { ...input, pregnancy_id: pregnancyId },
  });
}

export async function updateControl(controlId: string, input: PrenatalControlInput) {
  return backend<PrenatalControl>(`/prenatal-controls/${id(controlId)}`, { method: "PUT", body: input });
}

export async function deleteControl(controlId: string) {
  return backend<null>(`/prenatal-controls/${id(controlId)}`, { method: "DELETE" });
}

/** Trazabilidad de una gestante: quién la registró o modificó, desde qué EE.SS., IP y dispositivo. */
export async function loadPregnancyHistory(pregnancyId: string) {
  return backend<AuditLog[]>(`/pregnancies/${id(pregnancyId)}/history`);
}

/** Vista en el formato de seguimiento de gestantes del MINSA (mismas columnas que el Excel). */
export async function loadMinsaView(filters: PregnancyFilters, sections: string[] | null) {
  const result = await backend<MinsaView>("/pregnancies/minsa", {
    method: "POST",
    body: { ...searchBody(filters), ...(sections ? { sections: sections.length ? sections : ["datos"] } : {}) },
  });
  if (!result.ok) return result;
  return {
    ...result,
    data: {
      ...result.data,
      total: Number(result.meta?.total ?? result.data.rows.length),
      limit: Number(result.meta?.limit ?? filters.limit ?? 25),
      offset: Number(result.meta?.offset ?? 0),
    },
  };
}

/** Guarda las celdas editadas de una gestante en la vista MINSA; devuelve la fila recalculada. */
export async function updateMinsaCells(pregnancyId: string, cells: Record<string, string>) {
  return backend<MinsaRow>(`/pregnancies/${id(pregnancyId)}/minsa`, { method: "PUT", body: { cells } });
}

/** Una gestante en el formato MINSA (para abrirla en el formulario de la ficha). */
export async function loadMinsaRow(pregnancyId: string) {
  return backend<MinsaRow>(`/pregnancies/${id(pregnancyId)}/minsa`);
}

/** Registro nuevo con las columnas del formato MINSA (datos, APN y ficha). */
export async function createMinsaPregnancy(cells: Record<string, string>, healthFacilityId?: string) {
  return backend<MinsaRow>("/pregnancies/minsa/new", {
    method: "POST",
    body: { cells, ...(healthFacilityId ? { health_facility_id: healthFacilityId } : {}) },
  });
}
