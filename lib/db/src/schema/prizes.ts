import { createInsertSchema } from "drizzle-zod";
import { boolean, integer, pgTable, text } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const prizesTable = pgTable("prizes", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  rankLabel: text("rank_label").notNull(),
  tierLabel: text("tier_label").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  isDraft: boolean("is_draft").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const insertPrizeSchema = createInsertSchema(prizesTable);
export type InsertPrize = z.infer<typeof insertPrizeSchema>;
export type Prize = typeof prizesTable.$inferSelect;