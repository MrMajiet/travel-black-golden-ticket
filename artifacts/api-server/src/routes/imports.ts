import { desc, eq } from "drizzle-orm";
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
  countOccurrences,
  loadIdentityMaps,
  parseCsv,
  parseValue,
  validateReport,
  type PreviewExtras,
  type RowIssue,
  type RowReport,
} from "../lib/import-workflow";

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
  status: RowReport["status"];
  errors: RowIssue[];
  warnings: RowIssue[];
  isNew: boolean;
  movement: number;
  position: number | null;
  correctedFrom: { consultant?: string; company?: string; value?: number } | null;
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
  return {
    id: row.id,
    rowNumber: row.sourceRowNumber,
    consultant: row.consultant,
    company: row.company,
    value: row.value != null ? Number(row.value) : null,
    status,
    errors: issueDto(issues, "error"),
    warnings: issueDto(issues, "warning"),
    isNew: preview?.isNew ?? false,
    movement: preview?.movement ?? 0,
    position: preview?.position ?? null,
    correctedFrom: (row.correctedFrom as ImportRowReportDto["correctedFrom"]) ?? null,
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
        row.value != null && row.consultant && row.company && row.validationStatus !== "error" && !row.rejected,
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
  const rosterRows = aggregateRows(dataRows);
  const acceptedValues = rosterRows
    .map((row) => ({
      consultant: row.consultant.trim(),
      company: row.company.trim(),
      value: parseValue(row.valueRaw).value,
    }))
    .filter((row): row is { consultant: string; company: string; value: number } => row.value !== null)
    .filter((row) => row.consultant !== "" && row.company !== "");
  const { extras, dropped } = await buildPreviewExtras(acceptedValues, settings);

  const report = validateReport(
    {
      rows: rosterRows,
      missingHeaders: parsed.missingHeaders,
      extraColumns: parsed.extraColumns,
      rawErrors: parsed.rawErrors,
      reportingPeriod,
      tooManyRows: parsed.tooManyRows,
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
      reportingPeriod: reportingPeriod.trim() || null,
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

  await db.insert(importRowsTable).values(
    report.rows.map((row) => {
      const identity = report.identities.get(row.rowNumber);
      return {
        importId: importRow.id,
        consultantId: identity?.consultantId ?? null,
        agencyId: identity?.agencyId ?? null,
        consultant: row.consultant,
        company: row.company,
        value: row.value != null ? String(row.value) : null,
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
        row.consultant && row.company && row.value != null && row.validationStatus !== "error" && !row.rejected,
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

  const now = new Date();
  const actor = "admin";
  const [snapshot] = await db.transaction(async (tx) => {
    // Serialise concurrent publishers so only one live snapshot can transition.
    await tx.select().from(settingsTable).where(eq(settingsTable.id, 1)).for("update");
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    const created = await tx
      .insert(snapshotsTable)
      .values({ label, publishedAt: now, isLive: true, createdBy: actor, importId: importRow.id })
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
        rejectedCount: dbRows.filter((row) => row.rejected).length,
        droppedCount: dropped.length,
      },
      reason: "Validated import published.",
    });
    return created;
  });

  res.status(201).json({
    id: snapshot.id,
    label: snapshot.label,
    publishedAt: snapshot.publishedAt,
    publicUrl: "/",
  });
});

export default router;