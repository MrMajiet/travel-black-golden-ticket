import { asc, desc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  AdminLoginBody,
  AdminLoginResponse,
  GetAdminPrizesResponse,
  GetAdminSessionResponse,
  GetAdminSettingsResponse,
  GetAdminSnapshotsResponse,
  GetAdminTermsResponse,
  PreviewStandingsBody,
  PreviewStandingsResponse,
  PublishStandingsBody,
  PublishStandingsResponse,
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
import { computePreview, getSettings, isoDateLabel } from "../lib/competition";
import { isAdminSession, loginAdmin, logoutAdmin, requireAdmin } from "../lib/admin-auth";

const router: IRouter = Router();

router.get("/admin/session", (req, res): void => {
  res.json(GetAdminSessionResponse.parse({ authenticated: isAdminSession(req) }));
});

router.post("/admin/login", (req, res): void => {
  const parsed = AdminLoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Password is required." });
    return;
  }
  if (!loginAdmin(req, res)) return;
  res.json(AdminLoginResponse.parse({ authenticated: true }));
});

router.post("/admin/logout", (req, res): void => {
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

router.patch("/admin/settings", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateAdminSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const data = parsed.data;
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

router.patch("/admin/prizes", requireAdmin, async (req, res): Promise<void> => {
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

router.patch("/admin/terms", requireAdmin, async (req, res): Promise<void> => {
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

router.post("/admin/preview", requireAdmin, async (req, res): Promise<void> => {
  const parsed = PreviewStandingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const settings = await getSettings();
  const preview = await computePreview(parsed.data.entries, settings);
  res.json(PreviewStandingsResponse.parse(preview));
});

router.post("/admin/publish", requireAdmin, async (req, res): Promise<void> => {
  const parsed = PublishStandingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const settings = await getSettings();
  const preview = await computePreview(parsed.data.entries, settings);
  if (preview.dropped.length > 0 && !parsed.data.confirmDropped) {
    res.status(400).json({ error: `Confirm dropped consultants before publishing: ${preview.dropped.join(", ")}` });
    return;
  }
  const now = new Date();
  const [snapshot] = await db.transaction(async (tx) => {
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    const created = await tx
      .insert(snapshotsTable)
      .values({ label: parsed.data.label, publishedAt: now, isLive: true, createdBy: "admin" })
      .returning();
    if (!created[0]) throw new Error("Could not create snapshot");

    const competition = await ensureCompetition(tx);
    const [importRow] = await tx
      .insert(importsTable)
      .values({
        competitionId: competition.id,
        sourceType: "manual",
        reportingPeriod: parsed.data.label,
        importedBy: "admin",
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
    await linkLiveSnapshot(tx, created[0].id);
    await tx
      .update(settingsTable)
      .set({ updatedLabel: isoDateLabel(now) })
      .where(eq(settingsTable.id, 1));
    await recordAuditAction(tx, {
      action: "publish_snapshot",
      entityType: "snapshot",
      entityId: created[0].id,
      after: {
        label: parsed.data.label,
        entryCount: preview.entries.length,
        importId: importRow.id,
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
  const result = await Promise.all(
    snapshots.map(async (snapshot) => ({
      id: snapshot.id,
      label: snapshot.label,
      publishedAt: snapshot.publishedAt,
      entryCount: (await db.select().from(entriesTable).where(eq(entriesTable.snapshotId, snapshot.id))).length,
      isLive: snapshot.isLive,
    })),
  );
  res.json(GetAdminSnapshotsResponse.parse(result));
});

router.post("/admin/revert/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = RevertSnapshotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [target] = await db.select().from(snapshotsTable).where(eq(snapshotsTable.id, params.data.id));
  if (!target) {
    res.status(404).json({ error: "Snapshot not found" });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.update(snapshotsTable).set({ isLive: false }).where(eq(snapshotsTable.isLive, true));
    await tx.update(snapshotsTable).set({ isLive: true }).where(eq(snapshotsTable.id, target.id));
    await linkLiveSnapshot(tx, target.id);
    await recordAuditAction(tx, {
      action: "revert_snapshot",
      entityType: "snapshot",
      entityId: target.id,
      after: { label: target.label },
      reason: "Older snapshot restored as live.",
    });
  });
  res.json(
    RevertSnapshotResponse.parse({
      id: target.id,
      label: target.label,
      publishedAt: target.publishedAt,
      publicUrl: "/",
    }),
  );
});

export default router;