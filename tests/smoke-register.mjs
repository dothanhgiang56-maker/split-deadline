import "./register.mjs";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const authUrl = new URL("../src/lib/auth.ts", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url === authUrl) {
      return { format: "module", source: readFileSync(new URL("./mock-auth.mjs", import.meta.url), "utf8"), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
