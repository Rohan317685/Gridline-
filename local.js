import catalog from "./catalog.json";
import { getMany, set, setMany, update } from "idb-keyval";
export async function local() {
  // Install the catalog once. Keep existing quantities, assignments and attachments.
  const marker = "components-final-v1";
  const [existing = [], installed, workbook] = await getMany([
    "inventory",
    marker,
    "workbook",
  ]);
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
  return {
    parts,
    workbook,
    save: (next) => set("inventory", next),
    async saveSheets(sheets, revision) {
      await update("workbook", (current) => {
        if ((current?.revision ?? 0) !== revision)
          throw Error("Spreadsheets changed. Reload before saving.");
        return { sheets, revision: revision + 1 };
      });
      return { revision: revision + 1 };
    },
  };
}
