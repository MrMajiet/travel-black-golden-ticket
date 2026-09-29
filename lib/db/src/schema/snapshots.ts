import { createInsertSchema } from "drizzle-zod";
import { boolean, date, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const snapshotsTable = pgTable("snapshots", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  label: text("label").notNull(),
  cutoffDate: date("cutoff_date"),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  isLive: boolean("is_live").notNull().default(false),
  createdBy: text("created_by").notNull().default("admin"),
  importId: integer("import_id"),
  restoredFromSnapshotId: integer("restored_from_snapshot_id"),
});

export const insertSnapshotSchema = createInsertSchema(snapshotsTable);
export type InsertSnapshot = z.infer<typeof insertSnapshotSchema>;
export type Snapshot = typeof snapshotsTable.$inferSelect;