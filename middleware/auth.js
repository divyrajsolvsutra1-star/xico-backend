import { createHmac, timingSafeEqual } from "node:crypto";
import { User } from "../models/User.js";
import { verifyPassword } from "../services/passwords.js";

const COOKIE_NAME = "xico_session";
const SESSION_SECONDS = 12 * 60 * 60;

function getSessionSecret() {
  const secret = process.env.AUTH_SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

function sign(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function cookieValue(request) {
  const match = request.headers.cookie?.match(
    new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]*)`),
  );
  return match?.[1] || "";
}

function getSession(request) {
  const secret = getSessionSecret();
  if (!secret) return null;

  const [payload, signature, extra] = cookieValue(request).split(".");
  if (
    extra !== undefined ||
    !payload ||
    !/^[\da-f]{64}$/i.test(signature || "")
  ) {
    return null;
  }

  const actual = Buffer.from(signature, "hex");
  const expected = Buffer.from(sign(payload, secret), "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  let session;
  try {
    session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (
    typeof session?.userId !== "string" ||
    typeof session?.email !== "string" ||
    !Number.isSafeInteger(session?.expiresAt) ||
    session.expiresAt <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }
  return { email: session.email, userId: session.userId };
}

export function requireAuth(request, response, next) {
  if (!getSessionSecret()) {
    return response.status(503).json({ error: "Authentication is not configured." });
  }
  const session = getSession(request);
  if (!session) {
    return response.status(401).json({ error: "Authentication required." });
  }
  request.authUser = session;
  return next();
}

export async function login(request, response) {
  const secret = getSessionSecret();
  if (!secret) {
    return response.status(503).json({ error: "Authentication is not configured." });
  }

  const email = String(request.body?.email || "").trim().toLowerCase();
  const password = String(request.body?.password || "");
  const user = await User.findOne({ email });
  if (!user || !(await verifyPassword(password, user))) {
    return response.status(401).json({ error: "Invalid email or password." });
  }

  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({
      userId: String(user._id),
      email: user.email,
      expiresAt,
    }),
  ).toString("base64url");
  const secure = process.env.NODE_ENV === "production";
  response.cookie(
    COOKIE_NAME,
    `${payload}.${sign(payload, secret)}`,
    {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_SECONDS * 1000,
    },
  );
  return response.json({ user: { email: user.email } });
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
  const session = getSession(request);
  return response.json({
    user: session ? { email: session.email } : null,
  });
}
