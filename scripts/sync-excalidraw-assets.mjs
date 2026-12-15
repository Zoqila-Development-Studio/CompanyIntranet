import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(
  root,
  "node_modules/@excalidraw/excalidraw/dist/prod/fonts",
);
const destination = path.join(root, "public/excalidraw-assets/fonts");
if (!fs.existsSync(source))
  throw Error(
    "Install @excalidraw/excalidraw before syncing its self-hosted fonts",
  );
fs.mkdirSync(destination, { recursive: true });
fs.cpSync(source, destination, { recursive: true });
console.log("Excalidraw fonts copied to the intranet public assets");
