import assert from "node:assert/strict";

process.env.AUTH_EMAIL = "owner@example.com";
process.env.AUTH_PASSWORD = "test-password";
process.env.AUTH_SESSION_SECRET = "test-session-secret-with-at-least-32-chars";

const { default: app } = await import("../app.js");
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  return {
    response,
    data: await response.json(),
  };
}

try {
  const currentUserWithoutSession = await request("/api/auth/me");
  assert.equal(currentUserWithoutSession.data.user, null);

  const unauthenticated = await request("/api/bootstrap");
  assert.equal(unauthenticated.response.status, 401);

  const invalidLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "owner@example.com", password: "wrong" }),
  });
  assert.equal(invalidLogin.response.status, 401);

  const validLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "OWNER@example.com",
      password: "test-password",
    }),
  });
  assert.equal(validLogin.response.status, 200);
  const cookie = validLogin.response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith("xico_session="));
  assert.match(validLogin.response.headers.get("set-cookie"), /HttpOnly/i);

  const currentUser = await request("/api/auth/me", {
    headers: { Cookie: cookie },
  });
  assert.equal(currentUser.data.user.email, "owner@example.com");

  const logout = await request("/api/auth/logout", { method: "POST" });
  assert.equal(logout.data.ok, true);

  const tamperedSession = await request("/api/auth/me", {
    headers: { Cookie: `${cookie}tampered` },
  });
  assert.equal(tamperedSession.data.user, null);
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

console.log("AUTHENTICATION TESTS PASSED");
