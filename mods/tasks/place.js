// Where the work of a space is, and the data calls that every part of the mod shares.
import { exec, hc, setShared, shared, terminals } from "herdr";
import { KEY, bare, empty, firstTab, machineOf, read } from "./model.js";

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

// { repo, branch, cwd, worktree } of a space, or { cwd } when its place is not a repository.
// `worktree`: the place has files to work on (false in a bare repository).
// Throws when the machine can not be asked.
export async function gitOf(space) {
  const cwd = await placeOf(space);
  if (!cwd) return { cwd: null };
  const on = space.machine ?? null;
  const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--is-inside-work-tree", "--abbrev-ref", "HEAD"], { cwd, on });
  if (r.code !== 0) {
    // A repository without a commit has no HEAD to name: the first lines are still there.
    const [common, inside] = r.stdout.split("\n");
    if (!common || /not a git repository/i.test(r.stderr)) return { cwd };
    return { cwd, repo: repoName(common), branch: "(no commit)", worktree: inside === "true" };
  }
  const [common, inside, ref] = r.stdout.split("\n");
  let branch = ref;
  if (ref === "HEAD") {
    const short = await exec("git", ["rev-parse", "--short", "HEAD"], { cwd, on });
    branch = short.code === 0 ? short.stdout.trim() : "(detached)";
  }
  return { cwd, repo: repoName(common), branch, worktree: inside === "true" };
}

// shared: a request of an overlay to the column, which outlives it: { kind, space, at }.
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
