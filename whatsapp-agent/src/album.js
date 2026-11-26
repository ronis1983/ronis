// עיצוב אלבום לפי הגדרות הלקוח, יצירת PDF ושליחה
import fs from "node:fs/promises";
import path from "node:path";
import { autoPlan } from "./auto-planner.js";
import { renderAlbum } from "./render.js";
import { photosDir, outputPath } from "./store.js";
import { config } from "./config.js";

export const photoPaths = (phone, state) => state.photos.map((p) => path.join(photosDir(phone), p.file));

/** ההגדרות שהלקוח קבע (כותרת, רקע, כריכה, תמונות שהוסרו). העיצוב נבנה מהן מחדש בכל פעם. */
export const defaultOptions = () => ({ title: "", subtitle: "", background: "white", cover: null, excluded: [], seed: 1 });

/** מעצב, יוצר PDF עם מספרי תמונות ושולח ללקוח. מחזיר את התוכנית. */
export async function previewAlbum(phone, state, send) {
  const paths = photoPaths(phone, state);
  const plan = await autoPlan(paths, state.options);
  state.plan = plan;
  state.version += 1;
  const out = await renderAlbum(plan, paths, outputPath(phone, state.version), { labels: true });
  await send.document(await fs.readFile(out), `album-v${state.version}.pdf`,
    `גרסה ${state.version}: כריכה + ${plan.spreads.length} ספרדים`);
  return plan;
}

/** קובץ סופי לדפוס: רזולוציה גבוהה, בלי מספרים */
export async function renderFinal(phone, state) {
  const out = outputPath(phone, `${state.version}-print`);
  await renderAlbum(state.plan, photoPaths(phone, state), out, { dpi: config.album.printDpi });
  return out;
}
