// שליחה וקבלה מול WhatsApp Cloud API של Meta
import crypto from "node:crypto";
import { config } from "./config.js";

const { token, phoneNumberId, apiVersion, appSecret } = config.whatsapp;
const graph = (p) => `https://graph.facebook.com/${apiVersion}/${p}`;

async function post(path, body, isJson = true) {
  const res = await fetch(graph(path), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, ...(isJson ? { "Content-Type": "application/json" } : {}) },
    body: isJson ? JSON.stringify(body) : body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${JSON.stringify(json.error || json)}`);
  return json;
}

export function sendText(to, text) {
  return post(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body: text.slice(0, 4096), preview_url: true },
  });
}

/** מעלה קובץ לשרתי WhatsApp ושולח אותו כמסמך */
export async function sendDocument(to, buffer, filename, caption, mime = "application/pdf") {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([buffer], { type: mime }), filename);
  const { id } = await post(`${phoneNumberId}/media`, form, false);
  return post(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "document",
    document: { id, filename, caption: caption?.slice(0, 1024) },
  });
}

/** סימון "נקרא" על הודעה נכנסת */
export function markRead(messageId) {
  return post(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
  }).catch(() => {});
}

/** בדיקה שה-webhook באמת נשלח מ-Meta */
export function verifySignature(rawBody, header) {
  if (!appSecret) return true; // ללא App Secret לא ניתן לבדוק (מומלץ להגדיר)
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const given = header.slice(7);
  return given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

/** הודעה עם עד 3 כפתורים. buttons: [{ id, title }] (כותרת עד 20 תווים) */
export function sendButtons(to, body, buttons) {
  return post(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })),
      },
    },
  });
}

/** תפריט רשימה עם עד 10 אפשרויות. rows: [{ id, title, description? }] */
export function sendList(to, body, buttonLabel, rows) {
  return post(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 4096) },
      action: {
        button: buttonLabel.slice(0, 20),
        sections: [{
          title: "אפשרויות",
          rows: rows.slice(0, 10).map((r) => ({
            id: r.id,
            title: r.title.slice(0, 24),
            ...(r.description ? { description: r.description.slice(0, 72) } : {}),
          })),
        }],
      },
    },
  });
}
