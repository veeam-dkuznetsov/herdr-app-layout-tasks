// The column Tasks: every group with its spaces. It keeps the
// groups in step with the spaces of the app and answers the commands of the keys.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, appHome, checking, closeOverlay, exec, hc, home, layout, machines, nextCommand, notify, openOverlay, panes, readTextFile, run, setShared, settings, shared, spaces, terminals, window } from "herdr";
import { HOME, KEY, MARKS, STACK, TOOL_LABEL, allIds, attend, childTabs, empty, firstTab, foldGroup, groupOf, heir, hiddenStatus, hiddenTerminals, hideTarget, homeFolder, homeMachine, jump, keyOf, leadPane, look, machineOf, mainGroup, neighbourGroup, nextTab, place, placeNames, prune, qualify, read, readMarks, readStack, round, rowStatus, sendTo, settleMarks, spaceLabels, step, stops, tabLabel, terminalName, toggleMark, worst } from "./model.js";
import { REQUEST, gitOf, mutate, newSpaceId, showFirst, tabPlace, termOf } from "./place.js";
import { MENU, openMenu } from "./menu.js";
import { FILE, columnSettings, parseSettings } from "./settings-core.js";

// The programs that the menu opens over the terminal; each is also a command of the mod.
const TOOLS = ["lazygit", "yazi"];
// shared: { group id: space id } - the space of each group that was shown last.
const LAST = "tasks.last";
// shared: the id of the space that was shown before the shown one.
const PREV = "tasks.prev";

const SETTLE = 200; // a new space waits this long, so the app has shown it and its terminal is listed
const GIVE_UP = 1500; // ... and no longer than this for a terminal with its labels
const STEADY = 3000; // a machine must be ready this long before the ids of its closed spaces go
const GIT_EVERY = 60000;
const SETTINGS_EVERY = 5000; // how often the settings file is read again

const findNode = (node, id) => {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
};

export class Column {
  constructor(cx, options = {}) {
    this.options = options; // the props of the block; the settings file is laid over them
    this.cycle = options.cycle === "all" ? "all" : "group"; // what the keys of the next space go round
    this.fileText = null;
    this.fileAt = 0;
    this.git = {}; // space -> { repo, branch, cwd }
    this.gitAt = {}; // space -> when it was read
    this.asked = new Set(); // spaces whose read runs now
    this.live = {}; // space -> the folder and the branch of its terminal as the app gave them at the last look
    this.status = {}; // space -> its status at the last look
    this.asks = {}; // agent (its terminal) -> its status at the last look
    this.tabs = {}; // tab -> { live, at, asked, place }: what was read about its lead pane
    this.tabNames = {}; // tab -> the text of its row, for the tabs after the first one
    this.marks = {}; // the manual marks at the last render
    this.shown = undefined; // the shown space at the last look; undefined before the first one
    this.jumped = null; // the space that the key of the jump chose: showing it is not a choice of the user
    this.prev = typeof shared(PREV) === "string" ? shared(PREV) : null; // the space that was shown before the shown one
    this.wanted = {}; // space that a hidden terminal gets -> the group that the user chose for it
    this.born = {}; // new space -> { at, active, prev }
    // group -> its space that was shown last. Kept in a shared value, so it lives through a
    // restart of the app and a switch of the layout.
    const last = shared(LAST);
    this.lastIn = last && typeof last === "object" && !Array.isArray(last) ? { ...last } : {};
    this.lastActive = null;
    this.readySince = {}; // machine -> since when its layout is ready
    this.waiting = false;
    if (checking()) return;
    if (shared(MENU)) setShared(MENU, null);
    if (shared(REQUEST)) setShared(REQUEST, null);
    cx.timer.every(250, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        this.command(command, cx);
        cx.notify();
      }
    });
  }

  // The groups against the spaces of the app. Called on every render; writes only on a change.
  sync() {
    const sp = spaces();
    const now = Date.now();
    const stored = read(shared(KEY));
    const first = !stored;
    const data = stored ?? empty();
    const present = new Set(sp.map((s) => s.id));
    // The shown space was closed: the app shows the first space of its own order. Show the
    // neighbour of the closed one in its group instead (the group has it until the prune below);
    // when it was the last one of its group, the space of the group above that was shown last.
    if (this.lastActive && !present.has(this.lastActive) && !checking()) {
      let next = heir(data, this.lastActive, present);
      if (!next) {
        const group = neighbourGroup(data, this.lastActive, present);
        const here = group?.spaces.filter((id) => present.has(id)) ?? [];
        next = here.includes(this.lastIn[group?.id]) ? this.lastIn[group.id] : here[0] ?? null;
      }
      this.lastActive = null;
      if (next && !sp.find((s) => s.id === next)?.active) run("space.select", { id: next });
    }
    // A machine counts as ready after it stayed so for a moment: its spaces can come a little later
    // than its state, and an id that is dropped too early loses its group.
    const ready = new Set();
    let settling = false;
    for (const m of machines()) {
      const name = m.name ?? null;
      if (m.layout !== "ready") { delete this.readySince[name]; continue; }
      if (now - (this.readySince[name] ??= now) >= STEADY) ready.add(name);
      else settling = true;
    }
    let changed = prune(data, present, ready);
    const known = new Set(allIds(data));
    const terms = terminals();
    this.waiting = settling;
    for (const s of sp) {
      if (known.has(s.id)) continue;
      if (first) { mainGroup(data).spaces.push(s.id); changed = true; continue; }
      // A choice of the user; when that group is gone, the space is placed like any new one.
      const group = this.wanted[s.id];
      delete this.wanted[s.id];
      if (group && sendTo(data, s.id, group)) { changed = true; continue; }
      const born = this.born[s.id] ??= { at: now, active: false, prev: this.lastActive };
      born.active ||= s.active;
      const term = termOf(s, terms);
      const age = now - born.at;
      if (age < SETTLE || (!term && age < GIVE_UP)) { this.waiting = true; continue; }
      place(data, s.id, s.machine ?? null, term?.labels?.["wt.from"], born, present);
      delete this.born[s.id];
      changed = true;
    }
    for (const id of Object.keys(this.born)) if (!present.has(id)) delete this.born[id];
    const active = sp.find((s) => s.active)?.id ?? null;
    // The space "home": the one that was shown last in another way than the key of the jump. The
    // first look after a start only notes the shown space. It is done here and not in the timer,
    // so the ring of "home" moves in the same frame as the shown row.
    if (active !== this.shown) {
      if (active && this.shown && this.prev !== this.shown) {
        this.prev = this.shown;
        if (!checking()) setShared(PREV, this.prev);
      }
      if (active !== this.jumped) {
        this.jumped = null;
        if (active && this.shown !== undefined && shared(HOME) !== active && !checking()) setShared(HOME, active);
      }
      this.shown = active;
    }
    const key = active ? keyOf(data, active) : null;
    if (key) {
      this.lastActive = active;
      if (this.lastIn[key] !== active) {
        this.lastIn[key] = active;
        // Only the groups that are there: a deleted group leaves no line.
        const ids = new Set(data.groups.map((g) => g.id));
        for (const k of Object.keys(this.lastIn)) if (!ids.has(k)) delete this.lastIn[k];
        if (!checking()) setShared(LAST, { ...this.lastIn });
      }
    }
    // Also when the stored value has an older form (version 1 had no group "main").
    if ((changed || first || shared(KEY)?.version !== data.version) && !checking()) setShared(KEY, data);
    return { data, sp, present, active };
  }

  tick(cx) {
    const request = shared(REQUEST);
    if (request) {
      setShared(REQUEST, null);
      if (TOOLS.includes(request.kind)) this.tool(request.kind, request.space, cx);
      else if (request.kind === "assign") this.assign(request.terminal, request.space, request.group, cx);
    }
    if (this.waiting) cx.notify();
    if (!window()?.visible) return;
    if (!checking() && Date.now() - this.fileAt >= SETTINGS_EVERY) this.readSettings(cx);
    const now = Date.now();
    const sp = spaces();
    // The stack of the agents that asked for the eyes.
    const agentList = agents();
    const asks = Object.fromEntries(agentList.map((a) => [a.address, a.status]));
    const stack = attend(readStack(shared(STACK)), this.asks, asks, agentList.find((a) => a.focused)?.address ?? null);
    this.asks = asks;
    if (stack) setShared(STACK, stack);
    for (const id of Object.keys(this.status)) if (!sp.some((s) => s.id === id)) delete this.status[id];
    const terms = terminals();
    const all = panes();
    // Read here and not in the render: the title of a working agent changes all the time (its
    // status sign), and only a change of the text that is left may draw the column again.
    const names = {};
    const known = this.tabs;
    this.tabs = {};
    for (const s of sp) for (const tab of childTabs(s)) {
      const lead = leadPane(all.filter((p) => p.tab === tab.id));
      const entry = this.tabs[tab.id] = known[tab.id] ?? { live: null, at: 0, asked: false, place: null };
      if (lead) this.readTab(entry, lead, s.machine ?? null);
      names[tab.id] = tabLabel(tab, lead, entry.place, this.git[s.id]);
    }
    if (JSON.stringify(names) !== JSON.stringify(this.tabNames)) { this.tabNames = names; cx.notify(); }
    for (const id of Object.keys(this.live)) if (!sp.some((s) => s.id === id)) delete this.live[id];
    for (const s of sp) {
      const ended = this.status[s.id] === "working" && s.status !== "working";
      this.status[s.id] = s.status;
      if (this.asked.has(s.id)) continue;
      // The app gives the folder of a terminal and its branch live: a change of one of them (a
      // `cd`, `wt open`, `git switch`) is read at once, not at the next minute. The value is
      // only compared with the one of the last look; what the row shows comes from git.
      const term = termOf(s, terms);
      const pane = term ? all.find((p) => p.terminal === term.address) : null;
      const live = `${term?.foreground?.cwd ?? pane?.cwd ?? term?.cwd ?? ""}\n${pane?.branch ?? ""}`;
      const moved = s.id in this.live && this.live[s.id] !== live;
      this.live[s.id] = live;
      if (!(s.id in this.gitAt) || ended || moved || now - this.gitAt[s.id] > GIT_EVERY) this.readGit(s, cx);
    }
    // A manual mark goes when the agent of its space works or asks for the eyes itself, and
    // when its space is no longer in the data.
    const data = read(shared(KEY));
    if (data) {
      const left = settleMarks(readMarks(shared(MARKS)), this.status, new Set(allIds(data)));
      if (left) setShared(MARKS, left);
    }
  }

  // The settings file of the layout (`layout-tasks.settings.json`, section "tasks") over the props.
  readSettings(cx) {
    this.fileAt = Date.now();
    cx.spawn(async () => {
      let text = null;
      try { text = await readTextFile(`${appHome()}/${FILE}`); } catch { /* no file: the props of the layout */ }
      if (text === this.fileText) return;
      this.fileText = text;
      const { value, error } = parseSettings(text);
      if (error) return; // the last good settings stay
      this.cycle = { ...this.options, ...columnSettings(value) }.cycle === "all" ? "all" : "group";
    });
  }

  newHome(machine, cx) {
    if (!machine) { run("space.new", { folder: home(), machine: "" }); return; }
    cx.spawn(async () => {
      try {
        // A program that `exec` starts on a machine begins in the home folder there.
        const r = await exec("pwd", [], { on: machine, timeout: 10_000 });
        const folder = r.code === 0 ? homeFolder(r.stdout) : null;
        if (!folder) throw new Error((r.stderr || "no home folder").trim().slice(0, 200));
        run("space.new", { folder, machine });
      } catch (e) {
        notify({ title: `No new space on ${machine}`, body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  // The place of a tab is read when its program, folder or branch changes, and once a minute. The
  // next look of the timer takes the answer. A place of another program is dropped at once.
  readTab(entry, pane, on) {
    const program = `${pane.terminal} ${pane.program?.key}`;
    const live = `${program}\n${pane.cwd ?? ""}\n${pane.branch ?? ""}`;
    if (entry.program !== program) { entry.program = program; entry.place = null; }
    if (entry.asked || (entry.live === live && Date.now() - entry.at <= GIT_EVERY)) return;
    Object.assign(entry, { live, at: Date.now(), asked: true });
    tabPlace(pane, on)
      .then((place) => { if (entry.program === program) entry.place = place; })
      .catch(() => {}) // the machine is away: keep what was shown
      .finally(() => { entry.asked = false; });
  }

  readGit(space, cx) {
    this.asked.add(space.id);
    this.gitAt[space.id] = Date.now();
    cx.spawn(async (cx) => {
      let got;
      try { got = await gitOf(space); } catch { got = this.git[space.id]; } // the machine is away: keep what was shown
      this.asked.delete(space.id);
      if (JSON.stringify(got) === JSON.stringify(this.git[space.id])) return;
      this.git[space.id] = got;
      cx.notify();
    });
  }

  // A program for the place of a space (lazygit, yazi), in a window over the terminal. It runs in
  // a terminal of its own on the machine of the space (no label of a space, so it is not one; the label
  // TOOL_LABEL keeps it out of the hidden terminals); when the program ends, the terminal and the window go. lazygit only where there is a work tree.
  tool(program, id, cx) {
    const space = spaces().find((s) => s.id === id);
    const place = this.git[id];
    if (!space || !place?.cwd || !TOOLS.includes(program)) return;
    if (program === "lazygit" && !place.worktree) return;
    cx.spawn(async () => {
      try {
        // One at a time: the one before can live on when its window was closed by a layout switch.
        if (this.lazy) await hc(["kill", this.lazy]).catch(() => {});
        const on = space.machine ?? null;
        const r = await hc(["run", "--json", "--bg", "--no-parent", "--rm", "--label", `${TOOL_LABEL}=${program}`, "--cwd", place.cwd, ...(on ? ["--on", on] : []), "--", program]);
        const address = r.code === 0 ? JSON.parse(r.stdout).address : null;
        if (!address) throw new Error((r.stderr || r.stdout).trim().slice(0, 300) || "no terminal");
        this.lazy = address;
        openOverlay({ kind: "dialog", modal: true, width: 0.92, height: 0.9,
          layout: { id: `tasks-${program}`, type: "block", content: { terminal: address } } });
        // No pane.focus here: for a terminal of an overlay the command fails with a notification.
      } catch (e) {
        notify({ title: `${program} did not start`, body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  // Gives a hidden terminal a space: the app shows a terminal with the label of a space there, as a
  // new tab, and makes the space when it does not know the id. The shown space stays. `group`: where a new
  // space goes; it can not be put there now, because the prune drops an id that the app does not have.
  assign(address, space, group, cx) {
    const term = terminals().find((x) => x.address === address);
    const fresh = newSpaceId();
    const id = qualify(machineOf(address), fresh);
    if (term && !space && group) this.wanted[id] = group;
    const labels = term ? spaceLabels(term, space, fresh, spaces().find((s) => s.active)?.id ?? null) : null;
    cx.spawn(async () => {
      try {
        if (!labels) throw new Error(term ? "the space is on another machine" : "the terminal has ended");
        const r = await hc(["label", address, ...labels]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 300) || "hc label failed");
      } catch (e) {
        delete this.wanted[id];
        notify({ title: `${address} did not get a space`, body: String(e?.message ?? e), level: "error" });
      }
    });
  }

  command(name, cx) {
    const { data, sp, present, active } = this.sync();
    if (name === "next" || name === "prev") {
      // The setting `cycle` of the block in the layout: "all" goes over every space of the column,
      // "group" (the default) stays in the group of the shown space. The keys go to the first tab
      // of a space; the other tabs have the commands next_tab and prev_tab.
      const id = step(round(data, present, active, this.cycle === "all"), active, name === "next" ? 1 : -1);
      if (id && id !== active) showFirst(sp.find((s) => s.id === id));
    } else if (name === "next_tab" || name === "prev_tab") {
      // The tabs of the shown space. They stop at the ends; tab.next and tab.prev of the app go round.
      const tab = nextTab(sp.find((s) => s.id === active), name === "next_tab" ? 1 : -1);
      if (tab) run("tab.select", { id: tab.id });
    } else if (name === "next_task" || name === "prev_task") {
      const all = stops(data, present);
      const keys = all.map((s) => s.key);
      const key = step(keys, active ? keyOf(data, active) : null, name === "next_task" ? 1 : -1);
      const stop = all.find((s) => s.key === key);
      if (!stop) return;
      const id = stop.ids.includes(this.lastIn[key]) ? this.lastIn[key] : stop.ids[0];
      if (id !== active) run("space.select", { id });
    } else if (/^group[1-9]$/.test(name)) {
      // The group with that number (its place in the column, from 1): its space that was shown last.
      const group = data.groups[Number(name.slice(5)) - 1];
      // While the menu is open the keys do not go to a group behind it: on the page "Send to" they
      // send the space to the group, on the page of a hidden terminal they give it a space there, on
      // the other pages they do nothing.
      const open = shared(MENU);
      if (open) {
        if (open.menu === "assign" && group) {
          closeOverlay(open.overlay);
          setShared(MENU, null);
          this.assign(open.terminal, null, group.id, cx);
          return;
        }
        if (open.menu !== "send" || !group || group.id === keyOf(data, open.space)) return;
        closeOverlay(open.overlay);
        setShared(MENU, null);
        mutate((d) => sendTo(d, open.space, group.id));
        return;
      }
      const here = group?.spaces.filter((id) => present.has(id)) ?? [];
      const id = here.includes(this.lastIn[group?.id]) ? this.lastIn[group.id] : here[0];
      if (id && id !== active) run("space.select", { id });
    } else if (TOOLS.includes(name)) {
      if (active) this.tool(name, active, cx);
    } else if (name === "menu") {
      // The key again closes the menu that is open.
      const open = shared(MENU);
      if (open) { closeOverlay(open.overlay); setShared(MENU, null); }
      else if (active) this.menu({ menu: "space", space: active }, null);
    } else if (name === "mark") {
      // The manual mark "needs attention" of the shown space: on and off.
      const next = active ? toggleMark(readMarks(shared(MARKS)), active, this.status[active], Date.now()) : null;
      if (next) setShared(MARKS, next);
    } else if (name === "attention") {
      // The newest agent that asked for the eyes and was not shown since: its space, its tab and
      // its pane. When there is none, the space "home".
      const stack = readStack(shared(STACK));
      const to = jump(stack, agents(), shared(HOME), active, present);
      if (!to) return;
      const id = to.agent?.space ?? to.space;
      if (id !== active) this.jumped = id;
      if (to.agent) {
        setShared(STACK, stack.filter((x) => x !== to.agent.address));
        run("agent.focus", { terminal: to.agent.address });
      } else run("space.select", { id });
    } else if (name === "back") {
      // The space that was shown before this one, whoever chose it. The space that the key
      // leaves becomes "home", so its row gets the ring and the key again comes back.
      const id = this.prev;
      if (!id || id === active || !present.has(id)) return;
      if (active) setShared(HOME, active);
      this.jumped = id;
      run("space.select", { id });
    } else if (name === "new_home" || name === "new_home_local") {
      // A new space in the home folder: on the machine of the shown space (`new_home`) or on this
      // computer (`new_home_local`). `space.new` does not expand "~", so the folder is named in full.
      this.newHome(homeMachine(sp, name === "new_home_local"), cx);
    }
  }

  // Where the click was; next to the column for the key (`click`: null).
  menu(options, click) {
    const width = findNode(layout(), "sidebar")?.size?.px ?? 268;
    const zoom = Number(settings().zoom) || 1;
    const at = click?.position ? { x: click.position.x, y: click.position.y } : click === null ? { x: (width + 8) * zoom, y: 48 * zoom } : undefined;
    const place = options.menu === "space" ? this.git[options.space] : null;
    // The menu can not read the places: it gets the names of the spaces of the group.
    const ids = options.menu === "space" ? groupOf(read(shared(KEY)) ?? empty(), options.space)?.spaces ?? [] : [];
    const names = placeNames(spaces().filter((s) => ids.includes(s.id)), this.git);
    // What "Hide" takes: from the row of a tab a terminal of that tab, from the row of a space one of its
    // first tab, from the key the one with the focus.
    const space = options.menu === "space" ? spaces().find((s) => s.id === options.space) : null;
    const tab = !space ? null : options.tab ? space.tabs?.find((x) => x.id === options.tab)
      : click === null ? space.tabs?.find((x) => x.active) : firstTab(space);
    const address = tab ? hideTarget(tab, panes()) : null;
    const term = address ? terminals().find((x) => x.address === address) : null;
    const hide = term ? { terminal: address, name: terminalName(term) } : null;
    // The names of all the spaces: for the page that gives a hidden terminal a space.
    const places = placeNames(spaces(), this.git);
    openMenu({ ...options, names, places, hide, ...(place?.worktree ? { lazygit: true } : {}), ...(place?.cwd ? { yazi: true } : {}) }, at);
  }

  // "repository/branch": the repository in the color of the row, the branch dim.
  // Not a repository: the name of the space.
  label(t, s) {
    const g = this.git[s.id];
    const ink = s.active ? t.foreground : t.muted;
    if (!g?.repo) return div().flex_1().min_w(0).truncate().text_color(ink).child(s.name);
    return h_flex().flex_1().min_w(0)
      .child(div().flex_initial().min_w(24).truncate().text_color(ink).child(g.repo))
      .child(div().flex_none().text_color(t.dim).child("/"))
      .child(div().flex_1().min_w(40).truncate().text_color(t.dim).child(g.branch));
  }

  // `home`: the space "home" has a ring round its mark, in the color of the mark, while another
  // space is shown (the shown row is seen by its background).
  mark(t, status, home = false) {
    const slot = h_flex().w(14).flex_none().items_center().justify_center();
    if (home) {
      const color = status === "working" ? t.ansi2 : status === "blocked" || status === "done" ? t[status] : status === "marked" ? t.blocked : t.dim;
      const ring = h_flex().size(14).rounded(7).border_1().border_color(color).items_center().justify_center();
      if (status === "working" || status === "blocked" || status === "done") return slot.child(ring.child(div().size(8).rounded(4).bg(color)));
      if (status === "marked") return slot.child(ring.child(h_flex().size(9).rounded(5).border_1().border_color(color).items_center().justify_center()
        .child(div().size(3).rounded(2).bg(color))));
      return slot.child(status === "idle" ? ring.child(div().size(5).rounded(3).bg(color)) : ring);
    }
    // An agent works: a still green dot (a design choice; first it was the turning arc of
    // the app in the color `working`). Green is `ansi2`: the theme has no green among its status colors.
    if (status === "working") return slot.child(div().size(8).rounded(4).bg(t.ansi2));
    if (status === "blocked" || status === "done") return slot.child(div().size(8).rounded(4).bg(t[status]));
    // The manual mark: a ring with a dot, so it is not taken for the dot of the agent.
    if (status === "marked") return slot.child(h_flex().size(11).rounded(6).border_1().border_color(t.blocked).items_center().justify_center()
      .child(div().size(3).rounded(2).bg(t.blocked)));
    if (status === "idle") return slot.child(div().size(5).rounded(3).bg(t.dim));
    return slot;
  }

  // The row of a space is also the row of its first tab: the background of the shown row is here
  // only while that tab is shown, else it is on the row of the shown tab.
  row(t, s) {
    const shown = s.active && !childTabs(s).some((tab) => tab.active);
    const cwd = this.git[s.id]?.cwd;
    return h_flex().id(`tasks-space-${s.id}`).h(28).flex_none().px(8).gap(7).items_center().rounded(7)
      .when(shown, (el) => el.bg(t.selected))
      .when(!shown, (el) => el.hover((st) => st.bg(t.hover)))
      .cursor_pointer().tooltip([s.name, s.machine, cwd].filter(Boolean).join(" · "))
      .on_click(() => showFirst(s))
      .on_mouse_down("right", (e) => this.menu({ menu: "space", space: s.id }, e))
      .child(this.mark(t, look(this.marks, s.id, rowStatus(s)), s.id === this.home && !s.active))
      .child(this.label(t, s))
      // A space of another machine: a mark at the right end (its name is in the tooltip). It is
      // the character U+F0318 (nf-md-lan-connect, two computers on a line) of a Nerd Font, so it
      // needs such a terminal font. It was chosen after U+F08C0 "SSH" and U+EB3A.
      .when(Boolean(s.machine), (el) => el.child(div().flex_none().font_family(settings().font_family ?? "JetBrains Mono")
        .text_size(13).text_color(t.dim).opacity(0.35).child("\u{F0318}")));
  }

  // A tab after the first one: a row one level under the row of its space.
  tabRow(t, s, tab) {
    const shown = s.active && tab.active;
    const name = this.tabNames[tab.id] ?? (tab.named ? tab.name : "Terminal");
    return h_flex().id(`tasks-tab-${tab.id}`).h(24).flex_none().ml(21).px(8).gap(7).items_center().rounded(7)
      .when(shown, (el) => el.bg(t.selected))
      .when(!shown, (el) => el.hover((st) => st.bg(t.hover)))
      .cursor_pointer().tooltip([`Tab ${tab.index}`, name, this.tabs[tab.id]?.place?.cwd].filter(Boolean).join(" · "))
      .on_click(() => { run("space.select", { id: s.id }); run("tab.select", { id: tab.id }); })
      .on_mouse_down("right", (e) => this.menu({ menu: "space", space: s.id, tab: tab.id }, e))
      .child(this.mark(t, tab.status))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(shown ? t.foreground : t.muted).child(name));
  }

  // The spaces of a list that are not in spaces(): their machine is loading or away.
  missing(t, ids, present, key) {
    const away = new Map();
    for (const id of ids) if (!present.has(id)) away.set(machineOf(id), (away.get(machineOf(id)) ?? 0) + 1);
    const states = new Map(machines().map((m) => [m.name ?? null, m.layout]));
    return [...away].map(([machine, count]) => h_flex().id(`tasks-away-${key}-${machine ?? "local"}`).h(24).flex_none().px(8).pl(29).items_center()
      .text_size(11.5).text_color(t.dim)
      .child(`${count} on ${machine ?? "this computer"} (${states.get(machine) === "loading" ? "loading" : "unavailable"})`));
  }

  // `number`: the place of the group in the column, from 1; it changes when the group moves.
  // Only the first nine groups have one: the keys of the jump end at 9.
  heading(t, group, here, active, number) {
    const urgent = worst(here.map((s) => look(this.marks, s.id, s.status)));
    const shown = group.folded && here.some((s) => s.id === active);
    return h_flex().id(`tasks-group-${group.id}`).h(28).mt(8).flex_none().px(8).gap(6).items_center().rounded(7)
      .text_size(13).font_family(settings().font_family ?? "JetBrains Mono").font_semibold().text_color(t.accent)
      .when(shown, (el) => el.bg(t.selected)).hover((st) => st.bg(t.hover)).cursor_pointer()
      .on_click(() => mutate((d) => foldGroup(d, group.id, !group.folded)))
      .on_mouse_down("right", (e) => this.menu({ menu: "group", group: group.id }, e))
      .child(svg(`mods/workspace-chrome/chevron-${group.folded ? "right" : "down"}.svg`).size(11).flex_none())
      .when(number <= 9, (el) => el.child(h_flex().h(17).min_w(17).px(3).flex_none().rounded(4).bg(t.ansi3).items_center().justify_center()
        .text_size(11.5).font_bold().text_color(t.background).child(String(number))))
      .child(div().flex_1().min_w(0).truncate().child((group.name || "(no name)").toUpperCase()))
      .when(Boolean(group.folded), (el) => el.child(div().flex_none().child(String(here.length))).child(this.mark(t, urgent)));
  }

  // The terminals without a space: how many there are, under the groups. It does not scroll away.
  hiddenRow(t, hidden) {
    const count = hidden.length;
    return h_flex().id("tasks-hidden").h(28).mx(8).mb(8).px(8).gap(7).flex_none().items_center().rounded(7)
      .hover((st) => st.bg(t.hover)).cursor_pointer().tooltip("Live terminals without a space. Click: the list")
      .on_click((e) => this.menu({ menu: "hidden" }, e))
      .child(this.mark(t, worst(hidden.map(hiddenStatus))))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(`${count} hidden terminal${count === 1 ? "" : "s"}`));
  }

  render(t) {
    const { data, sp, present, active } = this.sync();
    this.marks = readMarks(shared(MARKS));
    this.home = shared(HOME) ?? null;
    const byId = new Map(sp.map((s) => [s.id, s]));
    const rows = (ids) => ids.filter((id) => byId.has(id)).map((id) => byId.get(id))
      .flatMap((s) => [this.row(t, s), ...childTabs(s).map((tab) => this.tabRow(t, s, tab))]);
    const children = [];
    for (const [number, group] of data.groups.entries()) {
      const here = group.spaces.filter((id) => byId.has(id)).map((id) => byId.get(id));
      children.push(this.heading(t, group, here, active, number + 1));
      if (!group.folded) children.push(...rows(group.spaces));
      children.push(...this.missing(t, group.spaces, present, group.id));
    }
    const hidden = hiddenTerminals(terminals(), panes());
    return v_flex().size_full().min_h(0).text_size(13)
      .child(v_flex().id("tasks-column").flex_1().min_h(0).w_full().px(8).pb(8).overflow_y_scrollbar().children(children))
      .when(hidden.length > 0, (el) => el.child(this.hiddenRow(t, hidden)));
  }
}
