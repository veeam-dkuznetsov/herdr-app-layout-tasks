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
  // the jump: the newest agent of the stack that is there and has no focus, else the space home
  const A = (...ids) => ids.map((address) => ({ address, space: `s-${address}`, focused: false }));
  const to = (...a) => { const r = m.jump(...a); return r && (r.agent?.address ?? `space ${r.space}`); };
  assert.equal(to(["a", "b"], A("a", "b"), "h", "x", P("h")), "b");
  assert.equal(to(["a", "b"], A("a"), "h", "x", P("h")), "a");
  assert.equal(to(["a", "b"], [...A("a"), { address: "b", focused: true }], "h", "x", P("h")), "a");
  // an agent in another tab of the shown space
  assert.equal(to(["a"], A("a"), "h", "s-a", P("s-a", "h")), "a");
  assert.equal(to([], A("a"), "h", "x", P("h")), "space h");
  assert.equal(to([], A("a"), "h", "h", P("h")), null);
  assert.equal(to([], [], "h", "x", P()), null);
  assert.equal(to([], [], null, "x", P("a")), null);
  // the names of the menu
  const git = { 1: { repo: "r", branch: "a" }, 2: { repo: "r", branch: "b" }, 3: { cwd: "/x" } };
  const L = (...ids) => ids.map((id) => ({ id, name: `n${id}` }));
  assert.deepEqual(m.placeNames(L("1", "2"), git), { 1: "a", 2: "b" });
  assert.deepEqual(m.placeNames(L("1", "3"), git), { 1: "r/a", 3: "n3" });
  assert.deepEqual(m.placeNames(L("1"), git), { 1: "r/a" });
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
  const T = { named: false, name: "2" };
  const shell = { title: "~/x", program: { key: "shell", name: "fish", shell: true } };
  const agent = (title) => ({ title, program: { key: "claude", name: "Claude Code", agent: true } });
  const own = { cwd: "/w/r", repo: "r", branch: "b", worktree: true, prefix: "" };
  assert.equal(m.leadPane([shell, agent("x")]).title, "x");
  assert.equal(m.leadPane([]), null);
  assert.equal(m.tabLabel({ named: true, name: "logs" }, agent("x"), null, own), "logs");
  assert.equal(m.tabLabel(T, agent("\u2733 Fix the test"), null, own), "Fix the test");
  assert.equal(m.tabLabel(T, agent("\u2733 "), null, own), "Claude Code");
  assert.equal(m.tabLabel(T, { program: { key: "lazygit", name: "lazygit" } }, null, own), "lazygit");
  assert.equal(m.tabLabel(T, null, null, own), "Terminal");
  // a shell
  assert.equal(m.tabLabel(T, shell, null, own), "fish");
  assert.equal(m.tabLabel(T, shell, own, own), "./");
  assert.equal(m.tabLabel(T, shell, { ...own, prefix: "mods/tasks/" }, own), "./mods/tasks/");
  assert.equal(m.tabLabel(T, shell, { ...own, branch: "c" }, own), "r/c");
  assert.equal(m.tabLabel(T, shell, own, undefined), "r/b");
  assert.equal(m.shellLabel({ ...own, worktree: false }, { ...own, worktree: false }), "r/b");
  assert.equal(m.shellLabel({ cwd: "/home/u" }, own), "~/");
  assert.equal(m.shellLabel({ cwd: "/home/u/logs/" }, own), "logs/");
  assert.equal(m.shellLabel({ cwd: "/home/u/logs" }, own), "logs/");
  assert.equal(m.shellLabel({ cwd: "/" }, own), "/");
  // ssh
  const target = (...a) => { const r = m.sshTarget(["ssh", ...a]); return r && [r.host, r.command]; };
  assert.deepEqual(target("h"), ["h", null]);
  assert.deepEqual(target("-p", "22", "u@h"), ["h", null]);
  assert.deepEqual(target("-tp22", "-o", "A=b", "h", "-A", "/usr/bin/htop", "-d"), ["h", "htop"]);
  assert.deepEqual(target("-tp", "22", "--", "h", "tail -f x"), ["h", "tail"]);
  assert.deepEqual(target("ssh://u@h:2222"), ["h", null]);
  assert.equal(target("-V"), null);
  assert.equal(m.sshTarget(undefined), null);
  const ssh = (title, command = null) => m.sshLabel({ host: "h", command }, title);
  assert.equal(ssh("u@h: ~/x"), "h: ~/x");
  assert.equal(ssh("[h] vim ~/x"), "h: vim ~/x");
  assert.equal(ssh("ssh h"), "h");
  assert.equal(ssh("ssh h htop", "htop"), "h: htop");
  assert.equal(ssh("u@h"), "h");
  assert.equal(ssh(null), "h");
  assert.equal(m.tabLabel(T, { title: "ssh h", program: { key: "ssh", name: "ssh" } }, null, own), "ssh");
  // the next tab: no wrap, a settled one is passed
  const tabs = (active, ...settled) => ({ tabs: ["1", "2", "3"].map((id) => ({ id, active: id === active, settled: settled.includes(id) })) });
  assert.equal(m.nextTab(tabs("1"), 1).id, "2");
  assert.equal(m.nextTab(tabs("3"), 1), null);
  assert.equal(m.nextTab(tabs("1"), -1), null);
  assert.equal(m.nextTab(tabs("3"), -1).id, "2");
  assert.equal(m.nextTab(tabs("1", "2"), 1).id, "3");
  assert.equal(m.nextTab(tabs("2", "2", "3"), 1), null);
  assert.equal(m.nextTab(undefined, 1), null);
  console.log("model: tabs passed");
}
{
  // the terminals without a space
  const T = (address, more = {}) => ({ address, state: "live", labels: {}, parent: null, status: null, program: { name: "fish", shell: true }, ...more });
  const agent = { key: "claude", name: "Claude Code", agent: true };
  const terms = [
    T("t1", { labels: { "herdr.space": "sp1" }, program: agent, title: "✳ Parent" }),
    T("t2", { parent: "t1", status: "done", cwd: "/x/logs" }), // a helper
    T("t3", { cwd: "/x/logs/" }),
    T("t4", { state: "finished" }),
    T("t5", { labels: { "tasks.tool": "yazi" } }),
    T("t6"), // it has a pane
    T("h/t7", { parent: "h/gone", status: "done", cwd: "/home/u" }), // the parent is gone: a plain one
    T("t8", { parent: "t2", status: "error" }), // a helper of a helper
  ];
  const hidden = m.hiddenTerminals(terms, [{ terminal: "t1" }, { terminal: "t6" }]);
  assert.deepEqual(hidden.map((h) => [h.term.address, h.helper?.address ?? null]), [["t3", null], ["h/t7", null], ["t2", "t1"], ["t8", "t2"]]);
  assert.deepEqual(hidden.map(m.hiddenStatus), [null, "done", "idle", "blocked"]);
  assert.equal(m.worst(hidden.map(m.hiddenStatus)), "blocked");
  assert.equal(m.worst([null, undefined]), null);
  assert.deepEqual(hidden.map(m.terminalDetail), ["logs/", "~/ · h", "logs/ · Parent", "fish"]);
  assert.equal(m.terminalName(T("t9", { name: "rev", program: agent, title: "x" })), "rev");
  assert.equal(m.terminalName(T("t9", { program: null })), "t9");
  // the labels: ids without the machine, never a space of another machine
  assert.deepEqual(m.spaceLabels(T("t3"), "sp1", "new", "sp2"), ["herdr.space=sp1", "herdr.tab="]);
  assert.deepEqual(m.spaceLabels(T("h/t7"), "h/sp1", "new", null), ["herdr.space=sp1", "herdr.tab="]);
  assert.equal(m.spaceLabels(T("h/t7"), "sp1", "new", null), null);
  assert.deepEqual(m.spaceLabels(T("h/t7"), null, "new", "h/sp2"), ["herdr.space=new", "herdr.tab=", "wt.from=sp2"]);
  assert.deepEqual(m.spaceLabels(T("t3"), null, "new", "h/sp2"), ["herdr.space=new", "herdr.tab="]);
  assert.deepEqual(m.spaceLabels(T("t3", { labels: { "wt.from": "sp9" } }), null, "new", "sp2"), ["herdr.space=new", "herdr.tab="]);
  assert.deepEqual(m.screenTail("a  \r\n\tb\n\nc\n  \n\n", 3), ["    b", "", "c"]);
  assert.deepEqual(m.screenTail("\n\n", 3), []);
  assert.deepEqual(m.screenTail(undefined, 3), []);
  // the terminal that "Hide" takes
  const pane = (terminal, tab, more = {}) => ({ terminal, tab, program: { agent: false }, ...more });
  const split = [pane(null, "b"), pane("t1", "b"), pane("t2", "b", { program: { agent: true } }), pane("t3", "c", { focused: true })];
  assert.equal(m.hideTarget({ id: "b" }, split), "t2");
  assert.equal(m.hideTarget({ id: "b" }, [...split, pane("t4", "b", { focused: true })]), "t4");
  assert.equal(m.hideTarget({ id: "b" }, [pane(null, "b")]), null);
  assert.equal(m.hideTarget(null, split), null);
  const two = [{ id: "x", tabs: [{ id: "b" }, { id: "c" }] }, { id: "y", tabs: [{ id: "d" }] }];
  assert.equal(m.closesSpace("t1", two, [pane("t1", "b"), pane("t2", "c"), pane("t3", "d")]), false);
  assert.equal(m.closesSpace("t3", two, [pane("t1", "b"), pane("t3", "d")]), true);
  assert.equal(m.closesSpace("t3", two, [pane(null, "d"), pane("t3", "d")]), false); // a mod stays
  assert.equal(m.closesSpace("gone", two, []), false);
  assert.deepEqual(["/Users/u/git/x", "/home/u", "/root/a", "/rootfs", "/srv/home/u", null].map(m.tildePath), ["~/git/x", "~", "~/a", "/rootfs", "/srv/home/u", ""]);
  // a new space in a chosen group; the group is empty until the app has the space
  const e = m.empty();
  m.newGroup(e, "new", null, "g9");
  assert.deepEqual(G(e), [["main"], ["g9"]]);
  assert.equal(m.sendTo(e, "h/sp1", "g9"), true);
  assert.equal(m.sendTo(e, "h/sp2", "gone"), false);
  assert.deepEqual(G(e), [["main"], ["g9", "h/sp1"]]);
  console.log("model: hidden terminals passed");
}
