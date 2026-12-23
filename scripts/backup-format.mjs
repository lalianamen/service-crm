// How a copy of the database looks: lines of JSON, packed, then encrypted. Used by the nightly job and by the restore script.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("CRMB1");
const keyOf = (text) => {
  const key = Buffer.from(text, "base64");
  if (key.length !== 32) throw new Error("BACKUP_KEY must be 32 bytes in base64");
  return key;
};

/** @param {{ name: string, line: unknown }[]} rows @param {string} key @returns {Buffer} */
export function seal(rows, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(key), iv);
  const body = Buffer.concat([cipher.update(gzipSync(rows.map((r) => JSON.stringify([r.name, r.line])).join("\n"))), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

/** Fails when the key is another one or a single byte has changed. @param {Buffer} file @param {string} key @returns {[string, Record<string, unknown>][]} */
export function unseal(file, key) {
  if (!file.subarray(0, 5).equals(MAGIC)) throw new Error("This is not a copy of the CRM");
  const decipher = createDecipheriv("aes-256-gcm", keyOf(key), file.subarray(5, 17));
  decipher.setAuthTag(file.subarray(17, 33));
  const text = gunzipSync(Buffer.concat([decipher.update(file.subarray(33)), decipher.final()])).toString("utf8");
  return text ? text.split("\n").map((line) => JSON.parse(line)) : [];
}

/** Names of copies to delete: older than 30 days, except the first one of each of the last 12 months. @param {string[]} names @param {string} today */
export function outdated(names, today) {
  const ago = (days) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const sorted = names.toSorted();
  return sorted.filter((day) => day < ago(30) && (day < ago(366) || sorted.find((d) => d.slice(0, 7) === day.slice(0, 7)) !== day));
}
