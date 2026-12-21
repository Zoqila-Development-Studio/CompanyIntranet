const entryFields = require("./entry-fields");

// Plain entry columns use the pinned MRBS database's unicode_ci LIKE semantics.
// Do not approximate this with Unicode decomposition: LIKE equivalences differ
// from both JS normalization and collation equality (for example sharp-s).
// Only already-redacted values may reach this module.
const literalPattern = (term) =>
  "%" + String(term).replace(/[!%_]/g, (character) => "!" + character) + "%";
const literalContains = (value, term) =>
  String(value ?? "")
    .toLowerCase()
    .includes(String(term).toLowerCase());

function values(row, definitions, calendar = false) {
  const plain = [row.title, row.notes, row.owner_name, row.owner_email];
  if (calendar) plain.push(row.type, row.owner_id);
  const labels = [];
  for (const [key, value] of Object.entries(row.fields || {})) {
    const definition = definitions.find((field) => field.key === key);
    if (definition?.type === "select")
      labels.push(entryFields.searchable(definition, value));
    else plain.push(value);
  }
  return {
    plain: plain.filter((value) => value !== undefined && value !== null),
    labels,
  };
}

/** Real SQL collation, with bounded parameter batches and literal wildcards. */
async function matchingRows(
  conn,
  rows,
  definitions,
  term,
  { calendar = false } = {},
) {
  const pattern = literalPattern(term),
    matched = new Set();
  let statements = [],
    parameters = [],
    bytes = 0;
  const flush = async () => {
    if (!statements.length) return;
    for (const row of await conn.query(
      statements.join(" UNION ALL "),
      parameters,
    ))
      if (Number(row.matched)) matched.add(Number(row.row_no));
    statements = [];
    parameters = [];
    bytes = 0;
  };
  for (let index = 0; index < rows.length; index++) {
    const { plain, labels } = values(rows[index], definitions, calendar);
    // Source mapped choices use mb_strtolower/mb_strpos, so accents remain
    // significant. Raw keys, retired options and empty placeholders do not match.
    if (labels.some((label) => label !== "" && literalContains(label, term))) {
      matched.add(index);
      continue;
    }
    if (!plain.length) continue;
    const size = plain.reduce(
      (total, value) =>
        total + Buffer.byteLength(String(value)) + Buffer.byteLength(pattern),
      0,
    );
    if (statements.length >= 50 || bytes + size > 512 * 1024) await flush();
    statements.push(
      `SELECT ? AS row_no, (${plain
        .map(
          () =>
            "CAST(? AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci LIKE CAST(? AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci ESCAPE '!'",
        )
        .join(" OR ")}) AS matched`,
    );
    parameters.push(
      index,
      ...plain.flatMap((value) => [String(value), pattern]),
    );
    bytes += size;
  }
  await flush();
  return rows.filter((_, index) => matched.has(index));
}

module.exports = { literalPattern, literalContains, values, matchingRows };
