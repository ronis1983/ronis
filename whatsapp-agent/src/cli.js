// בדיקה מקומית בלי וואטסאפ: מדמה לקוח בטרמינל.
//   npm run chat
// כשהבוט מציג כפתורים או תפריט, כותבים את מספר האפשרות. קבצי PDF נשמרים ב-./out
import fs from "node:fs/promises";
import readline from "node:readline/promises";
import { handle } from "./bot.js";
import { loadState, saveState } from "./store.js";

const phone = process.env.TEST_PHONE || "972000000000";
let options = []; // האפשרויות האחרונות שהוצגו

const show = (rows) => {
  options = rows;
  rows.forEach((r, i) => console.log(`   [${i + 1}] ${r.title}`));
};
export const send = {
  text: async (m) => console.log(`\n🤖 ${m}`),
  buttons: async (body, buttons) => { console.log(`\n🤖 ${body}`); show(buttons); },
  list: async (body, _label, rows) => { console.log(`\n🤖 ${body}`); show(rows); },
  document: async (buf, name) => {
    await fs.mkdir("out", { recursive: true });
    await fs.writeFile(`out/${name}`, buf);
    console.log(`\n📄 נשמר out/${name}`);
  },
  owner: async (m) => console.log(`\n🔔 לבעל העסק: ${m}`),
  ownerDocument: async (_buf, name) => console.log(`\n🔔 לבעל העסק נשלח קובץ: ${name}`),
};

export async function say(text) {
  const n = Number(text);
  const picked = Number.isInteger(n) && options[n - 1];
  const input = picked ? { id: picked.id, text: picked.title } : { text };
  const state = await loadState(phone);
  await handle({ phone, state, send }, input);
  await saveState(phone, state);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("כתוב הודעה כמו לקוח (או 'יציאה'). אפשר להדביק קישור לתיקיית תמונות או ZIP.");
  for (;;) {
    const text = (await rl.question("\n👤 ")).trim();
    if (!text || text === "יציאה") break;
    try { await say(text); } catch (e) { console.error("שגיאה:", e.message); }
  }
  rl.close();
}
