import fs from "node:fs";
import ts from "typescript";
const source = fs
  .readFileSync("src/lib/booking-report-table.ts", "utf8")
  .split("export function defaultReportOrder")[0];
const header =
  "// Generated search/sort core from src/lib/booking-report-table.ts.\n// Regenerate/check with scripts/review/sync-report-table.mjs; no TypeScript runtime needed.\n";
const generated =
  header +
  ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
const target = "backend/src/booking/report-table.js",
  marker = "// Backend validation and post-redaction projection.\n";
const current = fs.existsSync(target)
  ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n")
  : marker;
if (process.argv.includes("--check")) {
  if (current.split(marker)[0] !== generated)
    throw Error("Report table search/sort core is out of sync");
  console.log(
    "Report table generated core matches the canonical frontend model",
  );
} else
  fs.writeFileSync(
    target,
    generated + marker + current.split(marker).slice(1).join(marker),
  );
