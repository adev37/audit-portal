const DATE_PATTERNS = [
  /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
  /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/
];

const normalizeDate = (value) => {
  const input = String(value ?? "").trim();
  let match = DATE_PATTERNS[0].exec(input);
  let year; let month; let day;
  if (match) [, year, month, day] = match;
  else {
    match = DATE_PATTERNS[1].exec(input);
    if (!match) return null;
    [, day, month, year] = match;
  }
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const normalizeDecimal = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const cleaned = String(value ?? "").replace(/[^0-9,.-]/g, "").replace(/,(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  return `${BigInt(whole)}${fraction ? `.${fraction.replace(/0+$/, "") || "0"}` : ""}`;
};

const normalizeBoolean = (value) => {
  if (typeof value === "boolean") return value;
  if (/^(yes|true|1|present)$/i.test(String(value ?? "").trim())) return true;
  if (/^(no|false|0|absent)$/i.test(String(value ?? "").trim())) return false;
  return null;
};

const normalizeCurrency = (value) => {
  const input = String(value ?? "").trim().toUpperCase();
  if (/^(₹|RS\.?|INR)/.test(input)) return "INR";
  if (/^(\$|USD)/.test(input)) return "USD";
  if (/^(€|EUR)/.test(input)) return "EUR";
  if (/^(£|GBP)/.test(input)) return "GBP";
  return /^[A-Z]{3}$/.test(input) ? input : null;
};

export const normalizeField = (field = {}) => {
  const original = field.rawValue ?? field.value ?? null;
  let normalized = original;
  if (field.dataType === "date") normalized = normalizeDate(original);
  if (["number", "decimal", "currency", "percentage"].includes(field.dataType)) normalized = normalizeDecimal(original);
  if (field.dataType === "currency" && !/[0-9]/.test(String(original ?? ""))) normalized = normalizeCurrency(original);
  if (field.dataType === "boolean") normalized = normalizeBoolean(original);
  if (["identifier", "string"].includes(field.dataType) && typeof original === "string") normalized = original.normalize("NFKC").replace(/\s+/g, " ").trim();
  const warnings = [...(field.warnings || [])];
  if (original !== null && normalized === null) warnings.push(`Value could not be normalized as ${field.dataType}.`);
  return { ...field, rawValue: original, normalizedValue: normalized, value: normalized ?? original, warnings: [...new Set(warnings)].slice(0, 20) };
};

const mapFieldObject = (object = {}) => Object.fromEntries(Object.entries(object).map(([key, field]) => [key, normalizeField(field)]));
const mapNamed = (rows = []) => rows.map((row) => ({ ...row, field: normalizeField(row.field) }));

export const normalizeExtraction = (input) => ({
  ...input,
  commonFields: mapFieldObject(input.commonFields),
  specializedFields: mapFieldObject(input.specializedFields),
  lineItems: input.lineItems.map((row) => ({
    ...row,
    ...Object.fromEntries(Object.entries(row).filter(([key]) => key !== "evidenceReferences").map(([key, field]) => [key, normalizeField(field)]))
  })),
  customFields: input.customFields.map((row) => ({ ...row, field: normalizeField(row.field) })),
  parties: mapNamed(input.parties), dates: mapNamed(input.dates), amounts: mapNamed(input.amounts), references: mapNamed(input.references)
});
