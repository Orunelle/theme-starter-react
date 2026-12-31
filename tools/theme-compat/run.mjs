// Checks themes against a pinned Orunelle SDK, one theme at a time, each in a
// temporary copy that is deleted afterwards. The working tree is not changed.
//
//   node run.mjs [--editor] [--sdk <version>] [--report <file.json>] <theme>...
import { spawn } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  checkCart,
  checkCheckout,
  checkEditor,
  checkPreview,
  cleanEnvironment,
} from "./checks.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    sdk: { type: "string", default: "2.0.0-alpha.20" },
    report: { type: "string" },
    editor: { type: "boolean", default: false },
  },
});
if (!positionals.length) {
  console.error("Name at least one theme directory.");
  process.exit(2);
}
const sdkPackages = ["contract", "engine", "runtime", "sdk"].map(
  (name) => `@orunelle/theme-${name}`,
);

function run(command, args, cwd) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, env: cleanEnvironment() });
    let output = "";
    child.stdout.on("data", (part) => (output += part));
    child.stderr.on("data", (part) => (output += part));
    const limit = setTimeout(() => child.kill("SIGKILL"), 10 * 60 * 1000);
    child.once("error", fail);
    child.once("close", (code) => {
      clearTimeout(limit);
      if (code === 0) done(output);
      else
        fail(
          new Error(
            `${basename(command)} ${args.join(" ")} failed (${code}):\n${output.slice(-4000)}`,
          ),
        );
    });
  });
}

/** Copies what Git would commit, including uncommitted edits. */
async function copyTheme(source, target) {
  const files = (
    await run(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      source,
    )
  )
    .split("\0")
    // Packaged releases and archives are not part of the project.
    .filter((path) => path && !/\.(zip|tgz|theme-source\.json)$/.test(path));
  for (const path of files) {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await cp(join(source, path), join(target, path)).catch((error) => {
      // A tracked file that is deleted in the working tree.
      if (error.code !== "ENOENT") throw error;
    });
  }
}

async function checkSdk(project) {
  const manifest = JSON.parse(await readFile(join(project, "package.json")));
  for (const name of sdkPackages)
    if (manifest.dependencies?.[name] !== values.sdk)
      throw new Error(
        `package.json pins ${name} to ${manifest.dependencies?.[name]}, expected ${values.sdk}`,
      );
  const lock = await readFile(join(project, "pnpm-lock.yaml"), "utf8");
  const locked = new Set(
    [...lock.matchAll(/@orunelle\/theme-[a-z]+@([0-9][^'():\s]*)/g)].map(
      (match) => match[1],
    ),
  );
  if (locked.size !== 1 || !locked.has(values.sdk))
    throw new Error(
      `pnpm-lock.yaml holds SDK ${[...locked].join(", ")}, expected only ${values.sdk}`,
    );
  return { sdk: values.sdk };
}

let workspace;
const cleanUp = async () => {
  if (workspace) await rm(workspace, { recursive: true, force: true });
  workspace = undefined;
};
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => void cleanUp().finally(() => process.exit(130)));

async function checkTheme(source) {
  workspace = await mkdtemp(join(tmpdir(), "theme-compat-"));
  const project = join(workspace, "theme");
  const artifact = join(workspace, "artifact");
  await copyTheme(source, project);
  const theme = { project, artifact };
  const pnpm = (...args) => run("pnpm", args, project);
  const steps = [
    ["sdk", () => checkSdk(project)],
    [
      "install",
      () =>
        pnpm(
          "install",
          "--frozen-lockfile",
          "--ignore-scripts",
          "--prefer-offline",
        ),
    ],
    ["typecheck", () => pnpm("typecheck")],
    ["manifest", () => pnpm("check:manifest")],
    ["tests", () => testSuite(project, pnpm)],
    ["build", () => pnpm("build")],
    [
      "managedBuild",
      async () => {
        const output = await pnpm(
          "exec",
          "orunelle-theme",
          "build",
          "--output",
          artifact,
        );
        const { sourceDigest, toolchainDigest } = JSON.parse(
          output.slice(output.lastIndexOf("\n{\n")),
        );
        return { sourceDigest, toolchainDigest };
      },
    ],
    ["preview", () => checkPreview(theme)],
    ["cart", () => checkCart(theme)],
    ["checkout", () => checkCheckout(theme)],
    ...(values.editor ? [["editor", () => checkEditor(theme)]] : []),
  ];
  const { id, version } = JSON.parse(
    await readFile(join(project, "orunelle.theme.json")),
  );
  const result = { theme: basename(source), id, version, steps: {} };
  let blocked;
  for (const [name, step] of steps) {
    if (blocked) {
      result.steps[name] = { status: "skipped", reason: `${blocked} failed` };
      continue;
    }
    const started = Date.now();
    try {
      const details = await step();
      result.steps[name] = {
        status: "passed",
        ...(details && typeof details === "object" ? details : {}),
      };
    } catch (error) {
      result.steps[name] = { status: "failed", error: error.message };
      console.error(`\n${result.theme} ${name}: ${error.stack}\n`);
      // Later steps need these to have worked. Other failures do not stop.
      if (["sdk", "install", "managedBuild"].includes(name)) blocked = name;
    }
    const outcome = result.steps[name];
    if (outcome.status === "passed" && outcome.notRun)
      outcome.status = "not run";
    outcome.seconds = Math.round((Date.now() - started) / 100) / 10;
    console.log(
      `${result.theme} · ${name} · ${outcome.status} · ${outcome.seconds}s`,
    );
  }
  return result;
}

/** Themes without unit tests are reported, not counted as passing. */
async function testSuite(project, pnpm) {
  const files = await readdir(join(project, "tests")).catch(() => []);
  if (!files.some((name) => /\.test\.tsx?$/.test(name)))
    return { notRun: "The theme has no unit tests." };
  const output = await pnpm("test");
  const total = /Tests\s+(\d+) passed/.exec(
    output.replace(/\u001b\[[0-9;]*m/g, ""),
  );
  return total ? { passed: Number(total[1]) } : {};
}

const results = [];
for (const name of positionals) {
  try {
    results.push(await checkTheme(resolve(name)));
  } finally {
    await cleanUp();
  }
}
if (values.report)
  await writeFile(
    values.report,
    JSON.stringify(
      {
        date: new Date().toISOString(),
        node: process.versions.node,
        sdk: values.sdk,
        results,
      },
      null,
      2,
    ) + "\n",
  );
const failed = results.filter((result) =>
  Object.values(result.steps).some((step) =>
    ["failed", "skipped"].includes(step.status),
  ),
);
console.log(
  failed.length
    ? `Failed: ${failed.map((result) => result.theme).join(", ")}`
    : `${results.length} theme(s) passed on SDK ${values.sdk}.`,
);
process.exitCode = failed.length ? 1 : 0;
