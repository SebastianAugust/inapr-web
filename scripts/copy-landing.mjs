// Membangun landing (web/landing) lalu menyalin hasilnya ke public/landing.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const landing = path.join(root, "landing");
const dist = path.join(landing, "dist");
const target = path.join(root, "public", "landing");

function run(args) {
  const cmd = `npm ${args.join(" ")}`;
  try {
    execSync(cmd, { cwd: landing, stdio: "inherit" });
  } catch (e) {
    console.error(`Gagal: ${cmd}`);
    process.exit(e.status ?? 1);
  }
}

if (!existsSync(path.join(landing, "package.json"))) {
  console.error("web/landing tidak ditemukan. Sinkronkan dari inapr-frontend dulu (lihat README).");
  process.exit(1);
}
if (!existsSync(path.join(landing, "node_modules"))) {
  run(["ci", "--no-audit", "--no-fund"]);
}
run(["run", "build:embed"]);

if (!existsSync(path.join(dist, "index.html"))) {
  console.error("landing/dist/index.html tidak ada setelah build:embed.");
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(dist, target, { recursive: true });
console.log(`Landing disalin ke ${path.relative(root, target)}`);
