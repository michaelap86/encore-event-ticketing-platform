import express from "express";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import { Server as SocketServer } from "socket.io";
import { one } from "./db.js";
import { hub, now } from "./core.js";
import { loadUser, requireAuth, requireRole, COOKIE, SECRET } from "./auth.js";
import { router as publicRouter } from "./routes/public.js";
import { customer, staff } from "./routes/account.js";
import { router as adminRouter } from "./routes/admin.js";
import { errorHandler } from "./routes/common.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        mediaSrc: ["'self'", "blob:"],
        workerSrc: ["'self'", "blob:"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    // the scanner page needs the camera of its own origin
    permissionsPolicy: { features: { camera: ["'self'"] } },
  }));
  app.use(compression());
  app.use(express.json({ limit: "200kb" }));
  app.use(cookieParser());
  app.use("/api", rateLimit({ windowMs: 60_000, limit: 900, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests." } }));
  app.use("/api/auth/login", rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many sign-in attempts. Try again in a minute." } }));
  app.use("/api", loadUser);

  app.get("/api/health", (_req, res) => res.json({ ok: true, time: now() }));
  app.use("/api", publicRouter);
  app.use("/api/me", requireAuth, customer);
  app.use("/api/staff", requireAuth, staff);
  app.use("/api/admin", requireAuth, requireRole("admin"), adminRouter);
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));

  const pub = path.join(here, "..", "public");
  app.use(express.static(pub, { maxAge: "1h", index: false }));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => {
    const index = path.join(pub, "index.html");
    if (fs.existsSync(index)) res.sendFile(index);
    else res.status(200).type("text").send("API is running. Build the web app to see the site.");
  });
  app.use(errorHandler);
  return app;
}

// Live updates: seat changes per event, personal events, and the admin / staff feeds.
export function attachSockets(httpServer) {
  const io = new SocketServer(httpServer, { path: "/socket.io", serveClient: false, cors: { origin: false } });
  hub.io = io;
  io.on("connection", (socket) => {
    let user = null;
    try {
      const cookie = (socket.handshake.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
      if (cookie) {
        const { uid } = jwt.verify(decodeURIComponent(cookie.slice(COOKIE.length + 1)), SECRET());
        user = one("SELECT id, role, status FROM users WHERE id = ?", uid);
        if (user?.status !== "active") user = null;
      }
    } catch { /* anonymous */ }
    socket.join("feed");
    if (user) socket.join(`user:${user.id}`);
    if (user?.role === "admin") socket.join("admin");
    socket.on("watch", (eid) => { if (Number.isInteger(eid)) socket.join(`event:${eid}`); });
    socket.on("unwatch", (eid) => { if (Number.isInteger(eid)) socket.leave(`event:${eid}`); });
  });
  return io;
}
