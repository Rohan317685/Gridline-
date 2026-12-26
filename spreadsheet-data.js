export const columns = {
  slot: "Drawer",
  part: "Part name",
  pkg: "Package",
  qty: "Quantity",
  notes: "Notes",
  lcsc: "LCSC #",
  model: "3D model",
};

export const defaultColumns = ["slot", "part", "pkg", "qty", "notes"];
export const defaultSheet = {
  id: "inventory",
  name: "All inventory",
  columns: defaultColumns,
  partIds: null,
};
export const sheetLimit = 512 * 1024;

export function validSheets(sheets) {
  if (!Array.isArray(sheets) || !sheets.length) return false;
  const ids = new Set();
  return sheets.every((sheet, index) => {
    if (
      !sheet ||
      typeof sheet.id !== "string" ||
      !/^[\w-]{1,64}$/.test(sheet.id) ||
      ids.has(sheet.id) ||
      (index === 0
        ? sheet.id !== defaultSheet.id
        : sheet.id === defaultSheet.id) ||
      typeof sheet.name !== "string" ||
      !sheet.name.trim() ||
      sheet.name.length > 60 ||
      !Array.isArray(sheet.columns) ||
      !sheet.columns.length ||
      new Set(sheet.columns).size !== sheet.columns.length ||
      !sheet.columns.every(
        (key) => typeof key === "string" && Object.hasOwn(columns, key),
      )
    )
      return false;
    ids.add(sheet.id);
    return index === 0
      ? sheet.partIds === null
      : Array.isArray(sheet.partIds) &&
          sheet.partIds.every(
            (id) => typeof id === "string" && /^[-a-zA-Z0-9_]+$/.test(id),
          );
  });
}
