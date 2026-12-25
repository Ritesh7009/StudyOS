/** Read the Front, Back and optional Type columns of a UTF-8 export. Never evaluate fields. */
export function readCardsCsv(input: string) {
  const rows: string[][] = [];
  let field = "",
    row: string[] = [],
    quoted = false,
    closed = false;
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? "\n";
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === "," || ch === "\n") {
      row.push(field);
      field = "";
      closed = false;
      if (ch === "\n") {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
      }
    } else if (closed)
      throw Error("Unexpected characters after a quoted field.");
    else if (ch === '"' && !field) quoted = true;
    else if (ch === '"') throw Error("Unexpected quote.");
    else field += ch;
  }
  if (quoted) throw Error("Incomplete quoted field.");
  const headers = rows.shift()?.map((h) => h.trim().toLowerCase()) || [];
  const front = headers.indexOf("front"),
    back = headers.indexOf("back"),
    kind = headers.indexOf("type");
  if (
    front < 0 ||
    back < 0 ||
    new Set(headers).size !== headers.length ||
    !rows.length
  )
    throw Error("Include unique Front and Back columns and at least one card.");
  return rows.map((r, i) => {
    if (
      r.length !== headers.length ||
      !r[front]?.trim() ||
      !r[back]?.trim() ||
      r[front].length > 5000 ||
      r[back].length > 10000
    )
      throw Error("Invalid or oversized card in record " + (i + 2));
    return {
      front: r[front],
      back: r[back],
      kind: ["code", "concept"].includes(r[kind]) ? r[kind] : "qa",
    };
  });
}
