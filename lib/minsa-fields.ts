/**
 * Campos del formulario de la ficha MINSA. Cada celda del Excel sigue siendo un texto (así se exporta e importa
 * igual), pero en el formulario se arma con partes: opción + fecha + resultado + detalle. Las partes se guardan
 * unidas con " / " (p. ej. "NO REACTIVO / 12/03/2026") y al editar se vuelven a separar; si una celda importada no
 * se puede separar sin perder texto, se muestra tal cual (modo texto).
 */

export type Part =
  | { kind: "date"; label: string }
  | { kind: "choice"; label: string; options: string[] }
  | { kind: "number"; label: string; decimal?: boolean; unit?: string; min?: number; max?: number }
  | { kind: "text"; label: string; long?: boolean; placeholder?: string; accept?: RegExp }
  | { kind: "facility"; label: string }
  | { kind: "blood"; label: string }
  | { kind: "dni"; label: string }
  | { kind: "phone"; label: string };

export type Spec = { parts: Part[]; wide?: boolean };

export type RepeatGroup = { id: string; title: string; entries: { title: string; keys: string[] }[] };

export const REACTIVE = ["REACTIVO", "NO REACTIVO"];
export const NORMAL = ["NORMAL", "ANORMAL"];
export const YES_NO = ["SI", "NO"];
export const VIOLENCE = ["NEGATIVO", "POSITIVO"];
export const ABORTION = ["COMPLETO", "INCOMPLETO"];
export const DELIVERY = ["EUTOCICO", "CESAREA"];
export const CONTRACEPTIVES = [
  "DIU",
  "IMPLANTE",
  "INYECTABLE MENSUAL",
  "INYECTABLE TRIMESTRAL",
  "PILDORA",
  "CONDON",
  "BARRERA",
  "AQV",
  "MELA",
  "NINGUNO",
];
export const BLOOD_GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
/** Tipos de seguro (el back normaliza variantes como "SIS" o "ES SALUD"). */
export const INSURANCES = ["S.I.S", "ESSALUD", "SANIDAD F.A.P", "SANIDAD PNP", "NO REGISTRADO"];
/** Otras formas de escribir cada opción en el Excel (las de 1 o 2 letras solo si son todo el contenido). */
export const CHOICE_ALIASES: Record<string, string[]> = {
  "NO REACTIVO": ["NR", "N.R.", "NO REAC"],
  REACTIVO: ["R", "REAC"],
  NORMAL: ["N"],
  ANORMAL: ["A"],
  NEGATIVO: ["N", "NEG", "NEGATIVA"],
  POSITIVO: ["P", "POS", "POSITIVA"],
  SI: ["S"],
  NO: ["N"],
  COMPLETO: ["C"],
  INCOMPLETO: ["I"],
  EUTOCICO: ["EUT", "VAGINAL"],
  CESAREA: ["CST", "CES"],
  IMPLANTE: ["IMPLANON", "JADELLE"],
  "INYECTABLE TRIMESTRAL": ["AMPOLLA TRIMESTRAL", "AMPOLLA TR", "TRIMESTRAL", "DEPO"],
  "INYECTABLE MENSUAL": ["AMPOLLA MENSUAL", "MENSUAL"],
  PILDORA: ["AOC", "ACO"],
  CONDON: ["PRESERVATIVO"],
};

export const CHOICE_LABELS: Record<string, string> = { SI: "Sí", EUTOCICO: "Eutócico", CESAREA: "Cesárea", PILDORA: "Píldora", CONDON: "Condón" };

const date = (label = "Fecha"): Part => ({ kind: "date", label });
const choice = (options: string[], label = "Resultado"): Part => ({ kind: "choice", label, options });
const detail = (label = "Detalle (opcional)"): Part => ({ kind: "text", label });
const hb: Part = { kind: "number", label: "Hemoglobina", decimal: true, unit: "g/dL", min: 0, max: 25 };
const tablets: Part = { kind: "number", label: "N° tabletas", min: 0, max: 999 };
const weeks: Part = { kind: "number", label: "Edad gest.", decimal: true, unit: "sem", min: 0, max: 45 };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `c:${from + i}`);

/** Partes de cada columna del formato original (las claves c:N son estables). Las demás son texto libre. */
export const SPECS: Record<string, Spec> = {
  ...Object.fromEntries(range(0, 4).map((k) => [k, { parts: [tablets] }])),
  "c:5": { parts: [date()] },
  "c:6": { parts: [choice(REACTIVE), date()] },
  "c:7": { parts: [choice(REACTIVE), date()] },
  "c:8": { parts: [choice(REACTIVE), date()] },
  "c:9": { parts: [choice(NORMAL), date()] },
  "c:10": { parts: [{ kind: "blood", label: "Grupo y factor" }, date()] },
  ...Object.fromEntries(range(11, 14).map((k) => [k, { parts: [hb, date()] }])),
  "c:15": { parts: [date()] },
  "c:16": { parts: [choice(REACTIVE), date()] },
  "c:17": { parts: [choice(REACTIVE), date()] },
  "c:18": { parts: [choice(REACTIVE), date()] },
  "c:19": { parts: [{ kind: "number", label: "Hb / Hto ajustado", decimal: true, min: 0, max: 80 }, date()] },
  "c:20": { parts: [choice(NORMAL), date()] },
  ...Object.fromEntries([21, 23, 25, 27, 29, 31].map((n) => [`c:${n}`, { parts: [date(), hb] }])),
  ...Object.fromEntries([22, 24, 26, 28, 30, 32].map((n) => [`c:${n}`, { parts: [tablets, date()] }])),
  "c:33": { parts: [choice(NORMAL), date(), detail()], wide: true },
  "c:34": { parts: [choice(YES_NO, "Tratamiento"), date(), detail()], wide: true },
  "c:35": { parts: [date(), detail()], wide: true },
  "c:36": { parts: [weeks] },
  "c:37": { parts: [date()] },
  "c:eco2_weeks": { parts: [weeks] },
  "c:eco2_date": { parts: [date()] },
  "c:38": { parts: [weeks] },
  "c:39": { parts: [date()] },
  "c:40": { parts: [{ kind: "text", label: "Hallazgos", long: true }], wide: true },
  "c:41": { parts: [choice(NORMAL), date(), detail()], wide: true },
  "c:42": { parts: [choice(NORMAL), date(), detail()], wide: true },
  "c:43": { parts: [choice(VIOLENCE, "Violencia"), date(), detail()], wide: true },
  "c:44": { parts: [choice(YES_NO, "Tratamiento"), date(), detail()], wide: true },
  "c:45": { parts: [choice(VIOLENCE, "Violencia"), date(), detail()], wide: true },
  "c:46": { parts: [choice(YES_NO, "Toma de PAP"), date(), detail()], wide: true },
  "c:47": { parts: [choice(NORMAL), date(), detail()], wide: true },
  ...Object.fromEntries(range(48, 54).map((k) => [k, { parts: [date()] }])),
  ...Object.fromEntries(range(55, 57).map((k) => [k, { parts: [date(), detail()], wide: true }])),
  ...Object.fromEntries([58, 60, 62, 64, 66, 68].map((n) => [`c:${n}`, { parts: [date()] }])),
  ...Object.fromEntries([59, 61, 63, 65, 67, 69].map((n) => [`c:${n}`, { parts: [{ kind: "text", label: "Factor de riesgo / signos de alarma" }] }])),
  "c:70": { parts: [date()] },
  "c:71": { parts: [choice(ABORTION, "Aborto"), { kind: "text", label: "Procedimiento" }], wide: true },
  "c:72": { parts: [choice(DELIVERY, "Tipo de parto")] },
  "c:73": { parts: [{ kind: "facility", label: "EE.SS." }] },
  "c:76": { parts: [date(), choice(CONTRACEPTIVES, "Método (MAC)")] },
  "c:77": {
    parts: [
      choice(YES_NO, "Entrega SOFE"),
      { kind: "number", label: "N° tabletas", min: 0, max: 999 },
      { kind: "text", label: "TA", placeholder: "110/70", accept: /^\d{2,3}\s*\/\s*\d{2,3}$/ },
    ],
    wide: true,
  },
  "c:78": { parts: [date(), choice(CONTRACEPTIVES, "Método (MAC)")] },
  "c:79": { parts: [choice(CONTRACEPTIVES, "Método"), date()] },
  "c:80": { parts: [choice(CONTRACEPTIVES, "Método"), date()] },
  "c:81": { parts: [date()] },
  "c:82": { parts: [detail("Signos de alarma")] },
  "c:83": { parts: [date()] },
  "c:84": { parts: [detail("Signos de alarma")] },
  "c:father_dni": { parts: [{ kind: "dni", label: "DNI" }] },
  "c:86": { parts: [{ kind: "phone", label: "Celular" }] },
  "c:88": { parts: [date()] },
  "c:90": { parts: [{ kind: "facility", label: "EE.SS. de destino" }] },
  "c:91": { parts: [date()] },
  "c:94": { parts: [{ kind: "text", label: "Observaciones", long: true }], wide: true },
};

const ORD = ["1er", "2do", "3er", "4to", "5to", "6to"];

/** Bloques que se agregan y quitan de a uno (solo se muestran los que tienen datos o se abrieron). */
export const REPEATS: RepeatGroup[] = [
  { id: "calcio", title: "Entregas de calcio", entries: range(0, 4).map((k, i) => ({ title: `${i + 1}ª entrega`, keys: [k] })) },
  {
    id: "hb",
    title: "Dosaje de hemoglobina",
    entries: ["1ra HB", "2da HB", "3ra HB", "4ta HB"].map((title, i) => ({ title, keys: [`c:${11 + i}`] })),
  },
  {
    id: "anemia",
    title: "Controles de hemoglobina",
    entries: ORD.map((o, i) => ({ title: `${o} control`, keys: [`c:${21 + i * 2}`, `c:${22 + i * 2}`] })),
  },
  {
    id: "itu",
    title: "Tratamiento de ITU",
    entries: [
      { title: "Examen de orina", keys: ["c:33"] },
      { title: "Tratamiento", keys: ["c:34"] },
      { title: "Visita domiciliaria", keys: ["c:35"] },
    ],
  },
  {
    id: "eco",
    title: "Ecografías",
    entries: [
      { title: "I trimestre", keys: ["c:36", "c:37"] },
      { title: "II trimestre", keys: ["c:eco2_weeks", "c:eco2_date"] },
      { title: "III trimestre", keys: ["c:38", "c:39"] },
    ],
  },
  { id: "odonto", title: "Controles odontológicos", entries: ORD.slice(0, 2).map((o, i) => ({ title: `${o} control`, keys: [`c:${41 + i}`] })) },
  {
    id: "vif",
    title: "Tamizaje VIF",
    entries: [
      { title: "1er tamizaje", keys: ["c:43"] },
      { title: "Tratamiento", keys: ["c:44"] },
      { title: "2do tamizaje", keys: ["c:45"] },
    ],
  },
  { id: "dt", title: "Vacuna DT", entries: ["1ra dosis", "2da dosis"].map((title, i) => ({ title, keys: [`c:${48 + i}`] })) },
  { id: "hepb", title: "Vacuna Hepatitis B", entries: ["1ra dosis", "2da dosis", "3ra dosis"].map((title, i) => ({ title, keys: [`c:${51 + i}`] })) },
  { id: "pp", title: "Plan de parto", entries: ["1° plan de parto", "2° plan de parto", "3° plan de parto"].map((title, i) => ({ title, keys: [`c:${55 + i}`] })) },
  {
    id: "seguimiento",
    title: "Seguimiento a la gestante",
    entries: ORD.map((o, i) => ({ title: `${o} seguimiento`, keys: [`c:${58 + i * 2}`, `c:${59 + i * 2}`] })),
  },
  {
    id: "visita",
    title: "Visitas domiciliarias en el puerperio",
    entries: ORD.slice(0, 2).map((o, i) => ({ title: `${o} visita`, keys: [`c:${81 + i * 2}`, `c:${82 + i * 2}`] })),
  },
];

/** Secciones que se muestran cerradas y marcadas como opcionales. */
export const OPTIONAL_SECTIONS = ["terminacion", "padre", "referencia", "migracion"];

export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
}

export function choiceLabel(option: string): string {
  return CHOICE_LABELS[option] ?? option.charAt(0) + option.slice(1).toLowerCase();
}

const DMY = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/;
const YMD = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/;
const NUMBER = /(?<![\p{L}\d/.,])\d+(?:[.,]\d+)?(?![\d/])/u;
const BLOOD = /(?<![\p{L}])(AB|A|B|O)\s*(?:RH\s*)?["“”']?\s*(\+|-|POS(?:ITIVO)?|NEG(?:ATIVO)?)\s*["“”']?(?![\p{L}])/iu;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function validISO(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "12/03/26", "12-03-2026" o "2026-03-12" → "2026-03-12" ("" si no es fecha). */
export function toISO(text: string): string {
  const ymd = text.match(YMD);
  if (ymd) return validISO(+ymd[1], +ymd[2], +ymd[3]);
  const dmy = text.match(DMY);
  if (!dmy) return "";
  let year = +dmy[3];
  if (dmy[3].length === 2) year += year < 70 ? 2000 : 1900;
  return validISO(year, +dmy[2], +dmy[1]);
}

/** "2026-03-12" → "12/03/2026". */
export function fromISO(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function addDays(iso: string, days: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return dt.toISOString().slice(0, 10);
}

export function addMonths(iso: string, months: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const target = new Date(Date.UTC(+m[1], +m[2] - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return validISO(target.getUTCFullYear(), target.getUTCMonth() + 1, Math.min(+m[3], last));
}

export function daysBetween(fromIso: string, toIso: string): number | null {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86400000);
}

/** Edad en años cumplidos a una fecha. */
export function ageAt(birthIso: string, onIso: string): number | null {
  const b = birthIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const o = onIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!b || !o) return null;
  let age = +o[1] - +b[1];
  if (+o[2] < +b[2] || (+o[2] === +b[2] && +o[3] < +b[3])) age -= 1;
  return age;
}

/** Semanas de gestación (1 decimal) entre la FUM y una fecha. */
export function weeksFrom(lmpIso: string, onIso: string): string {
  const days = daysBetween(lmpIso, onIso);
  if (days === null || days < 0 || days > 45 * 7) return "";
  return String(Math.round((days / 7) * 10) / 10);
}

function looseRegex(option: string): RegExp {
  const map: Record<string, string> = { A: "[AÁ]", E: "[EÉ]", I: "[IÍ]", O: "[OÓ]", U: "[UÚ]", N: "[NÑ]" };
  const body = [...option]
    .map((ch) => (ch === " " ? "\\s+" : (map[ch] ?? ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))))
    .join("");
  return new RegExp(`(?<![\\p{L}])${body}(?![\\p{L}])`, "iu");
}

function normalizeBlood(group: string, sign: string): string {
  const s = sign.startsWith("+") || /^pos/i.test(sign) ? "+" : "-";
  return `${group.toUpperCase()}${s}`;
}

const TEXTUAL = new Set(["text", "facility", "dni", "phone"]);
const TRIM = /^[\s/\-–·:,;|]+|[\s/\-–·:,;|]+$/g;

/** Separa el texto de una celda en las partes del spec; null si sobraría texto que no cabe en ninguna parte. */
export function parseCell(cell: string, spec: Spec): string[] | null {
  const parts = spec.parts;
  const out = parts.map(() => "");
  const value = cell.trim();
  if (!value) return out;
  if (parts.length === 1 && TEXTUAL.has(parts[0].kind)) return [value];
  let rest = ` ${value} `;
  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (!m) return null;
    rest = rest.slice(0, m.index) + " " + rest.slice((m.index ?? 0) + m[0].length);
    return m;
  };
  let badDate = false;
  parts.forEach((part, i) => {
    if (part.kind !== "date") return;
    const m = take(YMD) ?? take(DMY);
    if (m) {
      out[i] = toISO(m[0]);
      if (!out[i]) badDate = true;
    }
  });
  if (badDate) return null;
  parts.forEach((part, i) => {
    if (part.kind === "blood") {
      const m = take(BLOOD);
      if (m) out[i] = normalizeBlood(m[1], m[2]);
    } else if (part.kind === "choice") {
      const candidates = part.options
        .flatMap((option) => [
          { option, text: option, alias: false },
          ...(CHOICE_ALIASES[option] ?? []).map((text) => ({ option, text, alias: true })),
        ])
        .sort((a, b) => b.text.length - a.text.length);
      for (const { option, text, alias } of candidates) {
        if (alias && (text.length <= 2 || text.includes("."))) {
          if (fold(rest.replace(TRIM, "").trim()) !== text) continue;
          rest = " ";
        } else if (!take(looseRegex(text))) continue;
        out[i] = option;
        break;
      }
    }
  });
  let outOfRange = false;
  parts.forEach((part, i) => {
    if (part.kind !== "number") return;
    const m = take(NUMBER);
    if (!m) return;
    out[i] = m[0].replace(",", ".");
    const n = Number(out[i]);
    if ((part.max !== undefined && n > part.max) || (part.min !== undefined && n < part.min)) outOfRange = true;
  });
  if (outOfRange) return null;
  let leftover = rest.replace(TRIM, "").replace(/\s+/g, " ").trim();
  if (parts.some((p, i) => p.kind === "number" && p.unit === "sem" && out[i]) && /^(S|SS|SG|SM|SEM|SEMANAS)\.?$/i.test(leftover)) leftover = "";
  if (leftover) {
    const textual = parts.findIndex((p) => TEXTUAL.has(p.kind));
    if (textual < 0) return null;
    const part = parts[textual];
    if (part.kind === "text" && part.accept && !part.accept.test(leftover)) return null;
    out[textual] = leftover;
  }
  return out;
}

/** Une las partes en el texto de la celda (fechas como DD/MM/AAAA). */
export function serializeCell(values: string[], spec: Spec): string {
  return spec.parts
    .map((part, i) => {
      const v = (values[i] ?? "").trim();
      return part.kind === "date" ? fromISO(v) : v;
    })
    .filter(Boolean)
    .join(" / ");
}
