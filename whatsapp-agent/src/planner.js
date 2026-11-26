// Claude מסתכל על התמונות ומחליט על עיצוב האלבום: סדר, חלוקה לספרדים, תבנית לכל ספרד.
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { LAYOUTS, LAYOUT_NAMES, describeLayouts } from "./layouts.js";
import { config } from "./config.js";

const client = new Anthropic();

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "subtitle", "background", "cover_photo", "spreads", "summary"],
  properties: {
    title: { type: "string", description: "כותרת לכריכה (יכולה להיות ריקה)" },
    subtitle: { type: "string", description: "שורה שנייה בכריכה, למשל תאריך (יכולה להיות ריקה)" },
    background: { type: "string", enum: ["white", "cream", "black"] },
    cover_photo: { type: "integer", description: "מספר התמונה לכריכה" },
    spreads: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["layout", "photos"],
        properties: {
          layout: { type: "string", enum: LAYOUT_NAMES },
          photos: { type: "array", items: { type: "integer" } },
        },
      },
    },
    summary: { type: "string", description: "הסבר קצר בעברית ללקוח על העיצוב שנבחר, 2-3 משפטים" },
  },
};

const SYSTEM = `אתה מעצב אלבומי תמונות מקצועי. תקבל תמונות ממוספרות (#0, #1, ...) ותבנה תוכנית עיצוב לאלבום.

תבניות העימוד הזמינות לכל ספרד (שני עמודים פתוחים):
${describeLayouts()}

כללים:
- כל ספרד חייב לקבל בדיוק את מספר התמונות שהתבנית דורשת, לפי הסדר של החלונות בתבנית.
- השתמש בכל תמונה טובה פעם אחת לכל היותר. דלג על תמונות מטושטשות, כפולות כמעט זהות או לא מוצלחות.
- ספר סיפור: סדר כרונולוגי או לפי רצף האירוע, קבץ רגעים קשורים יחד.
- תן לתמונות החזקות ביותר מקום גדול (panorama, single_hero, עמוד מלא). תמונה לרוחב מתאימה ל-panorama; תמונות לאורך מתאימות ל-three_columns ולחלונות צרים.
- גוון בתבניות, אל תחזור על אותה תבנית יותר מפעמיים ברצף.
- בחר תמונה מרשימה לכריכה. היא יכולה להופיע גם בפנים.
- התאם את מספר הספרדים לכמות התמונות (בערך 3-6 תמונות לספרד בממוצע).
- כותרת: השתמש במה שהלקוח ביקש. אם לא ביקש, השאר ריק.`;

// הקטנת תמונה לתצוגה עבור Claude (חוסך טוקנים)
async function thumb(file) {
  const buf = await sharp(file).rotate().resize(640, 640, { fit: "inside" }).jpeg({ quality: 75 }).toBuffer();
  const meta = await sharp(buf).metadata();
  return { data: buf.toString("base64"), orientation: meta.width >= meta.height ? "לרוחב" : "לאורך" };
}

async function photoBlocks(photoPaths) {
  const thumbs = await Promise.all(photoPaths.map(thumb));
  const blocks = [];
  thumbs.forEach((t, i) => {
    blocks.push({ type: "text", text: `#${i} (${t.orientation})` });
    blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: t.data } });
  });
  // מטמון: התמונות זהות בין עיצוב ראשון לתיקונים
  blocks[blocks.length - 1].cache_control = { type: "ephemeral" };
  return blocks;
}

// תיקון תוכנית שלא עומדת בכללים (מספר תמונות לא תואם לתבנית, מספרים לא קיימים)
function sanitize(plan, n) {
  const valid = (i) => Number.isInteger(i) && i >= 0 && i < n;
  plan.cover_photo = valid(plan.cover_photo) ? plan.cover_photo : 0;
  plan.spreads = plan.spreads
    .map((s) => {
      const photos = s.photos.filter(valid);
      const need = LAYOUTS[s.layout]?.slots.length;
      if (need === photos.length) return { layout: s.layout, photos };
      const alt = LAYOUT_NAMES.find((l) => LAYOUTS[l].slots.length === photos.length);
      return alt ? { layout: alt, photos } : null;
    })
    .filter(Boolean);
  return plan;
}

async function callClaude(content) {
  const response = await client.beta.messages.create({
    model: config.model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: { type: "json_schema", schema: PLAN_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined to design this album");
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) throw new Error(`No plan returned (stop_reason: ${response.stop_reason})`);
  return JSON.parse(text);
}

/** עיצוב ראשוני. instructions = בקשות הלקוח (כותרת, סגנון וכו') */
export async function designAlbum(photoPaths, instructions = "") {
  const content = [
    ...(await photoBlocks(photoPaths)),
    { type: "text", text: `בקשות הלקוח: ${instructions || "אין בקשות מיוחדות"}\n\nעצב את האלבום.` },
  ];
  return sanitize(await callClaude(content), photoPaths.length);
}

/** תיקון עיצוב קיים לפי בקשת הלקוח */
export async function reviseAlbum(photoPaths, currentPlan, instructions) {
  const pages = currentPlan.spreads
    .map((s, i) => `ספרד ${i + 1}: ${s.layout}, תמונות ${s.photos.map((p) => "#" + p).join(", ")}`)
    .join("\n");
  const content = [
    ...(await photoBlocks(photoPaths)),
    {
      type: "text",
      text: `זה העיצוב הנוכחי (הכריכה היא עמוד 0, הספרדים ממוספרים מ-1):
${JSON.stringify(currentPlan)}

בתצוגה:
${pages}

הלקוח ביקש את השינויים הבאים: ${instructions}

החזר תוכנית מעודכנת. שנה רק את מה שהלקוח ביקש ושמור על כל השאר כמו שהוא.`,
    },
  ];
  return sanitize(await callClaude(content), photoPaths.length);
}
