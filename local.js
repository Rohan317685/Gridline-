import catalog from "./catalog.json";
import { getMany, set, setMany } from "idb-keyval";
export async function local() {
  // Install the catalog once. Keep existing quantities, assignments and attachments.
  const marker = "components-final-v1";
  const [existing = [], installed] = await getMany(["inventory", marker]);
  let parts = existing;
  if (!installed) {
    const additions = catalog.filter(
      (item) =>
        !existing.some(
          (p) =>
            p.id === item.id ||
            (item.lcsc && item.lcsc === p.lcsc) ||
            (item.part === p.part && item.pkg === p.pkg),
        ),
    );
    parts = [...existing, ...additions];
    await setMany([
      ["inventory", parts],
      [marker, true],
    ]);
  }
  return { parts, save: (next) => set("inventory", next) };
}
