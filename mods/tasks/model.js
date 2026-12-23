// The groups of the column Tasks: pure functions over the shared value "tasks.groups".
// { version: 2, groups: [{ id, name, spaces: [space id], folded? }] }
// The order of the arrays is the order on the screen. The group with the id "main" is the one a
// space goes to when nothing names another; in all the rest it is a group like the others.
// A group stays when its last space is closed: only deleteGroup removes one. "main" is always
// there, with that name: it can not be deleted or renamed.
// No imports: the file is tested with node.

export const KEY = "tasks.groups";
export const MAIN = "main";

export const empty = () => ({ version: 2, groups: [{ id: MAIN, name: MAIN, spaces: [] }] });

// A checked copy of the stored value, or null when there is none (the first start).
// Version 1 had the list `lone` in place of the group "main".
export function read(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.groups)) return null;
  const seen = new Set();
  const ids = (list) => (Array.isArray(list) ? list : []).filter((id) => {
    if (typeof id !== "string" || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const names = new Set();
  const groups = [...(Array.isArray(value.lone) && value.lone.length ? [{ id: MAIN, name: MAIN, spaces: value.lone }] : []), ...value.groups]
    .filter((g) => g && typeof g.id === "string" && !names.has(g.id) && names.add(g.id))
    .map((g) => ({ id: g.id, name: g.id === MAIN ? MAIN : String(g.name ?? ""), spaces: ids(g.spaces), ...(g.folded ? { folded: true } : {}) }));
  const data = { version: 2, groups };
  mainGroup(data);
  return data;
}

// "remote-host-with-hc/sp1" -> "remote-host-with-hc"; "sp1" -> null. The same rule holds for the terminal addresses.
export const machineOf = (id) => (id.includes("/") ? id.slice(0, id.indexOf("/")) : null);
export const bare = (id) => id.slice(id.indexOf("/") + 1);
export const qualify = (machine, id) => (machine ? `${machine}/${id}` : id);

export const allIds = (data) => data.groups.flatMap((g) => g.spaces);
export const groupOf = (data, id) => data.groups.find((g) => g.spaces.includes(id)) ?? null;
export const keyOf = (data, id) => groupOf(data, id)?.id ?? null;
const listOf = (data, id) => groupOf(data, id)?.spaces ?? null;

// The group "main"; made as the first one when it is not there.
export function mainGroup(data) {
  let main = data.groups.find((g) => g.id === MAIN);
  if (!main) data.groups.unshift(main = { id: MAIN, name: MAIN, spaces: [] });
  return main;
}

// Removes a group; its spaces go to the end of "main". "main" itself is never removed.
export function deleteGroup(data, gid) {
  const group = data.groups.find((g) => g.id === gid);
  if (!group || gid === MAIN) return false;
  data.groups = data.groups.filter((g) => g !== group);
  if (group.spaces.length) mainGroup(data).spaces.push(...group.spaces);
  return true;
}

export function remove(data, id) {
  const list = listOf(data, id);
  if (list) list.splice(list.indexOf(id), 1);
}

export function insertAfter(data, id, origin) {
  remove(data, id);
  const list = listOf(data, origin) ?? mainGroup(data).spaces;
  const at = list.indexOf(origin);
  list.splice(at < 0 ? list.length : at + 1, 0, id);
}

// To the end of a group. false: the group is not there, nothing changes.
export function sendTo(data, id, group) {
  const target = group === MAIN ? mainGroup(data) : data.groups.find((g) => g.id === group);
  if (!target) return false;
  remove(data, id);
  target.spaces.push(id);
  return true;
}

// `id`: its first space, or null for an empty group.
export function newGroup(data, name, id, gid) {
  if (id) remove(data, id);
  data.groups.push({ id: gid, name, spaces: id ? [id] : [] });
}

export function renameGroup(data, gid, name) {
  const g = data.groups.find((x) => x.id === gid);
  if (g && gid !== MAIN) g.name = name;
}

export function foldGroup(data, gid, folded) {
  const g = data.groups.find((x) => x.id === gid);
  if (!g) return;
  if (folded) g.folded = true; else delete g.folded;
}

// One step among the spaces of `present` (the others keep their place: they are not on the screen).
export function moveSpace(data, id, delta, present) {
  const list = listOf(data, id);
  if (!list) return false;
  const at = list.indexOf(id);
  let to = at + delta;
  while (to >= 0 && to < list.length && present && !present.has(list[to])) to += delta;
  if (to < 0 || to >= list.length) return false;
  list.splice(at, 1);
  list.splice(to, 0, id);
  return true;
}

export function moveGroup(data, gid, delta) {
  const at = data.groups.findIndex((g) => g.id === gid);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= data.groups.length) return false;
  data.groups.splice(to, 0, data.groups.splice(at, 1)[0]);
  return true;
}

// Drops the ids of closed spaces. An id goes only when its machine is in `ready` (null: this
// computer): a machine that is loading or away has its spaces, they are only not seen now.
export function prune(data, present, ready) {
  let changed = false;
  const keep = (id) => {
    const stay = present.has(id) || !ready.has(machineOf(id));
    if (!stay) changed = true;
    return stay;
  };
  for (const g of data.groups) g.spaces = g.spaces.filter(keep);
  return changed;
}

// The stops of the jump over the tasks: every group that has a space on the screen.
export function stops(data, present) {
  return data.groups.map((g) => ({ key: g.id, ids: g.spaces.filter((id) => present.has(id)) }))
    .filter((s) => s.ids.length > 0);
}

// The spaces in the order of the column; the rows of a folded group are not on the screen.
export function order(data, present) {
  const folded = new Set(data.groups.filter((g) => g.folded).map((g) => g.id));
  return stops(data, present).filter((s) => !folded.has(s.key)).flatMap((s) => s.ids);
}

// The spaces that the keys of the next and the previous space go round. `all`: every space in the
// order of the column; else only the group of the shown space (no shown space: the column).
export function round(data, present, active, all) {
  const group = !all && active ? groupOf(data, active) : null;
  return group ? group.spaces.filter((id) => present.has(id)) : order(data, present);
}

// The space to show when `gone` (the shown one) was closed: the next one of its group that is
// there, else the one before it; null when the group has no other space, or `gone` is not known.
export function heir(data, gone, present) {
  const list = listOf(data, gone);
  if (!list) return null;
  const at = list.indexOf(gone);
  return list.slice(at + 1).find((id) => present.has(id)) ?? list.slice(0, at).reverse().find((id) => present.has(id)) ?? null;
}

// The group to show when the last space of the group of `gone` was closed: the nearest group
// above it that has a space on the screen, else the nearest one below; null when there is none.
export function neighbourGroup(data, gone, present) {
  const at = data.groups.findIndex((g) => g.spaces.includes(gone));
  if (at < 0) return null;
  return [...data.groups.slice(0, at).reverse(), ...data.groups.slice(at + 1)]
    .find((g) => g.spaces.some((id) => present.has(id))) ?? null;
}

// The manual mark "needs attention" of a space: the shared value { space id: when it was put }.
// The user puts it on a space to come back to; a visit does not take it off.
export const MARKS = "tasks.marks";
// With these statuses the agent itself works or asks for the eyes: no mark is put, and a mark
// that is there goes.
export const BUSY = ["working", "blocked", "done"];
export const readMarks = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

// The status that a row shows: "marked" for a marked space whose agent is not busy.
export const look = (marks, id, status) => (marks[id] && !BUSY.includes(status) ? "marked" : status);

// Puts the mark on `id` or takes it off. null: nothing changes (the agent is busy).
export function toggleMark(marks, id, status, now) {
  if (!marks[id] && BUSY.includes(status)) return null;
  const next = { ...marks };
  if (next[id]) delete next[id]; else next[id] = now;
  return next;
}

// The marks without those of a space whose agent is busy and of a space that is not in the data
// (`known`: the ids of the data). null: nothing changes.
export function settleMarks(marks, statuses, known) {
  const keep = Object.keys(marks).filter((id) => known.has(id) && !BUSY.includes(statuses[id]));
  if (keep.length === Object.keys(marks).length) return null;
  return Object.fromEntries(keep.map((id) => [id, marks[id]]));
}

// The stack of the agents that asked for the eyes and that were not shown since: the shared value
// [terminal address, ...], the newest one last. The key of the jump takes the newest one.
export const STACK = "tasks.stack";
// The space that the user chose last in another way than the key of the jump: the shared value
// is its id. The key goes there when the stack is empty.
export const HOME = "tasks.home";
// With these statuses the agent asks for the eyes (the app shows a notification).
export const ASKS = ["blocked", "done"];
export const readStack = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);

// The stack after a look at the statuses. `before` and `now`: { address: status } at the last look
// and at this one; `active`: the agent that has the focus. An agent that starts to ask goes on top
// (not the one with the focus, and not one that the last look did not know: after a start of the
// mod its earlier status is not known). An agent leaves the stack when it gets the focus, when it
// no longer asks, and when it is gone. null: nothing changes.
export function attend(stack, before, now, active) {
  let next = stack.filter((id) => id !== active && ASKS.includes(now[id]));
  for (const id of Object.keys(now)) {
    if (id === active || !(id in before)) continue;
    if (ASKS.includes(now[id]) && !ASKS.includes(before[id])) next = [...next.filter((x) => x !== id), id];
  }
  return next.length === stack.length && next.every((id, i) => id === stack[i]) ? null : next;
}

// Where the key of the jump goes: { agent } - the newest one of the stack that does not have the
// focus, else { space } - `home` when it is there and is not the shown space, else null.
// `agents`: agents() of the app; `active`: the shown space; `present`: the ids of the spaces.
export function jump(stack, agents, home, active, present) {
  for (const address of [...stack].reverse()) {
    const agent = agents.find((a) => a.address === address);
    if (agent && !agent.focused) return { agent };
  }
  return home && home !== active && present.has(home) ? { space: home } : null;
}

// The names of spaces for the menu: "repository/branch", only the branch when all of them are in
// one repository (the menu is narrow), the name of the space when its place is not a repository.
export function placeNames(list, git) {
  const repos = new Set(list.map((s) => git[s.id]?.repo ?? null));
  return Object.fromEntries(list.map((s) => {
    const g = git[s.id];
    return [s.id, !g?.repo ? s.name : repos.size === 1 && list.length > 1 ? g.branch : `${g.repo}/${g.branch}`];
  }));
}

// The machine for a new space in a home folder. `local`: always this computer (null). Else the
// machine of the shown space: null when it is on this computer or no space is shown.
export const homeMachine = (spaces, local) => (local ? null : spaces.find((s) => s.active)?.machine ?? null);

// The home folder from the output of `pwd` run on a machine (it starts in the home folder there):
// an absolute path, or null when the output is not one.
export function homeFolder(stdout) {
  const line = String(stdout ?? "").split("\n")[0].trim();
  return line.startsWith("/") ? line : null;
}

// The first tab of a space is the space itself (its row); the other tabs are the rows under it.
export const firstTab = (space) => space.tabs?.[0] ?? null;
export const childTabs = (space) => space.tabs?.slice(1) ?? [];

// The tab beside the shown one of a space, without a wrap: null at the first and at the last one.
// A settled tab (put away by the user) is passed, as the app does.
export function nextTab(space, delta) {
  const tabs = (space?.tabs ?? []).filter((tab) => tab.active || !tab.settled);
  const at = tabs.findIndex((tab) => tab.active);
  return at < 0 ? null : tabs[at + delta] ?? null;
}

// The status for the row of a space: the one of its first tab, because the other tabs show theirs.
export const rowStatus = (space) => (firstTab(space) ? firstTab(space).status : space.status);

// The pane that a tab is named after: the one of its agent, else the first one.
export const leadPane = (mine) => mine.find((p) => p.program?.agent) ?? mine[0] ?? null;

// A terminal title without the status sign that an agent puts before it.
const cleanTitle = (title) => String(title ?? "").replace(/^[^\p{L}\p{N}~/.]+/u, "").trim();

// The text of the row of a tab. A name that the user gave stays. Else: an agent has its title, a
// shell its place, ssh its host, another program its name.
// `lead`: leadPane of the tab; `place`: what was read about it (gitAt or sshTarget), or null;
// `own`: the place of the space, that the row above shows.
export function tabLabel(tab, lead, place, own) {
  if (tab.named) return tab.name;
  const program = lead?.program;
  const name = program?.name || "Terminal";
  if (program?.agent) return cleanTitle(lead.title) || name;
  if (program?.key === "ssh") return sshLabel(place, lead.title) || name;
  if (program?.shell) return shellLabel(place, own) || name;
  return name;
}

// The place of a shell: "repository/branch"; in the repository and the branch of the space (the
// row above has them) the path from the root of the work tree: "./mods/"; else the name of the folder: "logs/". A folder
// ends with "/", so it is not taken for a program.
export function shellLabel(place, own) {
  if (!place?.cwd) return null;
  if (place.repo) {
    const same = place.worktree && place.repo === own?.repo && place.branch === own?.branch;
    return same ? `./${place.prefix ?? ""}` : `${place.repo}/${place.branch}`;
  }
  if (/^(\/home\/[^/]+|\/Users\/[^/]+|\/root)\/*$/.test(place.cwd)) return "~/";
  return `${place.cwd.replace(/\/+$/, "").split("/").pop()}/`;
}

// A path with "~" for the home folder, on this computer or on another machine.
export const tildePath = (path) => String(path ?? "").replace(/^(\/home\/[^/]+|\/Users\/[^/]+|\/root)(?=\/|$)/, "~");

// The options of ssh that take a value.
const SSH_VALUE = "BbcDEeFIiJLlmOoPpQRSWw";

// { host, command } from the arguments of ssh: the host as it was typed (also an alias of the ssh
// config) without the user and the port; `command`: the name of the remote program, or null.
export function sshTarget(argv) {
  let host = null;
  for (let i = 1; i < (argv?.length ?? 0); i++) {
    const arg = argv[i];
    if (arg.startsWith("-") && arg !== "-" && arg !== "--") {
      // Flags can stand together ("-tp 22"); the value is the rest of the argument or the next one.
      const at = [...arg].findIndex((c, k) => k > 0 && SSH_VALUE.includes(c));
      if (at === arg.length - 1) i++;
      continue;
    }
    if (arg === "--") continue;
    if (host) return { host, command: arg.trim().split(/\s+/)[0].split("/").pop() || null };
    const uri = arg.startsWith("ssh://");
    host = (uri ? arg.slice(6).replace(/\/.*$/, "").replace(/:\d+$/, "") : arg).replace(/^.*@/, "");
  }
  return host ? { host, command: null } : null;
}

// "host: path or program". They come from the terminal title that the other side sets ("user@host:
// ~/path", "[host] program"), else from the command of ssh. A title that starts with "ssh" was
// set by the shell of this side.
export function sshLabel(target, title) {
  const text = String(title ?? "").trim();
  const rest = /^ssh\b/.test(text) ? "" : cleanTitle(text.replace(/^\[[^\]]+\]\s*/, "").replace(/^[^\s@:]+@[^\s:]+(:\s*|\s+|$)/, ""));
  if (!target?.host) return rest || null;
  const more = rest && rest !== target.host ? rest : target.command;
  return more ? `${target.host}: ${more}` : target.host;
}

// The label of a terminal that the column started for a window over the space (lazygit, yazi).
export const TOOL_LABEL = "tasks.tool";

// The live terminals that the window does not show: they have no space and no pane. First the plain
// ones, then the helpers (`helper`: the terminal that started it still lives). A helper of a helper is a helper.
// `terms`: terminals() of the app; `panes`: panes(), a pane made a moment ago can be without the label.
export function hiddenTerminals(terms, panes) {
  const live = new Map(terms.filter((t) => t.state === "live").map((t) => [t.address, t]));
  const shown = new Set(panes.map((p) => p.terminal));
  const hidden = [...live.values()]
    .filter((t) => !t.labels?.["herdr.space"] && !t.labels?.[TOOL_LABEL] && !shown.has(t.address))
    .map((t) => ({ term: t, helper: live.get(t.parent) ?? null }));
  return [...hidden.filter((h) => !h.helper), ...hidden.filter((h) => h.helper)];
}

// The terminal of a tab that the menu hides: the one with the focus, else the one that the tab is named
// after; null when the tab has only panes of mods.
export function hideTarget(tab, panes) {
  const mine = panes.filter((p) => p.tab === tab?.id && p.terminal);
  return (mine.find((p) => p.focused) ?? leadPane(mine))?.terminal ?? null;
}

// Is this terminal the only pane of its space? The app closes a space without a pane.
export function closesSpace(address, spaces, panes) {
  const tab = panes.find((p) => p.terminal === address)?.tab;
  const tabs = spaces.find((s) => s.tabs?.some((x) => x.id === tab))?.tabs.map((x) => x.id) ?? [];
  return tabs.length > 0 && panes.filter((p) => tabs.includes(p.tab)).length === 1;
}

// The status of a hidden terminal. A helper is never "done": it reports to its parent, as in the
// lists of the app.
export function hiddenStatus({ term, helper }) {
  if (term.status === "error") return "blocked";
  return helper && term.status === "done" ? "idle" : term.status ?? null;
}

// The most urgent status of a list, or null.
export const worst = (list) => ["blocked", "done", "marked", "working", "idle"].find((st) => list.includes(st)) ?? null;

// The name of a terminal: the one that was given to it, the title of an agent, else its program.
export function terminalName(term) {
  const program = term.program?.name || term.address;
  return term.name || (term.program?.agent && cleanTitle(term.title)) || term.template || program;
}

// What tells it from the others: its folder, its machine, the terminal that started it.
export function terminalDetail({ term, helper }) {
  const cwd = term.foreground?.cwd ?? term.cwd;
  return [shellLabel(cwd ? { cwd } : null), machineOf(term.address), helper && terminalName(helper)].filter(Boolean).join(" · ");
}

// The last `rows` lines of the text of a screen, without the empty ones at its end.
export function screenTail(text, rows) {
  const lines = String(text ?? "").replace(/\r/g, "").replace(/\t/g, "    ").split("\n").map((line) => line.trimEnd());
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines.slice(-rows);
}

// The labels that give a terminal a space. `space`: an id of the app on the machine of the terminal,
// or null for a new space with the id `fresh`; `shown`: the shown space, a new one goes to its group. The
// labels hold ids without the machine. An old tab is dropped: the app makes a new one.
// null: the space is on another machine, a terminal can not go there.
export function spaceLabels(term, space, fresh, shown) {
  const machine = machineOf(term.address);
  if (space && machineOf(space) !== machine) return null;
  const from = !space && !term.labels?.["wt.from"] && shown && machineOf(shown) === machine ? [`wt.from=${bare(shown)}`] : [];
  return [`herdr.space=${space ? bare(space) : fresh}`, "herdr.tab=", ...from];
}

// The neighbour of `current` in `list` (wraps); the first or the last one when `current` is not there.
export function step(list, current, delta) {
  if (!list.length) return null;
  const at = list.indexOf(current);
  if (at < 0) return delta > 0 ? list[0] : list[list.length - 1];
  return list[(at + delta + list.length) % list.length];
}

// Where a new space goes. `born`: { active, prev } - it was the shown space when it appeared, and
// the space shown before it. `from`: the label wt.from of its terminal (an id of its machine).
export function place(data, id, machine, from, born, present) {
  const known = new Set(allIds(data));
  const origin = from ? qualify(machine, from) : null;
  if (origin && origin !== id && known.has(origin) && present.has(origin)) insertAfter(data, id, origin);
  else if (born?.active && born.prev && born.prev !== id && known.has(born.prev)) insertAfter(data, id, born.prev);
  else mainGroup(data).spaces.push(id);
}
