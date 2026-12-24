import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Single-row save slot for the matchmaking agency game. The whole game
// state (clients, couples, coins, log) lives as JSON in `state`.
export const gameSaves = sqliteTable("game_saves", {
  id: integer("id").primaryKey(),
  state: text("state").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
