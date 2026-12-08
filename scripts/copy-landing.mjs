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
// build:embed butuh devDependencies landing. Dengan NODE_ENV=production (mis. Vercel) npm melewatinya,
// jadi selalu pasang dengan --include=dev. Cek paket build (bukan sekadar folder node_modules) agar
// node_modules hasil instal produksi/cache yang tidak lengkap ikut dipasang ulang.
const buildDeps = ["vite", "typescript", "@vitejs/plugin-react", "@tailwindcss/vite"];
const missing = buildDeps.filter((d) => !existsSync(path.join(landing, "node_modules", d, "package.json")));
if (missing.length > 0) {
  console.log(`Memasang dependensi landing (kurang: ${missing.join(", ")})`);
  run(["ci", "--include=dev", "--no-audit", "--no-fund"]);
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
