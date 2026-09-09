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
  prizesTable,
  settingsTable,
  snapshotsTable,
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
    await tx.insert(entriesTable).values(
      preview.entries.map((entry) => ({
        snapshotId: created[0].id,
        consultant: entry.consultant,
        company: entry.company,
        value: String(entry.value),
        position: entry.position,
      })),
    );
    await tx
      .update(settingsTable)
      .set({ updatedLabel: isoDateLabel(now) })
      .where(eq(settingsTable.id, 1));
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