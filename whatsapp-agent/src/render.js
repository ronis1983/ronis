// הפיכת תוכנית העיצוב לקובץ PDF של אלבום: עמוד כריכה ואחריו ספרדים.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { LAYOUTS } from "./layouts.js";
import { config } from "./config.js";

const BACKGROUNDS = { white: "#ffffff", cream: "#f4efe6", black: "#111111" };
const cmToPt = (cm) => (cm / 2.54) * 72;
const cmToPx = (cm, dpi) => Math.round((cm / 2.54) * dpi);

const escapeXml = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

// מכין תמונה שתמלא חלון בגודל נתון, עם חיתוך חכם שמתמקד באזור המעניין
async function fitPhoto(file, width, height) {
  return sharp(file)
    .rotate() // מכבד את כיוון הצילום (EXIF)
    .resize(width, height, { fit: "cover", position: sharp.strategy.attention })
    .jpeg({ quality: 90 })
    .toBuffer();
}

async function renderSpread(spread, photoFiles, W, H, bg) {
  const unit = H; // יחידה אחת = גובה הספרד
  const slots = LAYOUTS[spread.layout].slots;
  const layers = await Promise.all(
    slots.map(async (slot, i) => {
      const left = Math.round(slot.x * unit);
      const top = Math.round(slot.y * unit);
      const width = Math.min(Math.round(slot.w * unit), W - left);
      const height = Math.min(Math.round(slot.h * unit), H - top);
      return { input: await fitPhoto(photoFiles[spread.photos[i]], width, height), left, top };
    }),
  );
  return sharp({ create: { width: W, height: H, channels: 3, background: bg } })
    .composite(layers)
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function renderCover(plan, photoFiles, S) {
  const layers = [{ input: await fitPhoto(photoFiles[plan.cover_photo], S, S), left: 0, top: 0 }];
  if (plan.title) {
    const band = Math.round(S * 0.2);
    const svg = `<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="${S - band}" width="${S}" height="${band}" fill="black" fill-opacity="0.35"/>
      <text x="50%" y="${S - band * (plan.subtitle ? 0.52 : 0.4)}" text-anchor="middle"
        font-family="DejaVu Sans, Noto Sans Hebrew, Arial, sans-serif" font-size="${Math.round(S * 0.065)}"
        fill="white">${escapeXml(plan.title)}</text>
      ${plan.subtitle ? `<text x="50%" y="${S - band * 0.2}" text-anchor="middle"
        font-family="DejaVu Sans, Noto Sans Hebrew, Arial, sans-serif" font-size="${Math.round(S * 0.035)}"
        fill="white">${escapeXml(plan.subtitle)}</text>` : ""}
    </svg>`;
    layers.push({ input: Buffer.from(svg), left: 0, top: 0 });
  }
  return sharp({ create: { width: S, height: S, channels: 3, background: "#000" } })
    .composite(layers)
    .jpeg({ quality: 90 })
    .toBuffer();
}

/**
 * @param plan תוכנית מ-planner.js
 * @param photoPaths נתיבים לתמונות, לפי המספור שבתוכנית
 * @param outFile נתיב ה-PDF שייווצר
 */
export async function renderAlbum(plan, photoPaths, outFile) {
  const { spreadWidthCm, spreadHeightCm, dpi } = config.album;
  const W = cmToPx(spreadWidthCm, dpi);
  const H = cmToPx(spreadHeightCm, dpi);
  const bg = BACKGROUNDS[plan.background] || BACKGROUNDS.white;

  const pdf = await PDFDocument.create();
  pdf.setTitle(plan.title || "Album");

  const cover = await pdf.embedJpg(await renderCover(plan, photoPaths, H));
  pdf.addPage([cmToPt(spreadHeightCm), cmToPt(spreadHeightCm)]).drawImage(cover, {
    x: 0, y: 0, width: cmToPt(spreadHeightCm), height: cmToPt(spreadHeightCm),
  });

  for (const spread of plan.spreads) {
    const img = await pdf.embedJpg(await renderSpread(spread, photoPaths, W, H, bg));
    pdf.addPage([cmToPt(spreadWidthCm), cmToPt(spreadHeightCm)]).drawImage(img, {
      x: 0, y: 0, width: cmToPt(spreadWidthCm), height: cmToPt(spreadHeightCm),
    });
  }

  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, await pdf.save());
  return outFile;
}
