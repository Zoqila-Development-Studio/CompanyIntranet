import fs from "node:fs";

// This checks the backlog's structure and completion status, not the truth of
// runtime evidence. Reviewers must still assess the linked comparisons/results.
const source = fs.readFileSync(new URL("../docs/boardroom/PARITY.md", import.meta.url), "utf8");
const rows = source.split(/\r?\n/).filter((line) => /^\| [A-Z]+-\d+ \|/.test(line));
const ids = new Set();
const counts = { pending: 0, "in progress": 0, verified: 0, blocked: 0 };
const unresolved = [];
for (const line of rows) {
  const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
  const [id] = cells;
  if (cells.length !== 9 || cells.some((cell) => !cell)) throw Error(`Incomplete matrix row: ${id}`);
  if (ids.has(id)) throw Error(`Duplicate matrix capability: ${id}`);
  ids.add(id);
  const status = cells[8];
  if (!Object.hasOwn(counts, status)) throw Error(`Unknown status for ${id}: ${status}`);
  counts[status]++;
  if (status !== "verified") unresolved.push({ id, status });
}
if (!rows.length) throw Error("No parity capabilities found");
console.log(JSON.stringify({ capabilities: ids.size, counts, gatePassed: !unresolved.length, ...(process.argv.includes("--gate") ? { unresolved } : {}) }, null, 2));
if (process.argv.includes("--gate") && unresolved.length) process.exitCode = 1;
