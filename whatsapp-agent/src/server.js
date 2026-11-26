import express from "express";
import multer from "multer";
import { config } from "./config.js";
import { sendText, sendDocument, sendButtons, sendList, markRead, verifySignature } from "./whatsapp.js";
import { handle, afterPhotosMenu } from "./bot.js";
import { loadState, saveState, withLock } from "./store.js";
import { storeImage } from "./importer.js";
import { phoneFromToken, uploadUrl } from "./upload-link.js";
import { uploadPage } from "./upload-page.js";

const app = express();

// ערוץ שליחה אמיתי ללקוח דרך WhatsApp
const channel = (phone) => ({
  text: (msg) => sendText(phone, msg),
  buttons: (body, buttons) => sendButtons(phone, body, buttons),
  list: (body, label, rows) => sendList(phone, body, label, rows),
  document: (buf, filename, caption) => sendDocument(phone, buf, filename, caption),
  owner: (msg) => (config.ownerPhone ? sendText(config.ownerPhone, msg) : Promise.resolve()),
  ownerDocument: (buf, filename) =>
    config.ownerPhone ? sendDocument(config.ownerPhone, buf, filename) : Promise.resolve(),
});

// ---------- Webhook של WhatsApp ----------
app.get("/webhook", (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === config.whatsapp.verifyToken) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  res.sendStatus(403);
});

const seen = new Set(); // Meta לפעמים שולחת אותה הודעה פעמיים

app.post("/webhook", express.raw({ type: "*/*", limit: "5mb" }), (req, res) => {
  if (!verifySignature(req.body, req.get("x-hub-signature-256"))) return res.sendStatus(401);
  res.sendStatus(200); // עונים מיד; העיבוד ממשיך ברקע

  let payload;
  try { payload = JSON.parse(req.body.toString("utf8")); } catch { return; }
  for (const entry of payload.entry || [])
    for (const change of entry.changes || [])
      for (const msg of change.value?.messages || []) {
        if (seen.has(msg.id)) continue;
        seen.add(msg.id);
        if (seen.size > 5000) seen.delete(seen.values().next().value);
        onIncoming(msg).catch((err) => console.error("message failed:", err));
      }
});

// הופך הודעה נכנסת ל-{ text, id }. id = לחיצה על כפתור או בחירה מתפריט
function parseIncoming(msg) {
  switch (msg.type) {
    case "text": return { text: msg.text.body };
    case "interactive": {
      const r = msg.interactive?.button_reply || msg.interactive?.list_reply;
      return { id: r?.id || "", text: r?.title || "" };
    }
    case "button": return { text: msg.button?.text || "" };
    default: return { text: "", media: msg.type }; // תמונה, קובץ, הקלטה וכו'
  }
}

async function onIncoming(msg) {
  const phone = msg.from;
  const input = parseIncoming(msg);
  const text = input.text;
  markRead(msg.id);

  // פקודות של בעל העסק: "/pause 9725..." מעביר שיחה אליך, "/resume 9725..." מחזיר לבוט
  if (phone === config.ownerPhone && /^\/(pause|resume)\s+\d+/.test(text)) {
    const [, cmd, target] = text.match(/^\/(pause|resume)\s+(\d+)/);
    await withLock(target, async () => {
      const s = await loadState(target);
      s.paused = cmd === "pause";
      await saveState(target, s);
    });
    return sendText(phone, cmd === "pause" ? `הבוט הושתק מול ${target}` : `הבוט חזר לענות ל-${target}`);
  }

  await withLock(phone, async () => {
    const state = await loadState(phone);
    if (state.paused) return;
    const send = channel(phone);
    try {
      if (input.media === "image" || input.media === "document") {
        await send.text("תודה! 🙏 וואטסאפ מקטין את איכות התמונות, אז עדיף להעלות אותן כאן, באיכות מלאה:\n" + uploadUrl(phone));
      } else {
        await handle({ phone, state, send }, input);
      }
    } catch (err) {
      console.error(err);
      await sendText(phone, "אופס, משהו השתבש אצלי. נסה שוב בעוד רגע 🙏");
    } finally {
      await saveState(phone, state);
    }
  });
}

// ---------- דף העלאת תמונות ----------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } });

app.get("/upload/:token", (req, res) => {
  if (!phoneFromToken(req.params.token)) return res.status(404).send("קישור לא תקין");
  res.type("html").send(uploadPage(config.businessName));
});

app.post("/upload/:token", upload.single("photo"), async (req, res) => {
  const phone = phoneFromToken(req.params.token);
  if (!phone || !req.file) return res.status(400).send("bad request");
  const ok = await withLock(phone, async () => {
    const state = await loadState(phone);
    if (state.photos.length >= config.album.maxPhotos) return false;
    const stored = await storeImage(phone, req.file.buffer, state, "upload");
    if (stored) await saveState(phone, state);
    return stored;
  });
  ok ? res.sendStatus(200) : res.status(422).send("הקובץ לא נקלט (פורמט לא נתמך או שהגעת למקסימום)");
});

app.post("/upload/:token/done", async (req, res) => {
  const phone = phoneFromToken(req.params.token);
  if (!phone) return res.sendStatus(404);
  res.sendStatus(200);
  await withLock(phone, async () => {
    const state = await loadState(phone);
    if (!state.paused) await afterPhotosMenu(channel(phone), state).catch((e) => console.error(e));
  });
});

app.get("/", (_req, res) => res.send("album agent is running"));

if (config.uploadSecret === "change-me") {
  console.warn("⚠️  UPLOAD_SECRET לא הוגדר. הגדר מחרוזת אקראית ארוכה לפני עלייה לאוויר.");
}
if (!config.whatsapp.appSecret) {
  console.warn("⚠️  WHATSAPP_APP_SECRET לא הוגדר. לא ניתן לוודא שההודעות מגיעות מ-Meta.");
}
app.listen(config.port, () => console.log(`listening on :${config.port}`));
