import { createInsertSchema } from "drizzle-zod";
import { integer, numeric, pgTable, text } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { snapshotsTable } from "./snapshots";

export const entriesTable = pgTable("entries", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  snapshotId: integer("snapshot_id")
    .notNull()
    .references(() => snapshotsTable.id, { onDelete: "cascade" }),
  consultant: text("consultant").notNull(),
  company: text("company").notNull(),
  value: numeric("value", { precision: 14, scale: 2 }).notNull(),
  position: integer("position").notNull(),
});

export const insertEntrySchema = createInsertSchema(entriesTable);
export type InsertEntry = z.infer<typeof insertEntrySchema>;
export type Entry = typeof entriesTable.$inferSelect;