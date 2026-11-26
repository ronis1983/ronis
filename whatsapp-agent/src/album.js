// עיצוב / תיקון אלבום, יצירת PDF ושליחה ללקוח
import fs from "node:fs/promises";
import path from "node:path";
import { designAlbum, reviseAlbum } from "./planner.js";
import { renderAlbum } from "./render.js";
import { photosDir, outputPath } from "./store.js";

const photoPaths = (phone, state) => state.photos.map((p) => path.join(photosDir(phone), p.file));

/**
 * @param send { text(msg), document(buffer, filename, caption) } - ערוץ השליחה ללקוח
 * @param mode "design" | "revise"
 */
export async function buildAndSendAlbum(phone, state, send, mode, instructions) {
  if (state.photos.length < 2) return "עדיין אין מספיק תמונות (צריך לפחות 2). שלח ללקוח קישור העלאה.";
  if (mode === "revise" && !state.plan) mode = "design";

  await send.text(mode === "design"
    ? `מתחיל לעצב את האלבום מ-${state.photos.length} תמונות. זה ייקח כמה דקות ⏳`
    : "מעדכן את העיצוב ⏳");

  const paths = photoPaths(phone, state);
  const plan = mode === "design"
    ? await designAlbum(paths, instructions)
    : await reviseAlbum(paths, state.plan, instructions);

  state.plan = plan;
  state.version += 1;
  const out = await renderAlbum(plan, paths, outputPath(phone, state.version));
  const used = new Set(plan.spreads.flatMap((s) => s.photos));

  await send.document(await fs.readFile(out), `album-v${state.version}.pdf`,
    `גרסה ${state.version}: כריכה + ${plan.spreads.length} ספרדים`);

  return JSON.stringify({
    sent: true,
    version: state.version,
    spreads: plan.spreads.length,
    photos_used: used.size,
    photos_total: state.photos.length,
    designer_summary: plan.summary,
  });
}
