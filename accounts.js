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
async function authenticate(action) {
  const { startRegistration, startAuthentication } =
    await import("@simplewebauthn/browser");
  const { id, options } = await api("auth/start", {
    action,
    name: el("username").value.trim(),
  });
  const start = action === "login" ? startAuthentication : startRegistration;
  const response = await start({ optionsJSON: options });
  await api("auth/finish", { id, response });
  location.reload();
}
function login(message) {
  el("welcome").hidden = false;
  el("notice").textContent = message;
  function mode(create) {
    el("notice").textContent = "";
    el("enroll").hidden = !create;
    el("register").hidden = el("signin").hidden = create;
    if (create) el("username").focus();
  }
  el("register").onclick = () => mode(true);
  el("back").onclick = () => mode(false);
  for (const [id, action] of [
    ["signin", "login"],
    ["create", "register"],
  ]) {
    el(id).onclick = async () => {
      el(id).disabled = true;
      el("notice").textContent = "";
      try {
        await authenticate(action);
      } catch (e) {
        el("notice").textContent = e.message;
      } finally {
        el(id).disabled = false;
      }
    };
  }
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
      typeof p.slot !== "string" ||
      !/^[A-Z][1-5]$/.test(p.slot) ||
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
  try {
    let store;
    if (import.meta.env.DEV) store = await (await import("./local.js")).local();
    else {
      const { name, id, parts, revision } = await api("load");
      let current = revision;
      store = {
        name,
        parts: decode(parts),
        async save(next) {
          const before = current;
          const result = await api("save", {
            id,
            revision: before,
            parts: await encode(next),
          });
          current = result.revision;
        },
      };
    }
    document.body.classList.remove("loading");
    return store;
  } catch (err) {
    login(err.status === 401 ? "" : err.message);
    // Keep the cabinet unmounted until a successful sign-in reloads the page.
    return new Promise(() => {});
  }
}
export function accountTools(getParts, save, store) {
  el("who").textContent = store.name || "Local browser";
  el("another").hidden = el("logout").hidden = !store.name;
  el("logout").onclick = async () => {
    try {
      await api("logout");
      location.reload();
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
  el("restore").onclick = () => el("importFile").click();
  el("importFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const next = decode(JSON.parse(await file.text()));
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
