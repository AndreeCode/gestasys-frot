"use client";

import { ArrowRightLeft, ChevronRight, Download, FileSpreadsheet, List, Pencil, Plus, Save, Search, SlidersHorizontal, Table2, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { RiskBadge, StatusBadge } from "@/components/common/badges";
import { EmptyState, ErrorState, LoadingState, Pagination } from "@/components/common/feedback";
import { PageHeading } from "@/components/common/page-heading";
import { Panel, PanelHeading } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useNotify } from "@/components/common/toast";
import { useBackendQuery } from "@/hooks/use-backend";
import { loadLocations, loadMinsaView, loadRecords, updateMinsaCells } from "@/lib/actions/pregnancies";
import type { MinsaRow, MinsaView, PregnancyFilters, PregnancyStatus } from "@/lib/api/types";
import { RISK_LABELS, STATUS_LABELS, formatDate, formatDateTime, gestationalAge, todayISO } from "@/lib/format";
import { INSURANCES } from "@/lib/minsa-fields";
import { cn } from "@/lib/utils";
import { ColorLegend, MinsaSheet, SectionPicker, type Drafts } from "./minsa-sheet";
import { ColorMark } from "@/components/common/color-mark";
import { RecordDetail } from "./record-detail";
import { MinsaRecordForm } from "./minsa-record-form";
import { RecordForm } from "./record-form";
import { RecordStats } from "./record-stats";
import { useSession } from "./session";
import { TransferForm } from "./transfer-form";

const LIMIT = 25;

const AGE_LABELS = { teen: "Adolescente (< 18)", adult: "18 a 35 años", older: "Mayor de 35" } as const;
const CONTROL_LABELS = { none: "Sin APN", lt6: "1 a 5 APN", gte6: "6 o más APN" } as const;
const TRIMESTER_LABELS = { "1": "1er trimestre", "2": "2do trimestre", "3": "3er trimestre", unknown: "Sin FUM" } as const;
const APPOINTMENT_LABELS = { today: "Cita hoy", week: "Cita en 7 días", none: "Sin cita programada" } as const;
const SOURCE_LABELS = { manual: "Registrada en el sistema", import: "Importada del Excel" } as const;
const CLINICAL_LABELS = {
  no_lab: "Sin I batería de laboratorio",
  no_ultrasound: "Sin ecografía",
  no_vaccines: "Sin vacunas",
  no_birth_plan: "Sin plan de parto",
  no_dental: "Sin control odontológico",
  anemia: "Con control de anemia",
} as const;

function plusDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  all = "Todos",
}: {
  label: string;
  value: string | undefined;
  options: Record<T, string> | readonly string[];
  onChange: (value: T | undefined) => void;
  all?: string;
}) {
  const entries: [string, string][] = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options);
  return (
    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <NativeSelect className="w-full" value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as T | undefined)}>
        <NativeSelectOption value="">{all}</NativeSelectOption>
        {entries.map(([v, text]) => (
          <NativeSelectOption key={v} value={v}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

function MinsaPanel({
  filters,
  sections,
  onSections,
  onMark,
  onOpen,
  canExport,
  canEdit,
  onSaved,
  exportFields,
}: {
  filters: PregnancyFilters;
  sections: string[] | null;
  onSections: (value: string[] | null) => void;
  onMark: (mark: string | undefined) => void;
  onOpen: (id: string) => void;
  canExport: boolean;
  canEdit: boolean;
  onSaved: () => void;
  exportFields: Record<string, string | undefined>;
}) {
  const notify = useNotify();
  const [offset, setOffset] = useState(0);
  const [binary, setBinary] = useState(false);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [saved, setSaved] = useState<Record<string, MinsaRow>>({});
  const [saving, setSaving] = useState(false);
  const query = { ...filters, limit: LIMIT, offset };
  const key = JSON.stringify([query, sections]);
  const { data: loaded, error, loading, reload } = useBackendQuery(`minsa:${key}`, () => loadMinsaView(query, sections));

  /** Aplica las filas ya guardadas (el back las devuelve recalculadas) sobre la página cargada. */
  const data = useMemo<MinsaView | null>(() => {
    if (!loaded) return null;
    const keys = loaded.columns.map((c) => c.key);
    return {
      ...loaded,
      rows: loaded.rows.map((row, r) => {
        const fresh = saved[loaded.ids[r]];
        return fresh ? keys.map((k, i) => (k === "n" ? row[i] : (fresh.row[fresh.keys.indexOf(k)] ?? ""))) : row;
      }),
      fills: loaded.fills.map((fill, r) => {
        const fresh = saved[loaded.ids[r]];
        return fresh ? keys.map((k) => fresh.fills[fresh.keys.indexOf(k)] ?? null) : fill;
      }),
    };
  }, [loaded, saved]);

  const pending = Object.values(drafts).reduce((n, cells) => n + Object.keys(cells).length, 0);

  function setDraft(rowId: string, cellKey: string, value: string | null) {
    setDrafts((current) => {
      const row = { ...(current[rowId] ?? {}) };
      if (value === null) delete row[cellKey];
      else row[cellKey] = value;
      const next = { ...current, [rowId]: row };
      if (Object.keys(row).length === 0) delete next[rowId];
      return next;
    });
  }

  function guard(action: () => void) {
    if (pending && !window.confirm(`Tienes ${pending} celdas sin guardar. ¿Descartarlas?`)) return;
    setDrafts({});
    action();
  }

  async function save() {
    if (!data) return;
    setSaving(true);
    let ok = 0;
    for (const [rowId, cells] of Object.entries(drafts)) {
      const code = data.codes[data.ids.indexOf(rowId)] ?? "";
      const result = await updateMinsaCells(rowId, cells);
      if (!result.ok) {
        if (result.status === 401) {
          window.location.replace("/session-expired");
          return;
        }
        notify(`${code}: ${result.error}`, "danger");
        continue;
      }
      ok += 1;
      setSaved((current) => ({ ...current, [rowId]: result.data }));
      setDrafts((current) => {
        const next = { ...current };
        delete next[rowId];
        return next;
      });
    }
    setSaving(false);
    if (ok) {
      notify(`${ok} ${ok === 1 ? "registro actualizado" : "registros actualizados"}`);
      onSaved();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/40 p-3">
        {data ? (
          <SectionPicker
            sections={data.sections}
            value={sections}
            onChange={(value) =>
              guard(() => {
                onSections(value);
                setOffset(0);
              })
            }
          />
        ) : (
          <span className="text-xs text-muted-foreground">Cargando secciones...</span>
        )}
        {canExport && (
          <form method="post" action="/files/export-minsa">
            {Object.entries(exportFields).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
            {(sections ?? []).map((id) => (
              <input key={id} type="hidden" name="sections" value={id} />
            ))}
            {sections !== null && sections.length === 0 && <input type="hidden" name="sections" value="datos" />}
            <Button type="submit" size="sm">
              <FileSpreadsheet /> Exportar esta vista (.xlsx)
            </Button>
          </form>
        )}
      </div>
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ColorLegend
            legend={data.legend}
            value={filters.mark}
            onChange={(mark) =>
              guard(() => {
                onMark(mark);
                setOffset(0);
              })
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && !editing && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setBinary(false);
                  setEditing(true);
                }}
              >
                <Pencil /> Editar celdas
              </Button>
            )}
            {editing && (
              <>
                <Button size="sm" disabled={!pending || saving} onClick={save}>
                  <Save /> {saving ? "Guardando..." : `Guardar${pending ? ` (${pending})` : ""}`}
                </Button>
                <Button size="sm" variant="ghost" disabled={saving} onClick={() => guard(() => setEditing(false))}>
                  <Undo2 /> {pending ? "Descartar" : "Terminar"}
                </Button>
              </>
            )}
          <div className="inline-flex rounded-lg border bg-card p-0.5 text-xs" role="radiogroup" aria-label="Mostrar celdas">
            {[
              [false, "Valores"],
              [true, "Marcas 0/1"],
            ].map(([value, label]) => (
              <button
                key={String(label)}
                role="radio"
                aria-checked={binary === value}
                disabled={editing}
                onClick={() => setBinary(value as boolean)}
                className={cn(
                  "h-7 rounded-md px-2.5 font-medium",
                  binary === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {label as string}
              </button>
            ))}
          </div>
          </div>
        </div>
      )}
      {editing && (
        <p className="rounded-lg border border-primary/25 bg-accent/50 px-3 py-2 text-xs text-accent-foreground">
          Clic en una celda para escribir · <b>Enter</b> baja · <b>Tab</b> avanza · <b>Esc</b> cancela. Fechas como
          DD/MM/AAAA. Borrar la fecha de una APN elimina ese control. Las columnas atenuadas (EE.SS., microred, RENAES, edad) se
          cambian desde la ficha.
        </p>
      )}
      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && !data ? (
        <LoadingState />
      ) : data ? (
        <MinsaSheet
          view={data}
          onOpen={onOpen}
          binary={binary && !editing}
          editing={editing}
          drafts={drafts}
          onDraft={setDraft}
        />
      ) : null}
      {data && (
        <Pagination total={data.total} limit={data.limit} offset={data.offset} onChange={(next) => guard(() => setOffset(next))} />
      )}
    </div>
  );
}

export function Records() {
  const { can, profile } = useSession();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<PregnancyFilters>({ limit: LIMIT, offset: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<"minsa" | "simple" | "transfer" | null>(null);
  const [mode, setMode] = useState<"list" | "minsa">("list");
  const [sections, setSections] = useState<string[] | null>(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.q === (search.trim() || undefined) ? f : { ...f, q: search.trim() || undefined, offset: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, error, loading, reload } = useBackendQuery(JSON.stringify(filters), () => loadRecords(filters));
  const locations = useBackendQuery("pregnancy-locations", loadLocations).data;
  const today = todayISO();
  const in30 = plusDays(today, 30);

  /** Atajos de un clic (se combinan con el resto de filtros; otro clic los quita). */
  const quick: { label: string; on: boolean; patch: PregnancyFilters; off: PregnancyFilters }[] = [
    { label: "Alto riesgo", on: filters.risk_level === "high", patch: { risk_level: "high" }, off: { risk_level: undefined } },
    { label: "Inasistentes", on: Boolean(filters.missed), patch: { missed: true }, off: { missed: undefined } },
    { label: "Citas hoy", on: filters.appointment === "today", patch: { appointment: "today" }, off: { appointment: undefined } },
    { label: "Citas esta semana", on: filters.appointment === "week", patch: { appointment: "week" }, off: { appointment: undefined } },
    {
      label: "Partos en 30 días",
      on: filters.due_from === today && filters.due_to === in30,
      patch: { due_from: today, due_to: in30 },
      off: { due_from: undefined, due_to: undefined },
    },
    { label: "3er trimestre", on: filters.trimester === "3", patch: { trimester: "3" }, off: { trimester: undefined } },
    { label: "Adolescentes", on: filters.age_group === "teen", patch: { age_group: "teen" }, off: { age_group: undefined } },
    { label: "Sin APN", on: filters.controls === "none", patch: { controls: "none" }, off: { controls: undefined } },
    { label: "Con anemia", on: filters.clinical === "anemia", patch: { clinical: "anemia" }, off: { clinical: undefined } },
  ];
  const update = (patch: PregnancyFilters) => setFilters((f) => ({ ...f, ...patch, offset: 0 }));
  const scope = profile.health_facility_id;
  const facilities = (data?.facilities ?? []).filter(
    (f) => (!scope || f.id === scope) && (!filters.micro_network_id || f.micro_network_id === filters.micro_network_id),
  );
  const networks = data?.networks ?? [];
  const page = data?.page;

  const { limit: _limit, offset: _offset, ...active } = filters;
  void _limit;
  void _offset;
  const exportFields = Object.fromEntries(
    Object.entries(active).map(([k, v]) => [k, v === undefined || v === "" ? undefined : String(v)]),
  ) as Record<string, string | undefined>;
  const activeCount = Object.values(exportFields).filter(Boolean).length;
  const extraCount = [
    "micro_network_id",
    "age_group",
    "insurance",
    "controls",
    "missed",
    "due_from",
    "due_to",
    "created_from",
    "created_to",
    "trimester",
    "appointment",
    "province",
    "district",
    "source",
    "clinical",
  ].filter(
    (k) => exportFields[k],
  ).length;

  const districtOptions = [
    ...new Set(
      (locations?.districts ?? []).filter((d) => !filters.province || !d.province || d.province === filters.province).map((d) => d.district),
    ),
  ].sort();

  /** Texto de cada filtro activo, para mostrarlo como etiqueta con su X. */
  function chipLabel(key: string, value: string): string | null {
    switch (key) {
      case "q":
        return `«${value}»`;
      case "health_facility_id":
        return data?.facilities.find((f) => f.id === value)?.name ?? "Sede";
      case "micro_network_id":
        return networks.find((n) => n.id === value)?.name ?? "Microred";
      case "status":
        return STATUS_LABELS[value as PregnancyStatus] ?? value;
      case "risk_level":
        return `Riesgo ${RISK_LABELS[value as keyof typeof RISK_LABELS]?.toLowerCase() ?? value}`;
      case "mark":
        return value === "any" ? "Pintadas" : value === "none" ? "Sin color" : "Un color";
      case "age_group":
        return AGE_LABELS[value as keyof typeof AGE_LABELS] ?? value;
      case "controls":
        return CONTROL_LABELS[value as keyof typeof CONTROL_LABELS] ?? value;
      case "trimester":
        return TRIMESTER_LABELS[value as keyof typeof TRIMESTER_LABELS] ?? value;
      case "appointment":
        return APPOINTMENT_LABELS[value as keyof typeof APPOINTMENT_LABELS] ?? value;
      case "source":
        return SOURCE_LABELS[value as keyof typeof SOURCE_LABELS] ?? value;
      case "clinical":
        return CLINICAL_LABELS[value as keyof typeof CLINICAL_LABELS] ?? value;
      case "missed":
        return "Inasistentes";
      case "insurance":
        return `Seguro ${value}`;
      case "province":
        return `Provincia ${value}`;
      case "district":
        return `Distrito ${value}`;
      case "due_from":
        return `FPP desde ${formatDate(value)}`;
      case "due_to":
        return `FPP hasta ${formatDate(value)}`;
      case "created_from":
        return `Registrada desde ${formatDate(value)}`;
      case "created_to":
        return `Registrada hasta ${formatDate(value)}`;
      default:
        return null;
    }
  }

  function removeFilter(key: string) {
    if (key === "q") setSearch("");
    update({ [key]: undefined } as PregnancyFilters);
  }

  function clearFilters() {
    setSearch("");
    setFilters({ limit: LIMIT, offset: 0 });
  }

  return (
    <>
      <PageHeading
        eyebrow="Gestión de información"
        title="Registros de gestantes"
        subtitle={
          can("pregnancy.put")
            ? "Consulta y administra los registros de seguimiento materno."
            : "Consulta información autorizada del seguimiento materno."
        }
        action={
          can("pregnancy.post") && (
            <>
              {can("pregnancy.put") && (
                <Button size="lg" variant="outline" onClick={() => setCreating("transfer")} title="Ya fue registrada en otro establecimiento">
                  <ArrowRightLeft /> Traer de otro EE.SS.
                </Button>
              )}
              <Button size="lg" variant="outline" onClick={() => setCreating("simple")} title="Solo los datos principales">
                <Plus /> Registro simple
              </Button>
              <Button size="lg" onClick={() => setCreating("minsa")} title="Con todas las columnas de la planilla MINSA">
                <FileSpreadsheet /> Registro formato MINSA
              </Button>
            </>
          )
        }
      />
      <RecordStats stats={data?.stats ?? null} />
      <Panel>
        <PanelHeading
          title="Todos los registros"
          description={page ? `${page.total} registros · actualizado ${formatDateTime(new Date().toISOString())}` : "Cargando..."}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border bg-card p-0.5" role="radiogroup" aria-label="Vista">
                {(
                  [
                    ["list", "Lista", List],
                    ["minsa", "Formato MINSA", Table2],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={mode === value}
                    onClick={() => setMode(value)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                      mode === value ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="size-4" /> {label}
                  </button>
                ))}
              </div>
              {can("pregnancy.export") && (
                <>
                  <form method="post" action="/files/export">
                    {Object.entries(exportFields).map(([name, value]) =>
                      value ? <input key={name} type="hidden" name={name} value={value} /> : null,
                    )}
                    <Button variant="outline" type="submit" title="CSV simple (una fila por gestante)">
                      <Download /> CSV
                    </Button>
                  </form>
                  {mode === "list" && (
                    <form method="post" action="/files/export-minsa">
                      {Object.entries(exportFields).map(([name, value]) =>
                        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
                      )}
                      <Button variant="outline" type="submit" title="Excel con el formato completo de seguimiento del MINSA">
                        <FileSpreadsheet /> Excel MINSA
                      </Button>
                    </form>
                  )}
                </>
              )}
            </div>
          }
        />
        <div className="mb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              type="search"
              aria-label="Buscar gestante por DNI o nombre"
              placeholder="Buscar gestante por DNI o nombre (en cualquier orden, con o sin tildes)…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setSearch("")}
              className="h-11 pr-24 pl-11 text-base [&::-webkit-search-cancel-button]:hidden"
            />
            <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
              {search ? (
                <Button variant="ghost" size="icon-sm" aria-label="Limpiar búsqueda" onClick={() => setSearch("")}>
                  <X />
                </Button>
              ) : (
                <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline">/</kbd>
              )}
            </div>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {filters.q
              ? loading
                ? "Buscando…"
                : `${page?.total ?? 0} ${page?.total === 1 ? "resultado" : "resultados"} para «${filters.q}» · también busca por código, historia clínica o celular`
              : `Busca en la lista y en el formato MINSA. Ej.: 70234567 · quispe maría · EMB-2026 · atajo «/»`}
          </p>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Filtros rápidos">
          {quick.map((chip) => (
            <button
              key={chip.label}
              type="button"
              aria-pressed={chip.on}
              onClick={() => update(chip.on ? chip.off : chip.patch)}
              className={cn(
                "h-7 rounded-full border px-3 text-xs font-medium transition-colors",
                chip.on ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(5,auto)] lg:justify-start">
          <NativeSelect
            className="w-full lg:w-48"
            aria-label="Filtrar por sede"
            value={filters.health_facility_id ?? ""}
            onChange={(e) => update({ health_facility_id: e.target.value || undefined })}
          >
            <NativeSelectOption value="">Todas las sedes</NativeSelectOption>
            {facilities.map((f) => (
              <NativeSelectOption key={f.id} value={f.id}>
                {f.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            className="w-full lg:w-44"
            aria-label="Filtrar por estado"
            value={filters.status ?? ""}
            onChange={(e) => update({ status: (e.target.value || undefined) as PregnancyStatus | undefined })}
          >
            <NativeSelectOption value="">Todos los estados</NativeSelectOption>
            {(Object.keys(STATUS_LABELS) as PregnancyStatus[]).map((s) => (
              <NativeSelectOption key={s} value={s}>
                {STATUS_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            className="w-full lg:w-40"
            aria-label="Filtrar por riesgo"
            value={filters.risk_level ?? ""}
            onChange={(e) => update({ risk_level: (e.target.value || undefined) as PregnancyFilters["risk_level"] })}
          >
            <NativeSelectOption value="">Todo riesgo</NativeSelectOption>
            {(Object.keys(RISK_LABELS) as (keyof typeof RISK_LABELS)[]).map((r) => (
              <NativeSelectOption key={r} value={r}>
                Riesgo {RISK_LABELS[r].toLowerCase()}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            className="w-full lg:w-40"
            aria-label="Filtrar por marca de color"
            value={filters.mark === "any" || filters.mark === "none" || !filters.mark ? (filters.mark ?? "") : "color"}
            onChange={(e) => update({ mark: e.target.value || undefined })}
          >
            <NativeSelectOption value="">Toda marca</NativeSelectOption>
            <NativeSelectOption value="any">Pintadas (1)</NativeSelectOption>
            <NativeSelectOption value="none">Sin color (0)</NativeSelectOption>
            {filters.mark && filters.mark !== "any" && filters.mark !== "none" && (
              <NativeSelectOption value="color" disabled>
                Un color
              </NativeSelectOption>
            )}
          </NativeSelect>
          <Button variant={moreFilters || extraCount ? "secondary" : "outline"} onClick={() => setMoreFilters((v) => !v)}>
            <SlidersHorizontal /> Más filtros{extraCount ? ` (${extraCount})` : ""}
          </Button>
        </div>
        {moreFilters && (
          <div className="mb-4 grid gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
            {networks.length > 1 && (
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Microred
                <NativeSelect
                  className="w-full"
                  value={filters.micro_network_id ?? ""}
                  onChange={(e) => update({ micro_network_id: e.target.value || undefined, health_facility_id: undefined })}
                >
                  <NativeSelectOption value="">Todas</NativeSelectOption>
                  {networks.map((n) => (
                    <NativeSelectOption key={n.id} value={n.id}>
                      {n.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
            )}
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Edad
              <NativeSelect
                className="w-full"
                value={filters.age_group ?? ""}
                onChange={(e) => update({ age_group: (e.target.value || undefined) as PregnancyFilters["age_group"] })}
              >
                <NativeSelectOption value="">Todas</NativeSelectOption>
                <NativeSelectOption value="teen">Adolescente (&lt; 18)</NativeSelectOption>
                <NativeSelectOption value="adult">18 a 35 años</NativeSelectOption>
                <NativeSelectOption value="older">Mayor de 35</NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Atenciones prenatales
              <NativeSelect
                className="w-full"
                value={filters.controls ?? ""}
                onChange={(e) => update({ controls: (e.target.value || undefined) as PregnancyFilters["controls"] })}
              >
                <NativeSelectOption value="">Cualquier cantidad</NativeSelectOption>
                <NativeSelectOption value="none">Sin APN</NativeSelectOption>
                <NativeSelectOption value="lt6">1 a 5 APN</NativeSelectOption>
                <NativeSelectOption value="gte6">6 o más APN</NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Seguro
              <NativeSelect className="w-full" value={filters.insurance ?? ""} onChange={(e) => update({ insurance: e.target.value || undefined })}>
                <NativeSelectOption value="">Todos</NativeSelectOption>
                {INSURANCES.map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {value}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              FPP desde
              <Input type="date" value={filters.due_from ?? ""} onChange={(e) => update({ due_from: e.target.value || undefined })} />
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              FPP hasta
              <Input type="date" value={filters.due_to ?? ""} onChange={(e) => update({ due_to: e.target.value || undefined })} />
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Registrada desde
              <Input type="date" value={filters.created_from ?? ""} onChange={(e) => update({ created_from: e.target.value || undefined })} />
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Registrada hasta
              <Input type="date" value={filters.created_to ?? ""} onChange={(e) => update({ created_to: e.target.value || undefined })} />
            </label>
            <FilterSelect label="Trimestre (embarazo en curso)" value={filters.trimester} options={TRIMESTER_LABELS} all="Todos" onChange={(trimester) => update({ trimester })} />
            <FilterSelect label="Próxima cita" value={filters.appointment} options={APPOINTMENT_LABELS} all="Cualquiera" onChange={(appointment) => update({ appointment })} />
            <FilterSelect
              label="Provincia"
              value={filters.province}
              options={locations?.provinces ?? []}
              all="Todas"
              onChange={(province) => update({ province, district: undefined })}
            />
            <FilterSelect label="Distrito" value={filters.district} options={districtOptions} all="Todos" onChange={(district) => update({ district })} />
            <FilterSelect label="Pendientes de la ficha MINSA" value={filters.clinical} options={CLINICAL_LABELS} all="Sin filtro" onChange={(clinical) => update({ clinical })} />
            <FilterSelect label="Origen del registro" value={filters.source} options={SOURCE_LABELS} all="Todos" onChange={(source) => update({ source })} />
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={Boolean(filters.missed)}
                onChange={(e) => update({ missed: e.target.checked || undefined })}
              />
              Solo inasistentes (cita vencida sin control posterior)
            </label>
          </div>
        )}
        {activeCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Filtrando por:</span>
            {Object.entries(exportFields).map(([key, value]) => {
              const label = value ? chipLabel(key, value) : null;
              return label ? (
                <span key={key} className="inline-flex h-6 items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 font-medium text-accent-foreground">
                  {label}
                  <button
                    type="button"
                    aria-label={`Quitar filtro ${label}`}
                    className="grid size-4 place-items-center rounded-full hover:bg-foreground/10"
                    onClick={() => removeFilter(key)}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ) : null;
            })}
            <button className="ml-1 inline-flex items-center gap-1 font-medium text-primary hover:underline" onClick={clearFilters}>
              Limpiar todo
            </button>
          </div>
        )}
        {mode === "minsa" ? (
          <MinsaPanel
            filters={active}
            sections={sections}
            onSections={setSections}
            onMark={(mark) => update({ mark })}
            onOpen={setSelected}
            canExport={can("pregnancy.export")}
            canEdit={can("pregnancy.put")}
            onSaved={reload}
            exportFields={exportFields}
          />
        ) : null}
        {mode === "list" && error && <ErrorState error={error} onRetry={reload} />}
        {mode === "minsa" ? null : loading && !page ? (
          <LoadingState />
        ) : page && page.items.length === 0 ? (
          <EmptyState
            text={
              filters.q
                ? `No se encontró ninguna gestante con «${filters.q}». Prueba solo con el DNI o con un apellido.`
                : "No hay registros que coincidan con los filtros."
            }
          />
        ) : page ? (
          <>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Código</TableHead>
                    <TableHead>Gestante</TableHead>
                    <TableHead>Sede</TableHead>
                    <TableHead>Edad gest.</TableHead>
                    <TableHead>Riesgo</TableHead>
                    <TableHead>Último registro</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead title="Color de la fila en el Excel MINSA: 1 = pintada, 0 = sin color">Marca</TableHead>
                    <TableHead className="w-8" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {page.items.map((record) => (
                    <TableRow
                      key={record.id}
                      className="group cursor-pointer"
                      tabIndex={0}
                      onClick={() => setSelected(record.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSelected(record.id)}
                    >
                      <TableCell className="font-mono text-xs font-medium text-primary">{record.code}</TableCell>
                      <TableCell>
                        <strong className="block font-medium">{record.full_name}</strong>
                        <small className="text-xs text-muted-foreground">
                          {record.age} años{record.dni ? ` · DNI ${record.dni}` : ""}
                        </small>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{record.health_facility_name}</TableCell>
                      <TableCell className="tabular-nums">{gestationalAge(record.gestational_age)}</TableCell>
                      <TableCell>
                        <RiskBadge level={record.risk_level} />
                      </TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {formatDate(record.last_control_date ?? record.created_at)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={record.status} />
                      </TableCell>
                      <TableCell>
                        <ColorMark color={record.row_color} />
                      </TableCell>
                      <TableCell>
                        <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination
              total={page.total}
              limit={page.limit}
              offset={page.offset}
              onChange={(offset) => setFilters((f) => ({ ...f, offset }))}
            />
          </>
        ) : null}
      </Panel>
      {creating === "minsa" && (
        <MinsaRecordForm
          facilities={facilities}
          onClose={() => setCreating(null)}
          onSaved={(id) => {
            setCreating(null);
            reload();
            setSelected(id);
          }}
        />
      )}
      {creating === "simple" && (
        <RecordForm
          facilities={facilities}
          onClose={() => setCreating(null)}
          onSaved={(saved) => {
            setCreating(null);
            reload();
            setSelected(saved.id);
          }}
        />
      )}
      {creating === "transfer" && (
        <TransferForm
          facilities={facilities}
          onClose={() => setCreating(null)}
          onSaved={(saved) => {
            setCreating(null);
            reload();
            setSelected(saved.id);
          }}
        />
      )}
      {selected && (
        <RecordDetail pregnancyId={selected} facilities={facilities} onClose={() => setSelected(null)} onChanged={reload} />
      )}
    </>
  );
}
