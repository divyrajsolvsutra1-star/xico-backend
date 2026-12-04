import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../services/passwords.js";

const user = await hashPassword("test-password");
assert.notEqual(user.passwordHash, "test-password");
assert.equal(
  await verifyPassword("test-password", user),
  true,
);
assert.equal(await verifyPassword("incorrect-password", user), false);

const secondHash = await hashPassword("test-password");
assert.notEqual(secondHash.passwordSalt, user.passwordSalt);

console.log("PASSWORD HASH TESTS PASSED");
