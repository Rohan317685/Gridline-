import catalog from "./catalog.json";
import { getMany, setMany, update } from "idb-keyval";
export async function local() {
  // Install the catalog once. Keep existing quantities, assignments and attachments.
  const marker = "components-final-v1";
  const [existing = [], installed, workbook, cabinet] = await getMany([
    "inventory",
    marker,
    "workbook",
    "cabinet",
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
    cabinet,
    save: (next, size) =>
      setMany([
        ["inventory", next],
        ["cabinet", size],
      ]),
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
