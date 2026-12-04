// Builds every target from src/: dist/chrome, dist/firefox and the userscript.
// Usage: node build.mjs [--watch | --serve]
//   --serve also hosts the playground at http://127.0.0.1:5174/playground/
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, "dist");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const serve = process.argv.includes("--serve");
const watch = serve || process.argv.includes("--watch");
// A local test userscript that installs next to the released one and never auto-updates.
const debug = process.argv.includes("--debug");
const PLAYGROUND_PORT = 5174;

const NAME = "Twitter Image Options";
const USERSCRIPT_FILE = "twitter-image-options.user.js";
const DEBUG_USERSCRIPT_FILE = "twitter-image-options.debug.user.js";
// Userscript managers poll this and update when @version goes up; release.yml uploads the file.
const USERSCRIPT_UPDATE_URL = `${pkg.homepage}/releases/latest/download/${USERSCRIPT_FILE}`;
// Firefox polls this for signed updates; release.yml publishes it next to each signed .xpi.
const FIREFOX_UPDATE_URL = `${pkg.homepage}/releases/latest/download/updates.json`;
const SITES = ["https://x.com/*", "https://twitter.com/*"];

const shared = {
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  legalComments: "none",
  logLevel: "info",
};

function manifest(browser) {
  return {
    manifest_version: 3,
    name: NAME,
    version: pkg.version,
    description: pkg.description,
    permissions: ["storage", "contextMenus"],
    // pbs: originals; cdn.syndication: posts the page hasn't loaded (public embed API).
    host_permissions: ["https://pbs.twimg.com/*", "https://cdn.syndication.twimg.com/*"],
    action: { default_title: NAME, default_popup: "options.html" },
    options_ui: { page: "options.html" },
    content_scripts: [
      { matches: SITES, js: ["main-world.js"], world: "MAIN", run_at: "document_start" },
      { matches: SITES, js: ["content.js"], run_at: "document_start" },
    ],
    ...(browser === "chrome"
      ? { background: { service_worker: "background.js" } }
      : {
          background: { scripts: ["background.js"] },
          browser_specific_settings: {
            gecko: {
              id: "twitter-image-options@extension",
              strict_min_version: "142.0",
              update_url: FIREFOX_UPDATE_URL,
              data_collection_permissions: { required: ["none"] },
            },
          },
        }),
  };
}

const USERSCRIPT_GRANTS = [
  "GM_getValue",
  "GM_setValue",
  "GM_addValueChangeListener",
  "GM_registerMenuCommand",
  "GM_openInTab",
  "GM_xmlhttpRequest",
  "unsafeWindow",
];

const userscriptHeader = [
  "// ==UserScript==",
  `// @name         ${debug ? `${NAME} (debug)` : NAME}`,
  `// @namespace    twitter-image-options${debug ? "-debug" : ""}`,
  `// @version      ${pkg.version}`,
  `// @description  ${pkg.description}`,
  "// @license      MIT",
  `// @homepageURL  ${pkg.homepage}`,
  ...(debug
    ? []
    : [`// @downloadURL  ${USERSCRIPT_UPDATE_URL}`, `// @updateURL    ${USERSCRIPT_UPDATE_URL}`]),
  ...SITES.map((site) => `// @match        ${site}`),
  ...USERSCRIPT_GRANTS.map((grant) => `// @grant        ${grant}`),
  "// @connect      pbs.twimg.com",
  "// @connect      cdn.syndication.twimg.com",
  "// @run-at       document-start",
  "// @noframes",
  "// ==/UserScript==",
  "",
].join("\n");

async function writeExtensionStatics() {
  for (const browser of ["chrome", "firefox"]) {
    const out = join(dist, browser);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, "manifest.json"), `${JSON.stringify(manifest(browser), null, 2)}\n`);
    await copyFile(join(root, "src/extension/options.html"), join(out, "options.html"));
  }
}

const extensionEntries = ["content", "main-world", "background", "options"].map((name) => ({
  in: join(root, `src/extension/${name}.ts`),
  out: name,
}));

const builds = [
  ...["chrome", "firefox"].map((browser) => ({
    ...shared,
    entryPoints: extensionEntries,
    outdir: join(dist, browser),
  })),
  {
    ...shared,
    entryPoints: [join(root, "src/userscript/index.ts")],
    outfile: join(dist, debug ? DEBUG_USERSCRIPT_FILE : USERSCRIPT_FILE),
    banner: { js: userscriptHeader },
  },
];

await rm(dist, { recursive: true, force: true });
await writeExtensionStatics();

if (watch) {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
  if (serve) {
    await contexts.at(-1)?.serve({ servedir: root, host: "127.0.0.1", port: PLAYGROUND_PORT });
    console.log(`Playground: http://127.0.0.1:${PLAYGROUND_PORT}/playground/`);
  }
} else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}
