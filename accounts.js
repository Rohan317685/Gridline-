import { drawerPosition } from "./cabinet.js";

const cabinetPath = "/app";
const isCabinet =
  location.pathname === cabinetPath || location.pathname === cabinetPath + "/";
addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

const el = (id) => document.getElementById(id);
async function api(path, body = {}) {
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response
    .json()
    .catch(() => ({ message: "Cloud service unavailable." }));
  if (!response.ok || data.message)
    throw Object.assign(new Error(data.message), { status: response.status });
  return data;
}
const access = el("access");
let phase,
  pending,
  busy = false;
function stage(id, title, back = false) {
  el("notice").textContent = "";
  el("authTitle").textContent = title;
  for (const item of ["choices", "enroll", "verifyForm", "saved"])
    el(item).hidden = item !== id;
  el("access-policy").hidden = id !== "choices" && id !== "enroll";
  el("back").hidden = !back;
  access.querySelector(".dismiss").hidden = id === "saved";
  if (!access.open) access.showModal();
}
function begin(mode) {
  phase = mode;
  const link = mode === "link";
  stage(
    "choices",
    link
      ? "Link an email"
      : mode === "signup"
        ? "Create your cabinet"
        : "Welcome back",
  );
  el("methods").hidden = link;
  el("explain").textContent = link
    ? "Verify an address to sign in to this cabinet by email."
    : "Email codes work for new and returning users. Already use a passkey? Sign in with it first, then link your email under Account.";
  if (el("mailForm").hidden) {
    el("explain").textContent =
      "Sign in or create an account with a passkey saved on your device.";
    el("signin").focus();
  } else el("address").focus();
}
function promptCode(type, info) {
  phase = type;
  const setup = type === "enable",
    remove = type === "disable",
    mail = type === "mail";
  stage(
    "verifyForm",
    mail
      ? "Check your email"
      : setup
        ? "Set up 2FA"
        : remove
          ? "Turn off 2FA"
          : "Two-factor authentication",
    mail || type === "login",
  );
  el("instruction").textContent = info;
  el("pairing").hidden = !setup;
  el("codeLabel").textContent =
    mail || setup ? "Six-digit code" : "Authenticator or recovery code";
  el("verify").textContent = setup
    ? "Enable 2FA"
    : remove
      ? "Disable 2FA"
      : "Verify";
  el("authCode").value = "";
  el("authCode").focus();
}
function complete(data) {
  if (data.ticket) {
    pending = data;
    promptCode(
      "login",
      "Enter the current code from your authenticator app or a one-time recovery code.",
    );
  } else if (isCabinet) location.reload();
  else location.assign(cabinetPath);
}
function task(fn) {
  return async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    el("notice").textContent = "";
    const button = event.submitter || event.currentTarget;
    button.disabled = true;
    try {
      await fn();
    } catch (e) {
      if (!access.open) stage(null, "Something went wrong");
      el("notice").textContent = e.message;
    } finally {
      busy = false;
      button.disabled = false;
    }
  };
}
async function authenticate(action) {
  const { startRegistration, startAuthentication } =
    await import("@simplewebauthn/browser");
  const { id, options } = await api("auth/start", {
    action,
    name: el("username").value.trim(),
  });
  const start = action === "login" ? startAuthentication : startRegistration;
  const response = await start({ optionsJSON: options });
  complete(await api("auth/finish", { id, response }));
}
function showHomepage({ guest, mailEnabled }, message = "") {
  el("mailForm").hidden = !mailEnabled;
  document.querySelector("#methods .separator").hidden = !mailEnabled;
  el("signin").classList.toggle("primary", !mailEnabled);
  el("loginOpen").hidden = el("start").hidden = el("endStart").hidden = !guest;
  for (const link of document.querySelectorAll("[data-open-cabinet]"))
    link.hidden = guest;
  el("welcome").hidden = false;
  import("./landing.js").then((m) => m.mount());
  el("loginOpen").onclick = () => begin("signin");
  el("start").onclick = el("endStart").onclick = () => begin("signup");
  if (message) {
    stage(null, "Sign-in unavailable");
    el("notice").textContent = message;
  }
}

access.querySelector(".dismiss").onclick = () => {
  if (!busy) access.close();
};
access.oncancel = (e) => {
  if (busy || !el("saved").hidden) e.preventDefault();
};
access.onclose = () => {
  pending = null;
  el("secret").textContent =
    el("codes").textContent =
    el("authCode").value =
      "";
  el("qr").width = 0;
};
el("done").onclick = () => location.reload();
el("back").onclick = () => {
  if (!busy) begin(pending?.link ? "link" : "signin");
};
el("register").onclick = () => {
  if (!busy) {
    stage("enroll", "Create a passkey", true);
    el("username").focus();
  }
};
el("signin").onclick = task(() => authenticate("login"));
el("enroll").onsubmit = task(() => authenticate("register"));
el("mailForm").onsubmit = task(async () => {
  const address = el("address").value.trim(),
    link = phase === "link";
  const { id } = await api("auth/email", { address, link });
  pending = { id, link };
  promptCode(
    "mail",
    "We sent a code to " +
      address +
      ". It expires in 10 minutes. Go back to request another.",
  );
});
el("verifyForm").onsubmit = task(async () => {
  const code = el("authCode").value.trim();
  if (phase === "mail")
    complete(await api("auth/confirm", { ...pending, code }));
  else if (phase === "login")
    complete(await api("auth/verify", { ...pending, code }));
  else if (phase === "enable") {
    const { codes } = await api("auth/factor/enable", { code });
    stage("saved", "2FA enabled");
    el("codes").textContent = codes.join("\n");
    el("secret").textContent = "";
    el("qr").width = 0;
  } else if (phase === "disable")
    complete(await api("auth/factor/disable", { code }));
});
function security(store) {
  el("linkEmail").hidden = !store.mailEnabled || !!store.email;
  el("linkEmail").onclick = () => begin("link");
  el("factor").hidden = !store.name;
  el("factor").textContent = store.twoFactor ? "Disable 2FA" : "Enable 2FA";
  el("factor").onclick = task(async () => {
    el("account").open = false;
    if (store.twoFactor)
      return promptCode(
        "disable",
        "Enter a fresh authenticator or recovery code to turn off 2FA. Your other sessions will be signed out.",
      );
    const [qr, data] = await Promise.all([
      import("qrcode"),
      api("auth/factor/begin"),
    ]);
    el("secret").textContent = data.secret;
    await qr.default.toCanvas(el("qr"), data.uri, { width: 188, margin: 3 });
    promptCode(
      "enable",
      "Scan this QR code with an authenticator app, then enter its six-digit code. This signs out your other devices.",
    );
  });
}
async function encode(parts) {
  return Promise.all(
    parts.map(async (p) => {
      if (!(p.model instanceof Blob)) return p;
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(p.model);
      });
      return { ...p, model: { name: p.model.name, bytes: url.split(",")[1] } };
    }),
  );
}
function decode(parts) {
  if (!Array.isArray(parts))
    throw Error("Select a Gridline inventory JSON file.");
  const seen = new Set();
  return parts.map((p) => {
    if (
      !p ||
      typeof p.id !== "string" ||
      !/^[-a-zA-Z0-9_]+$/.test(p.id) ||
      seen.has(p.id) ||
      !drawerPosition(p.slot) ||
      !Number.isSafeInteger(p.qty) ||
      p.qty < 0 ||
      p.qty > 999999999 ||
      !["part", "pkg", "notes", "lcsc"].every((k) => typeof p[k] === "string")
    )
      throw Error("Invalid inventory record.");
    seen.add(p.id);
    if (p.model && typeof p.model !== "string") {
      const { name, bytes } = p.model;
      if (
        typeof name !== "string" ||
        !/[.](stl|glb)$/i.test(name) ||
        typeof bytes !== "string"
      )
        throw Error("Invalid model.");
      p.model = new File(
        [Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))],
        name,
      );
    }
    return p;
  });
}
export async function connect() {
  if (!isCabinet) {
    try {
      showHomepage(
        import.meta.env.DEV ? { guest: false } : await api("session"),
      );
    } catch (err) {
      showHomepage({ guest: true }, err.message);
    }
    return new Promise(() => {});
  }
  try {
    let store;
    if (import.meta.env.DEV) store = await (await import("./local.js")).local();
    else {
      const {
        name,
        id,
        parts,
        revision,
        twoFactor,
        email,
        guest,
        mailEnabled,
        workbook,
        cabinet,
      } = await api("load");
      if (guest) {
        location.replace("/");
        return new Promise(() => {});
      }
      let current = revision;
      store = {
        name,
        mailEnabled,
        twoFactor,
        email,
        workbook,
        cabinet,
        parts: decode(parts),
        saveSheets(sheets, revision) {
          return api("sheets", { id, sheets, revision });
        },
        async save(next, cabinet) {
          const before = current;
          const result = await api("save", {
            id,
            revision: before,
            parts: await encode(next),
            cabinet,
          });
          current = result.revision;
        },
      };
    }
    document.body.classList.remove("loading");
    return store;
  } catch (err) {
    if (err.status === 401) location.replace("/");
    else {
      const panel = el("cabinet-error");
      panel.querySelector("p").textContent = err.message;
      panel.hidden = false;
    }
    return new Promise(() => {});
  }
}
export function accountTools(getParts, save, store) {
  security(store);
  el("who").textContent = store.email || store.name || "Local browser";
  el("another").hidden = el("logout").hidden = !store.name;
  el("logout").onclick = async () => {
    try {
      await api("logout");
      location.replace("/");
    } catch (e) {
      alert(e.message);
    }
  };
  el("another").onclick = () =>
    authenticate("add").catch((e) => alert(e.message));
  el("backup").onclick = async () => {
    const link = document.createElement("a");
    link.download = "gridline-inventory.json";
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(await encode(getParts()))], {
        type: "application/json",
      }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  const chooseFile = (merge) => {
    const input = el("importFile");
    input.dataset.mode = merge ? "merge" : "replace";
    input.click();
  };
  el("merge").onclick = () => chooseFile(true);
  el("restore").onclick = () => chooseFile(false);
  el("importFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const next = decode(JSON.parse(await file.text()));
      if (e.target.dataset.mode === "merge") {
        const current = getParts();
        const normalize = (value) => value.trim().toLowerCase();
        const additions = [];
        for (const item of next) {
          const matches = (p) =>
            p.id === item.id ||
            (normalize(item.lcsc) &&
              normalize(item.lcsc) === normalize(p.lcsc)) ||
            (normalize(item.part) === normalize(p.part) &&
              normalize(item.pkg) === normalize(p.pkg));
          if (!current.some(matches) && !additions.some(matches))
            additions.push(item);
        }
        if (!additions.length)
          return alert("All parts are already in this inventory.");
        if (
          confirm(
            "Add " +
              additions.length +
              " missing parts? Existing stock stays unchanged.\n" +
              additions
                .slice(0, 8)
                .map((p) => p.slot + " · " + p.part + " × " + p.qty)
                .join("\n") +
              (additions.length > 8 ? "\n…" : ""),
          )
        )
          await save([...current, ...additions]);
        return;
      }
      if (
        confirm(
          "Replace " +
            getParts().length +
            " parts with " +
            next.length +
            " imported parts? Export a backup first if needed.",
        )
      )
        await save(next);
    } catch (err) {
      alert(err.message);
    } finally {
      e.target.value = "";
      el("account").open = false;
    }
  };
  document.addEventListener("click", (e) => {
    if (!el("account").contains(e.target)) el("account").open = false;
  });
}
