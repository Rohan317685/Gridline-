import { TOTP, Secret } from "otpauth";
import { randomBytes, createHash } from "node:crypto";

const hashCode = (value) => createHash("sha256").update(value).digest();
const step = (now) => Math.floor(now / 30000);
function verify(secret, code, now) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const delta = new TOTP({ secret }).validate({
    token: code,
    timestamp: now,
    window: 1,
  });
  return delta === null ? null : step(now) + delta;
}

// These operations run synchronously inside the same Durable Object as sessions.
export const schema = `
CREATE TABLE IF NOT EXISTS factors(owner TEXT PRIMARY KEY, secret TEXT, last INTEGER);
CREATE TABLE IF NOT EXISTS enrollment(owner TEXT PRIMARY KEY, session BLOB, secret TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS recovery(owner TEXT, digest BLOB, PRIMARY KEY(owner,digest));
CREATE TABLE IF NOT EXISTS pendingLogin(ticket BLOB PRIMARY KEY, owner TEXT, attempts INTEGER, expires INTEGER);
`;
export function factors(sql, now) {
  const enabled = (owner) =>
    sql("SELECT 1 FROM factors WHERE owner=?", owner).length > 0;
  function clear(owner) {
    sql("DELETE FROM pendingLogin WHERE owner=?", owner);
    sql("DELETE FROM recovery WHERE owner=?", owner);
    sql("DELETE FROM enrollment WHERE owner=?", owner);
    sql("DELETE FROM challenges WHERE owner=?", owner);
    sql("DELETE FROM sessions WHERE owner=?", owner);
  }
  function accept(owner, code) {
    if (typeof code !== "string") return false;
    const [row] = sql("SELECT secret,last FROM factors WHERE owner=?", owner);
    if (!row) return false;
    const tick = verify(row.secret, code, now);
    if (tick !== null && tick > row.last) {
      sql("UPDATE factors SET last=? WHERE owner=?", tick, owner);
      return true;
    }
    return (
      sql(
        "DELETE FROM recovery WHERE owner=? AND digest=? RETURNING 1",
        owner,
        hashCode(code.toUpperCase()),
      ).length === 1
    );
  }
  return {
    enabled,
    begin(user, session) {
      const secret = new Secret({ size: 20 }).base32;
      sql("DELETE FROM enrollment WHERE expires<=?", now);
      sql(
        "INSERT OR REPLACE INTO enrollment VALUES(?,?,?,?)",
        user.id,
        session,
        secret,
        now + 600000,
      );
      return {
        secret,
        uri: new TOTP({
          secret,
          label: user.name,
          issuer: "Gridline",
        }).toString(),
      };
    },
    enable(owner, session, code) {
      const [setup] = sql(
        "SELECT secret FROM enrollment WHERE owner=? AND session=? AND expires>?",
        owner,
        session,
        now,
      );
      if (!setup) return null;
      const tick = verify(setup.secret, code, now);
      if (tick === null) return null;
      clear(owner);
      sql("INSERT INTO factors VALUES(?,?,?)", owner, setup.secret, tick);
      return Array.from({ length: 8 }, () => {
        const token = randomBytes(8).toString("hex").toUpperCase();
        sql("INSERT INTO recovery VALUES(?,?)", owner, hashCode(token));
        return token;
      });
    },
    disable(owner, code) {
      if (!accept(owner, code)) return false;
      clear(owner);
      sql("DELETE FROM factors WHERE owner=?", owner);
      return true;
    },
    challenge(owner) {
      const ticket = crypto.randomUUID();
      sql("DELETE FROM pendingLogin WHERE expires<=?", now);
      sql(
        "INSERT INTO pendingLogin VALUES(?,?,5,?)",
        hashCode(ticket),
        owner,
        now + 180000,
      );
      return ticket;
    },
    finish(ticket, code) {
      if (typeof ticket !== "string") return;
      const hash = hashCode(ticket);
      const [pending] = sql(
        "UPDATE pendingLogin SET attempts=attempts-1 WHERE ticket=? AND attempts>0 AND expires>? RETURNING owner",
        hash,
        now,
      );
      if (!pending || !accept(pending.owner, code)) return;
      sql("DELETE FROM pendingLogin WHERE ticket=?", hash);
      return pending.owner;
    },
  };
}
