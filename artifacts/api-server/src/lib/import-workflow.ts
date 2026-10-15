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
  // "booking" is deliberately absent here because it is already a value alias.
  // "travel date" is absent because a departure date is not the month a booking
  // was won in, and using it would shift every cut-off by weeks.
  date: ["date", "booking date", "date booked", "booked date", "transaction date", "sale date", "order date"],
};

type NormalizedRecord = {
  consultant: string;
  company: string;
  valueRaw: string;
  dateRaw: string;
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
  for (const required of ["consultant", "company", "value", "date"]) {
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
      rows.push({ consultant: "", company: "", valueRaw: "", dateRaw: "", record });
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
      dateRaw: pick(record, HEADER_ALIASES.date),
      record,
    });
  }

  return { rows, missingHeaders, extraColumns, rawErrors, tooManyRows };
}

// A bookings schedule has one line per service item, so the same consultant and
// agency repeats many times. Aggregation collapses those lines into a single
// roster row holding the summed booking value, which is what the leaderboard
// consumes. Because every upload now covers the whole race from the opening
// date, that sum is already the running total and no month is reconciled
// against the previous board. Invalid values and unreadable dates are preserved
// so review flags them instead of silently dropping money or months.
export type AggregatedRecord = NormalizedRecord & {
  lineCount: number;
  earliestDate: string | null;
  latestDate: string | null;
  invalidDates: string[];
};

export function aggregateRows(rows: NormalizedRecord[]): AggregatedRecord[] {
  const groups = new Map<
    string,
    { consultant: string; company: string; parts: string[]; dates: string[] }
  >();
  for (const row of rows) {
    const consultant = row.consultant.trim();
    const company = row.company.trim();
    const key = `${consultant.toLowerCase()}\u0000${company.toLowerCase()}`;
    const existing = groups.get(key);
    if (existing) {
      existing.parts.push(row.valueRaw);
      existing.dates.push(row.dateRaw);
    } else {
      groups.set(key, { consultant, company, parts: [row.valueRaw], dates: [row.dateRaw] });
    }
  }

  const result: AggregatedRecord[] = [];
  for (const group of groups.values()) {
    let sum = 0;
    let invalidRaw: string | null = null;
    for (const raw of group.parts) {
      const parsed = parseValue(raw);
      if (parsed.issue) invalidRaw ??= raw;
      else sum += parsed.value ?? 0;
    }
    let earliestDate: string | null = null;
    let latestDate: string | null = null;
    const invalidDates: string[] = [];
    for (const raw of group.dates) {
      const parsed = parseBookingDate(raw);
      if (parsed.issue) {
        invalidDates.push(raw);
        continue;
      }
      if (earliestDate === null || parsed.date < earliestDate) earliestDate = parsed.date;
      if (latestDate === null || parsed.date > latestDate) latestDate = parsed.date;
    }
    result.push({
      consultant: group.consultant,
      company: group.company,
      valueRaw: invalidRaw === null ? String(sum) : invalidRaw,
      dateRaw: latestDate ?? "",
      record: {},
      lineCount: group.parts.length,
      earliestDate,
      latestDate,
      invalidDates,
    });
  }
  return result;
}

// A zero booking total means a consultant recorded no sales for the period, so
// there is nothing for them to race with. Rather than publish them sitting on
// the start line (which the distance floor would render as a false "1km" gap),
// their row is removed from the roster entirely and the count is surfaced in
// the report, so the omission is deliberate and visible to the administrator.
// Only a clean zero is stripped: a row whose value could not be read stays in
// place as an error rather than being silently discarded.
export function partitionZeroRows(rows: AggregatedRecord[]): { kept: AggregatedRecord[]; removed: number } {
  const kept: AggregatedRecord[] = [];
  let removed = 0;
  for (const row of rows) {
    const parsed = parseValue(row.valueRaw);
    if (parsed.issue === null && parsed.value === 0) {
      removed += 1;
      continue;
    }
    kept.push(row);
  }
  return { kept, removed };
}

// Travel Black runs the competition, so its own business and people are not
// eligible trade partners; any line naming Travel Black is dropped from the
// roster. A short list of people is excluded by name for the same reason, and
// the label is what the review note shows. Matching is case-insensitive and
// looks for the phrase anywhere in the field, so variants such as
// "Travel Black Consultants" or "Junaid Baba (DBN)" are caught. The alternate
// spelling of the first surname is kept so either form is removed.
const EXCLUDED_COMPANY_PHRASES = ["travel black"];
const EXCLUDED_CONSULTANTS: Array<{ label: string; phrases: string[] }> = [
  { label: "Neil Markovitz", phrases: ["neil markovitz", "neil markovits"] },
  { label: "Junaid Baba", phrases: ["junaid baba"] },
  { label: "Charles Mugariwa", phrases: ["charles mugariwa"] },
];

function normalizeForMatch(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export type ExclusionReason = { code: "travel_black" } | { code: "excluded_consultant"; label: string };

export function exclusionReason(consultant: string, company: string): ExclusionReason | null {
  const person = normalizeForMatch(consultant);
  const agency = normalizeForMatch(company);
  const named = EXCLUDED_CONSULTANTS.find((entry) => entry.phrases.some((phrase) => person.includes(phrase)));
  if (named) return { code: "excluded_consultant", label: named.label };
  if (EXCLUDED_COMPANY_PHRASES.some((phrase) => person.includes(phrase) || agency.includes(phrase))) {
    return { code: "travel_black" };
  }
  return null;
}

export function partitionExcludedRows(rows: AggregatedRecord[]): {
  kept: AggregatedRecord[];
  removed: { travelBlack: number; consultants: Record<string, number> };
} {
  const kept: AggregatedRecord[] = [];
  const removed: { travelBlack: number; consultants: Record<string, number> } = { travelBlack: 0, consultants: {} };
  for (const row of rows) {
    const reason = exclusionReason(row.consultant, row.company);
    if (reason === null) {
      kept.push(row);
    } else if (reason.code === "travel_black") {
      removed.travelBlack += 1;
    } else {
      removed.consultants[reason.label] = (removed.consultants[reason.label] ?? 0) + 1;
    }
  }
  return { kept, removed };
}

export type Coverage = {
  startDate: string | null;
  cutoffDate: string | null;
  months: string[];
};

// Coverage is read off the file itself rather than typed in, so the cut-off is
// always the last booking the administrator actually supplied.
export function computeCoverage(
  rows: Array<{ earliestDate: string | null; latestDate: string | null }>,
): Coverage {
  let startDate: string | null = null;
  let cutoffDate: string | null = null;
  const months = new Set<string>();
  for (const row of rows) {
    if (row.earliestDate !== null && (startDate === null || row.earliestDate < startDate)) {
      startDate = row.earliestDate;
    }
    if (row.latestDate !== null && (cutoffDate === null || row.latestDate > cutoffDate)) {
      cutoffDate = row.latestDate;
    }
    for (const date of [row.earliestDate, row.latestDate]) {
      if (date !== null) months.add(monthKeyOf(date));
    }
  }
  return {
    startDate,
    cutoffDate,
    months: [...months].sort(),
  };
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

// Booking dates drive the cut-off, so a mis-read date would silently move the
// whole race boundary. Rather than guess, every accepted format is unambiguous
// on its own: ISO and named months are self-describing, and bare numbers are
// read day-first to match UK convention. Anything else is rejected for review.
const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

type DateParts = { year: number; month: number; day: number };

function readDateParts(text: string): DateParts | null {
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };

  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (match) return { year: Number(match[3]), month: Number(match[2]), day: Number(match[1]) };

  match = /^(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})$/.exec(text);
  if (match) {
    const month = MONTH_NAMES[match[2].toLowerCase()] ?? 0;
    if (month > 0) return { year: Number(match[3]), month, day: Number(match[1]) };
    return null;
  }

  match = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/.exec(text);
  if (match) {
    const month = MONTH_NAMES[match[1].toLowerCase()] ?? 0;
    if (month > 0) return { year: Number(match[3]), month, day: Number(match[2]) };
    return null;
  }

  return null;
}

function isRealDate({ year, month, day }: DateParts): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export type ParsedDate = { date: string; issue: RowIssue | null };

// Returns an ISO (YYYY-MM-DD) date, which sorts correctly as a plain string.
export function parseBookingDate(raw: string): ParsedDate {
  const text = raw.trim().replace(/\s+/g, " ");
  if (text === "") {
    return {
      date: "",
      issue: { code: "MISSING_DATE", message: "Every booking line needs a date.", level: "error" },
    };
  }
  const parts = readDateParts(text);
  if (!parts) {
    return {
      date: "",
      issue: {
        code: "INVALID_DATE",
        message: `"${raw}" is not a readable date. Use DD/MM/YYYY, YYYY-MM-DD, or 5 Sep 2026.`,
        level: "error",
      },
    };
  }
  if (!isRealDate(parts)) {
    return {
      date: "",
      issue: { code: "INVALID_DATE", message: `"${raw}" is not a real calendar date.`, level: "error" },
    };
  }
  return { date: `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`, issue: null };
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

// Every month touched by a roster row, so review can show "Jan to Sep 2026"
// even when the underlying lines are far apart.
export function monthsBetween(start: string | null, end: string | null): string[] {
  if (start === null || end === null) return [];
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  const months: string[] = [];
  let year = startYear;
  let month = startMonth;
  // Guard against an absurd span so a stray far-future date cannot spin here.
  for (let guard = 0; guard < 240; guard += 1) {
    months.push(`${year}-${pad2(month)}`);
    if (year === endYear && month === endMonth) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export function monthLabelOf(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function dayLabelOf(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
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
  // Omitted when an administrator edits a row by hand, because the stored
  // booking date is left untouched by that edit.
  dateRaw?: string;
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
  if (purpose.issue) {
    issues.push(purpose.issue);
  } else if (purpose.value === 0) {
    issues.push({
      code: "ZERO_VALUE",
      message: "A zero booking value is excluded from the race and will not be published.",
      level: "warning",
    });
  }

  const exclusion = exclusionReason(consultant, company);
  if (exclusion !== null) {
    issues.push({
      code: "EXCLUDED_ROW",
      message:
        exclusion.code === "travel_black"
          ? "Rows relating to Travel Black are excluded from the competition, so this row will not be published."
          : `${exclusion.label} is excluded from the competition, so this row will not be published.`,
      level: "warning",
    });
  }

  if (input.dateRaw !== undefined) {
    const when = parseBookingDate(input.dateRaw);
    if (when.issue) issues.push(when.issue);
  }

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
  rows: AggregatedRecord[];
  missingHeaders: string[];
  extraColumns: string[];
  rawErrors: string[];
  reportingPeriod: string;
  tooManyRows: boolean;
  // Rows with a zero booking total are removed from `rows` before validation,
  // so their count is threaded through separately to warn the administrator.
  excludedZeroRows: number;
  // Ineligible identities (Travel Black and the named consultants) are removed
  // the same way; their counts drive the review note.
  excludedTravelBlackRows: number;
  excludedConsultantRows: Record<string, number>;
  identities: IdentityMaps;
};

export type RowReport = {
  rowNumber: number;
  consultant: string;
  company: string;
  value: number | null;
  lineCount: number;
  earliestDate: string | null;
  latestDate: string | null;
  months: string[];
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
      message: "Describe the reporting period as a range, e.g. January 1 to September 15 2026.",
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
  if (input.excludedZeroRows > 0) {
    reportIssues.push({
      code: "ZERO_VALUE_ROWS",
      message: `Excluded ${input.excludedZeroRows} row${input.excludedZeroRows === 1 ? "" : "s"} with a zero booking value: a consultant with no bookings does not race.`,
      level: "warning",
    });
  }
  const exclusionNotes: string[] = [];
  if (input.excludedTravelBlackRows > 0) {
    exclusionNotes.push(
      `${input.excludedTravelBlackRows} row${input.excludedTravelBlackRows === 1 ? "" : "s"} related to Travel Black`,
    );
  }
  for (const [label, count] of Object.entries(input.excludedConsultantRows)) {
    if (count > 0) exclusionNotes.push(`${count} row${count === 1 ? "" : "s"} for ${label}`);
  }
  if (exclusionNotes.length > 0) {
    reportIssues.push({
      code: "EXCLUDED_ROWS",
      message: `Removed ${exclusionNotes.join(" and ")} from this upload: they are not eligible for the competition.`,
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
      // When a line already failed to parse, the summary below names the
      // offending values, so the generic date error would only duplicate it.
      dateRaw: row.invalidDates.length > 0 ? undefined : row.dateRaw,
      pairCount: pairCounts.get(pairKey(consultant, company)) ?? 0,
      nameCount: nameCounts.get(nameKey(consultant)) ?? 0,
      agencies: input.identities.agencies,
      consultants: input.identities.consultants,
    });
    identities.set(rownumber, { consultantId: analyzed.consultantId, agencyId: analyzed.agencyId });

    // A single unreadable date makes the whole running total untrustworthy,
    // because that booking cannot be attributed to a month.
    if (row.invalidDates.length > 0) {
      analyzed.issues.push({
        code: "INVALID_DATE",
        message: `${row.invalidDates.length} booking line${row.invalidDates.length === 1 ? " has" : "s have"} an unreadable date (${row.invalidDates
          .slice(0, 3)
          .map((value) => `"${value}"`)
          .join(", ")}${row.invalidDates.length > 3 ? ", ..." : ""}). The total for this consultant cannot be trusted until they are fixed or the row is rejected.`,
        level: "error",
      });
    }

    const hasErrors = analyzed.issues.some((issue) => issue.level === "error");
    const preview = previewExtras.get(pairKey(consultant, company));
    rows.push({
      rowNumber: rownumber,
      consultant,
      company,
      value: parseValue(row.valueRaw).value,
      lineCount: row.lineCount,
      earliestDate: row.earliestDate,
      latestDate: row.latestDate,
      months: monthsBetween(row.earliestDate, row.latestDate),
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