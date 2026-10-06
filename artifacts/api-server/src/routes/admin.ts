import { asc, count, desc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  AdminLoginBody,
  AdminLoginResponse,
  GetAdminAuditQueryParams,
  GetAdminAuditResponse,
  GetAdminPrizesResponse,
  GetAdminSessionResponse,
  GetAdminSettingsResponse,
  GetAdminSnapshotsResponse,
  GetAdminTermsResponse,
  PreviewStandingsBody,
  PreviewStandingsResponse,
  PublishStandingsBody,
  PublishStandingsResponse,
  RevertSnapshotBody,
  RevertSnapshotParams,
  RevertSnapshotResponse,
  UpdateAdminPrizesBody,
  UpdateAdminPrizesResponse,
  UpdateAdminSettingsBody,
  UpdateAdminSettingsResponse,
  UpdateAdminTermsBody,
  UpdateAdminTermsResponse,
} from "@workspace/api-zod";
import {
  db,
  adminAuditLogsTable,
  entriesTable,
  importRowsTable,
  importsTable,
  prizesTable,
  settingsTable,
  snapshotsTable,
  ensureCompetition,
  linkLiveSnapshot,
  recordAuditAction,
  syncCompetitionDates,
  upsertRosterIdentity,
} from "@workspace/db";
import { competitionWindowMessage, computePreview, getSettings, isoDateLabel } from "../lib/competition";
import { csrfTokenFor } from "../lib/config";
import {
  csrfTokenFromSession,
  isAdminSession,
  loginAdmin,
  logoutAdmin,
  requireAdmin,
  requireAdminCsrf,
} from "../lib/admin-auth";

const router: IRouter = Router();

router.get("/admin/session", (req, res): void => {
  const authenticated = isAdminSession(req);
  res.json(
    GetAdminSessionResponse.parse({
      authenticated,
      csrfToken: authenticated ? (csrfTokenFromSession(req) ?? undefined) : undefined,
    }),
  );
});

router.post("/admin/login", async (req, res): Promise<void> => {
  const parsed = AdminLoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Password is required." });
    return;
  }
  const payload = await loginAdmin(req, res);
  if (!payload) return;
  res.json(
    AdminLoginResponse.parse({
      authenticated: true,
      csrfToken: csrfTokenFor(payload),
    }),
  );
});

router.post("/admin/logout", requireAdminCsrf, (req, res): void => {
  logoutAdmin(req, res);
});

router.get("/admin/settings", requireAdmin, async (_req, res): Promise<void> => {
  const settings = await getSettings();
  res.json(
    GetAdminSettingsResponse.parse({
      routeKm: settings.routeKm,
      packKm: settings.packKm,
      opensAt: settings.opensAt,
      closesAt: settings.closesAt,
      cadence: settings.cadenceLabel,
      updatedLabel: settings.updatedLabel,
      contactEmail: settings.contactEmail,
      legendBody: settings.legendBody,
    }),
  );
});

router.patch("/admin/settings", requireAdminCsrf, async (req, res): Promise<void> => {
  const parsed = UpdateAdminSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const data = parsed.data;
  if (data.opensAt !== undefined || data.closesAt !== undefined) {
    const [current] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
    if (!current) {
      res.status(404).json({ error: "Settings not found" });
      return;
    }
    const opensAt = data.opensAt ?? current.opensAt;
    const closesAt = data.closesAt ?? current.closesAt;
    if (closesAt <= opensAt) {
      res.status(400).json({ error: "closesAt must be strictly after opensAt." });
      return;
    }
  }
  const [settings] = await db
    .update(settingsTable)
    .set({
      ...(data.routeKm !== undefined ? { routeKm: data.routeKm } : {}),
      ...(data.packKm !== undefined ? { packKm: data.packKm } : {}),
      ...(data.opensAt !== undefined ? { opensAt: data.opensAt } : {}),
      ...(data.closesAt !== undefined ? { closesAt: data.closesAt } : {}),
      ...(data.cadence !== undefined ? { cadenceLabel: data.cadence } : {}),
      ...(data.updatedLabel !== undefined ? { updatedLabel: data.updatedLabel } : {}),
      ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail } : {}),
      ...(data.legendBody !== undefined ? { legendBody: data.legendBody } : {}),
    })
    .where(eq(settingsTable.id, 1))
    .returning();
  if (!settings) {
    res.status(404).json({ error: "Settings not found" });
    return;
  }
  if (data.opensAt !== undefined || data.closesAt !== undefined) {
    await db.transaction(async (tx) => {
      await syncCompetitionDates(tx, {
        opensAt: data.opensAt ?? settings.opensAt,
        closesAt: data.closesAt ?? settings.closesAt,
      });
      await recordAuditAction(tx, {
        action: "update_settings",
        entityType: "settings",
        entityId: 1,
        after: {
          routeKm: data.routeKm,
          packKm: data.packKm,
          opensAt: data.opensAt,
          closesAt: data.closesAt,
        },
      });
    });
  }
  res.json(
    UpdateAdminSettingsResponse.parse({
      routeKm: settings.routeKm,
      packKm: settings.packKm,
      opensAt: settings.opensAt,
      closesAt: settings.closesAt,
      cadence: settings.cadenceLabel,
      updatedLabel: settings.updatedLabel,
      contactEmail: settings.contactEmail,
      legendBody: settings.legendBody,
    }),
  );
});

router.get("/admin/prizes", requireAdmin, async (_req, res): Promise<void> => {
  const prizes = await db.select().from(prizesTable).orderBy(asc(prizesTable.sortOrder));
  res.json(GetAdminPrizesResponse.parse(prizes));
});

router.patch("/admin/prizes", requireAdminCsrf, async (req, res): Promise<void> => {
  const parsed = UpdateAdminPrizesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.delete(prizesTable);
    if (parsed.data.prizes.length > 0) {
      await tx.insert(prizesTable).values(parsed.data.prizes);
    }
  });
  const prizes = await db.select().from(prizesTable).orderBy(asc(prizesTable.sortOrder));
  res.json(UpdateAdminPrizesResponse.parse(prizes));
});

router.get("/admin/terms", requireAdmin, async (_req, res): Promise<void> => {
  const settings = await getSettings();
  res.json(GetAdminTermsResponse.parse({ terms: settings.terms }));
});

router.patch("/admin/terms", requireAdminCsrf, async (req, res): Promise<void> => {
  const parsed = UpdateAdminTermsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [settings] = await db
    .update(settingsTable)
    .set({ terms: parsed.data.terms })
    .where(eq(settingsTable.id, 1))
    .returning();
  res.json(UpdateAdminTermsResponse.parse({ terms: settings?.terms ?? [] }));
});

router.post("/admin/preview", requireAdminCsrf, async (req, res): Promise<void> => {
  const parsed = PreviewStandingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const settings = await getSettings();
  const preview = await computePreview(parsed.data.entries, settings);
  res.json(PreviewStandingsResponse.parse(preview));
});

router.post("/admin/publish", requireAdminCsrf, async (req, res): Promise<void> => {
  const parsed = PublishStandingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const settings = await getSettings();

  const windowBlock = competitionWindowMessage(settings);
  if (windowBlock && parsed.data.overrideWhenClosed !== true) {
    res.status(400).json({ error: windowBlock });
    return;
  }
  const entries = parsed.data.entries;
  if (entries.length === 0) {
    res.status(400).json({ error: "There are no entries to publish. Empty snapshots never go live." });
    return;
  }
  if (entries.some((entry) => !Number.isFinite(entry.value) || entry.value < 0)) {
    res.status(400).json({ error: "Every booking value must be a finite, non-negative number." });
    return;
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = `${entry.consultant}\u0000${entry.company}`;
    if (seen.has(key)) {
      res.status(400).json({ error: `Duplicate consultant and agency pair in the roster: ${entry.consultant} / ${entry.company}` });
      return;
    }
    seen.add(key);
  }

  const preview = await computePreview(entries, settings);
  if (preview.dropped.length > 0 && !parsed.data.confirmDropped) {
    res.status(400).json({ error: `Confirm dropped consultants before publishing: ${preview.dropped.join(", ")}` });
    return;
  }
  const actor = "admin";
  const now = new Date();
  const [snapshot] = await db.transaction(async (tx) => {
    // Serialise concurrent publishers so only one live snapshot can transition.
    await tx.select().from(settingsTable).where(eq(settingsTable.id, 1)).for("update");
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    const created = await tx
      .insert(snapshotsTable)
      .values({ label: parsed.data.label, publishedAt: now, isLive: true, createdBy: actor })
      .returning();
    if (!created[0]) throw new Error("Could not create snapshot");

    const competition = await ensureCompetition(tx);
    const [importRow] = await tx
      .insert(importsTable)
      .values({
        competitionId: competition.id,
        sourceType: "manual",
        reportingPeriod: parsed.data.label,
        importedBy: actor,
        rowCount: preview.entries.length,
      })
      .returning({ id: importsTable.id });
    if (!importRow) throw new Error("Could not record import");

    const identityCache = new Map<string, { consultantId: number; agencyId: number }>();
    const resolveIdentity = async (consultant: string, company: string) => {
      const key = `${consultant}\u0000${company}`;
      if (!identityCache.has(key)) {
        identityCache.set(key, await upsertRosterIdentity(tx, consultant, company));
      }
      return identityCache.get(key)!;
    };

    const rows = await Promise.all(
      preview.entries.map(async (entry, index) => {
        const identity = await resolveIdentity(entry.consultant, entry.company);
        return { entry, identity, sourceRowNumber: index + 1 };
      }),
    );
    await tx.insert(importRowsTable).values(
      rows.map(({ entry, identity, sourceRowNumber }) => ({
        importId: importRow.id,
        consultantId: identity.consultantId,
        agencyId: identity.agencyId,
        value: String(entry.value),
        sourceRowNumber,
      })),
    );
    await tx.insert(entriesTable).values(
      rows.map(({ entry, identity }) => ({
        snapshotId: created[0].id,
        consultantId: identity.consultantId,
        agencyId: identity.agencyId,
        consultant: entry.consultant,
        company: entry.company,
        value: String(entry.value),
        position: entry.position,
      })),
    );
    await tx
      .update(snapshotsTable)
      .set({ importId: importRow.id })
      .where(eq(snapshotsTable.id, created[0].id));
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
        label: parsed.data.label,
        entryCount: preview.entries.length,
        importId: importRow.id,
        droppedCount: preview.dropped.length,
      },
    });
    return created;
  });
  res.status(201).json(
    PublishStandingsResponse.parse({
      id: snapshot.id,
      label: snapshot.label,
      publishedAt: snapshot.publishedAt,
      publicUrl: "/",
    }),
  );
});

router.get("/admin/snapshots", requireAdmin, async (_req, res): Promise<void> => {
  const snapshots = await db.select().from(snapshotsTable).orderBy(desc(snapshotsTable.publishedAt));
  const counts = await db
    .select({ snapshotId: entriesTable.snapshotId, value: count() })
    .from(entriesTable)
    .groupBy(entriesTable.snapshotId);
  const entryCounts = new Map(counts.map((row) => [row.snapshotId, row.value]));
  const result = snapshots.map((snapshot) => ({
    id: snapshot.id,
    label: snapshot.label,
    publishedAt: snapshot.publishedAt,
    entryCount: entryCounts.get(snapshot.id) ?? 0,
    isLive: snapshot.isLive,
    importId: snapshot.importId ?? null,
    restoredFromSnapshotId: snapshot.restoredFromSnapshotId ?? null,
    createdBy: snapshot.createdBy,
  }));
  res.json(GetAdminSnapshotsResponse.parse(result));
});

router.post("/admin/revert/:id", requireAdminCsrf, async (req, res): Promise<void> => {
  const params = RevertSnapshotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const body = RevertSnapshotBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.message });
    return;
  }
  const reason = body.data.reason.trim();
  if (reason.length < 12) {
    res.status(400).json({ error: "Provide a reason of at least 12 characters for the revert." });
    return;
  }
  const [target] = await db.select().from(snapshotsTable).where(eq(snapshotsTable.id, params.data.id));
  if (!target) {
    res.status(404).json({ error: "Snapshot not found" });
    return;
  }
  if (target.isLive) {
    res.status(400).json({ error: "That snapshot is already live; nothing to revert to." });
    return;
  }
  const actor = "admin";
  const now = new Date();
  // Reverts are immutable: create a brand-new snapshot cloned from the
  // selected historical one, then mark it live. The old snapshot stays
  // untouched so history and movement calculations remain consistent.
  const [snapshot] = await db.transaction(async (tx) => {
    await tx.select().from(settingsTable).where(eq(settingsTable.id, 1)).for("update");
    const [liveBefore] = await tx.select().from(snapshotsTable).where(eq(snapshotsTable.isLive, true));
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    const created = await tx
      .insert(snapshotsTable)
      .values({
        label: `${target.label} · revert`,
        publishedAt: now,
        isLive: true,
        createdBy: actor,
        importId: target.importId,
        restoredFromSnapshotId: target.id,
      })
      .returning();
    if (!created[0]) throw new Error("Could not create revert snapshot");
    const entries = await tx.select().from(entriesTable).where(eq(entriesTable.snapshotId, target.id));
    await tx.insert(entriesTable).values(
      entries.map((entry) => ({
        snapshotId: created[0].id,
        consultantId: entry.consultantId,
        agencyId: entry.agencyId,
        consultant: entry.consultant,
        company: entry.company,
        value: entry.value,
        position: entry.position,
      })),
    );
    await linkLiveSnapshot(tx, created[0].id);
    await recordAuditAction(tx, {
      action: "revert_snapshot",
      actor,
      entityType: "snapshot",
      entityId: created[0].id,
      before: liveBefore ? { liveSnapshotId: liveBefore.id, liveLabel: liveBefore.label } : undefined,
      after: {
        restoredFromSnapshotId: target.id,
        restoredLabel: target.label,
        label: created[0].label,
        entryCount: entries.length,
      },
      reason,
    });
    return created;
  });
  res.status(201).json(
    RevertSnapshotResponse.parse({
      id: snapshot.id,
      label: snapshot.label,
      publishedAt: snapshot.publishedAt,
      publicUrl: "/",
    }),
  );
});

router.get("/admin/audit", requireAdmin, async (req, res): Promise<void> => {
  const query = GetAdminAuditQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const rows = await db
    .select()
    .from(adminAuditLogsTable)
    .orderBy(desc(adminAuditLogsTable.createdAt))
    .limit(query.data.limit);
  const result = rows.map((row) => ({
    id: row.id,
    actor: row.actor,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    before: Object.keys(row.before as object).length > 0 ? row.before : null,
    after: Object.keys(row.after as object).length > 0 ? row.after : null,
    reason: row.reason,
    createdAt: row.createdAt,
  }));
  res.json(GetAdminAuditResponse.parse(result));
});

export default router;