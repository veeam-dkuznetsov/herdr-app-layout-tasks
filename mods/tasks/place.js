// Where the work of a space is, and the data calls that every part of the mod shares.
import { exec, hc, run, setShared, shared, terminals } from "herdr";
import { KEY, bare, empty, firstTab, machineOf, read, sshTarget } from "./model.js";

// The first terminal of a space, from its first tab when that has one: the row of the space stands
// for that tab. The labels hold the ids of the space and of the tab without the machine.
export function termOf(space, terms) {
  const machine = space.machine ?? null;
  const id = bare(space.id);
  const mine = terms.filter((t) => t.state === "live" && machineOf(t.address) === machine && t.labels?.["herdr.space"] === id);
  const tab = firstTab(space);
  const inFirst = tab ? mine.filter((t) => t.labels?.["herdr.tab"] === bare(tab.id)) : [];
  const from = inFirst.length ? inFirst : mine;
  return from.find((t) => !t.parent) ?? from[0] ?? null;
}

// The folder of the foreground program of the first terminal: the shell stays where it was
// started while its agent works in another worktree.
export async function placeOf(space) {
  const term = termOf(space, terminals());
  let cwd = term?.foreground?.cwd;
  if (!cwd && term) {
    try {
      const r = await hc(["get", term.address, "--json"]);
      if (r.code === 0) {
        const got = JSON.parse(r.stdout);
        cwd = got.foreground?.cwd ?? got.cwd;
      }
    } catch {}
  }
  return cwd || term?.cwd || space.folder || null;
}

const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// The name of a repository from its git folder: the folder that holds .git or .bare, else the
// own name of a bare repository.
function repoName(common) {
  const own = base(common);
  if (own === ".git" || own === ".bare") return base(common.slice(0, -own.length - 1));
  return own.replace(/\.git$/, "");
}

// { repo, branch, cwd, worktree, prefix } of a folder, or { cwd } when it is not in a repository.
// `prefix`: the path from the root of the work tree ("mods/tasks/"; empty in the root).
// `worktree`: the place has files to work on (false in a bare repository).
// Throws when the machine can not be asked.
export async function gitAt(cwd, on) {
  const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--is-inside-work-tree", "--show-prefix", "--abbrev-ref", "HEAD"], { cwd, on });
  if (r.code !== 0) {
    // A repository without a commit has no HEAD to name: the first lines are still there.
    const [common, inside, prefix] = r.stdout.split("\n");
    if (!common || /not a git repository/i.test(r.stderr)) return { cwd };
    return { cwd, repo: repoName(common), branch: "(no commit)", worktree: inside === "true", prefix };
  }
  const [common, inside, prefix, ref] = r.stdout.split("\n");
  let branch = ref;
  if (ref === "HEAD") {
    const short = await exec("git", ["rev-parse", "--short", "HEAD"], { cwd, on });
    branch = short.code === 0 ? short.stdout.trim() : "(detached)";
  }
  return { cwd, repo: repoName(common), branch, worktree: inside === "true", prefix };
}

// The place of a space: the one of its first terminal.
export async function gitOf(space) {
  const cwd = await placeOf(space);
  return cwd ? gitAt(cwd, space.machine ?? null) : { cwd: null };
}

// What the row of a tab needs to know about its lead pane: the place of a shell, the host of ssh.
// null for another program: its name is enough.
export async function tabPlace(pane, on) {
  if (pane.program?.key === "ssh") {
    const r = await hc(["get", pane.terminal, "--json"]);
    if (r.code !== 0) throw new Error(r.stderr);
    const got = JSON.parse(r.stdout);
    return sshTarget(got.foreground?.argv ?? got.argv);
  }
  return pane.program?.shell && pane.cwd ? gitAt(pane.cwd, on) : null;
}

// Shows a space at its first tab: the row of the space stands for that tab.
export const showFirst = (space) => {
  run("space.select", { id: space.id });
  const first = firstTab(space);
  if (first && !first.active) run("tab.select", { id: first.id });
};

// The id of a new space, in the form that the app uses.
export const newSpaceId = () => `sp${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("")}`;

// shared: a request of an overlay to the column, which outlives it: { kind, space, at }; the kind
// "assign" has also `terminal`; its `space` is null for a new one, and `group` is the group of the new one.
// A program started by a menu would stop when the menu closes.
export const REQUEST = "tasks.request";

export const data = () => read(shared(KEY)) ?? empty();

// One change of the groups: read, change, write.
export function mutate(change) {
  const next = data();
  change(next);
  setShared(KEY, next);
}

export const newGroupId = () => `g${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
