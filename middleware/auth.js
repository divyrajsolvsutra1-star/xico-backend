import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "xico_session";
const SESSION_SECONDS = 12 * 60 * 60;

function getAuthConfig() {
  const email = process.env.AUTH_EMAIL?.trim().toLowerCase();
  const password = process.env.AUTH_PASSWORD;
  const secret = process.env.AUTH_SESSION_SECRET;
  return email && password && secret && secret.length >= 32
    ? { email, password, secret }
    : null;
}

function equalStrings(left, right) {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function sign(expiresAt, secret) {
  return createHmac("sha256", secret).update(String(expiresAt)).digest("hex");
}

function cookieValue(request) {
  const match = request.headers.cookie?.match(
    new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]*)`),
  );
  return match?.[1] || "";
}

export function isAuthenticated(request) {
  const config = getAuthConfig();
  if (!config) return false;

  const [expiresAtText, signature, extra] = cookieValue(request).split(".");
  const expiresAt = Number(expiresAtText);
  if (
    extra !== undefined ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Math.floor(Date.now() / 1000) ||
    !signature ||
    !/^[\da-f]{64}$/i.test(signature)
  ) {
    return false;
  }

  const actual = Buffer.from(signature, "hex");
  const expected = Buffer.from(sign(expiresAt, config.secret), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function requireAuth(request, response, next) {
  if (!getAuthConfig()) {
    return response.status(503).json({ error: "Authentication is not configured." });
  }
  if (!isAuthenticated(request)) {
    return response.status(401).json({ error: "Authentication required." });
  }
  return next();
}

export function login(request, response) {
  const config = getAuthConfig();
  if (!config) {
    return response.status(503).json({ error: "Authentication is not configured." });
  }

  const email = String(request.body?.email || "").trim().toLowerCase();
  const password = String(request.body?.password || "");
  const emailMatches = equalStrings(email, config.email);
  const passwordMatches = equalStrings(password, config.password);
  const valid = emailMatches && passwordMatches;
  if (!valid) {
    return response.status(401).json({ error: "Invalid email or password." });
  }

  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const secure = process.env.NODE_ENV === "production";
  response.cookie(
    COOKIE_NAME,
    `${expiresAt}.${sign(expiresAt, config.secret)}`,
    {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_SECONDS * 1000,
    },
  );
  return response.json({ user: { email: config.email } });
}

export function logout(_request, response) {
  response.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return response.json({ ok: true });
}

export function currentUser(request, response) {
  const config = getAuthConfig();
  const user = config && isAuthenticated(request) ? { email: config.email } : null;
  return response.json({ user });
}
