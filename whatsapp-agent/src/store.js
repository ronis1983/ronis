// שמירת מצב לכל לקוח בתיקייה משלו: data/customers/<phone>/
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

const customerDir = (phone) =>
  path.join(config.dataDir, "customers", phone.replace(/\D/g, ""));

export const photosDir = (phone) => path.join(customerDir(phone), "photos");

const emptyState = () => ({
  photos: [], // [{ file, receivedAt, caption }]
  options: { title: "", subtitle: "", background: "white", cover: null, excluded: [], seed: 1 },
  stage: null, // למשל "awaiting_title" כשמחכים שהלקוח יכתוב כותרת
  plan: null, // תוכנית העיצוב האחרונה
  version: 0, // מספר גרסת האלבום שנשלחה
  paused: false, // true = בעל העסק לקח את השיחה, הבוט שותק
});

export async function loadState(phone) {
  try {
    const raw = await fs.readFile(path.join(customerDir(phone), "state.json"), "utf8");
    return { ...emptyState(), ...JSON.parse(raw) };
  } catch {
    return emptyState();
  }
}

export async function saveState(phone, state) {
  const dir = customerDir(phone);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, "state.json");
  await fs.writeFile(file + ".tmp", JSON.stringify(state, null, 2));
  await fs.rename(file + ".tmp", file);
}

export async function savePhoto(phone, buffer, ext) {
  const dir = photosDir(phone);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await fs.writeFile(path.join(dir, name), buffer);
  return name;
}

export async function clearPhotos(phone) {
  await fs.rm(photosDir(phone), { recursive: true, force: true });
}

export const outputPath = (phone, version) =>
  path.join(customerDir(phone), `album-v${version}.pdf`);

// מנעול פשוט לכל לקוח, כדי שהודעות של אותו לקוח יטופלו אחת אחרי השנייה
const locks = new Map();
export function withLock(phone, fn) {
  const prev = locks.get(phone) || Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(phone, next.catch(() => {}));
  return next;
}
