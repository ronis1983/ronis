// קישור העלאה אישי לכל לקוח: <phone>.<חתימה>. אי אפשר לנחש קישור של לקוח אחר.
import crypto from "node:crypto";
import { config } from "./config.js";

const sign = (phone) =>
  crypto.createHmac("sha256", config.uploadSecret).update(phone).digest("base64url").slice(0, 22);

export const uploadUrl = (phone) => `${config.publicUrl}/upload/${phone}.${sign(phone)}`;

export function phoneFromToken(token) {
  const [phone, sig] = String(token).split(".");
  if (!/^\d{6,16}$/.test(phone || "") || !sig) return null;
  const expected = sign(phone);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    ? phone
    : null;
}
