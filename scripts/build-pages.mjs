import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const root = process.cwd();
const api = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
if (!api) throw new Error("Thiếu NEXT_PUBLIC_API_BASE_URL: đặt URL backend trong GitHub Actions Variables trước khi xuất bản Pages.");
let url;
try { url = new URL(api); }
catch { throw new Error("NEXT_PUBLIC_API_BASE_URL không phải URL backend hợp lệ."); }
if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
  throw new Error("NEXT_PUBLIC_API_BASE_URL phải là HTTPS origin của backend, không chứa mật khẩu, đường dẫn hoặc query.");
}
const basePath = process.env.PAGES_BASE_PATH || "";
if (basePath && !/^\/[a-zA-Z0-9._-]+$/.test(basePath)) throw new Error("PAGES_BASE_PATH phải rỗng hoặc có dạng /ten-repo.");
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "split-deadline-pages-"));

try {
  for (const name of ["src", "package.json", "package-lock.json", "tsconfig.json", "postcss.config.mjs"]) {
    await fs.cp(path.join(root, name), path.join(scratch, name), { recursive: true });
  }
  try { await fs.cp(path.join(root, "public"), path.join(scratch, "public"), { recursive: true }); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  await fs.symlink(path.join(root, "node_modules"), path.join(scratch, "node_modules"), "dir");
  await fs.rm(path.join(scratch, "src/app/api"), { recursive: true });
  await fs.rm(path.join(scratch, "src/middleware.ts"));
  // Runtime IDs become query parameters; no user records are embedded at build time.
  for (const [section, parameter] of [["plans", "projectId"], ["lessons", "dayId"], ["quizzes", "quizId"]]) {
    const original = path.join(scratch, "src/app", section, `[${parameter}]`);
    const target = path.join(scratch, "src/app", section, "detail");
    await fs.mkdir(target, { recursive: true });
    await fs.copyFile(path.join(original, "page.tsx"), path.join(target, "client.tsx"));
    await fs.writeFile(path.join(target, "page.tsx"), `import { Suspense } from "react";\nimport Detail from "./client";\nexport default function Page() { return <Suspense fallback={<p>Đang tải...</p>}><Detail /></Suspense>; }\n`);
    await fs.rm(original, { recursive: true });
  }
  await fs.writeFile(path.join(scratch, "next.config.mjs"), `export default ${JSON.stringify({
    output: "export", trailingSlash: true, basePath,
    images: { unoptimized: true },
    env: { NEXT_PUBLIC_GITHUB_PAGES: "true", NEXT_PUBLIC_MAX_UPLOAD_MB: "20" },
  })};\n`);
  const status = await new Promise((resolve, reject) => {
    const build = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "build"], {
      cwd: scratch,
      // An explicit allowlist keeps all database/API credentials out of this build.
      env: Object.fromEntries(Object.entries({
        PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
        SYSTEMROOT: process.env.SYSTEMROOT, CI: process.env.CI,
        NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_API_BASE_URL: api,
      }).filter(([, value]) => value !== undefined)),
      stdio: "inherit",
    });
    build.on("error", reject); build.on("exit", resolve);
  });
  if (status !== 0) throw new Error("Không thể build giao diện GitHub Pages.");
  const output = path.join(root, "out");
  await fs.rm(output, { recursive: true, force: true });
  await fs.cp(path.join(scratch, "out"), output, { recursive: true });
  await fs.writeFile(path.join(output, ".nojekyll"), "");
  console.log(`Đã xuất giao diện tĩnh vào out/; backend: ${api}; basePath: ${basePath || "/"}.`);
} finally { await fs.rm(scratch, { recursive: true, force: true }); }
