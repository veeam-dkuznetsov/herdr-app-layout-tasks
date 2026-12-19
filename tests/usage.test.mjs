// The usage scripts: how the block reads a script that works, fails, is missing or is slow
// (fake scripts), and the bundled Claude script with a fake `security` and a fake `curl`.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { blockConfig, readUsage } from "../mods/status-block/model.js";

const dir = mkdtempSync(join(tmpdir(), "usage-test-"));
const script = (name, body) => {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
};
// The same contract as the `exec` of the app: a result for a program that ran, a rejection for one that
// can not start, `code: null` for one that was killed by the timeout.
const run = (program, args, { timeout, env } = {}) => new Promise((resolve, reject) => {
  execFile(program, args, { timeout, env: env ?? process.env }, (err, stdout, stderr) => {
    if (err && err.code === "ENOENT") return reject(err);
    if (err && err.killed) return resolve({ code: null, stdout, stderr });
    resolve({ code: err ? err.code : 0, stdout, stderr });
  });
});
const usage = (command, extra = {}) => blockConfig({ usage: { command, ...extra } }).usage;
const fails = (promise, pattern) => assert.rejects(promise, (e) => pattern.test(e.message));

// a script that works
const good = script("good.sh", `echo '{"meters":[{"label":"5 hours","used":3,"limit":10}]}'`);
assert.deepEqual((await readUsage(run, usage([good]), "/h", "/app")).map((m) => m.label), ["5 hours"]);
// the arguments are passed on
const args = script("args.sh", `printf '{"used":%s,"limit":%s}\\n' "$1" "$2"`);
assert.equal((await readUsage(run, usage([args, "4", "9"]), "/h", "/app"))[0].limit, 9);
// failing scripts: the reason is the last line of stderr
await fails(readUsage(run, usage([script("bad.sh", `echo "first" >&2; echo "token expired" >&2; exit 1`)]), "/h", "/app"), /^token expired$/);
await fails(readUsage(run, usage([script("silent.sh", `exit 3`)]), "/h", "/app"), /^exit 3$/);
// missing script, no program
await fails(readUsage(run, usage([join(dir, "missing.sh")]), "/h", "/app"), /^can not start/);
// a script that is not executable
writeFileSync(join(dir, "plain.sh"), "echo hi\n");
await fails(readUsage(run, usage([join(dir, "plain.sh")]), "/h", "/app"), /^can not start|^exit/);
// slow: killed at the timeout (1 s is the least the setting gives)
const t0 = Date.now();
await fails(readUsage(run, usage([script("slow.sh", `sleep 5`)], { timeout: 1 }), "/h", "/app"), /^timeout$/);
assert.ok(Date.now() - t0 < 4000, "the slow script was not stopped");
// output that is not the contract
await fails(readUsage(run, usage([script("text.sh", `echo hello`)]), "/h", "/app"), /not JSON/);
await fails(readUsage(run, usage([script("empty.sh", `true`)]), "/h", "/app"), /not JSON/);
await fails(readUsage(run, usage([script("nolimit.sh", `echo '{"used":1,"limit":0}'`)]), "/h", "/app"), /limit/);
// relative path with a "/": under the folder of the app; "~/": under the home folder
mkdirSync(join(dir, "app", "rel"), { recursive: true });
mkdirSync(join(dir, "home"));
for (const [where, command] of [[join(dir, "app", "rel", "u.sh"), "rel/u.sh"], [join(dir, "home", "u.sh"), "~/u.sh"]]) {
  writeFileSync(where, `#!/bin/sh\necho '{"used":1,"limit":2}'\n`);
  chmodSync(where, 0o755);
  assert.equal((await readUsage(run, usage([command]), join(dir, "home"), join(dir, "app")))[0].limit, 2);
}
console.log("block reads of fake scripts passed");

// ---- the Claude script, with a fake security and a fake curl ----
const claude = fileURLToPath(new URL("../mods/status-block/usage/claude-usage.sh", import.meta.url));
const fake = (sec, curl) => {
  const bin = mkdtempSync(join(dir, "bin-"));
  writeFileSync(join(bin, "security"), `#!/bin/sh\n${sec}\n`); chmodSync(join(bin, "security"), 0o755);
  writeFileSync(join(bin, "curl"), `#!/bin/sh\ncat >/dev/null\n${curl}\n`); chmodSync(join(bin, "curl"), 0o755);
  return { PATH: `${bin}:${process.env.PATH}`, CLAUDE_USAGE_SECURITY: join(bin, "security"), HOME: dir };
};
const creds = `echo '{"claudeAiOauth":{"accessToken":"SECRET-TOKEN-VALUE"}}'`;
const body = `{"spend":{"used":{"amount_minor":1234,"exponent":2,"currency":"EUR"},"limit":{"amount_minor":5000}}}`;
const claudeRun = (env, ...a) => run(claude, a, { timeout: 20000, env });

let r = await claudeRun(fake(creds, `printf '%s\\n200\\n' '${body}'`));
assert.equal(r.code, 0, r.stderr);
const got = JSON.parse(r.stdout);
assert.deepEqual([got.used, got.limit, got.exponent, got.unit], [1234, 5000, 2, "EUR"]);
assert.ok(Date.parse(got.period.end) > Date.parse(got.period.start));
assert.ok(Date.parse(got.period.start) <= Date.now() && Date.now() < Date.parse(got.period.end));
assert.match(got.period.start, /-01T00:00:00Z$/);
assert.doesNotMatch(r.stdout + r.stderr, /SECRET-TOKEN-VALUE/);
// the old form of the answer (extra_usage) is still read
r = await claudeRun(fake(creds, `printf '%s\\n200\\n' '{"extra_usage":{"used_credits":10,"monthly_limit":100,"currency":"USD"}}'`));
assert.equal(JSON.parse(r.stdout).limit, 100);
// the name of the record: the argument, then the variable
const seen = join(dir, "seen");
const record = fake(`echo "$@" > ${seen}; ${creds}`, `printf '%s\\n200\\n' '${body}'`);
await claudeRun(record, "Second-account");
assert.match((await run("cat", [seen])).stdout, /-s Second-account /);
await claudeRun({ ...record, CLAUDE_KEYCHAIN_SERVICE: "From-variable" });
assert.match((await run("cat", [seen])).stdout, /-s From-variable /);
// every failure: exit 1, a reason, no token
const cases = [
  [fake(`exit 44`, `true`), /credentials not found/],
  [fake(`echo '{}'`, `true`), /no access token/],
  [fake(creds, `exit 6`), /request failed/],
  [fake(creds, `printf '\\n401\\n'`), /token expired/],
  [fake(creds, `printf 'x\\n429\\n'`), /HTTP 429/],
  [fake(creds, `printf '%s\\n200\\n' '{"spend":{}}'`), /no spend limit/],
];
for (const [env, pattern] of cases) {
  r = await claudeRun(env);
  assert.equal(r.code, 1, `${pattern}: ${r.stdout}`);
  assert.match(r.stderr, pattern);
  assert.doesNotMatch(r.stdout + r.stderr, /SECRET-TOKEN-VALUE/);
}
console.log("claude script passed");
