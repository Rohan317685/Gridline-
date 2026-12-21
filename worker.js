import { DurableObject } from "cloudflare:workers";
import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { createHash } from "node:crypto";

const digest = (s) => createHash("sha256").update(s).digest();
const reply = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const error = (message, status = 400) => reply({ message }, status);
const ttl = 7 * 86400;
const cookie = (token, seconds) =>
  "__Host-gridline=" +
  token +
  "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" +
  seconds;

export default {
  async fetch(req, env) {
    const { origin, pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (
      ![
        "https://gridline.r0han.dev",
        "http://localhost:8787",
        "http://localhost",
      ].includes(origin) ||
      req.method !== "POST" ||
      req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return error("Invalid request", 403);
    if (
      pathname.startsWith("/api/auth/") &&
      !(
        await env.AUTH_LIMIT.limit({
          key: req.headers.get("CF-Connecting-IP") || "local",
        })
      ).success
    )
      return error("Try again in a minute.", 429);
    const length = Number(req.headers.get("content-length"));
    if (
      !length ||
      length > (pathname === "/api/save" ? 8 * 1024 * 1024 : 65536)
    )
      return error(
        "Inventory exceeds 8 MiB including encoded attachments.",
        413,
      );
    return env.STORE.getByName("gridline").fetch(req);
  },
};

export class Gridline extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, revision INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS keys(id TEXT PRIMARY KEY, owner TEXT, pub BLOB, counter INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(hash BLOB PRIMARY KEY, owner TEXT, expires INTEGER);
 CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY, challenge TEXT, action TEXT, name TEXT, owner TEXT, expires INTEGER);
 CREATE TABLE IF NOT EXISTS chunks(owner TEXT, pos INTEGER, body TEXT, PRIMARY KEY(owner,pos));`);
  }
  async fetch(req) {
    const url = new URL(req.url);
    const rpID = url.hostname;
    const path = url.pathname;
    const sql = (...args) => this.sql.exec(...args).toArray();
    const data = await req.json().catch(() => null);
    if (!data || typeof data !== "object") return error("Invalid data");
    const hash = digest(
      req.headers
        .get("cookie")
        ?.match(/(?:^|;\s*)__Host-gridline=([^;]+)/)?.[1] || "",
    );
    const now = Date.now();
    const [user] = sql(
      "SELECT users.* FROM users JOIN sessions ON users.id=sessions.owner WHERE hash=? AND expires>?",
      hash,
      now,
    );
    if (path === "/api/logout") {
      sql("DELETE FROM sessions WHERE hash=?", hash);
      return reply({}, 200, cookie("", 0));
    }
    if (path === "/api/auth/start") {
      const { action } = data;
      if (!["register", "login", "add"].includes(action))
        return error("Invalid action");
      if (action === "add" && !user) return error("Sign in first", 401);
      const name = action === "register" ? data.name : user?.name || "";
      if (action === "register") {
        if (typeof name !== "string" || !/^[a-zA-Z0-9_-]{3,32}$/.test(name))
          return error("Use 3–32 letters, digits, underscores or hyphens.");
        if (sql("SELECT id FROM users WHERE name=?", name).length)
          return error("Username taken.", 409);
      }
      const owner = action === "add" ? user.id : crypto.randomUUID();
      const options =
        action === "login"
          ? await generateAuthenticationOptions({
              rpID,
              userVerification: "required",
            })
          : await generateRegistrationOptions({
              rpID,
              rpName: "Gridline",
              userName: name,
              userID: new TextEncoder().encode(owner),
              authenticatorSelection: {
                residentKey: "required",
                userVerification: "required",
              },
              excludeCredentials: sql(
                "SELECT id FROM keys WHERE owner=?",
                owner,
              ),
            });
      const id = crypto.randomUUID();
      sql("DELETE FROM challenges WHERE expires<?", now);
      sql("DELETE FROM sessions WHERE expires<?", now);
      sql(
        "INSERT INTO challenges VALUES(?,?,?,?,?,?)",
        id,
        options.challenge,
        action,
        name,
        owner,
        now + 180000,
      );
      return reply({ id, options });
    }
    if (path === "/api/auth/finish") {
      const [pending] = sql(
        "DELETE FROM challenges WHERE id=? AND expires>? RETURNING *",
        String(data.id),
        now,
      );
      if (!pending) return error("Sign-in request expired. Try again.");
      const { action, name } = pending;
      let owner = pending.owner;
      const response = data.response;
      const check = {
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin:
          url.hostname === "localhost" ? "http://localhost:8787" : url.origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      };
      try {
        if (action === "login") {
          const [key] = sql("SELECT * FROM keys WHERE id=?", response.id);
          if (!key) return error("Passkey not recognized.", 401);
          const result = await verifyAuthenticationResponse({
            ...check,
            credential: {
              id: key.id,
              publicKey: new Uint8Array(key.pub),
              counter: key.counter,
            },
          });
          if (!result.verified) return error("Sign-in failed.", 401);
          owner = key.owner;
          sql(
            "UPDATE keys SET counter=max(counter,?) WHERE id=?",
            result.authenticationInfo.newCounter,
            key.id,
          );
        } else {
          if (action === "add" && user?.id !== owner)
            return error("Sign in again.", 401);
          const result = await verifyRegistrationResponse(check);
          if (!result.verified) return error("Passkey verification failed.");
          const key = result.registrationInfo.credential;
          this.ctx.storage.transactionSync(() => {
            if (action === "register")
              sql("INSERT INTO users(id,name) VALUES(?,?)", owner, name);
            sql(
              "INSERT INTO keys VALUES(?,?,?,?)",
              key.id,
              owner,
              key.publicKey,
              key.counter,
            );
          });
        }
      } catch {
        return error("Could not verify this passkey. Please try again.", 401);
      }
      const token = crypto.randomUUID();
      sql("DELETE FROM sessions WHERE hash=?", hash);
      sql(
        "INSERT INTO sessions VALUES(?,?,?)",
        digest(token),
        owner,
        now + ttl * 1000,
      );
      return reply({}, 200, cookie(token, ttl));
    }
    if (!user) return error("Sign in again to continue.", 401);
    if (path === "/api/load") {
      const content = sql(
        "SELECT body FROM chunks WHERE owner=? ORDER BY pos",
        user.id,
      )
        .map((c) => c.body)
        .join("");
      return reply({ ...user, parts: content ? JSON.parse(content) : [] });
    }
    if (path === "/api/save") {
      if (data.id !== user.id || data.revision !== user.revision)
        return error("Account or stock changed. Reload before saving.", 409);
      if (!Array.isArray(data.parts)) return error("Expected inventory");
      const body = JSON.stringify(data.parts);
      this.ctx.storage.transactionSync(() => {
        sql("DELETE FROM chunks WHERE owner=?", user.id);
        // Keep each SQLite row below the 2 MB limit, including Unicode text.
        let start = 0;
        while (start < body.length) {
          let end = Math.min(body.length, start + 400000);
          if (/[\uD800-\uDBFF]/.test(body[end - 1])) end--;
          sql(
            "INSERT INTO chunks VALUES(?,?,?)",
            user.id,
            start,
            body.slice(start, end),
          );
          start = end;
        }
        sql("UPDATE users SET revision=revision+1 WHERE id=?", user.id);
      });
      return reply({ revision: user.revision + 1 });
    }
    return error("Unknown route", 404);
  }
}
