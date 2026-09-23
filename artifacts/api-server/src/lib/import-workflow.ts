import Papa from "papaparse";
import { eq } from "drizzle-orm";
import {
  agenciesTable,
  consultantsTable,
  db,
  entriesTable,
  snapshotsTable,
  type Entry,
  type Settings,
} from "@workspace/db";
import { computePreview } from "./competition";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 2000;
export const MAX_REPORTING_PERIOD_LENGTH = 120;

const HEADER_ALIASES: Record<string, string[]> = {
  consultant: ["consult", "consultant", "consultant name", "advisor"],
  company: ["agent", "agency", "agency company", "company", "company name", "agency name"],
  value: ["cost", "value", "booking value", "booking", "rev", "revenue"],
};

type NormalizedRecord = {
  consultant: string;
  company: string;
  valueRaw: string;
  record: Record<string, string>;
};

export type ParsedCsv = {
  rows: NormalizedRecord[];
  missingHeaders: string[];
  extraColumns: string[];
  rawErrors: string[];
  tooManyRows: boolean;
};

export type RowIssue = { code: string; message: string; level: "error" | "warning" };

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, " ");
}

export function parseCsv(text: string): ParsedCsv {
  const result = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: false,
    transformHeader: normalizeHeader,
  });

  const rawErrors = result.errors
    .map((error) => `Row ${(error.row ?? 0) + 1}: ${error.message}`)
    .filter(Boolean);

  const headerNames = Object.keys(result.data[0] ?? {});
  const usedHeaders = new Set<string>();
  const missingHeaders: string[] = [];
  for (const required of ["consultant", "company", "value"]) {
    const aliases = HEADER_ALIASES[required];
    const found = headerNames.find((header) => aliases.includes(header));
    if (found) usedHeaders.add(found);
    else missingHeaders.push(required);
  }
  const extraColumns = headerNames.filter((header) => header !== "" && !usedHeaders.has(header));

  const pick = (record: Record<string, string>, aliases: string[]): string =>
    aliases.map((alias) => record[alias] ?? "").find((value) => value.trim().length > 0) ?? "";

  const rows: NormalizedRecord[] = [];
  let tooManyRows = false;
  for (let index = 0; index < result.data.length; index += 1) {
    const record = result.data[index] ?? {};
    const hasAnyValue = Object.values(record).some((value) => (value ?? "").trim().length > 0);
    if (!hasAnyValue) {
      rows.push({ consultant: "", company: "", valueRaw: "", record });
      continue;
    }
    if (rows.filter((row) => row.consultant !== "" || row.company !== "" || row.valueRaw !== "").length >= MAX_ROWS) {
      tooManyRows = true;
      break;
    }
    rows.push({
      consultant: pick(record, HEADER_ALIASES.consultant),
      company: pick(record, HEADER_ALIASES.company),
      valueRaw: pick(record, HEADER_ALIASES.value),
      record,
    });
  }

  return { rows, missingHeaders, extraColumns, rawErrors, tooManyRows };
}

// A bookings schedule has one line per service item, so the same consultant and
// agency repeats many times. Aggregation collapses those lines into a single
// roster row holding the summed booking value, which is what the leaderboard
// consumes. Invalid values are preserved verbatim so the review flags them
// instead of silently dropping the money.
export function aggregateRows(rows: NormalizedRecord[]): NormalizedRecord[] {
  const groups = new Map<string, { consultant: string; company: string; parts: string[] }>();
  for (const row of rows) {
    const consultant = row.consultant.trim();
    const company = row.company.trim();
    const key = `${consultant.toLowerCase()}\u0000${company.toLowerCase()}`;
    const existing = groups.get(key);
    if (existing) existing.parts.push(row.valueRaw);
    else groups.set(key, { consultant, company, parts: [row.valueRaw] });
  }

  const result: NormalizedRecord[] = [];
  for (const group of groups.values()) {
    let sum = 0;
    let invalidRaw: string | null = null;
    for (const raw of group.parts) {
      const parsed = parseValue(raw);
      if (parsed.issue) invalidRaw ??= raw;
      else sum += parsed.value ?? 0;
    }
    result.push({
      consultant: group.consultant,
      company: group.company,
      valueRaw: invalidRaw === null ? String(sum) : invalidRaw,
      record: {},
    });
  }
  return result;
}

export type IdentityMaps = {
  agencies: Map<string, number>;
  consultants: Map<string, number>;
};

export async function loadIdentityMaps(): Promise<IdentityMaps> {
  const agencies = await db.select().from(agenciesTable);
  const consultants = await db.select().from(consultantsTable);
  return {
    agencies: new Map(agencies.map((agency) => [agency.name, agency.id])),
    consultants: new Map(consultants.map((person) => [`${person.agencyId}\u0000${person.name}`, person.id])),
  };
}

export function parseValue(
  raw: string,
): { value: number | null; issue: RowIssue | null } {
  const cleaned = raw.replace(/[^\d.,-]/g, "").replace(/,/g, "");
  if (cleaned.trim() === "") {
    return { value: null, issue: { code: "INVALID_VALUE", message: `"${raw}" is not a number.`, level: "error" } };
  }
  const parsed = Number(cleaned);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
    return { value: null, issue: { code: "INVALID_VALUE", message: `"${raw}" is not a number.`, level: "error" } };
  }
  if (parsed < 0) {
    return { value: parsed, issue: { code: "NEGATIVE_VALUE", message: "Booking values cannot be negative.", level: "error" } };
  }
  return { value: parsed, issue: null };
}

const pairKey = (consultant: string, company: string) => `${consultant.trim()}\u0000${company.trim()}`;
const nameKey = (consultant: string) => consultant.trim().toLowerCase();

export type AnalyzeInput = {
  consultant: string;
  company: string;
  valueRaw: string;
  pairCount: number;
  nameCount: number;
  agencies: Map<string, number>;
  consultants: Map<string, number>;
};

export type AnalyzeResult = { issues: RowIssue[]; consultantId: number | null; agencyId: number | null };

export function analyzeRow(input: AnalyzeInput): AnalyzeResult {
  const issues: RowIssue[] = [];
  const consultant = input.consultant.trim();
  const company = input.company.trim();

  if (consultant === "") {
    issues.push({ code: "MISSING_CONSULTANT", message: "A consultant name is required.", level: "error" });
  }
  if (company === "") {
    issues.push({ code: "MISSING_COMPANY", message: "An agency or company name is required.", level: "error" });
  }
  const purpose = parseValue(input.valueRaw);
  if (purpose.issue) issues.push(purpose.issue);

  if (input.pairCount > 1) {
    issues.push({
      code: "DUPLICATE_ROW",
      message: "This consultant and company appears more than once in the file.",
      level: "error",
    });
  }
  if (input.nameCount > 1) {
    issues.push({
      code: "DUPLICATE_CONSULTANT",
      message: "This consultant name appears more than once in the file.",
      level: "warning",
    });
  }

  let consultantId: number | null = null;
  let agencyId: number | null = null;
  if (consultant !== "" && company !== "") {
    agencyId = input.agencies.get(company) ?? null;
    consultantId = agencyId === null ? null : (input.consultants.get(`${agencyId}\u0000${consultant}`) ?? null);
    if (consultantId === null) {
      issues.push({
        code: "NEW_CONSULTANT",
        message: "This consultant is not on the board yet. They will start a fresh run.",
        level: "warning",
      });
    }
  }

  return { issues, consultantId, agencyId };
}

export function countOccurrences(rows: Array<{ consultant: string; company: string }>) {
  const pairCounts = new Map<string, number>();
  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    const key = pairKey(row.consultant, row.company);
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    const name = nameKey(row.consultant);
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  return { pairCounts, nameCounts };
}

export type ValidateInput = {
  rows: NormalizedRecord[];
  missingHeaders: string[];
  extraColumns: string[];
  rawErrors: string[];
  reportingPeriod: string;
  tooManyRows: boolean;
  identities: IdentityMaps;
};

export type RowReport = {
  rowNumber: number;
  consultant: string;
  company: string;
  value: number | null;
  status: "valid" | "error" | "rejected";
  errors: RowIssue[];
  warnings: RowIssue[];
  isNew: boolean;
  movement: number;
  position: number | null;
};

export type PreviewExtras = Map<string, { isNew: boolean; movement: number; position: number }>;

export function validateReport(
  input: ValidateInput,
  previewExtras: PreviewExtras,
): {
  rows: RowReport[];
  reportIssues: RowIssue[];
  errorCount: number;
  validCount: number;
  identities: Map<number, { consultantId: number | null; agencyId: number | null }>;
} {
  const reportIssues: RowIssue[] = [];

  if (input.missingHeaders.length > 0) {
    reportIssues.push({
      code: "MISSING_HEADERS",
      message: `The file is missing these required columns: ${input.missingHeaders.join(", ")}.`,
      level: "error",
    });
  }
  if (input.rawErrors.length > 0) {
    reportIssues.push({
      code: "PARSE_ERRORS",
      message: input.rawErrors[0],
      level: "error",
    });
  }
  const reportingPeriod = input.reportingPeriod.trim();
  if (reportingPeriod === "") {
    reportIssues.push({ code: "EMPTY_REPORTING_PERIOD", message: "Provide a reporting period label.", level: "error" });
  } else if (reportingPeriod.length > MAX_REPORTING_PERIOD_LENGTH) {
    reportIssues.push({
      code: "INVALID_REPORTING_PERIOD",
      message: "The reporting period label is too long.",
      level: "error",
    });
  } else if (!/^(?:[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2}\s+to\s+[A-Za-z]{3,9}\s+\d{1,2}\s+\d{4})$/.test(reportingPeriod)) {
    reportIssues.push({
      code: "INVALID_REPORTING_PERIOD",
      message: "Describe the reporting period as a range, e.g. January 10 to September 15 2026.",
      level: "warning",
    });
  }

  const dataRows = input.rows.filter((row) => row.consultant !== "" || row.company !== "" || row.valueRaw !== "");
  if (dataRows.length === 0) {
    reportIssues.push({ code: "EMPTY_UPLOAD", message: "The file contains no data rows.", level: "error" });
  }
  const blankRows = input.rows.length - dataRows.length;
  if (blankRows > 0) {
    reportIssues.push({
      code: "BLANK_ROWS",
      message: `Ignored ${blankRows} blank row${blankRows === 1 ? "" : "s"}.`,
      level: "warning",
    });
  }
  if (input.tooManyRows) {
    reportIssues.push({
      code: "EXCESSIVE_UPLOAD",
      message: `The file exceeds the ${MAX_ROWS} row limit.`,
      level: "error",
    });
  }
  if (input.extraColumns.length > 0) {
    reportIssues.push({
      code: "UNEXPECTED_COLUMNS",
      message: `Ignoring the following columns: ${input.extraColumns.join(", ")}.`,
      level: "warning",
    });
  }

  const { pairCounts, nameCounts } = countOccurrences(dataRows);

  const rows: RowReport[] = [];
  const identities = new Map<number, { consultantId: number | null; agencyId: number | null }>();
  for (const [index, row] of dataRows.entries()) {
    const rownumber = index + 2;
    const consultant = row.consultant.trim();
    const company = row.company.trim();
    const analyzed = analyzeRow({
      consultant,
      company,
      valueRaw: row.valueRaw,
      pairCount: pairCounts.get(pairKey(consultant, company)) ?? 0,
      nameCount: nameCounts.get(nameKey(consultant)) ?? 0,
      agencies: input.identities.agencies,
      consultants: input.identities.consultants,
    });
    identities.set(rownumber, { consultantId: analyzed.consultantId, agencyId: analyzed.agencyId });

    const hasErrors = analyzed.issues.some((issue) => issue.level === "error");
    const preview = previewExtras.get(pairKey(consultant, company));
    rows.push({
      rowNumber: rownumber,
      consultant,
      company,
      value: parseValue(row.valueRaw).value,
      status: hasErrors ? "error" : "valid",
      errors: analyzed.issues.filter((issue) => issue.level === "error"),
      warnings: analyzed.issues.filter((issue) => issue.level === "warning"),
      isNew: preview?.isNew ?? false,
      movement: preview?.movement ?? 0,
      position: preview?.position ?? null,
    });
  }

  const errorCount = rows.filter((row) => row.status === "error").length;
  const validCount = rows.filter((row) => row.status === "valid").length;
  return { rows, reportIssues, errorCount, validCount, identities };
}

export async function buildPreviewExtras(
  accepted: Array<{ consultant: string; company: string; value: number }>,
  settings: Settings,
): Promise<{ extras: PreviewExtras; dropped: string[]; preview: Awaited<ReturnType<typeof computePreview>> | null }> {
  if (accepted.length === 0) {
    return { extras: new Map(), dropped: [], preview: null };
  }
  const preview = await computePreview(accepted, settings);
  const extras = new Map<string, { isNew: boolean; movement: number; position: number }>();
  for (const row of preview.entries) {
    extras.set(pairKey(row.consultant, row.company), {
      isNew: row.isNew,
      movement: row.movement,
      position: row.position,
    });
  }
  return { extras, dropped: preview.dropped, preview };
}

export async function getLiveEntries(): Promise<Entry[]> {
  const [snapshot] = await db.select().from(snapshotsTable).where(eq(snapshotsTable.isLive, true));
  if (!snapshot) return [];
  return db.select().from(entriesTable).where(eq(entriesTable.snapshotId, snapshot.id));
}

export function buildReportSummary(
  rows: Array<Pick<RowReport, "status" | "isNew" | "movement">>,
  dropped: string[],
): {
  total: number;
  valid: number;
  error: number;
  rejected: number;
  newCount: number;
  droppedCount: number;
  changedCount: number;
} {
  return {
    total: rows.length,
    valid: rows.filter((row) => row.status === "valid").length,
    error: rows.filter((row) => row.status === "error").length,
    rejected: rows.filter((row) => row.status === "rejected").length,
    newCount: rows.filter((row) => row.isNew).length,
    droppedCount: dropped.length,
    changedCount: rows.filter((row) => !row.isNew && row.movement !== 0).length,
  };
}