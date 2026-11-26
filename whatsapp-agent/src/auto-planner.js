// עיצוב אוטומטי של האלבום לפי כללים, בלי AI ובלי עלות.
// מזהה כיוון תמונה, חדות ותמונות כמעט זהות, ומשבץ בתבניות עם גיוון.
import sharp from "sharp";
import { LAYOUTS, LAYOUT_NAMES } from "./layouts.js";

const cache = new Map(); // ניתוח תמונה נשמר בזיכרון, כדי שעיצוב מחדש יהיה מהיר

async function analyze(file) {
  if (cache.has(file)) return cache.get(file);
  const meta = await sharp(file).metadata();
  const swap = (meta.orientation || 1) >= 5; // תמונה שצולמה מסובבת
  const w = swap ? meta.height : meta.width;
  const h = swap ? meta.width : meta.height;

  // חדות: שונות של מסנן Laplacian (תמונה מטושטשת = מעט פרטים חדים = ערך נמוך)
  const g = await sharp(file).rotate().resize(1000, 1000, { fit: "inside" }).greyscale().raw()
    .toBuffer({ resolveWithObject: true });
  const { width: gw, height: gh } = g.info;
  let sum = 0, sum2 = 0, count = 0;
  for (let y = 1; y < gh - 1; y++)
    for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x, d = g.data;
      const lap = d[i - 1] + d[i + 1] + d[i - gw] + d[i + gw] - 4 * d[i];
      sum += lap; sum2 += lap * lap; count++;
    }
  const sharpness = sum2 / count - (sum / count) ** 2;

  // טביעת אצבע קטנה (dHash) לזיהוי תמונות כמעט זהות
  const px = await sharp(file).rotate().resize(9, 8, { fit: "fill" }).greyscale().raw().toBuffer();
  let hash = 0n;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) hash = (hash << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);

  const info = { ratio: w / h, sharpness, hash };
  cache.set(file, info);
  return info;
}

const hamming = (a, b) => { let x = a ^ b, n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
const orient = (r) => (r > 1.15 ? "L" : r < 0.87 ? "P" : "S");

// מחולל מספרים אקראיים עם seed, כדי ש"עיצוב אחר" ייתן תוצאה שונה אבל קבועה
function rng(seed) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function slotScore(slot, photo) {
  const want = orient(slot.w / slot.h);
  const have = orient(photo.ratio);
  if (want === "S" || have === "S") return 1;
  return want === have ? 2 : -2; // חיתוך חזק של תמונה לאורך לחלון לרוחב (או להפך) זה רע
}

/**
 * @param photoPaths נתיבי התמונות (המספור ללקוח = אינדקס + 1)
 * @param options { title, subtitle, background, cover, excluded: number[], forced: number[], seed }
 */
export async function autoPlan(photoPaths, options = {}) {
  const excluded = new Set(options.excluded || []);
  const all = await Promise.all(photoPaths.map(async (p, i) => ({ i, ...(await analyze(p)) })));
  let photos = all.filter((p) => !excluded.has(p.i));

  // 1. כמעט-כפולות: משאירים את החדה מבין השתיים
  const dropped = new Set();
  for (let a = 0; a < photos.length; a++)
    for (let b = a + 1; b < photos.length; b++) {
      if (hamming(photos[a].hash, photos[b].hash) <= 2) {
        dropped.add(photos[a].sharpness >= photos[b].sharpness ? photos[b].i : photos[a].i);
      }
    }
  // 2. מטושטשות: רק כשיש הרבה תמונות, ולא יותר מ-15%
  if (photos.length > 12) {
    const sorted = photos.map((p) => p.sharpness).sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    photos.filter((p) => p.sharpness < median * 0.2)
      .sort((x, y) => x.sharpness - y.sharpness)
      .slice(0, Math.floor(photos.length * 0.15))
      .forEach((p) => dropped.add(p.i));
  }
  for (const i of options.forced || []) dropped.delete(i); // הלקוח ביקש להחזיר
  photos = photos.filter((p) => !dropped.has(p.i));
  if (photos.length === 0) throw new Error("no photos left");

  // 3. כריכה: מה שהלקוח בחר, אחרת התמונה החדה ביותר מבין הראשונות
  const cover = Number.isInteger(options.cover) && options.cover < photoPaths.length
    ? options.cover
    : [...photos.slice(0, 15)].sort((a, b) => b.sharpness - a.sharpness)[0].i;

  // 4. שיבוץ בספרדים: בכל שלב בוחרים את התבנית שמתאימה הכי טוב לתמונות הבאות בתור
  const random = rng(options.seed || 1);
  const target = Math.min(5, Math.max(2.5, photos.length / 12)); // תמונות לספרד בממוצע
  const spreads = [];
  let pos = 0;
  while (pos < photos.length) {
    const left = photos.length - pos;
    const recent = spreads.slice(-2).map((s) => s.layout);
    let best = null;
    for (const name of LAYOUT_NAMES) {
      const slots = LAYOUTS[name].slots;
      if (slots.length > left) continue;
      const next = photos.slice(pos, pos + slots.length);
      let score = slots.reduce((s, slot, k) => s + slotScore(slot, next[k]), 0) / slots.length;
      score -= 0.35 * Math.abs(slots.length - target);
      if (recent.includes(name)) score -= 1.5;
      if (slots.length === 1 && spreads.length % 4 !== 3) score -= 1; // תמונה בודדת: רק מדי פעם, לרגע שיא
      score += random() * 0.8;
      if (!best || score > best.score) best = { name, score, k: slots.length };
    }
    spreads.push({ layout: best.name, photos: photos.slice(pos, pos + best.k).map((p) => p.i) });
    pos += best.k;
  }

  return {
    title: options.title || "",
    subtitle: options.subtitle || "",
    background: options.background || "white",
    cover_photo: cover,
    spreads,
    skipped: [...dropped].sort((a, b) => a - b),
  };
}
