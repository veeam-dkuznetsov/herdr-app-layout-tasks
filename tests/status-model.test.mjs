import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as m from "../mods/status-block/model.js";
import * as s from "../mods/status-block/settings-core.js";

// cats: a cat needs its three frames; a cat of a later root replaces the one with the same name
{
  const roots = ["mods/tasks/cats", "cats"];
  const cats = m.catsOf([
    "mods/tasks/cats/line/up.svg", "mods/tasks/cats/line/left.svg", "mods/tasks/cats/line/right.svg",
    "mods/tasks/cats/half/up.svg", "mods/tasks/cats/half/left.svg",
    "cats/line/up.png", "cats/line/left.png", "cats/line/right.png", "cats/line/NOTE.md",
    "cats/deep/x/up.png", "other/line/up.svg",
  ], roots);
  assert.deepEqual(Object.keys(cats), ["line"]);
  assert.equal(cats.line.up, "cats/line/up.png");
  console.log("model: cats passed");
}

// cat frames: the extra frames are taken when they are there
{
  const roots = ["mods/tasks/cats"];
  const all = ["up", "left", "right", "left2", "right2", "both", "both2", "extra"].map((f) => `mods/tasks/cats/px/${f}.svg`);
  const px = m.catsOf(all, roots).px;
  assert.deepEqual(Object.keys(px).sort(), ["both", "both2", "left", "left2", "right", "right2", "up"]);
  assert.deepEqual(m.catSteps(px, 0), { frames: ["up"], cycle: 10000 });
  assert.deepEqual(m.catSteps(px, 1), { frames: ["left", "both", "both", "right", "both", "both", "left", "both", "both"], cycle: 2000 });
  assert.deepEqual(m.catSteps(px, 2), { frames: ["left2", "left", "up", "right2", "right", "up"], cycle: 500 });
  assert.deepEqual(m.catSteps(px, 3), { frames: ["both2", "both", "up", "up"], cycle: 200 });
  const full = { ...px, rest: "r" };
  assert.deepEqual(m.catSteps(full, 0), { frames: ["rest", "rest", "rest", "both"], cycle: 10000 });
  assert.equal(m.catFrame(full, 0, 7600), "both");
  assert.equal(m.catFrame(full, 0, 12000), "rest");
  assert.equal(m.catFrame(full, 2, 500 + 84 * 3), "right2");
  assert.equal(m.catFrame(full, 3, 49), "both2");
  assert.equal(m.catFrame(full, 3, 51), "both");
  const plain = { up: "u", left: "l", right: "r" };
  assert.deepEqual(m.catSteps(plain, 0).frames, ["up"]);
  assert.deepEqual(m.catSteps(plain, 1), { frames: ["left", "up", "up", "right", "up", "up", "left", "up", "up"], cycle: 2000 });
  assert.deepEqual(m.catSteps(plain, 2).frames, ["left", "left", "up", "right", "right", "up"]);
  assert.deepEqual(m.catSteps(plain, 5), { frames: ["left", "left", "up", "right", "right", "up"], cycle: 500 });
  console.log("model: cat frames passed");
}

// cat.json: the size of a cat
{
  const cats = m.catsOf(["cats/big/up.svg", "cats/big/left.svg", "cats/big/right.svg", "cats/big/cat.json"], ["cats"]);
  assert.equal(cats.big.meta, "cats/big/cat.json");
  assert.deepEqual(m.catSize('{ "width": 100, "height": 52 }'), { width: 100, height: 52 });
  assert.deepEqual(m.catSize('{ "width": 1000, "height": 52 }'), m.CAT_SIZE);
  assert.deepEqual(m.catSize("x"), m.CAT_SIZE);
  console.log("model: cat size passed");
}

// the two copies of the settings reader are the same file
assert.equal(readFileSync(new URL("../mods/status-block/settings-core.js", import.meta.url), "utf8"),
  readFileSync(new URL("../mods/tasks/settings-core.js", import.meta.url), "utf8"));

// settings file
{
  assert.deepEqual(s.parseSettings(null), { value: {}, error: null });
  assert.deepEqual(s.parseSettings("  \n"), { value: {}, error: null });
  assert.equal(s.parseSettings("{ x").value && s.parseSettings("{ x").error.startsWith("not valid JSON"), true);
  assert.equal(s.parseSettings("[1]").error, "the file must hold one JSON object");
  const file = s.parseSettings('{ "tasks": { "cycle": "all" }, "blocks": { "a": { "cat": false }, "b": 3 } }').value;
  assert.deepEqual(s.columnSettings(file), { cycle: "all" });
  assert.deepEqual(s.blockSettings(file, "a"), { cat: false });
  assert.deepEqual(s.blockSettings(file, "b"), {});
  assert.deepEqual(s.blockSettings(file, "zz"), {});
  assert.deepEqual(s.columnSettings({}), {});
  console.log("settings passed");
}

// block config: wrong values give defaults, never an error
{
  assert.deepEqual(m.blockConfig(undefined), { name: "default", cat: true, agents: null, usage: null });
  assert.deepEqual(m.blockConfig({ cat: false, agents: ["claude-code", 3, ""], name: "x" }), { name: "x", cat: false, agents: ["claude-code"], usage: null });
  assert.equal(m.blockConfig({ cat: "pixel-right-2x" }).cat, "pixel-right-2x");
  assert.equal(m.blockConfig({ agents: [] }).agents, null);
  assert.equal(m.blockConfig({ usage: {} }).usage, null);
  assert.equal(m.blockConfig({ usage: { command: [] } }).usage, null);
  assert.deepEqual(m.blockConfig({ usage: { command: "~/bin/u" } }).usage,
    { command: ["~/bin/u"], title: "Usage", every: 300, afterError: 900, timeout: 30, on: null });
  const u = m.blockConfig({ usage: { command: ["a", "b"], title: "T", every: 5, after_error: 10, timeout: 999, on: "host" } }).usage;
  assert.deepEqual([u.every, u.afterError, u.timeout, u.on, u.title], [300, 900, 30, "host", "T"]); // too small or too big: the default
  assert.equal(m.blockConfig({ usage: { command: ["a"], every: 60 } }).usage.every, 60);
  console.log("block config passed");
}

// working agents
{
  const list = [{ status: "working", app: "claude-code" }, { status: "working", app: "codex" }, { status: "idle", app: "claude-code" }, { status: "working", app: null }];
  assert.equal(m.countWorking(list, null), 3);
  assert.equal(m.countWorking(list, ["claude-code"]), 1);
  assert.equal(m.countWorking(list, ["claude-code", "codex"]), 2);
  assert.equal(m.countWorking([], null), 0);
  console.log("agents passed");
}

// the command of a usage script
{
  assert.deepEqual(m.resolveCommand(["~/bin/u", "~/x"], "/h", "/app"), ["/h/bin/u", ["~/x"]]);
  assert.deepEqual(m.resolveCommand(["mods/x/u.sh", "a"], "/h", "/app"), ["/app/mods/x/u.sh", ["a"]]);
  assert.deepEqual(m.resolveCommand(["/opt/u"], "/h", "/app"), ["/opt/u", []]);
  assert.deepEqual(m.resolveCommand(["jq", "."], "/h", "/app"), ["jq", ["."]]);
  assert.equal(m.usageKey({ command: ["a", "b"], on: null }), "status.usage.a b");
  assert.equal(m.usageKey({ command: ["a"], on: "h" }), "status.usage.h:a");
  console.log("command passed");
}

// the answer of a usage script
{
  const one = m.parseUsage('{"used":1234,"limit":5000,"exponent":2,"currency":"USD"}');
  assert.deepEqual(one, [{ label: null, used: 1234, limit: 5000, exponent: 2, unit: "USD", period: null }]);
  const two = m.parseUsage(JSON.stringify({ meters: [
    { label: "5 hours", used: 37, limit: 100, unit: "%", period: { start: "2026-12-16T10:00:00Z", end: "2026-12-16T15:00:00Z" } },
    { label: "week", used: 5, limit: 20, period: { start: "bad", end: "2026-12-20T00:00:00Z" } },
  ] }));
  assert.equal(two.length, 2);
  assert.deepEqual(two[0].period, { start: Date.parse("2026-12-16T10:00:00Z"), end: Date.parse("2026-12-16T15:00:00Z") });
  assert.equal(two[1].period, null);
  assert.equal(two[1].exponent, 0);
  for (const bad of ["", "x", "[]", "null", "3", "{}", '{"meters":[]}', '{"used":1}', '{"used":1,"limit":0}', '{"used":-1,"limit":5}',
    '{"used":"1","limit":5}', '{"meters":[{"used":1,"limit":5},{"used":1}]}']) {
    assert.throws(() => m.parseUsage(bad), Error, bad);
  }
  // a limit that is passed is shown as it is
  assert.equal(m.parseUsage('{"used":7,"limit":5}')[0].used, 7);
  console.log("usage answer passed");
}

// the time of a period, the bar
{
  const p = { start: 1000, end: 11000 };
  assert.equal(m.elapsed(null, 5), null);
  assert.equal(m.elapsed(p, 6000), 0.5);
  assert.equal(m.elapsed(p, 0), 0);
  assert.equal(m.elapsed(p, 99999), 1);
  assert.equal(m.share(3, 4), 0.75);
  assert.equal(m.share(3, 0), 0);
  const at = (min) => ({ start: 0, end: min * 60000 });
  assert.equal(m.timeLeft(null, 0), null);
  assert.equal(m.timeLeft(at(0.5), 0), null);
  assert.equal(m.timeLeft(at(7), 0), "7m");
  assert.equal(m.timeLeft(at(125), 0), "2h 5m");
  assert.equal(m.timeLeft(at(1500), 0), "1d 1h");
  assert.equal(m.timeLeft(at(3 * 1440 + 90), 0), "3d");
  assert.equal(m.amount(1234, 2), "12.3");
  assert.equal(m.amount(123456, 2), "1235");
  assert.equal(m.amount(37, 0), "37");
  assert.equal(m.amount(0.04, 0), "0");
  console.log("bar passed");
}

// is a read due: the claim of a copy that reads now stops the others
{
  const u = m.blockConfig({ usage: { command: ["x"] } }).usage; // every 300 s, after an error 900 s, timeout 30 s
  assert.equal(m.readDue(null, 1e6, u), true);
  assert.equal(m.readDue({ at: 1e6 - 299000 }, 1e6, u), false);
  assert.equal(m.readDue({ at: 1e6 - 300000 }, 1e6, u), true);
  assert.equal(m.readDue({ at: 1e6 - 300000, error: "x" }, 1e6, u), false);
  assert.equal(m.readDue({ at: 1e6 - 900000, error: "x" }, 1e6, u), true);
  assert.equal(m.readDue({ at: 0, pending: 1e6 - 39000 }, 1e6, u), false); // a read runs
  assert.equal(m.readDue({ at: 0, pending: 1e6 - 41000 }, 1e6, u), true); // its copy is dead
  console.log("read due passed");
}
