// בדיקה מקומית בלי וואטסאפ: שיחה עם הסוכן בטרמינל. קבצי PDF נשמרים בתיקייה ./out
//   npm run chat
import fs from "node:fs/promises";
import readline from "node:readline/promises";
import { handleMessage } from "./agent.js";
import { loadState, saveState } from "./store.js";

const phone = "972000000000";
const send = {
  text: async (m) => console.log(`\n🤖 ${m}`),
  document: async (buf, name) => {
    await fs.mkdir("out", { recursive: true });
    await fs.writeFile(`out/${name}`, buf);
    console.log(`\n📄 נשמר out/${name}`);
  },
  owner: async (m) => console.log(`\n🔔 לבעל העסק: ${m}`),
};

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
console.log("כתוב הודעה כמו לקוח (או 'יציאה'). אפשר להדביק קישור לתיקיית תמונות.");
for (;;) {
  const text = (await rl.question("\n👤 ")).trim();
  if (!text || text === "יציאה") break;
  const state = await loadState(phone);
  try {
    console.log(`\n🤖 ${await handleMessage({ phone, state, send }, text)}`);
  } catch (e) {
    console.error("שגיאה:", e.message);
  }
  await saveState(phone, state);
}
rl.close();
