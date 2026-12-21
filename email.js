import { randomInt, createHmac } from "node:crypto";

export const emailSchema = `
 CREATE TABLE IF NOT EXISTS mailboxes(address TEXT PRIMARY KEY,owner TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS mailCodes(id TEXT PRIMARY KEY,address TEXT,owner TEXT,proof BLOB,expires INTEGER, attempts INTEGER);
 CREATE INDEX IF NOT EXISTS mailTime ON mailCodes(expires);`;

// One flow for login and signup. Only a confirmed address can create a user.
// Linking is a separate, authenticated action. It never merges inventories.
export async function requestMail(
  env,
  sql,
  reply,
  error,
  address,
  owner,
  now,
  local,
) {
  address = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (
    address.length > 254 ||
    !/^[-a-z0-9._+%]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(address)
  )
    return error("Enter a valid email address.");
  if (!env.RESEND_API_KEY)
    return error(
      "Email delivery is not configured yet. Use a passkey for now.",
      503,
    );
  if (owner && sql("SELECT 1 FROM mailboxes WHERE owner=?", owner).length)
    return error("This account already has a linked address.");
  sql("DELETE FROM mailCodes WHERE expires<?", now - 86400000);
  if (
    sql(
      "SELECT 1 FROM mailCodes WHERE address=? AND expires>?",
      address,
      now + 540000,
    ).length
  )
    return error("Wait a minute before requesting another code.", 429);
  if (
    sql(
      "SELECT count(*) AS n FROM mailCodes WHERE expires>?",
      now - 86400000 + 600000,
    )[0].n >= 90
  )
    return error(
      "Daily email limit reached. Try a passkey or come back later.",
      429,
    );
  const id = crypto.randomUUID();
  const code = String(randomInt(1000000)).padStart(6, "0");
  sql(
    "INSERT INTO mailCodes VALUES(?,?,?,?,?,5)",
    id,
    address,
    owner,
    proof(env, id, code),
    now + 600000,
  );
  const text =
    "Your Gridline code to " +
    (owner ? "link your address" : "sign in") +
    " is " +
    code +
    ". It expires in 10 minutes. Never share this code. If you did not request it, ignore this email.";
  const payload = {
    from: "Gridline <login@" + (env.MAIL_DOMAIN || "r0han.dev") + ">",
    to: [address],
    subject: "Your Gridline verification code",
    text,
  };
  // The emulator can route to a local test mailbox. Production always uses Resend.
  const endpoint =
    local && env.LOCAL_MAILBOX === "1"
      ? "http://127.0.0.1:8799/"
      : "https://api.resend.com/emails";
  const sent = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization:
        local && env.LOCAL_MAILBOX === "1"
          ? "local"
          : "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!sent?.ok) {
    sql("DELETE FROM mailCodes WHERE id=?", id);
    return error(
      "Email could not be sent. Try a passkey or contact the site owner.",
      503,
    );
  }
  return reply({ id });
}
function proof(env, id, code) {
  return createHmac("sha256", env.RESEND_API_KEY)
    .update(id + ":" + code)
    .digest();
}
export function confirmMail(env, sql, data, owner, now) {
  if (
    !env.RESEND_API_KEY ||
    typeof data.id !== "string" ||
    typeof data.code !== "string"
  )
    return;
  const [pending] = sql(
    "UPDATE mailCodes SET attempts=attempts-1 WHERE id=? AND expires>? AND attempts>0 AND owner=? RETURNING address",
    data.id,
    now,
    owner,
  );
  if (
    !pending ||
    !sql(
      "SELECT 1 FROM mailCodes WHERE id=? AND proof=?",
      data.id,
      proof(env, data.id, data.code),
    ).length
  )
    return;
  const { address } = pending;
  sql("UPDATE mailCodes SET attempts=0 WHERE address=?", address);
  const [linked] = sql("SELECT owner FROM mailboxes WHERE address=?", address);
  if (linked) return owner ? { conflict: true } : linked;
  if (owner && sql("SELECT 1 FROM mailboxes WHERE owner=?", owner).length)
    return { conflict: true };
  if (!owner) {
    owner = crypto.randomUUID();
    sql(
      "INSERT INTO users(id,name) VALUES(?,?)",
      owner,
      "member." + owner.slice(0, 12),
    );
  }
  sql("INSERT INTO mailboxes VALUES(?,?)", address, owner);
  return { owner, address };
}
