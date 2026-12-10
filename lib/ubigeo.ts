/** Provincias de Ayacucho (Red de Salud Huamanga) y distritos conocidos para sugerir; se puede escribir otro. */
export const PROVINCES = [
  "Huamanga",
  "Cangallo",
  "Huanca Sancos",
  "Huanta",
  "La Mar",
  "Lucanas",
  "Parinacochas",
  "Páucar del Sara Sara",
  "Sucre",
  "Víctor Fajardo",
  "Vilcas Huamán",
];

export const DISTRICTS: Record<string, string[]> = {
  Huamanga: [
    "Ayacucho",
    "Acocro",
    "Acos Vinchos",
    "Andrés Avelino Cáceres Dorregaray",
    "Carmen Alto",
    "Chiara",
    "Jesús Nazareno",
    "Ocros",
    "Pacaycasa",
    "Quinua",
    "San José de Ticllas",
    "San Juan Bautista",
    "Santiago de Pischa",
    "Socos",
    "Tambillo",
    "Vinchos",
  ],
  Huanta: ["Huanta", "Ayahuanco", "Canayre", "Chaca", "Huamanguilla", "Iguaín", "Llochegua", "Luricocha", "Pucacolpa", "Putis", "Santillana", "Sivia", "Uchuraccay"],
};

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();
}

/** Provincia de la lista que corresponde al texto ("HUAMANGA" → "Huamanga"), o null. */
export function matchProvince(value: string): string | null {
  return PROVINCES.find((p) => fold(p) === fold(value)) ?? null;
}

export function districtsOf(province: string): string[] {
  const match = matchProvince(province);
  return match ? (DISTRICTS[match] ?? []) : Object.values(DISTRICTS).flat();
}
