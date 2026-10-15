import { desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import multer from "multer";
import {
  DeleteImportParams,
  GetImportReportParams,
  PublishImportBody,
  PublishImportParams,
  UpdateImportRowBody,
  UpdateImportRowParams,
} from "@workspace/api-zod";
import {
  db,
  entriesTable,
  importRowsTable,
  importsTable,
  settingsTable,
  snapshotsTable,
  ensureCompetition,
  linkLiveSnapshot,
  recordAuditAction,
  upsertRosterIdentity,
  type Import,
  type ImportRow,
} from "@workspace/db";
import { competitionWindowMessage, getSettings, isoDateLabel } from "../lib/competition";
import { requireAdmin, requireAdminCsrf } from "../lib/admin-auth";
import {
  MAX_UPLOAD_BYTES,
  aggregateRows,
  analyzeRow,
  buildPreviewExtras,
  buildReportSummary,
  computeCoverage,
  countOccurrences,
  dayLabelOf,
  exclusionReason,
  loadIdentityMaps,
  monthLabelOf,
  monthsBetween,
  parseBookingDate,
  parseCsv,
  parseValue,
  partitionExcludedRows,
  partitionZeroRows,
  validateReport,
  type PreviewExtras,
  type RowIssue,
  type RowReport,
} from "../lib/import-workflow";

// The board shows a five point sparkline and month-on-month movement, so five
// snapshots is the minimum that keeps those honest. Older ones are pruned on
// publish; entries cascade away with the snapshot that held them.
const SNAPSHOT_RETENTION = 5;

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
});

export type ImportRowReportDto = {
  id: number;
  rowNumber: number;
  consultant: string | null;
  company: string | null;
  value: number | null;
  lineCount: number;
  earliestDate: string | null;
  latestDate: string | null;
  months: string[];
  status: RowReport["status"];
  errors: RowIssue[];
  warnings: RowIssue[];
  isNew: boolean;
  movement: number;
  position: number | null;
  correctedFrom: { consultant?: string; company?: string; value?: number } | null;
};

export type CoverageDto = {
  startDate: string | null;
  cutoffDate: string | null;
  startLabel: string | null;
  cutoffLabel: string | null;
  months: string[];
  monthLabels: string[];
  totalLines: number;
  // True when this file stops earlier than the live board, which publishing
  // would apply. The review screen surfaces it so the rewind is deliberate.
  cutoffIsBehindLive: boolean;
};

export type ImportReportDto = {
  importInfo: {
    id: number;
    sourceFilename: string | null;
    reportingPeriod: string | null;
    status: string;
    rowCount: number;
    errorCount: number;
    importedAt: string;
    publishedSnapshotId: number | null;
  };
  coverage: CoverageDto;
  reportIssues: RowIssue[];
  summary: {
    total: number;
    valid: number;
    error: number;
    rejected: number;
    newCount: number;
    droppedCount: number;
    changedCount: number;
    publishable: boolean;
  };
  dropped: string[];
  rows: ImportRowReportDto[];
};

export type ImportSummaryDto = {
  id: number;
  sourceFilename: string | null;
  reportingPeriod: string | null;
  status: string;
  rowCount: number;
  errorCount: number;
  validCount: number;
  rejectedCount: number;
  importedAt: string;
  publishedSnapshotId: number | null;
  publishedLabel: string | null;
  cutoffDate: string | null;
  coverageStart: string | null;
};

const pairKey = (consultant: string, company: string) => `${consultant.trim()}\u0000${company.trim()}`;
const nameKey = (consultant: string) => consultant.trim().toLowerCase();

function issueDto(issues: RowIssue[], level: "error" | "warning"): RowIssue[] {
  return issues.filter((issue) => issue.level === level);
}

function toImportInfo(row: Import): ImportReportDto["importInfo"] {
  return {
    id: row.id,
    sourceFilename: row.sourceFilename,
    reportingPeriod: row.reportingPeriod,
    status: row.status,
    rowCount: row.rowCount,
    errorCount: row.errorCount,
    importedAt: row.importedAt.toISOString(),
    publishedSnapshotId: row.publishedSnapshotId,
  };
}

function toRowReport(row: ImportRow, extras: PreviewExtras): ImportRowReportDto {
  const issues = (row.issues as RowIssue[] | null) ?? [];
  const status = row.rejected ? "rejected" : row.validationStatus === "error" ? "error" : "valid";
  const preview = extras.get(pairKey(row.consultant ?? "", row.company ?? ""));
  const aggregation = readAggregation(row);
  return {
    id: row.id,
    rowNumber: row.sourceRowNumber,
    consultant: row.consultant,
    company: row.company,
    value: row.value != null ? Number(row.value) : null,
    lineCount: aggregation.lineCount,
    earliestDate: aggregation.earliestDate,
    latestDate: aggregation.latestDate,
    months: monthsBetween(aggregation.earliestDate, aggregation.latestDate),
    status,
    errors: issueDto(issues, "error"),
    warnings: issueDto(issues, "warning"),
    isNew: preview?.isNew ?? false,
    movement: preview?.movement ?? 0,
    position: preview?.position ?? null,
    correctedFrom: (row.correctedFrom as ImportRowReportDto["correctedFrom"]) ?? null,
  };
}

type RowAggregation = { lineCount: number; earliestDate: string | null; latestDate: string | null };

// Rows written before the aggregation column existed fall back to the stored
// booking date, which was the whole span in the old one-row-per-person model.
function readAggregation(row: ImportRow): RowAggregation {
  const stored = row.aggregation as RowAggregation | null | undefined;
  if (stored && typeof stored.lineCount === "number") {
    return {
      lineCount: stored.lineCount,
      earliestDate: stored.earliestDate ?? null,
      latestDate: stored.latestDate ?? row.bookingDate,
    };
  }
  return { lineCount: 1, earliestDate: row.bookingDate, latestDate: row.bookingDate };
}

// The cut-off the board is currently published to, used to stop an upload from
// quietly rewinding the race. Snapshots published before cut-offs were recorded
// return null, which disables the guard rather than blocking a first publish.
async function currentLiveCutoff(): Promise<string | null> {
  const [live] = await db
    .select({ cutoffDate: snapshotsTable.cutoffDate })
    .from(snapshotsTable)
    .where(eq(snapshotsTable.isLive, true));
  return live?.cutoffDate ?? null;
}

function toCoverageDto(rows: RowAggregation[], liveCutoff: string | null): CoverageDto {
  const { startDate, cutoffDate, months } = computeCoverage(rows);
  return {
    startDate,
    cutoffDate,
    startLabel: startDate ? dayLabelOf(startDate) : null,
    cutoffLabel: cutoffDate ? dayLabelOf(cutoffDate) : null,
    months,
    monthLabels: months.map((month) => monthLabelOf(`${month}-01`)),
    totalLines: rows.reduce((sum, row) => sum + row.lineCount, 0),
    cutoffIsBehindLive: liveCutoff !== null && cutoffDate !== null && cutoffDate < liveCutoff,
  };
}

async function rebuildReport(importRow: Import): Promise<ImportReportDto> {
  const dbRows = await db
    .select()
    .from(importRowsTable)
    .where(eq(importRowsTable.importId, importRow.id))
    .orderBy(importRowsTable.sourceRowNumber);
  const settings = await getSettings();
  const accepted = dbRows
    .filter(
      (row) =>
        row.value != null &&
        Number(row.value) !== 0 &&
        exclusionReason(row.consultant ?? "", row.company ?? "") === null &&
        row.consultant &&
        row.company &&
        row.validationStatus !== "error" &&
        !row.rejected,
    )
    .map((row) => ({
      consultant: row.consultant as string,
      company: row.company as string,
      value: Number(row.value),
    }));
  const { extras, dropped } = await buildPreviewExtras(accepted, settings);
  const rows = dbRows.map((row) => toRowReport(row, extras));
  const summary = buildReportSummary(rows, dropped);
  return {
    importInfo: toImportInfo(importRow),
    coverage: toCoverageDto(
      dbRows.filter((row) => !row.rejected && row.validationStatus !== "error").map(readAggregation),
      await currentLiveCutoff(),
    ),
    reportIssues: (importRow.issues as RowIssue[] | null) ?? [],
    summary: {
      ...summary,
      publishable:
        importRow.status === "pending_review" && summary.error === 0 && summary.valid > 0,

    },
    dropped,
    rows,
  };
}

router.post("/admin/imports", requireAdminCsrf, upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "A CSV file is required." });
    return;
  }
  const reportingPeriod = typeof req.body?.reportingPeriod === "string" ? req.body.reportingPeriod : "";
  const text = req.file.buffer.toString("utf8").replace(/^\uFEFF/, "");
  const parsed = parseCsv(text);
  const identities = await loadIdentityMaps();
  const settings = await getSettings();

  const dataRows = parsed.rows.filter(
    (row) => row.consultant.trim() !== "" || row.company.trim() !== "" || row.valueRaw.trim() !== "",
  );
  // Ineligible identities (Travel Black and the named consultants) are removed
  // first, then zero-value rows. Both are dropped before anything else touches
  // them, so
  // they never reach review, the preview or the published board. The counts are
  // carried into validation to raise a review note.
  const { kept: eligibleRows, removed: excludedRows } = partitionExcludedRows(aggregateRows(dataRows));
  const { kept: rosterRows, removed: excludedZeroRows } = partitionZeroRows(eligibleRows);
  const acceptedValues = rosterRows
    .map((row) => ({
      consultant: row.consultant.trim(),
      company: row.company.trim(),
      value: parseValue(row.valueRaw).value,
    }))
    .filter((row): row is { consultant: string; company: string; value: number } => row.value !== null)
    .filter((row) => row.consultant !== "" && row.company !== "");
  const { extras, dropped } = await buildPreviewExtras(acceptedValues, settings);

  // The cut-off is read off the file rather than typed in, so the board can
  // never drift from the bookings that were actually supplied.
  const coverage = computeCoverage(rosterRows);
  if (coverage.cutoffDate === null) {
    res.status(400).json({
      error:
        "No readable booking date was found in this file. Every booking line needs a date so the cut-off month can be determined.",
    });
    return;
  }
  const derivedLabel = monthLabelOf(coverage.cutoffDate);
  const effectivePeriod = reportingPeriod.trim() || derivedLabel;

  const report = validateReport(
    {
      rows: rosterRows,
      missingHeaders: parsed.missingHeaders,
      extraColumns: parsed.extraColumns,
      rawErrors: parsed.rawErrors,
      reportingPeriod: effectivePeriod,
      tooManyRows: parsed.tooManyRows,
      excludedZeroRows,
      excludedTravelBlackRows: excludedRows.travelBlack,
      excludedConsultantRows: excludedRows.consultants,
      identities,
    },
    extras,
  );

  const competition = await db.transaction((tx) => ensureCompetition(tx));
  const [importRow] = await db
    .insert(importsTable)
    .values({
      competitionId: competition.id,
      sourceType: "csv",
      sourceFilename: req.file.originalname,
      reportingPeriod: effectivePeriod,
      cutoffDate: coverage.cutoffDate,
      coverageStart: coverage.startDate,
      importedBy: "admin",
      status: "pending_review",
      rowCount: report.rows.length,
      errorCount: report.errorCount,
      issues: report.reportIssues,
    })
    .returning();
  if (!importRow) {
    res.status(500).json({ error: "Could not record the import." });
    return;
  }

  const aggregatedByRow = new Map(rosterRows.map((row) => [pairKey(row.consultant, row.company), row]));

  await db.insert(importRowsTable).values(
    report.rows.map((row) => {
      const identity = report.identities.get(row.rowNumber);
      const aggregated = aggregatedByRow.get(pairKey(row.consultant, row.company));
      return {
        importId: importRow.id,
        consultantId: identity?.consultantId ?? null,
        agencyId: identity?.agencyId ?? null,
        consultant: row.consultant,
        company: row.company,
        value: row.value != null ? String(row.value) : null,
        bookingDate: row.latestDate,
        aggregation: aggregated
          ? {
              lineCount: aggregated.lineCount,
              earliestDate: aggregated.earliestDate,
              latestDate: aggregated.latestDate,
            }
          : null,
        sourceRowNumber: row.rowNumber,
        validationStatus: row.status === "error" ? "error" : "valid",
        validationError: row.errors.length > 0 ? row.errors.map((issue) => issue.message).join(" | ") : null,
        issues: [...row.errors, ...row.warnings],
      };
    }),
  );

  const result = await rebuildReport(importRow);
  res.status(201).json(result);
});

router.get("/admin/imports", requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db.select().from(importsTable).orderBy(desc(importsTable.importedAt));
  const snapshots = await db.select({ id: snapshotsTable.id, label: snapshotsTable.label }).from(snapshotsTable);
  const snapshotLabels = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot.label]));

  const result: ImportSummaryDto[] = [];
  for (const importRow of rows) {
    const importRows = await db
      .select({
        validationStatus: importRowsTable.validationStatus,
        rejected: importRowsTable.rejected,
      })
      .from(importRowsTable)
      .where(eq(importRowsTable.importId, importRow.id));
    result.push({
      id: importRow.id,
      sourceFilename: importRow.sourceFilename,
      reportingPeriod: importRow.reportingPeriod,
      status: importRow.status,
      rowCount: importRow.rowCount,
      errorCount: importRow.errorCount,
      validCount: importRows.filter((row) => row.validationStatus !== "error" && !row.rejected).length,
      rejectedCount: importRows.filter((row) => row.rejected).length,
      importedAt: importRow.importedAt.toISOString(),
      publishedSnapshotId: importRow.publishedSnapshotId,
      publishedLabel:
        importRow.publishedSnapshotId != null ? (snapshotLabels.get(importRow.publishedSnapshotId) ?? null) : null,
      cutoffDate: importRow.cutoffDate,
      coverageStart: importRow.coverageStart,
    });
  }
  res.json(result);
});

router.get("/admin/imports/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = GetImportReportParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [importRow] = await db.select().from(importsTable).where(eq(importsTable.id, params.data.id));
  if (!importRow) {
    res.status(404).json({ error: "Import not found" });
    return;
  }
  const result = await rebuildReport(importRow);
  res.json(result);
});

router.delete("/admin/imports/:id", requireAdminCsrf, async (req, res): Promise<void> => {
  const params = DeleteImportParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [importRow] = await db.select().from(importsTable).where(eq(importsTable.id, params.data.id));
  if (!importRow) {
    res.status(404).json({ error: "Import not found" });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.update(snapshotsTable).set({ importId: null }).where(eq(snapshotsTable.importId, importRow.id));
    await tx.delete(importRowsTable).where(eq(importRowsTable.importId, importRow.id));
    await tx.delete(importsTable).where(eq(importsTable.id, importRow.id));
    await recordAuditAction(tx, {
      action: "delete_import",
      actor: "admin",
      entityType: "import",
      entityId: importRow.id,
      before: {
        sourceFilename: importRow.sourceFilename,
        reportingPeriod: importRow.reportingPeriod,
        status: importRow.status,
        rowCount: importRow.rowCount,
        publishedSnapshotId: importRow.publishedSnapshotId,
      },
      after: { deleted: true },
    });
  });
  res.sendStatus(204);
});

router.patch("/admin/imports/:id/rows/:rowId", requireAdminCsrf, async (req, res): Promise<void> => {
  const params = UpdateImportRowParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = UpdateImportRowBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const [importRow] = await db.select().from(importsTable).where(eq(importsTable.id, params.data.id));
  if (!importRow) {
    res.status(404).json({ error: "Import not found" });
    return;
  }
  if (importRow.status === "published") {
    res.status(409).json({ error: "This import has already been published." });
    return;
  }
  const [dbRow] = await db
    .select()
    .from(importRowsTable)
    .where(eq(importRowsTable.id, params.data.rowId));
  if (!dbRow || dbRow.importId !== importRow.id) {
    res.status(404).json({ error: "Row not found in this import" });
    return;
  }

  const consultant = body.data.consultant?.trim() ?? dbRow.consultant ?? "";
  const company = body.data.company?.trim() ?? dbRow.company ?? "";
  const value =
    body.data.value !== undefined
      ? body.data.value
      : dbRow.value != null
        ? Number(dbRow.value)
        : null;
  const rejected = body.data.rejected ?? dbRow.rejected;

  const siblings = await db
    .select({
      id: importRowsTable.id,
      consultant: importRowsTable.consultant,
      company: importRowsTable.company,
      rejected: importRowsTable.rejected,
    })
    .from(importRowsTable)
    .where(eq(importRowsTable.importId, importRow.id));
  const effectiveRows = siblings
    .filter((row) => row.id === dbRow.id || !row.rejected)
    .map((row) => (row.id === dbRow.id ? { id: dbRow.id, consultant, company } : row));
  const { pairCounts, nameCounts } = countOccurrences(
    effectiveRows.map((row) => ({ consultant: row.consultant ?? "", company: row.company ?? "" })),
  );

  const identities = await loadIdentityMaps();
  const analyzed = analyzeRow({
    consultant,
    company,
    valueRaw: value != null ? String(value) : "",
    pairCount: pairCounts.get(pairKey(consultant, company)) ?? 0,
    nameCount: nameCounts.get(nameKey(consultant)) ?? 0,
    agencies: identities.agencies,
    consultants: identities.consultants,
  });
  const hasErrors = rejected ? false : analyzed.issues.some((issue) => issue.level === "error");

  const from: { consultant?: string; company?: string; value?: number } = {};
  if (consultant !== dbRow.consultant) from.consultant = dbRow.consultant ?? undefined;
  if (company !== dbRow.company) from.company = dbRow.company ?? undefined;
  if (value !== (dbRow.value != null ? Number(dbRow.value) : null)) {
    if (dbRow.value != null) from.value = Number(dbRow.value);
    else from.value = undefined;
  }

  await db
    .update(importRowsTable)
    .set({
      ...(body.data.consultant !== undefined ? { consultant } : {}),
      ...(body.data.company !== undefined ? { company } : {}),
      ...(body.data.value !== undefined ? { value: value != null ? String(value) : null } : {}),
      rejected,
      consultantId: analyzed.consultantId,
      agencyId: analyzed.agencyId,
      validationStatus: hasErrors ? "error" : "valid",
      validationError: null,
      issues: rejected ? [] : [...analyzed.issues],
      correctedFrom: Object.keys(from).length > 0 ? from : dbRow.correctedFrom,
    })
    .where(eq(importRowsTable.id, dbRow.id));

  const allRows = await db
    .select({ validationStatus: importRowsTable.validationStatus })
    .from(importRowsTable)
    .where(eq(importRowsTable.importId, importRow.id));
  const errorCount = allRows.filter((row) => row.validationStatus === "error").length;
  await db
    .update(importsTable)
    .set({ errorCount })
    .where(eq(importsTable.id, importRow.id));

  const updatedImport = await db.select().from(importsTable).where(eq(importsTable.id, importRow.id));
  if (!updatedImport[0]) {
    res.status(500).json({ error: "Could not reload the import." });
    return;
  }
  const result = await rebuildReport(updatedImport[0]);
  res.json(result);
});

router.post("/admin/imports/:id/publish", requireAdminCsrf, async (req, res): Promise<void> => {
  const params = PublishImportParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = PublishImportBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const [importRow] = await db.select().from(importsTable).where(eq(importsTable.id, params.data.id));
  if (!importRow) {
    res.status(404).json({ error: "Import not found" });
    return;
  }
  if (importRow.status === "published") {
    res.status(409).json({ error: "This import has already been published." });
    return;
  }
  const dbRows = await db
    .select()
    .from(importRowsTable)
    .where(eq(importRowsTable.importId, importRow.id))
    .orderBy(importRowsTable.sourceRowNumber);

  const openErrors = dbRows.filter(
    (row) => row.validationStatus === "error" && !row.rejected,
  );
  if (openErrors.length > 0) {
    res.status(400).json({
      error: `Fix or reject ${openErrors.length} invalid row${openErrors.length === 1 ? "" : "s"} before publishing.`,
    });
    return;
  }

  const accepted = dbRows
    .filter(
      (row) =>
        row.consultant &&
        row.company &&
        row.value != null &&
        Number(row.value) !== 0 &&
        exclusionReason(row.consultant, row.company) === null &&
        row.validationStatus !== "error" &&
        !row.rejected,
    )
    .map((row) => ({
      consultant: row.consultant as string,
      company: row.company as string,
      value: Number(row.value),
    }));

  if (accepted.length === 0) {
    res.status(400).json({ error: "There are no valid rows to publish. Fix or reject the invalid rows first." });
    return;
  }

  const settings = await getSettings();
  const windowBlock = competitionWindowMessage(settings);
  if (windowBlock && body.data.overrideWhenClosed !== true) {
    res.status(400).json({ error: windowBlock });
    return;
  }
  const seen = new Set<string>();
  for (const entry of accepted) {
    const key = pairKey(entry.consultant, entry.company);
    if (seen.has(key)) {
      res.status(400).json({
        error: `Duplicate consultant and agency pair in the roster: ${entry.consultant} / ${entry.company}. Resolve the duplicate before publishing.`,
      });
      return;
    }
    seen.add(key);
  }

  const { preview, dropped } = await buildPreviewExtras(accepted, settings);
  if (dropped.length > 0 && !body.data.confirmDropped) {
    res.status(400).json({ error: `Confirm dropped consultants before publishing: ${dropped.join(", ")}` });
    return;
  }

  const label = importRow.reportingPeriod ?? `Import ${importRow.id}`;
  const positionByPair = new Map(
    (preview?.entries ?? []).map((entry) => [pairKey(entry.consultant, entry.company), entry.position]),
  );

  // Each upload is the whole race up to its own cut-off, so a cut-off earlier
  // than the live board would silently rewind published results. Catch that
  // here rather than letting a mistyped file undo a month of work.
  const cutoffDate = importRow.cutoffDate;
  if (cutoffDate === null) {
    res.status(400).json({ error: "This import has no booking date, so it cannot be published." });
    return;
  }
  const liveCutoff = await currentLiveCutoff();
  if (liveCutoff !== null && cutoffDate < liveCutoff && body.data.confirmEarlierCutoff !== true) {
    res.status(400).json({
      error: `This file runs only to ${dayLabelOf(cutoffDate)}, which is earlier than the live board (${dayLabelOf(
        liveCutoff,
      )}). Publishing it would rewind the race. Upload a file that covers the whole race up to the month you want, or confirm the rewind deliberately.`,
    });
    return;
  }

  const now = new Date();
  const actor = "admin";
  const [snapshot] = await db.transaction(async (tx) => {
    // Serialise concurrent publishers so only one live snapshot can transition.
    await tx.select().from(settingsTable).where(eq(settingsTable.id, 1)).for("update");
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    const created = await tx
      .insert(snapshotsTable)
      .values({
        label,
        cutoffDate,
        publishedAt: now,
        isLive: true,
        createdBy: actor,
        importId: importRow.id,
      })
      .returning();
    if (!created[0]) throw new Error("Could not create snapshot");

    await ensureCompetition(tx);
    const identityCache = new Map<string, { consultantId: number; agencyId: number }>();
    const resolved = await Promise.all(
      accepted.map(async (entry) => {
        const key = pairKey(entry.consultant, entry.company);
        if (!identityCache.has(key)) {
          identityCache.set(key, await upsertRosterIdentity(tx, entry.consultant, entry.company));
        }
        const identity = identityCache.get(key)!;
        return { entry, identity };
      }),
    );
    await tx.insert(entriesTable).values(
      resolved.map(({ entry, identity }) => ({
        snapshotId: created[0].id,
        consultantId: identity.consultantId,
        agencyId: identity.agencyId,
        consultant: entry.consultant,
        company: entry.company,
        value: String(entry.value),
        position: positionByPair.get(pairKey(entry.consultant, entry.company)) ?? 0,
      })),
    );
    await tx
      .update(importsTable)
      .set({ status: "published", publishedSnapshotId: created[0].id, errorCount: 0 })
      .where(eq(importsTable.id, importRow.id));
    await linkLiveSnapshot(tx, created[0].id);
    await tx
      .update(settingsTable)
      .set({ updatedLabel: isoDateLabel(now) })
      .where(eq(settingsTable.id, 1));

    // Retain only the most recent snapshots. The board needs a previous
    // snapshot for movement and a run of them for the sparkline, and an
    // import row keeps its own cut-off regardless of the snapshot pruning.
    const stale = await tx
      .select({ id: snapshotsTable.id })
      .from(snapshotsTable)
      .orderBy(desc(snapshotsTable.publishedAt))
      .offset(SNAPSHOT_RETENTION);
    if (stale.length > 0) {
      const staleIds = stale.map((snapshotRow) => snapshotRow.id);
      await tx
        .update(importsTable)
        .set({ publishedSnapshotId: null })
        .where(inArray(importsTable.publishedSnapshotId, staleIds));
      await tx.delete(snapshotsTable).where(inArray(snapshotsTable.id, staleIds));
    }

    await recordAuditAction(tx, {
      action: "publish_snapshot",
      actor,
      entityType: "snapshot",
      entityId: created[0].id,
      after: {
        label,
        entryCount: resolved.length,
        importId: importRow.id,
        sourceFilename: importRow.sourceFilename,
        cutoffDate,
        rejectedCount: dbRows.filter((row) => row.rejected).length,
        droppedCount: dropped.length,
        prunedSnapshots: stale.length,
      },
      reason: "Validated import published.",
    });
    return created;
  });

  res.status(201).json({
    id: snapshot.id,
    label: snapshot.label,
    cutoffDate: snapshot.cutoffDate,
    publishedAt: snapshot.publishedAt,
    publicUrl: "/",
  });
});

export default router;