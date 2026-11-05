import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { one, run } from "./db.js";
import { HttpError, now } from "./core.js";

export const COOKIE = "encore_session";
export const SECRET = () => process.env.SESSION_SECRET || "dev-only-secret-change-me";
const TTL_SECONDS = 60 * 60 * 24 * 7;

export const hashPassword = (pw) => bcrypt.hashSync(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compareSync(pw, hash);

export function issueToken(user) {
  return jwt.sign({ uid: user.id, role: user.role }, SECRET(), { expiresIn: TTL_SECONDS });
}
export function setSession(res, user) {
  res.cookie(COOKIE, issueToken(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "1",
    maxAge: TTL_SECONDS * 1000,
    path: "/",
  });
}
export const clearSession = (res) => res.clearCookie(COOKIE, { path: "/" });

export const publicUser = (u) =>
  u && {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    phone: u.phone,
    city: u.city,
    isDemo: !!u.is_demo,
    createdAt: u.created_at,
  };

// Attach the signed-in user (if any) to the request.
export function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { uid } = jwt.verify(token, SECRET());
      const user = one("SELECT * FROM users WHERE id = ?", uid);
      if (user && user.status === "active") req.user = user;
    } catch {
      /* expired or forged: treat as signed out */
    }
  }
  next();
}
export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, "Please sign in."));
  next();
}
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, "Please sign in."));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, "You do not have access to this."));
  next();
};

export function touchLogin(userId) {
  run("UPDATE users SET last_login_at = ? WHERE id = ?", now(), userId);
}
