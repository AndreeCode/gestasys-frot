"use client";

import { Check, ChevronLeft, ChevronRight, Plus, Type, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";

import { readableText } from "@/components/common/color-mark";
import { ErrorState, LoadingState } from "@/components/common/feedback";
import { Field } from "@/components/common/form";
import { Modal } from "@/components/common/modal";
import { useNotify } from "@/components/common/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useBackendAction, useBackendQuery } from "@/hooks/use-backend";
import { loadMinsaTemplate } from "@/lib/actions/minsa-template";
import { createMinsaPregnancy, loadMinsaRow, updateMinsaCells } from "@/lib/actions/pregnancies";
import type { ApiResult, HealthFacility, MinsaRow, TemplateColumn } from "@/lib/api/types";
import { todayISO } from "@/lib/format";
import {
  BLOOD_GROUPS,
  INSURANCES,
  OPTIONAL_SECTIONS,
  REPEATS,
  SPECS,
  addDays,
  addMonths,
  ageAt,
  choiceLabel,
  fold,
  fromISO,
  parseCell,
  serializeCell,
  toISO,
  weeksFrom,
  type Part,
  type RepeatGroup,
  type Spec,
} from "@/lib/minsa-fields";
import { PROVINCES, districtsOf, matchProvince } from "@/lib/ubigeo";
import { cn } from "@/lib/utils";

const ORDINALS = ["1era", "2da", "3era", "4ta", "5ta", "6ta", "7ma", "8va", "9na", "10ma", "11vo", "12vo", "13vo"];
const APN_COUNT = 13;
const FIXED_DATES = new Set(["f:birth_date", "f:lmp", "f:edd"]);
const GESTATION_DAYS = 280;
const NAME_KEYS = ["f:last_names", "f:first_names"];
const PREGNANCY_KEYS = ["f:formula", "f:lmp", "f:edd"];
const REPEAT_OF = new Map<string, RepeatGroup>(REPEATS.flatMap((g) => g.entries.flatMap((e) => e.keys.map((k) => [k, g] as const))));
const DATALIST = "minsa-ees";
const DISTRICT_LIST = "minsa-distritos";
/** Campos a los que Enter salta (en orden): los botones de opción solo cuentan por su grupo. */
const FOCUSABLE =
  'input:not([disabled]):not([readonly]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button[role="radio"][tabindex="0"]';

type Values = Record<string, string[]>;

/** Título legible de una columna: sin "(dd/mm/aa)", "/ FECHA" ni las opciones, que ya muestran los campos. */
function columnTitle(c: TemplateColumn, structured: boolean): string {
  const base = c.label && c.group ? c.label : c.group || c.label || "Detalle";
  if (!structured) return base;
  const cleaned = base
    .replace(/\((?:[^()]*?(?:fecha|dd\/mm|reactivo|normal|negativ|resultado|eutocico|si o no|edad gest)[^()]*)\)/gi, "")
    .replace(/\/\s*fecha.*$/i, "")
    .replace(/\bsi o no\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s/]+$/, "")
    .trim();
  return cleaned || base;
}

function emptyParts(key: string): string[] {
  return (SPECS[key]?.parts ?? [null]).map(() => "");
}

function PartInput({
  part,
  value,
  onChange,
  required,
}: {
  part: Part;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  switch (part.kind) {
    case "date":
      return <Input type="date" value={value} required={required} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return (
        <div className="relative">
          <Input
            type="number"
            inputMode={part.decimal ? "decimal" : "numeric"}
            step={part.decimal ? "0.1" : "1"}
            min={part.min}
            max={part.max}
            value={value}
            className={part.unit ? "pr-12" : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
          {part.unit && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">{part.unit}</span>}
        </div>
      );
    case "choice":
      if (part.options.length > 4) {
        return (
          <NativeSelect className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
            <NativeSelectOption value="">—</NativeSelectOption>
            {part.options.map((o) => (
              <NativeSelectOption key={o} value={o}>
                {choiceLabel(o)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        );
      }
      return (
        <div
          className="flex flex-wrap gap-1"
          role="radiogroup"
          aria-label={part.label}
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
            if (e.key === "Delete" || e.key === "Backspace") {
              e.preventDefault();
              onChange("");
              return;
            }
            if (!step) return;
            e.preventDefault();
            const n = part.options.length;
            const current = part.options.indexOf(value);
            const next = current < 0 ? (step > 0 ? 0 : n - 1) : (current + step + n) % n;
            onChange(part.options[next]);
            e.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
          }}
        >
          {part.options.map((o, i) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={value === o}
              tabIndex={(value ? value === o : i === 0) ? 0 : -1}
              title="Flechas ↑ ↓ para cambiar, Supr para borrar"
              onClick={() => onChange(value === o ? "" : o)}
              className={cn(
                "h-9 rounded-lg border px-3 text-sm transition-colors",
                value === o ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
              )}
            >
              {choiceLabel(o)}
            </button>
          ))}
        </div>
      );
    case "blood":
      return (
        <NativeSelect className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
          <NativeSelectOption value="">—</NativeSelectOption>
          {BLOOD_GROUPS.map((g) => (
            <NativeSelectOption key={g} value={g}>
              {g}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      );
    case "facility":
      return <Input list={DATALIST} value={value} maxLength={200} placeholder="Escribe o elige el EE.SS." onChange={(e) => onChange(e.target.value)} />;
    case "dni":
      return (
        <Input
          inputMode="numeric"
          pattern="[0-9]{8}"
          maxLength={8}
          placeholder="8 dígitos"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        />
      );
    case "phone":
      return (
        <Input
          type="tel"
          inputMode="tel"
          pattern="[0-9]{6,15}"
          maxLength={15}
          placeholder="9 dígitos"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        />
      );
    case "text":
      return part.long ? (
        <Textarea rows={2} value={value} maxLength={1000} placeholder={part.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input value={value} maxLength={1000} placeholder={part.placeholder} onChange={(e) => onChange(e.target.value)} />
      );
  }
}

function partWidth(part: Part, spec: Spec): string {
  if (part.kind === "text" && spec.parts.length > 1) return "sm:col-span-2";
  if (part.kind === "choice" && part.options.length <= 4 && part.options.some((o) => o.length > 8)) return "sm:col-span-2";
  return "";
}

export function MinsaRecordForm({
  facilities,
  pregnancyId,
  onClose,
  onSaved,
}: {
  facilities: HealthFacility[];
  /** Con id se abre la ficha de esa gestante para editarla; sin id, registro nuevo. */
  pregnancyId?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const template = useBackendQuery("minsa-template", loadMinsaTemplate);
  const row = useBackendQuery(`minsa-row:${pregnancyId ?? "new"}`, () =>
    pregnancyId ? loadMinsaRow(pregnancyId) : Promise.resolve<ApiResult<MinsaRow | null>>({ ok: true, data: null, msg: "" }),
  );
  const error = template.error ?? row.error;
  const ready = template.data && !row.loading && !row.error;
  const created = useRef<string | null>(null);
  const dirty = useRef(false);

  function close() {
    if (dirty.current && !window.confirm("Hay cambios sin guardar en esta sección. ¿Cerrar de todos modos?")) return;
    if (created.current) onSaved(created.current);
    else onClose();
  }

  return (
    <Modal
      title={pregnancyId ? `Ficha MINSA${row.data ? ` · ${row.data.code}` : ""}` : "Nuevo registro · formato MINSA"}
      description={
        pregnancyId
          ? "Completa o corrige la ficha por secciones: cada «Guardar y seguir» guarda lo que cambiaste. Lo que no tenga dato en el Excel aparece vacío."
          : "Llena sección por sección: al pasar a la siguiente se va guardando. Enter salta al siguiente campo. Obligatorio: apellidos, nombres y la fecha de nacimiento o la edad."
      }
      onClose={close}
      size="full"
    >
      {error && (
        <div className="p-6">
          <ErrorState
            error={error}
            onRetry={() => {
              template.reload();
              row.reload();
            }}
          />
        </div>
      )}
      {!ready && !error && (
        <div className="p-6">
          <LoadingState />
        </div>
      )}
      {ready && template.data && (
        <MinsaFormBody
          columns={template.data.columns.filter((c) => c.visible)}
          row={row.data ?? null}
          facilities={facilities}
          onClose={close}
          onSaved={onSaved}
          onCreated={(id) => {
            created.current = id;
          }}
          onDirty={(value) => {
            dirty.current = value;
          }}
        />
      )}
    </Modal>
  );
}

function MinsaFormBody({
  columns,
  row,
  facilities,
  onClose,
  onSaved,
  onCreated,
  onDirty,
}: {
  columns: TemplateColumn[];
  row: MinsaRow | null;
  facilities: HealthFacility[];
  onClose: () => void;
  onSaved: (id: string) => void;
  onCreated: (id: string) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const editing = row !== null;
  const notify = useNotify();
  const { run, pending } = useBackendAction();
  const today = todayISO();

  const fixedKeys = useMemo(() => new Set(columns.filter((c) => c.kind === "fixed").map((c) => c.key ?? "")), [columns]);
  const fixedLabel = (key: string, fallback: string) => columns.find((c) => c.key === key)?.label || fallback;
  const apnParts = useMemo(() => columns.filter((c) => c.kind === "apn"), [columns]);
  const clinical = useMemo(() => columns.filter((c) => (c.kind === "clinical" || c.kind === "custom") && c.key), [columns]);

  const initial = useMemo(() => {
    const cells: Record<string, string> = {};
    if (row) row.keys.forEach((k, i) => (cells[k] = row.row[i] ?? ""));
    const values: Values = {};
    const raw: Record<string, true> = {};
    for (const key of [...fixedKeys]) {
      const cell = cells[key] ?? "";
      values[key] = [FIXED_DATES.has(key) ? toISO(cell) || cell : cell];
    }
    values["f:last_names"] = [row?.last_names ?? ""];
    values["f:first_names"] = [row?.first_names ?? ""];
    for (let n = 1; n <= APN_COUNT; n++) {
      for (const c of apnParts) {
        const part = (c.key ?? "").split(":")[1];
        const key = `apn:${n}:${part}`;
        const cell = cells[key] ?? "";
        values[key] = [part === "date" || part === "next" ? toISO(cell) || cell : cell];
      }
    }
    for (const c of clinical) {
      const key = c.key ?? "";
      const cell = cells[key] ?? "";
      const spec = SPECS[key];
      if (!spec) {
        values[key] = [cell];
        continue;
      }
      const parsed = parseCell(cell, spec);
      if (parsed) values[key] = parsed;
      else {
        values[key] = [cell];
        raw[key] = true;
      }
    }
    const filled = (key: string) => (values[key] ?? []).some((v) => v.trim());
    const open: Record<string, boolean[]> = {};
    for (const g of REPEATS) {
      const flags = g.entries.map((e) => e.keys.some(filled));
      if (!flags.some(Boolean)) flags[0] = true;
      open[g.id] = flags;
    }
    const apnOpen = Array.from({ length: APN_COUNT }, (_, i) => filled(`apn:${i + 1}:date`));
    const facility = facilities.length === 1 ? facilities[0] : undefined;
    if (!row) {
      apnOpen[0] = true;
      values["apn:1:date"] = [today];
      values["apn:1:next"] = [addMonths(today, 1)];
      if (facility) {
        values["apn:1:performed_at"] = [facility.name];
        values["f:province"] = [facility.province ?? ""];
        values["f:district"] = [facility.district ?? ""];
      }
    }
    const manual = new Set(Object.keys(values).filter((k) => row && filled(k)));
    const pending = row ? [] : Object.keys(values).filter(filled);
    return { values, raw, open, apnOpen, manual, pending };
  }, [row, fixedKeys, apnParts, clinical, facilities, today]);

  const [values, setValues] = useState<Values>(initial.values);
  const [raw, setRaw] = useState<Record<string, true>>(initial.raw);
  const [open, setOpen] = useState(initial.open);
  const [apnOpen, setApnOpen] = useState(initial.apnOpen);
  const [manual, setManual] = useState<Set<string>>(initial.manual);
  const [touched, setTouched] = useState<Set<string>>(() => new Set(initial.pending));
  const [savedId, setSavedId] = useState<string | null>(row?.id ?? null);
  const persisted = savedId !== null;
  const [facilityId, setFacilityId] = useState(facilities.length === 1 ? facilities[0].id : "");
  const [active, setActive] = useState("datos");
  const [focusKey, setFocusKey] = useState<{ key: string } | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [visited, setVisited] = useState<Set<string>>(() => new Set(["datos"]));
  const contentRef = useRef<HTMLDivElement>(null);

  const get = (key: string, index = 0) => values[key]?.[index] ?? "";
  const facilityName = facilities.find((f) => f.id === facilityId)?.name ?? "";

  /** Aplica cambios; `typed` = lo escribió la persona (deja de autocompletarse). */
  function apply(changes: Record<string, string[]>, typed: string[] = []) {
    setValues((current) => ({ ...current, ...changes }));
    setTouched((current) => new Set([...current, ...Object.keys(changes)]));
    if (typed.length) setManual((current) => new Set([...current, ...typed]));
  }

  const auto = (key: string) => !manual.has(key);

  function apnWeeks(lmp: string, n: number, date: string): Record<string, string[]> {
    const key = `apn:${n}:weeks`;
    return auto(key) && lmp && date ? { [key]: [weeksFrom(lmp, date)] } : {};
  }

  function setFixed(key: string, value: string) {
    const changes: Record<string, string[]> = { [key]: [value] };
    if (key === "f:dni" && auto("f:clinical_record") && fixedKeys.has("f:clinical_record")) changes["f:clinical_record"] = [value];
    if (key === "f:lmp") {
      const edd = get("f:edd");
      const followsLmp = !edd || auto("f:edd") || edd === addDays(get("f:lmp"), GESTATION_DAYS);
      if (followsLmp && fixedKeys.has("f:edd")) {
        changes["f:edd"] = [value ? addDays(value, GESTATION_DAYS) : ""];
        setManual((current) => new Set([...current].filter((k) => k !== "f:edd")));
      }
      apnOpen.forEach((isOpen, i) => {
        if (isOpen) Object.assign(changes, apnWeeks(value, i + 1, get(`apn:${i + 1}:date`)));
      });
    }
    apply(changes, [key]);
  }

  function setApn(n: number, part: string, value: string) {
    const key = `apn:${n}:${part}`;
    const changes: Record<string, string[]> = { [key]: [value] };
    if (part === "date") {
      const next = `apn:${n}:next`;
      if (auto(next)) changes[next] = [value ? addMonths(value, 1) : ""];
      Object.assign(changes, apnWeeks(get("f:lmp"), n, value));
    }
    apply(changes, [key]);
  }

  function setPart(key: string, index: number, value: string) {
    const next = [...(values[key] ?? emptyParts(key))];
    next[index] = value;
    apply({ [key]: next }, [key]);
  }

  function chooseFacility(id: string) {
    setFacilityId(id);
    const f = facilities.find((x) => x.id === id);
    if (!f) return;
    const changes: Record<string, string[]> = {};
    if (auto("f:province")) changes["f:province"] = [f.province ?? ""];
    if (auto("f:district")) changes["f:district"] = [f.district ?? ""];
    apnOpen.forEach((isOpen, i) => {
      const key = `apn:${i + 1}:performed_at`;
      if (isOpen && auto(key)) changes[key] = [f.name];
    });
    apply(changes);
  }

  function openApn(n: number) {
    setApnOpen((current) => current.map((v, i) => (i === n - 1 ? true : v)));
    const changes: Record<string, string[]> = {
      [`apn:${n}:date`]: [today],
      [`apn:${n}:next`]: [addMonths(today, 1)],
      ...apnWeeks(get("f:lmp"), n, today),
    };
    const place = facilityName || (facilities.length === 1 ? facilities[0].name : "");
    if (place) changes[`apn:${n}:performed_at`] = [place];
    apply(changes);
  }

  function closeApn(n: number) {
    const changes: Record<string, string[]> = {};
    for (const c of apnParts) changes[`apn:${n}:${(c.key ?? "").split(":")[1]}`] = [""];
    apply(changes);
    setManual((current) => new Set([...current].filter((k) => !k.startsWith(`apn:${n}:`))));
    setApnOpen((current) => current.map((v, i) => (i === n - 1 ? false : v)));
  }

  function openEntry(group: RepeatGroup, index: number) {
    setOpen((current) => ({ ...current, [group.id]: current[group.id].map((v, i) => (i === index ? true : v)) }));
  }

  function closeEntry(group: RepeatGroup, index: number) {
    const changes: Record<string, string[]> = {};
    for (const key of group.entries[index].keys) changes[key] = emptyParts(key);
    setRaw((current) => {
      const next = { ...current };
      for (const key of group.entries[index].keys) delete next[key];
      return next;
    });
    apply(changes);
    setOpen((current) => ({ ...current, [group.id]: current[group.id].map((v, i) => (i === index ? false : v)) }));
  }

  function leaveRaw(key: string) {
    if (get(key) && !window.confirm("Se reemplazará el texto que vino del Excel por los campos separados. ¿Continuar?")) return;
    setRaw((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    apply({ [key]: emptyParts(key) }, [key]);
  }

  function cellValue(key: string): string {
    const spec = SPECS[key];
    if (raw[key] || !spec) return get(key).trim();
    return serializeCell(values[key] ?? [], spec);
  }

  /** Celdas a enviar: lo cambiado desde el último guardado (al crear, solo lo que tiene valor). */
  function collect(): Record<string, string> {
    const cells: Record<string, string> = {};
    for (const key of touched) {
      if (key.startsWith("apn:") && !visited.has("apn")) continue;
      if (key === "f:full_name" || key === "f:age" || NAME_KEYS.includes(key)) continue;
      let value: string;
      if (key.startsWith("f:")) {
        if (!fixedKeys.has(key)) continue;
        value = get(key).trim();
        if (FIXED_DATES.has(key)) value = fromISO(value);
      } else if (key.startsWith("apn:")) {
        const part = key.split(":")[2];
        value = get(key).trim();
        if (part === "date" || part === "next") value = fromISO(value);
      } else value = cellValue(key);
      if (persisted || value) cells[key] = value;
    }
    if (!persisted || NAME_KEYS.some((k) => touched.has(k))) for (const key of NAME_KEYS) cells[key] = get(key).trim();
    if (!persisted && !get("f:birth_date") && get("f:age")) cells["f:age"] = get("f:age");
    return cells;
  }

  /** Guarda lo pendiente: la primera vez crea el registro, después actualiza. Devuelve el id o null si falló. */
  async function save(): Promise<string | null> {
    const problem = validate();
    if (problem) {
      goTo(problem.step, problem.key);
      notify(problem.msg, "danger");
      return null;
    }
    const cells = collect();
    const sent = new Set([...touched].filter((k) => !k.startsWith("apn:") || visited.has("apn")));
    let id = savedId;
    if (!id) {
      const result = await run(createMinsaPregnancy(cells, facilityId || undefined), "Gestante registrada: el resto se guarda al avanzar");
      if (!result) return null;
      id = result.data.id;
      setSavedId(id);
      onCreated(id);
    } else if (Object.keys(cells).length) {
      const result = await run(updateMinsaCells(id, cells), "Sección guardada");
      if (!result) return null;
    }
    setTouched((current) => new Set([...current].filter((k) => !sent.has(k))));
    return id;
  }

  const age = get("f:birth_date") ? ageAt(get("f:birth_date"), today) : null;

  const sections = useMemo(() => {
    const out: { name: string; color: string | null; columns: TemplateColumn[] }[] = [];
    for (const c of clinical) {
      const last = out[out.length - 1];
      if (last && last.name === c.section) last.columns.push(c);
      else out.push({ name: c.section, color: c.fills[0], columns: [c] });
    }
    return out;
  }, [clinical]);

  function renderCell(c: TemplateColumn, className?: string): ReactNode {
    const key = c.key ?? "";
    const spec = SPECS[key];
    const title = columnTitle(c, Boolean(spec));
    if (raw[key] || !spec) {
      return (
        <Field key={key} label={title} className={cn(spec?.wide && "sm:col-span-full", className)}>
          <div className="flex gap-1.5">
            <Input value={get(key)} maxLength={1000} onChange={(e) => apply({ [key]: [e.target.value] }, [key])} />
            {raw[key] && (
              <Button variant="outline" size="icon" title="Separar en campos (opción, fecha, resultado...)" onClick={() => leaveRaw(key)}>
                <Type />
              </Button>
            )}
          </div>
          {raw[key] && <span className="text-xs text-muted-foreground">Texto del Excel tal cual.</span>}
        </Field>
      );
    }
    if (spec.parts.length === 1) {
      return (
        <Field key={key} label={title} className={cn(spec.wide && "sm:col-span-full", className)}>
          <div data-key={key} className="contents">
            <PartInput part={spec.parts[0]} value={get(key)} onChange={(v) => setPart(key, 0, v)} />
          </div>
        </Field>
      );
    }
    return (
      <fieldset key={key} className={cn("grid gap-1.5", spec.wide ? "sm:col-span-full" : "sm:col-span-2", className)}>
        <legend className="mb-1.5 text-sm font-medium">{title}</legend>
        <div className={cn("grid gap-2", spec.wide ? "sm:grid-cols-4" : "sm:grid-cols-2")}>
          {spec.parts.map((part, i) => (
            <label key={i} className={cn("grid content-start gap-1", spec.wide && partWidth(part, spec))}>
              <span className="text-xs text-muted-foreground">{part.label}</span>
              <div data-key={i === 0 ? key : undefined} className="contents">
                <PartInput part={part} value={get(key, i)} onChange={(v) => setPart(key, i, v)} />
              </div>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  function renderRepeat(group: RepeatGroup, visible: Set<string>): ReactNode {
    const entries = group.entries.map((e, i) => ({ ...e, index: i, keys: e.keys.filter((k) => visible.has(k)) })).filter((e) => e.keys.length);
    const flags = open[group.id];
    const next = entries.find((e) => !flags[e.index]);
    const byKey = new Map(clinical.map((c) => [c.key ?? "", c]));
    return (
      <div key={group.id} className="space-y-2 sm:col-span-full">
        {entries
          .filter((e) => flags[e.index])
          .map((e) => (
            <div key={e.index} className="rounded-xl border bg-muted/20 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{e.title}</p>
                <Button variant="ghost" size="icon-sm" title={`Quitar ${e.title}`} aria-label={`Quitar ${e.title}`} onClick={() => closeEntry(group, e.index)}>
                  <X />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{e.keys.map((k) => renderCell(byKey.get(k)!))}</div>
            </div>
          ))}
        {next && (
          <Button variant="outline" size="sm" onClick={() => openEntry(group, next.index)}>
            <Plus /> Agregar {next.title.toLowerCase()}
          </Button>
        )}
      </div>
    );
  }

  function renderSection(columns: TemplateColumn[]): ReactNode {
    const visible = new Set(columns.map((c) => c.key ?? ""));
    const blocks: ReactNode[] = [];
    const done = new Set<string>();
    let cluster: { title: string | null; cols: TemplateColumn[] } | null = null;
    const flush = () => {
      if (!cluster) return;
      const { title, cols } = cluster;
      blocks.push(
        title ? (
          <div key={`g-${cols[0].key}`} className="rounded-xl border p-3 sm:col-span-full">
            <p className="mb-2 text-sm font-semibold">{title}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{cols.map((c) => renderCell(c))}</div>
          </div>
        ) : (
          cols.map((c) => renderCell(c))
        ),
      );
      cluster = null;
    };
    for (const c of columns) {
      const group = REPEAT_OF.get(c.key ?? "");
      if (group) {
        flush();
        if (!done.has(group.id)) {
          done.add(group.id);
          blocks.push(renderRepeat(group, visible));
        }
        continue;
      }
      const title = c.group && c.label ? c.group : null;
      if (cluster && cluster.title === title) cluster.cols.push(c);
      else {
        flush();
        cluster = { title, cols: [c] };
      }
    }
    flush();
    return blocks;
  }

  const shown = (key: string) => fixedKeys.has(key);
  const filledKey = (key: string) => (values[key] ?? []).some((v) => v.trim());
  const fixedColor = columns.find((c) => c.kind === "fixed")?.fills[0] ?? null;

  const steps: Step[] = [
    {
      id: "datos",
      title: "Datos de la gestante",
      hint: "Establecimiento, identidad y contacto",
      color: fixedColor,
      count: [...fixedKeys, ...NAME_KEYS].filter((k) => k !== "f:full_name" && !PREGNANCY_KEYS.includes(k) && filledKey(k)).length,
    },
    ...(PREGNANCY_KEYS.some(shown)
      ? [
          {
            id: "embarazo",
            title: "Embarazo actual",
            hint: "Fórmula obstétrica, FUM y FPP (se calcula sola: FUM + 40 semanas)",
            color: fixedColor,
            count: PREGNANCY_KEYS.filter(filledKey).length,
          },
        ]
      : []),
    ...(apnParts.length
      ? [{ id: "apn", title: "Atenciones prenatales", hint: "APN y citas", color: apnParts[0]?.fills[0] ?? null, count: apnOpen.filter(Boolean).length }]
      : []),
    ...sections.map((sec, i) => ({
      id: `s:${i}`,
      title: prettySection(sec.name),
      color: sec.color,
      optional: OPTIONAL_SECTIONS.some((o) => fold(sec.name).includes(fold(o))),
      count: sec.columns.filter((c) => filledKey(c.key ?? "")).length,
      group: "ficha" as const,
    })),
  ];
  const index = Math.max(0, steps.findIndex((st) => st.id === active));
  const step = steps[index];

  function goTo(id: string, key?: string) {
    setFocusKey(key ? { key } : null);
    setActive(id);
    setVisited((current) => (current.has(id) ? current : new Set([...current, id])));
    contentRef.current?.scrollTo({ top: 0 });
  }

  /** Al cambiar de paso: foco en el campo que falta (marcado en rojo), si no en el primero, si no en «Guardar y seguir». */
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    if (focusKey) {
      const holder = content.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey.key)}"]`);
      const field = holder?.matches(FOCUSABLE) ? holder : holder?.querySelector<HTMLElement>(FOCUSABLE);
      if (field) {
        field.setAttribute("aria-invalid", "true");
        const clear = () => field.removeAttribute("aria-invalid");
        field.addEventListener("input", clear, { once: true });
        field.addEventListener("change", clear, { once: true });
        field.focus();
        field.scrollIntoView({ block: "center" });
        return;
      }
    }
    const first = content.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? submitRef.current)?.focus();
  }, [active, focusKey]);

  const dirty = persisted ? touched.size > 0 : manual.size > 0;
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  /** Paso donde está un campo (para volver a él). */
  function stepOf(key: string): string {
    if (PREGNANCY_KEYS.includes(key)) return "embarazo";
    if (key.startsWith("f:") || key === "facility") return "datos";
    if (key.startsWith("apn:")) return "apn";
    const i = sections.findIndex((sec) => sec.columns.some((c) => c.key === key));
    return i >= 0 ? `s:${i}` : "datos";
  }

  /** Revisa toda la ficha (no solo el paso visible) y devuelve lo primero que falta o está mal. */
  function validate(): { step: string; key: string; msg: string } | null {
    const fail = (key: string, msg: string) => ({ step: stepOf(key), key, msg });
    if (!persisted && facilities.length > 1 && !facilityId) return fail("facility", "Elige el establecimiento (EE.SS.)");
    if (!get("f:last_names").trim()) return fail("f:last_names", "Faltan los apellidos de la gestante");
    if (!get("f:first_names").trim()) return fail("f:first_names", "Faltan los nombres de la gestante");
    if (get("f:dni") && get("f:dni").length !== 8) return fail("f:dni", "El DNI de la gestante debe tener 8 dígitos");
    if (!persisted && !get("f:birth_date") && !get("f:age")) return fail("f:birth_date", "Indica la fecha de nacimiento o la edad");
    if (get("f:birth_date") > today) return fail("f:birth_date", "La fecha de nacimiento no puede ser futura");
    if (!persisted && !get("f:birth_date") && (Number(get("f:age")) < 9 || Number(get("f:age")) > 60)) return fail("f:age", "La edad debe estar entre 9 y 60 años");
    if (get("f:phone") && (get("f:phone").length < 6 || get("f:phone").length > 15)) return fail("f:phone", "El celular debe tener entre 6 y 15 dígitos");
    if (get("f:lmp") > today) return fail("f:lmp", "La FUM no puede ser futura");
    for (let i = 0; i < APN_COUNT; i++) {
      if (!apnOpen[i]) continue;
      const date = get(`apn:${i + 1}:date`);
      if (!date) return fail(`apn:${i + 1}:date`, `La ${ORDINALS[i]} APN necesita fecha (o quítala)`);
      if (date > today) return fail(`apn:${i + 1}:date`, `La fecha de la ${ORDINALS[i]} APN no puede ser futura`);
    }
    const fatherDni = get("c:father_dni");
    if (fatherDni && !raw["c:father_dni"] && fatherDni.length !== 8) return fail("c:father_dni", "El DNI del padre debe tener 8 dígitos");
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = await save();
    if (!id) return;
    if (next) goTo(next.id);
    else onSaved(id);
  }

  /** Enter = siguiente campo (como Tab); en el último campo de la sección, guarda y pasa a la siguiente. */
  function onEnter(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    const target = e.target as HTMLElement;
    if (target instanceof HTMLTextAreaElement) return;
    if (target instanceof HTMLButtonElement && target.getAttribute("role") !== "radio") return;
    e.preventDefault();
    const fields = [...(contentRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const i = fields.indexOf(target);
    if (i >= 0 && i < fields.length - 1) fields[i + 1].focus();
    else e.currentTarget.requestSubmit();
  }

  function renderDatos(): ReactNode {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <SubTitle>Establecimiento</SubTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {!persisted && facilities.length > 1 && (
              <Field label="Establecimiento (EE.SS.) *" className="sm:col-span-2">
                <NativeSelect className="w-full" data-key="facility" value={facilityId} onChange={(e) => chooseFacility(e.target.value)}>
                  <NativeSelectOption value="" disabled>
                    Elige el EE.SS.
                  </NativeSelectOption>
                  {facilities.map((f) => (
                    <NativeSelectOption key={f.id} value={f.id}>
                      {f.name}
                      {f.micro_network_name ? ` — ${f.micro_network_name}` : ""}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
            {!editing && (persisted || facilities.length === 1) && (
              <Field label="Establecimiento (EE.SS.)" className="sm:col-span-2">
                <Input value={facilityName || facilities[0]?.name || ""} readOnly disabled />
              </Field>
            )}
            {shown("f:province") && (
              <Field label="Provincia">
                <NativeSelect
                  className="w-full"
                  value={matchProvince(get("f:province")) ?? get("f:province")}
                  onChange={(e) => setFixed("f:province", e.target.value)}
                >
                  <NativeSelectOption value="">—</NativeSelectOption>
                  {PROVINCES.map((o) => (
                    <NativeSelectOption key={o} value={o}>
                      {o}
                    </NativeSelectOption>
                  ))}
                  {get("f:province") && !matchProvince(get("f:province")) && <NativeSelectOption value={get("f:province")}>{get("f:province")}</NativeSelectOption>}
                </NativeSelect>
              </Field>
            )}
            {shown("f:district") && (
              <Field label="Distrito">
                <Input
                  list={DISTRICT_LIST}
                  value={get("f:district")}
                  maxLength={100}
                  placeholder="Elige o escribe"
                  onChange={(e) => setFixed("f:district", e.target.value)}
                />
                <datalist id={DISTRICT_LIST}>
                  {districtsOf(get("f:province")).map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
            )}
            {shown("f:locality") && (
              <Field label={fixedLabel("f:locality", "Localidad / sector")}>
                <Input value={get("f:locality")} maxLength={150} onChange={(e) => setFixed("f:locality", e.target.value)} />
              </Field>
            )}
            {shown("f:address") && (
              <Field label={fixedLabel("f:address", "Dirección")} className="sm:col-span-2">
                <Input value={get("f:address")} maxLength={300} onChange={(e) => setFixed("f:address", e.target.value)} />
              </Field>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <SubTitle>Identidad y contacto</SubTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Apellidos *" className="sm:col-span-2">
              <Input
                maxLength={100}
                data-key="f:last_names"
                placeholder="PATERNO MATERNO"
                value={get("f:last_names")}
                className="uppercase"
                onChange={(e) => apply({ "f:last_names": [e.target.value] }, ["f:last_names"])}
              />
            </Field>
            <Field label="Nombres *" className="sm:col-span-2">
              <Input
                maxLength={100}
                data-key="f:first_names"
                value={get("f:first_names")}
                className="uppercase"
                onChange={(e) => apply({ "f:first_names": [e.target.value] }, ["f:first_names"])}
              />
            </Field>
            {shown("f:dni") && (
              <Field label="DNI de la gestante">
                <Input
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  placeholder="8 dígitos"
                  data-key="f:dni"
                  value={get("f:dni")}
                  onChange={(e) => setFixed("f:dni", e.target.value.replace(/\D/g, ""))}
                />
              </Field>
            )}
            {shown("f:clinical_record") && (
              <Field label={fixedLabel("f:clinical_record", "Historia clínica")} hint={auto("f:clinical_record") ? "(= DNI)" : undefined}>
                <Input value={get("f:clinical_record")} maxLength={30} onChange={(e) => setFixed("f:clinical_record", e.target.value)} />
              </Field>
            )}
            {shown("f:birth_date") && (
              <Field label="Fecha de nacimiento">
                <Input type="date" data-key="f:birth_date" max={today} value={get("f:birth_date")} onChange={(e) => setFixed("f:birth_date", e.target.value)} />
              </Field>
            )}
            {shown("f:age") && (
              <Field label="Edad (años)" hint={get("f:birth_date") ? "(automática)" : persisted ? undefined : "(si no hay fecha)"}>
                <Input
                  type="number"
                  min={9}
                  max={60}
                  data-key="f:age"
                  value={age !== null ? String(age) : get("f:age")}
                  readOnly={Boolean(get("f:birth_date")) || persisted}
                  disabled={Boolean(get("f:birth_date")) || persisted}
                  onChange={(e) => apply({ "f:age": [e.target.value] }, ["f:age"])}
                />
              </Field>
            )}
            {shown("f:phone") && (
              <Field label="N° celular">
                <Input
                  type="tel"
                  inputMode="tel"
                  pattern="[0-9]{6,15}"
                  maxLength={15}
                  placeholder="9 dígitos"
                  data-key="f:phone"
                  value={get("f:phone")}
                  onChange={(e) => setFixed("f:phone", e.target.value.replace(/\D/g, ""))}
                />
              </Field>
            )}
            {shown("f:insurance") && (
              <Field label="Tipo de seguro">
                <NativeSelect className="w-full" value={get("f:insurance")} onChange={(e) => setFixed("f:insurance", e.target.value)}>
                  <NativeSelectOption value="">—</NativeSelectOption>
                  {[...INSURANCES, ...(get("f:insurance") && !INSURANCES.includes(get("f:insurance")) ? [get("f:insurance")] : [])].map((o) => (
                    <NativeSelectOption key={o} value={o}>
                      {o}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderEmbarazo(): ReactNode {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {shown("f:formula") && (
              <Field label={fixedLabel("f:formula", "Fórmula obstétrica")}>
                <Input value={get("f:formula")} maxLength={30} placeholder="G1 P0000" onChange={(e) => setFixed("f:formula", e.target.value)} />
              </Field>
            )}
            {shown("f:lmp") && (
              <Field label="FUM">
                <Input type="date" data-key="f:lmp" max={today} value={get("f:lmp")} onChange={(e) => setFixed("f:lmp", e.target.value)} />
              </Field>
            )}
            {shown("f:edd") && (
              <Field label="FPP" hint={auto("f:edd") ? "(FUM + 40 sem)" : undefined}>
                <Input type="date" value={get("f:edd")} onChange={(e) => setFixed("f:edd", e.target.value)} />
              </Field>
            )}
            {get("f:lmp") && (
              <Field label="Edad gestacional hoy">
                <Input value={weeksFrom(get("f:lmp"), today) ? `${weeksFrom(get("f:lmp"), today)} semanas` : "—"} readOnly disabled />
              </Field>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderApn(): ReactNode {
    const nextApn = apnOpen.indexOf(false);
    return (
      <div className="space-y-3">
        {!apnOpen.some(Boolean) && <p className="text-sm text-muted-foreground">Sin atenciones prenatales registradas.</p>}
        {apnOpen.map((isOpen, i) =>
          isOpen ? (
            <div key={i} className="rounded-xl border bg-muted/20 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{ORDINALS[i]} APN</p>
                <Button variant="ghost" size="icon-sm" title={`Quitar ${ORDINALS[i]} APN`} aria-label={`Quitar ${ORDINALS[i]} APN`} onClick={() => closeApn(i + 1)}>
                  <X />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {apnParts.map((c) => {
                  const part = (c.key ?? "").split(":")[1];
                  const value = get(`apn:${i + 1}:${part}`);
                  const set = (v: string) => setApn(i + 1, part, v);
                  let input: ReactNode;
                  if (part === "date") input = <Input type="date" data-key={`apn:${i + 1}:date`} max={today} value={value} onChange={(e) => set(e.target.value)} />;
                  else if (part === "next") input = <Input type="date" value={value} onChange={(e) => set(e.target.value)} />;
                  else if (part === "weeks")
                    input = <PartInput part={{ kind: "number", label: c.label, decimal: true, unit: "sem", min: 0, max: 45 }} value={value} onChange={set} />;
                  else if (part === "performed_at") input = <PartInput part={{ kind: "facility", label: c.label }} value={value} onChange={set} />;
                  else input = <Input value={value} maxLength={500} onChange={(e) => set(e.target.value)} />;
                  const hint =
                    part === "next" && auto(`apn:${i + 1}:next`) ? "(+1 mes)" : part === "weeks" && auto(`apn:${i + 1}:weeks`) ? "(desde la FUM)" : undefined;
                  return (
                    <Field key={part} label={c.label} hint={hint}>
                      {input}
                    </Field>
                  );
                })}
              </div>
            </div>
          ) : null,
        )}
        {nextApn >= 0 && (
          <Button variant="outline" size="sm" onClick={() => openApn(nextApn + 1)}>
            <Plus /> Agregar {ORDINALS[nextApn]} APN
          </Button>
        )}
      </div>
    );
  }

  function renderStep(): ReactNode {
    if (step.id === "datos") return renderDatos();
    if (step.id === "embarazo") return renderEmbarazo();
    if (step.id === "apn") return renderApn();
    const sec = sections[Number(step.id.slice(2))];
    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{renderSection(sec.columns)}</div>;
  }

  const navItem = (st: Step, i: number) => (
    <li key={st.id} className="shrink-0 md:shrink">
      <button
        type="button"
        onClick={() => goTo(st.id)}
        aria-current={st.id === step.id ? "step" : undefined}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
          st.id === step.id ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <span
          className="grid size-5 shrink-0 place-items-center rounded-md text-[10px] font-semibold tabular-nums"
          style={st.color ? { background: `#${st.color}`, color: readableText(st.color) } : { background: "var(--muted)" }}
        >
          {i + 1}
        </span>
        <span className="min-w-0 flex-1 truncate whitespace-nowrap md:whitespace-normal md:line-clamp-2" title={st.title}>
          {st.title}
        </span>
        {st.count > 0 ? (
          <span className="flex items-center gap-0.5 rounded-full bg-success/15 px-1.5 text-[11px] font-medium text-success tabular-nums">
            <Check className="size-3" />
            {st.count}
          </span>
        ) : st.optional ? (
          <span className="hidden text-[10px] text-muted-foreground md:inline">opcional</span>
        ) : null}
      </button>
    </li>
  );

  const ficha = steps.filter((st) => st.group === "ficha");
  const base = steps.filter((st) => st.group !== "ficha");
  const next = steps[index + 1];
  const prev = steps[index - 1];

  return (
    <form
      onSubmit={submit}
      onKeyDown={onEnter}
      className="flex h-full min-h-0 flex-col md:flex-row"
    >
      <datalist id={DATALIST}>
        {facilities.map((f) => (
          <option key={f.id} value={f.name} />
        ))}
      </datalist>

      <nav aria-label="Secciones de la ficha" className="shrink-0 border-b bg-muted/30 md:w-64 md:overflow-y-auto md:border-r md:border-b-0">
        <div className="flex gap-1 overflow-x-auto p-2 md:block md:space-y-4 md:p-3">
          <ul className="flex gap-1 md:block md:space-y-0.5">{base.map((st) => navItem(st, steps.indexOf(st)))}</ul>
          {ficha.length > 0 && (
            <div className="flex gap-1 md:block">
              <p className="hidden px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase md:block">Ficha MINSA</p>
              <ul className="flex gap-1 md:block md:space-y-0.5">{ficha.map((st) => navItem(st, steps.indexOf(st)))}</ul>
            </div>
          )}
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">
                Paso {index + 1} de {steps.length}
                {step.optional ? " · opcional" : ""}
              </p>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              {step.hint && <p className="text-sm text-muted-foreground">{step.hint}</p>}
            </div>
            <span className="mt-1 h-2 w-16 shrink-0 rounded-full" style={{ background: step.color ? `#${step.color}` : "var(--primary)" }} />
          </div>
          {renderStep()}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t bg-card px-4 py-3 sm:px-6">
          <Button variant="ghost" size="sm" disabled={!prev} onClick={() => prev && goTo(prev.id)}>
            <ChevronLeft /> Anterior
          </Button>
          <span className="hidden text-xs text-muted-foreground lg:inline">
            {persisted ? (touched.size ? "Cambios sin guardar" : "Todo guardado") : "Aún no registrada"}
          </span>
          <span className="flex-1" />
          <Button variant="outline" onClick={onClose}>
            {persisted ? "Cerrar" : "Cancelar"}
          </Button>
          {step.optional && next && (
            <Button variant="ghost" disabled={pending} onClick={() => goTo(next.id)} title="Pasar sin llenar esta sección">
              Omitir
            </Button>
          )}
          {next && persisted && (
            <Button variant="outline" disabled={pending} onClick={async () => {
                const id = await save();
                if (id) onSaved(id);
              }}>
              Guardar y finalizar
            </Button>
          )}
          <Button ref={submitRef} type="submit" disabled={pending} className="max-w-[20rem]">
            {pending ? (
              "Guardando..."
            ) : next ? (
              <>
                <span className="truncate">{persisted ? "Guardar y seguir" : "Registrar y seguir"}</span> <ChevronRight />
              </>
            ) : (
              "Guardar y finalizar"
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}

type Step = { id: string; title: string; hint?: string; color: string | null; count: number; optional?: boolean; group?: "ficha" };

function SubTitle({ children }: { children: ReactNode }) {
  return <h4 className="border-b pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h4>;
}

const ACRONYMS = /\b(itu|vif|ee\. ?ss\.|mac|dt|sofe|apn|hb|ipress)\b/gi;

/** "CONTROL DE HEMOGLOBINA..." → "Control de hemoglobina..." (respeta siglas). */
function prettySection(name: string): string {
  const text = name.trim();
  if (text !== text.toUpperCase()) return text;
  const lower = text.charAt(0) + text.slice(1).toLowerCase();
  return lower.replace(ACRONYMS, (m) => m.toUpperCase());
}
