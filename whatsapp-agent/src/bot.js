// הבוט: תפריטים, תשובות מוכנות ופקודות. בלי AI, בלי עלות.
import fs from "node:fs/promises";
import { content } from "./content.js";
import { config } from "./config.js";
import { uploadUrl } from "./upload-link.js";
import { importFromLink } from "./importer.js";
import { previewAlbum, renderFinal } from "./album.js";
import { clearPhotos } from "./store.js";

const BG = { white: "לבן", cream: "שמנת", black: "שחור" };
const BG_WORDS = { "לבן": "white", "שמנת": "cream", "קרם": "cream", "שחור": "black" };

// ---------- תפריטים ----------
function mainMenu(send, text = content.welcome.replace("{business}", config.businessName)) {
  return send.list(text, "תפריט", [
    { id: "new_album", title: "📸 עיצוב אלבום", description: "מעלים תמונות ומקבלים עיצוב" },
    ...content.faq.map((f) => ({ id: f.id, title: f.title })),
    { id: "human", title: "🙋 לדבר עם נציג" },
  ]);
}

export function afterPhotosMenu(send, state) {
  return send.buttons(
    `יש לי ${state.photos.length} תמונות 📸\nאפשר להוסיף עוד, להוסיף כותרת לכריכה (שמות, תאריך), או להתחיל לעצב.`,
    [
      { id: "design", title: "🎨 לעצב עכשיו" },
      { id: "set_title", title: "✏️ כותרת לכריכה" },
      { id: "new_album", title: "➕ להוסיף תמונות" },
    ],
  );
}

function editMenu(send, plan) {
  const skipped = plan.skipped.length
    ? `\nדילגתי על ${plan.skipped.length} תמונות (מטושטשות או כפולות): ${plan.skipped.map((i) => i + 1).join(", ")}. כדי להחזיר, כתוב "החזר" ואת המספר.`
    : "";
  return send.list(
    `הנה העיצוב 👆 על כל תמונה יש מספר.${skipped}\n\n` +
      "אפשר לכתוב לי:\n• הסר 12 (או: הסר 3, 8, 15)\n• החזר 12\n• כריכה 7\n• כותרת דנה ויואב\n\nאו לבחור מהתפריט:",
    "שינויים ואישור",
    [
      { id: "approve", title: "✅ מאשר את האלבום", description: "שולח לעסק להדפסה" },
      { id: "shuffle", title: "🔀 עיצוב אחר", description: "סידור עמודים שונה מאותן תמונות" },
      { id: "bg_white", title: "⬜ רקע לבן" },
      { id: "bg_cream", title: "🟫 רקע שמנת" },
      { id: "bg_black", title: "⬛ רקע שחור" },
      { id: "set_title", title: "✏️ כותרת לכריכה" },
      { id: "new_album", title: "➕ להוסיף תמונות" },
      { id: "start_over", title: "🗑 להתחיל מאפס" },
      { id: "human", title: "🙋 לדבר עם נציג" },
    ],
  );
}

// ---------- פעולות ----------
async function design(ctx) {
  const { state, send } = ctx;
  if (state.photos.length < 2) {
    await send.text("צריך לפחות 2 תמונות כדי לעצב 🙂");
    return startAlbum(ctx);
  }
  await send.text(`מעצב ${state.photos.length} תמונות ⏳ זה ייקח דקה-שתיים`);
  const plan = await previewAlbum(ctx.phone, state, send);
  return editMenu(send, plan);
}

function startAlbum({ phone, send }) {
  return send.text(
    "מעולה! 🎉 יש שתי דרכים להביא את התמונות:\n\n" +
      `1️⃣ להעלות כאן, באיכות מלאה:\n${uploadUrl(phone)}\n\n` +
      "2️⃣ לשלוח לי קישור לתיקייה (Google Drive, Dropbox או קובץ ZIP)\n\n" +
      "כשתסיים, אשאל אם להתחיל לעצב.",
  );
}

async function approve(ctx) {
  const { phone, state, send } = ctx;
  if (!state.plan) return send.text("עוד לא עיצבנו אלבום 🙂");
  await send.text("תודה! 🙏 האלבום נשלח לעסק, ונחזור אליך בהקדם לגבי הדפסה ותשלום.");
  try {
    const file = await renderFinal(phone, state);
    const buf = await fs.readFile(file);
    await send.owner(`✅ לקוח ${phone} אישר את האלבום (גרסה ${state.version}, ${state.plan.spreads.length} ספרדים). קובץ דפוס: ${file}`);
    if (buf.length < 95 * 1024 * 1024) await send.ownerDocument(buf, `album-${phone}-print.pdf`);
  } catch (err) {
    console.error("final render failed:", err);
    await send.owner(`✅ לקוח ${phone} אישר את האלבום, אבל יצירת קובץ הדפוס נכשלה: ${err.message}`);
  }
}

const parseNumbers = (s) => (s.match(/\d+/g) || []).map((n) => Number(n) - 1);

/** פקודות טקסט לשינוי העיצוב. מחזיר true אם זוהתה פקודה. */
async function textCommand(ctx, text) {
  const { state, send } = ctx;
  const o = state.options;
  const n = state.photos.length;
  let m;

  if ((m = text.match(/^(?:הסר|תסיר|תוריד|הורד|מחק)\s+(.+)/))) {
    const nums = parseNumbers(m[1]).filter((i) => i >= 0 && i < n);
    if (!nums.length) { await send.text(`לא מצאתי מספרי תמונות. יש תמונות 1 עד ${n}.`); return true; }
    o.excluded = [...new Set([...o.excluded, ...nums])];
    o.forced = (o.forced || []).filter((i) => !nums.includes(i));
    if (nums.includes(o.cover)) o.cover = null;
  } else if ((m = text.match(/^(?:החזר|תחזיר)\s+(.+)/))) {
    const nums = parseNumbers(m[1]);
    o.excluded = o.excluded.filter((i) => !nums.includes(i));
    // גם תמונה שהמערכת דילגה עליה (מטושטשת/כפולה) תיכנס
    o.forced = [...new Set([...(o.forced || []), ...nums])];
  } else if ((m = text.match(/^(?:כריכה|לכריכה|תמונת כריכה)\s+(\d+)/))) {
    const i = Number(m[1]) - 1;
    if (i < 0 || i >= n) { await send.text(`יש תמונות 1 עד ${n}.`); return true; }
    o.cover = i;
    o.excluded = o.excluded.filter((x) => x !== i);
  } else if ((m = text.match(/^כותרת\s*[:\-]?\s*([\s\S]+)/))) {
    [o.title, o.subtitle = ""] = m[1].trim().split("\n").map((s) => s.trim());
  } else if ((m = text.match(/^רקע\s+(\S+)/)) && BG_WORDS[m[1]]) {
    o.background = BG_WORDS[m[1]];
  } else {
    return false;
  }
  if (!state.plan) {
    await send.text("רשמתי 👍");
    await afterPhotosMenu(send, state);
    return true;
  }
  await design(ctx);
  return true;
}

function matchFaq(text) {
  const t = text.toLowerCase();
  return content.faq.find((f) => f.keywords.some((k) => t.includes(k.toLowerCase())));
}

// ---------- נקודת הכניסה ----------
/**
 * input: { text, id } - id מגיע כשהלקוח לחץ על כפתור או בחר מתפריט
 * ctx:   { phone, state, send: { text, buttons, list, document, owner, ownerDocument } }
 */
export async function handle(ctx, { text = "", id = "" }) {
  const { phone, state, send } = ctx;
  text = text.trim();

  // מחכים לכותרת
  if (state.stage === "awaiting_title" && text && !id) {
    state.stage = null;
    [state.options.title, state.options.subtitle = ""] = text.split("\n").map((s) => s.trim());
    await send.text(`הכותרת: "${state.options.title}"${state.options.subtitle ? ` / "${state.options.subtitle}"` : ""} 👍`);
    return state.plan ? design(ctx) : afterPhotosMenu(send, state);
  }

  // כפתורים ותפריטים
  if (id) {
    state.stage = null;
    const faq = content.faq.find((f) => f.id === id);
    if (faq) return send.buttons(faq.answer, [{ id: "new_album", title: "📸 עיצוב אלבום" }, { id: "menu", title: "📋 תפריט" }]);
    switch (id) {
      case "menu": return mainMenu(send, "מה תרצה לעשות?");
      case "new_album": return startAlbum(ctx);
      case "design": return design(ctx);
      case "shuffle": state.options.seed += 1; return design(ctx);
      case "bg_white": case "bg_cream": case "bg_black":
        state.options.background = id.slice(3);
        await send.text(`רקע ${BG[state.options.background]} 👍`);
        return state.plan ? design(ctx) : afterPhotosMenu(send, state);
      case "set_title":
        state.stage = "awaiting_title";
        return send.text("כתוב את הכותרת לכריכה ✏️\nאפשר שתי שורות, למשל:\nדנה ויואב\n12.09.2026");
      case "approve": return approve(ctx);
      case "start_over":
        return send.buttons("בטוח? כל התמונות והעיצוב יימחקו.", [
          { id: "start_over_yes", title: "כן, למחוק" }, { id: "menu", title: "ביטול" },
        ]);
      case "start_over_yes":
        await clearPhotos(phone);
        Object.assign(state, { photos: [], plan: null, version: 0, options: { title: "", subtitle: "", background: "white", cover: null, excluded: [], seed: 1 } });
        await send.text("נמחק 🗑");
        return startAlbum(ctx);
      case "human":
        await send.owner(`🙋 לקוח ${phone} מבקש לדבר איתך.`);
        return send.text("העברתי לבעל העסק, הוא יחזור אליך בהקדם 🙏");
    }
  }

  // קישור לתיקיית תמונות
  const url = text.match(/https?:\/\/\S+/)?.[0];
  if (url) {
    await send.text("מוריד את התמונות מהקישור ⏳");
    try {
      const r = await importFromLink(phone, url, state, config.album.maxPhotos);
      if (!r.added) {
        return send.text("לא מצאתי תמונות בקישור 😕\nודא שהתיקייה משותפת ל'כל מי שיש לו את הקישור', או השתמש בקישור ההעלאה:\n" + uploadUrl(phone));
      }
      await send.text(`הורדתי ${r.added} תמונות ✅${r.skipped ? ` (${r.skipped} קבצים לא נקלטו)` : ""}`);
      return afterPhotosMenu(send, state);
    } catch (err) {
      return send.text(`לא הצלחתי להוריד מהקישור: ${err.message}\nאפשר להעלות כאן במקום:\n${uploadUrl(phone)}`);
    }
  }

  // פקודות עריכה
  if (text && (await textCommand(ctx, text))) return;

  // שאלות נפוצות לפי מילות מפתח
  const faq = text && matchFaq(text);
  if (faq) return send.buttons(faq.answer, [{ id: "new_album", title: "📸 עיצוב אלבום" }, { id: "menu", title: "📋 תפריט" }]);

  // כל השאר: תפריט ראשי
  return mainMenu(send);
}
