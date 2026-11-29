import "server-only";
import { query } from "./db";

export type Settings = {
  signup_enabled: boolean;
  require_approval: boolean;
  join_code: string;
  moderation_mode: "auto" | "manual";
  llm_enabled: boolean;
  llm_criteria: string;
  leaderboard_enabled: boolean;
};

export async function getSettings(): Promise<Settings> {
  const rows = await query<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key <> 'forbidden_words_enc'",
  );
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    signup_enabled: m.get("signup_enabled") !== "false",
    require_approval: m.get("require_approval") !== "false",
    join_code: m.get("join_code") ?? "",
    moderation_mode: m.get("moderation_mode") === "manual" ? "manual" : "auto",
    llm_enabled: m.get("llm_enabled") === "true",
    llm_criteria: m.get("llm_criteria") ?? "",
    leaderboard_enabled: m.get("leaderboard_enabled") !== "false",
  };
}

export async function setSetting(key: string, value: string) {
  await query(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, value],
  );
}
