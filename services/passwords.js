import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const HASH_BYTES = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, HASH_BYTES);
  return { passwordSalt: salt, passwordHash: hash.toString("hex") };
}

export async function verifyPassword(password, user) {
  if (!/^[\da-f]{128}$/i.test(user.passwordHash)) return false;

  const expected = Buffer.from(user.passwordHash, "hex");
  const actual = await scrypt(password, user.passwordSalt, expected.length);
  return timingSafeEqual(actual, expected);
}
