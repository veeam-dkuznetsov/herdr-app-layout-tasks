import assert from "node:assert/strict";
import * as m from "../mods/tasks/model.js";
const P = (...ids) => new Set(ids);
let d = m.empty();
assert.equal(m.read(null), null);
assert.equal(m.read({ lone: [] }), null);
assert.deepEqual(d, { version: 2, groups: [{ id: "main", name: "main", spaces: [] }] });
m.mainGroup(d).spaces.push("a", "b", "remote-host-with-hc/c");
m.newGroup(d, "task 1", "b", "g1");
m.sendTo(d, "remote-host-with-hc/c", "g1");
const G = (x) => x.groups.map((g) => [g.id, ...g.spaces]);
assert.deepEqual(d, { version: 2, groups: [{ id: "main", name: "main", spaces: ["a"] }, { id: "g1", name: "task 1", spaces: ["b", "remote-host-with-hc/c"] }] });
assert.deepEqual(m.order(d, P("a", "b", "remote-host-with-hc/c")), ["a", "b", "remote-host-with-hc/c"]);
// place: wt.from on the remote machine; cmd+n from b
m.place(d, "remote-host-with-hc/n", "remote-host-with-hc", "c", { active: false }, P("a", "b", "remote-host-with-hc/c", "remote-host-with-hc/n"));
m.place(d, "x", null, undefined, { active: true, prev: "b" }, P("a", "b", "x"));
assert.deepEqual(G(d)[1], ["g1", "b", "x", "remote-host-with-hc/c", "remote-host-with-hc/n"]);
// place: not shown, no label -> main; from of a closed space -> main; cmd+n from a space of main
m.place(d, "y", null, undefined, { active: false, prev: "b" }, P("a", "b", "y"));
m.place(d, "z", null, "gone", { active: false }, P("a", "z"));
m.place(d, "w", null, undefined, { active: true, prev: "a" }, P("a", "w"));
assert.deepEqual(G(d)[0], ["main", "a", "w", "y", "z"]);
// move a space: skips ids that are not present
const present = P("a", "w", "y", "z", "b", "x", "remote-host-with-hc/n");
assert.equal(m.moveSpace(d, "remote-host-with-hc/n", -1, present), true);
assert.deepEqual(G(d)[1], ["g1", "b", "remote-host-with-hc/n", "x", "remote-host-with-hc/c"]);
assert.equal(m.moveSpace(d, "b", -1, present), false);
assert.equal(m.moveSpace(d, "x", 1, present), false);
// prune: remote-host-with-hc is loading -> its ids stay; ready -> they go
assert.equal(m.prune(d, P("a", "w", "y", "z", "b", "x"), P(null)), false);
assert.equal(m.prune(d, P("a", "w", "y", "z", "b", "x"), P(null, "remote-host-with-hc")), true);
assert.deepEqual(G(d)[1], ["g1", "b", "x"]);
// main moves like a group; a group stays when it is empty; only deleteGroup removes one
assert.equal(m.moveGroup(d, "main", 1), true);
assert.deepEqual(G(d).map((g) => g[0]), ["g1", "main"]);
m.newGroup(d, "task 2", "y", "g2");
m.sendTo(d, "y", "main");
assert.equal(m.prune(d, P("b", "y"), P(null)), true);
assert.deepEqual(G(d), [["g1", "b"], ["main", "y"], ["g2"]]);
assert.equal(m.prune(d, P("b", "y"), P(null)), false);
assert.equal(m.deleteGroup(d, "g2"), true);
assert.equal(m.deleteGroup(d, "g1"), true);
assert.deepEqual(G(d), [["main", "y", "b"]]);
// main is never deleted or renamed, also when it is empty
m.newGroup(d, "t", "y", "g3");
m.newGroup(d, "t", "b", "g4");
assert.equal(m.deleteGroup(d, "main"), false);
m.renameGroup(d, "main", "other");
m.renameGroup(d, "g3", "T3");
assert.deepEqual(d.groups.map((g) => g.name), ["main", "T3", "t"]);
assert.deepEqual(G(d), [["main"], ["g3", "y"], ["g4", "b"]]);
m.sendTo(d, "y", "nope");
assert.equal(m.deleteGroup(d, "g4"), true);
assert.deepEqual(G(d), [["main", "b"], ["g3", "y"]]);
// stops, fold, step
d = { version: 2, groups: [{ id: "main", name: "main", spaces: ["a"] }, { id: "g1", name: "n", spaces: ["b", "c"] }, { id: "g2", name: "m", spaces: ["e"] }] };
m.foldGroup(d, "g1", true);
const all = P("a", "b", "c", "e");
assert.deepEqual(m.order(d, all), ["a", "e"]);
assert.deepEqual(m.stops(d, all).map((s) => s.key), ["main", "g1", "g2"]);
assert.equal(m.step(["a", "e"], "e", 1), "a");
{ // the manual mark
  assert.deepEqual(m.readMarks(null), {});
  assert.deepEqual(m.toggleMark({}, "a", "idle", 5), { a: 5 });
  assert.deepEqual(m.toggleMark({}, "a", null, 5), { a: 5 });
  assert.equal(m.toggleMark({}, "a", "working", 5), null);
  assert.equal(m.toggleMark({}, "a", "done", 5), null);
  assert.deepEqual(m.toggleMark({ a: 5, b: 6 }, "a", "idle", 9), { b: 6 });
  assert.deepEqual(m.toggleMark({ a: 5 }, "a", "blocked", 9), {});
  assert.equal(m.look({ a: 5 }, "a", "idle"), "marked");
  assert.equal(m.look({ a: 5 }, "a", "working"), "working");
  assert.equal(m.look({}, "a", "idle"), "idle");
  assert.equal(m.settleMarks({ a: 5, b: 6 }, { a: "idle" }, P("a", "b")), null);
  assert.deepEqual(m.settleMarks({ a: 5, b: 6 }, { a: "working" }, P("a", "b")), { b: 6 });
  assert.deepEqual(m.settleMarks({ a: 5, b: 6 }, {}, P("a")), { a: 5 });
  console.log("model: marks passed");
}
{ // round: the group of the shown space, or the whole column
  const r = m.empty();
  m.mainGroup(r).spaces.push("a", "b");
  m.newGroup(r, "t", "c", "g9");
  const p = P("a", "b", "c");
  assert.deepEqual(m.round(r, p, "a", false), ["a", "b"]);
  assert.deepEqual(m.round(r, p, "c", false), ["c"]);
  assert.deepEqual(m.round(r, p, "c", true), ["a", "b", "c"]);
  assert.deepEqual(m.round(r, p, null, false), ["a", "b", "c"]);
}
assert.equal(m.step(["a", "e"], "b", -1), "e");
assert.deepEqual(m.read(JSON.parse(JSON.stringify(d))), d);
// version 1: the list lone becomes the group main; bad entries go; main is there and has its name
assert.deepEqual(m.read({ version: 1, lone: ["a", "a", 3], groups: [{ id: "g", spaces: ["a", "b"] }, null] }),
  { version: 2, groups: [{ id: "main", name: "main", spaces: ["a"] }, { id: "g", name: "", spaces: ["b"] }] });
assert.deepEqual(m.read({ version: 2, groups: [{ id: "g", name: "n", spaces: ["b"], folded: true }, { id: "main", name: "x", spaces: [] }] }),
  { version: 2, groups: [{ id: "g", name: "n", spaces: ["b"], folded: true }, { id: "main", name: "main", spaces: [] }] });
assert.deepEqual(m.read({ version: 1, lone: [], groups: [{ id: "g", name: "n", spaces: ["b"] }] }),
  { version: 2, groups: [{ id: "main", name: "main", spaces: [] }, { id: "g", name: "n", spaces: ["b"] }] });
// the last space of a group was closed: the group above, else the one below
{
  const x = { version: 2, groups: [{ id: "a", name: "", spaces: ["1"] }, { id: "b", name: "", spaces: [] }, { id: "c", name: "", spaces: ["3"] }, { id: "e", name: "", spaces: ["5"] }] };
  assert.equal(m.neighbourGroup(x, "3", P("1", "5")).id, "a");
  assert.equal(m.neighbourGroup(x, "1", P("3", "5")).id, "c");
  assert.equal(m.neighbourGroup(x, "5", P()), null);
  assert.equal(m.neighbourGroup(x, "zz", P("1")), null);
  assert.deepEqual(m.stops(x, P("1", "3", "5")).map((s) => s.key), ["a", "c", "e"]);
}
console.log("model: all checks passed");
{
  const d = { version: 2, groups: [{ id: "main", name: "main", spaces: ["a", "q"] }, { id: "g1", name: "n", spaces: ["b", "c", "e"] }] };
  assert.equal(m.heir(d, "c", P("a", "b", "e")), "e");
  assert.equal(m.heir(d, "e", P("a", "b")), "b");
  assert.equal(m.heir(d, "c", P("a", "q")), null);
  assert.equal(m.heir(d, "a", P("q", "b")), "q");
  assert.equal(m.heir(d, "zz", P("a")), null);
  console.log("model: heir passed");
}

// the stack of the spaces that asked for the eyes, and the jump
{
  assert.deepEqual(m.readStack(null), []);
  assert.deepEqual(m.readStack(["a", 3, "b"]), ["a", "b"]);
  // a space starts to ask: it goes on top; the shown one and an unknown one do not
  assert.deepEqual(m.attend([], { a: "working", b: "idle" }, { a: "done", b: "idle" }, "x"), ["a"]);
  assert.deepEqual(m.attend([], { a: "working" }, { a: "done" }, "a"), null);
  assert.deepEqual(m.attend([], {}, { a: "done" }, "x"), null);
  assert.deepEqual(m.attend(["a"], { a: "done", b: "working" }, { a: "done", b: "blocked" }, "x"), ["a", "b"]);
  // it stays on top once, in the order of asking
  assert.deepEqual(m.attend(["b", "a"], { a: "done", b: "done", c: "working" }, { a: "done", b: "done", c: "done" }, "x"), ["b", "a", "c"]);
  // it leaves when shown, when its agent no longer asks, when it is gone
  assert.deepEqual(m.attend(["a", "b"], { a: "done", b: "done" }, { a: "done", b: "done" }, "a"), ["b"]);
  assert.deepEqual(m.attend(["a", "b"], { a: "done", b: "done" }, { a: "working", b: "done" }, "x"), ["b"]);
  assert.deepEqual(m.attend(["a", "b"], { a: "done", b: "done" }, { b: "done" }, "x"), ["b"]);
  assert.equal(m.attend(["a"], { a: "done" }, { a: "done" }, "x"), null);
  // the jump: the newest of the stack that is on the screen, else home, never the shown space
  assert.equal(m.jump(["a", "b"], "h", "x", P("a", "b", "h")), "b");
  assert.equal(m.jump(["a", "b"], "h", "b", P("a", "b", "h")), "a");
  assert.equal(m.jump(["a", "b"], "h", "x", P("a", "h")), "a");
  assert.equal(m.jump([], "h", "x", P("h")), "h");
  assert.equal(m.jump([], "h", "h", P("h")), null);
  assert.equal(m.jump([], "h", "x", P()), null);
  assert.equal(m.jump([], null, "x", P("a")), null);
  console.log("model: attention passed");
}

// a new space in a home folder: the machine, and the folder from `pwd`
{
  const list = [{ id: "a", active: false, machine: null }, { id: "r/b", active: true, machine: "r" }];
  assert.equal(m.homeMachine(list, false), "r");
  assert.equal(m.homeMachine(list, true), null);
  assert.equal(m.homeMachine([{ id: "a", active: true }], false), null);
  assert.equal(m.homeMachine([{ id: "a", active: true, machine: null }], false), null);
  assert.equal(m.homeMachine([{ id: "a", active: false, machine: "r" }], false), null);
  assert.equal(m.homeMachine([], false), null);
  assert.equal(m.homeFolder("/home/u\n"), "/home/u");
  assert.equal(m.homeFolder("  /home/u  \nextra"), "/home/u");
  assert.equal(m.homeFolder(""), null);
  assert.equal(m.homeFolder("warning: x\n/home/u"), null);
  assert.equal(m.homeFolder(undefined), null);
  console.log("model: new home passed");
}

// the tabs: the first one is the space, the others are its children
{
  const s = { status: "blocked", tabs: [{ id: "1", status: "idle" }, { id: "2", status: "blocked" }] };
  assert.equal(m.firstTab(s).id, "1");
  assert.deepEqual(m.childTabs(s).map((x) => x.id), ["2"]);
  assert.equal(m.rowStatus(s), "idle");
  assert.equal(m.firstTab({}), null);
  assert.deepEqual(m.childTabs({}), []);
  assert.equal(m.rowStatus({ status: "done", tabs: [] }), "done");
  const shell = { title: "~/x", program: { name: "zsh", agent: false } };
  const agent = (title) => ({ title, program: { name: "Claude Code", agent: true } });
  assert.equal(m.tabLabel({ named: true, name: "logs" }, [agent("x")]), "logs");
  assert.equal(m.tabLabel({ named: false, name: "2" }, [shell]), "zsh");
  assert.equal(m.tabLabel({ named: false, name: "2" }, [shell, agent("\u2733 Fix the test")]), "Fix the test");
  assert.equal(m.tabLabel({ named: false, name: "2" }, [agent("\u2733 ")]), "Claude Code");
  assert.equal(m.tabLabel({ named: false, name: "2" }, []), "Terminal");
  console.log("model: tabs passed");
}
