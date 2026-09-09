import { createInsertSchema } from "drizzle-zod";
import { jsonb, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const settingsTable = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  routeKm: integer("route_km").notNull().default(1600),
  packKm: integer("pack_km").notNull().default(130),
  opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  cadenceLabel: text("cadence_label").notNull().default("Refreshed monthly"),
  updatedLabel: text("updated_label").notNull().default("Standings not yet published"),
  contactEmail: text("contact_email").notNull().default("hello@travelblack.co.za"),
  legendBody: text("legend_body").notNull(),
  terms: jsonb("terms").$type<string[]>().notNull().default([]),
});

export const insertSettingsSchema = createInsertSchema(settingsTable).omit({ id: true });
export type InsertSettings = z.infer<typeof insertSettingsSchema>;
export type Settings = typeof settingsTable.$inferSelect;