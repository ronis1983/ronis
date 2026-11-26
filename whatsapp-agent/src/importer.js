// ייבוא תמונות מקישור: Google Drive (תיקייה ציבורית), Dropbox, קובץ ZIP, תמונה ישירה, או דף גלריה.
import dns from "node:dns/promises";
import net from "node:net";
import AdmZip from "adm-zip";
import sharp from "sharp";
import { savePhoto } from "./store.js";

const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_ZIP_BYTES = 1024 * 1024 * 1024;
const IMAGE_EXT = /\.(jpe?g|png|webp|tiff?|gif)(\?|#|$)/i;

// ---------- הגנה: לא מורידים מכתובות פנימיות של השרת ----------
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

async function assertPublicUrl(url) {
  const u = new URL(url);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("רק קישורי http/https נתמכים");
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("כתובת לא מורשית");
}

async function safeFetch(url, maxBytes = MAX_FILE_BYTES) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (album-importer)" },
      signal: AbortSignal.timeout(120_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location"), current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`ההורדה נכשלה (${res.status})`);
    const len = Number(res.headers.get("content-length") || 0);
    if (len > maxBytes) throw new Error("הקובץ גדול מדי");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error("הקובץ גדול מדי");
    return { buf, type: (res.headers.get("content-type") || "").toLowerCase(), finalUrl: current };
  }
  throw new Error("יותר מדי הפניות");
}

// ---------- שמירת תמונה אחרי בדיקה שהיא באמת תמונה ----------
export async function storeImage(phone, buf, state, source) {
  try {
    const meta = await sharp(buf).metadata();
    if (!meta.width || !meta.height) return false;
    const ext = meta.format === "jpeg" ? "jpg" : meta.format;
    const file = await savePhoto(phone, buf, ext);
    state.photos.push({ file, receivedAt: new Date().toISOString(), source });
    return true;
  } catch {
    return false; // פורמט שלא נתמך (למשל HEIC) או קובץ פגום
  }
}

async function storeZip(phone, buf, state, source, room) {
  let added = 0, skipped = 0;
  const entries = new AdmZip(buf).getEntries()
    .filter((e) => !e.isDirectory && IMAGE_EXT.test(e.entryName) && !e.entryName.includes("__MACOSX"))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));
  for (const e of entries) {
    if (added >= room) { skipped++; continue; }
    (await storeImage(phone, e.getData(), state, source)) ? added++ : skipped++;
  }
  return { added, skipped };
}

// ---------- Google Drive ----------
async function importGoogleDrive(phone, url, state, room) {
  const folder = url.match(/\/folders\/([\w-]+)/)?.[1];
  const file = url.match(/\/file\/d\/([\w-]+)/)?.[1] || new URL(url).searchParams.get("id");
  const key = process.env.GOOGLE_API_KEY;
  if (!key) throw new Error("ייבוא מ-Google Drive דורש GOOGLE_API_KEY בהגדרות השרת");
  const download = (id) => safeFetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${key}`);

  if (!folder && file) {
    const { buf } = await download(file);
    return (await storeImage(phone, buf, state, url)) ? { added: 1, skipped: 0 } : { added: 0, skipped: 1 };
  }
  if (!folder) throw new Error("לא זיהיתי תיקייה בקישור של Google Drive");

  const files = [];
  let pageToken = "";
  do {
    const q = encodeURIComponent(`'${folder}' in parents and mimeType contains 'image/' and trashed = false`);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&key=${key}&pageSize=1000&orderBy=name` +
        `&fields=nextPageToken,files(id,name)${pageToken ? `&pageToken=${pageToken}` : ""}`,
    );
    if (!res.ok) throw new Error("אין גישה לתיקייה. ודא שהיא משותפת ל'כל מי שיש לו את הקישור'");
    const json = await res.json();
    files.push(...json.files);
    pageToken = json.nextPageToken || "";
  } while (pageToken);

  let added = 0, skipped = 0;
  for (const f of files) {
    if (added >= room) { skipped++; continue; }
    try {
      const { buf } = await download(f.id);
      (await storeImage(phone, buf, state, url)) ? added++ : skipped++;
    } catch { skipped++; }
  }
  return { added, skipped };
}

// ---------- דף אינטרנט: אוסף את כל התמונות שמופיעות בו ----------
function extractImageUrls(html, base) {
  const urls = new Set();
  const attr = /(?:src|href|data-src|content)\s*=\s*["']([^"']+)["']/gi;
  for (const m of html.matchAll(attr)) {
    const raw = m[1].replace(/&amp;/g, "&");
    if (!IMAGE_EXT.test(raw)) continue;
    try { urls.add(new URL(raw, base).toString()); } catch {}
  }
  // גם srcset: לוקחים את הגרסה האחרונה (בדרך כלל הגדולה ביותר)
  for (const m of html.matchAll(/srcset\s*=\s*["']([^"']+)["']/gi)) {
    const last = m[1].split(",").pop().trim().split(/\s+/)[0];
    try { if (last) urls.add(new URL(last, base).toString()); } catch {}
  }
  return [...urls];
}

async function importWebPage(phone, html, base, state, room) {
  let added = 0, skipped = 0;
  for (const imgUrl of extractImageUrls(html, base)) {
    if (added >= room) break;
    try {
      const { buf } = await safeFetch(imgUrl);
      const meta = await sharp(buf).metadata();
      // מדלגים על אייקונים, לוגואים ותמונות ממוזערות
      if (Math.max(meta.width, meta.height) < 800) { skipped++; continue; }
      (await storeImage(phone, buf, state, base)) ? added++ : skipped++;
    } catch { skipped++; }
  }
  return { added, skipped };
}

/**
 * מייבא תמונות מקישור אל התיקייה של הלקוח ומעדכן את state.photos.
 * @returns {{added:number, skipped:number}}
 */
export async function importFromLink(phone, url, state, maxPhotos) {
  const room = maxPhotos - state.photos.length;
  if (room <= 0) throw new Error(`כבר יש ${state.photos.length} תמונות, זה המקסימום`);

  const u = new URL(url.trim());
  if (/(^|\.)drive\.google\.com$/.test(u.hostname)) return importGoogleDrive(phone, url, state, room);
  if (/(^|\.)dropbox\.com$/.test(u.hostname)) {
    u.searchParams.set("dl", "1"); // Dropbox מחזיר ZIP לתיקייה, או את הקובץ עצמו
  }

  const { buf, type, finalUrl } = await safeFetch(u.toString(), MAX_ZIP_BYTES);
  if (type.includes("zip") || buf.subarray(0, 2).toString() === "PK") return storeZip(phone, buf, state, url, room);
  if (type.startsWith("image/")) {
    return (await storeImage(phone, buf, state, url)) ? { added: 1, skipped: 0 } : { added: 0, skipped: 1 };
  }
  if (type.includes("html")) return importWebPage(phone, buf.toString("utf8"), finalUrl, state, room);
  throw new Error("לא הצלחתי לזהות תמונות בקישור הזה");
}
