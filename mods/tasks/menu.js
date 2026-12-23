// The menu of the actions: for a space (right-click on its row, the key of tasks.menu) or for a
// group (right-click on its heading), and the list of the hidden terminals (a click on their row, the
// key h). "Send to" is a page of its own. Every item has a key (a
// lower case letter: the key alone; an upper case letter: with Shift); a move keeps the menu open,
// so it can be repeated.
import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { closeOverlay, hc, openOverlay, panes, props, run, setShared, settings, shared, spaces, terminals } from "herdr";
import { BUSY, MAIN, MARKS, deleteGroup, foldGroup, groupOf, hiddenStatus, hiddenTerminals, machineOf, moveGroup, moveSpace, readMarks, screenTail, sendTo, terminalDetail, terminalName, toggleMark } from "./model.js";
import { REQUEST, data, mutate, showFirst } from "./place.js";

const ROW = 28, TITLE = 24, LINE = 9, PAD = 5, WIDTH = 240;
const HIGHEST = 560; // a longer page scrolls
// The pages of the hidden terminals: the list, and the screen of the chosen terminal beside it. About 80
// columns and 30 lines of it are seen.
const WIDE = 960, LIST = 380, HIGH = 480, TEXT = 15, READ_EVERY = 1000;
const wide = (options) => options.menu === "hidden" || options.menu === "assign";
// shared: the open menu { overlay, menu, space, terminal } - its overlay id, its page, its space, its hidden terminal. The column
// reads it for the keys that come to it while the menu is open: the key of the menu, F1 to F9.
export const MENU = "tasks.menu";

// The keys of the items are Latin letters; with the Russian layout the same key sends another one.
const RU = "йцукенгшщзхъфывапролджэячсмитьбю", EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
function keyOf(e) {
  const m = e.modifiers ?? {};
  if (m.control || m.platform || m.alt) return null;
  const key = (e.key ?? "").toLowerCase();
  const at = key.length === 1 ? RU.indexOf(key) : -1;
  const latin = at >= 0 ? EN[at] : key;
  // A letter with Shift is a key of its own ("U" is not "u").
  return m.shift && /^[a-z]$/.test(latin) ? latin.toUpperCase() : latin;
}

const present = () => new Set(spaces().map((s) => s.id));
const named = (group) => group.name || "(no name)";

export function openDialog(dialog, extra) {
  openOverlay({ mod: "tasks", kind: "dialog", width: 420, props: { dialog, ...extra } });
}

function groupItems(group) {
  if (!group) return [];
  const gid = group.id;
  const own = gid !== MAIN; // "main" is not renamed and not deleted
  return [
    ...(own ? [{ label: "Rename group…", key: "r", close: true, action: () => openDialog("rename", { group: gid }) }] : []),
    { label: "Group up", key: "U", action: () => mutate((d) => moveGroup(d, gid, -1)) },
    { label: "Group down", key: "D", action: () => mutate((d) => moveGroup(d, gid, 1)) },
    { label: group.folded ? "Unfold group" : "Fold group", key: "f", close: true, action: () => mutate((d) => foldGroup(d, gid, !group.folded)) },
    // No key: it can not be taken back. The spaces are not closed, they go to "main".
    ...(!own ? [] : [{ label: "Delete group", close: true, action: () => mutate((d) => deleteGroup(d, gid)) }]),
  ];
}

// The list of the terminals without a space; the choice of one opens the page that gives it a space.
function hiddenItems(options) {
  const hidden = hiddenTerminals(terminals(), panes());
  const row = (h, i) => ({ label: terminalName(h.term), detail: terminalDetail(h), status: hiddenStatus(h), key: i < 9 ? String(i + 1) : undefined,
    page: "assign", with: { terminal: h.term.address }, start: options.terminal ? h.term.address === options.terminal : i === 0 });
  const plain = hidden.filter((h) => !h.helper).length;
  return [
    // From the menu of a space there is a way back; from the row of the column there is none.
    options.space ? { label: "Hidden terminals", key: "left", hint: "←", page: "space" } : { title: "Hidden terminals" },
    { line: true },
    ...hidden.slice(0, plain).map(row),
    ...(plain < hidden.length ? [...(plain ? [{ line: true }] : []), { title: "Helpers of agents" }] : []),
    ...hidden.slice(plain).map((h, i) => row(h, plain + i)),
    ...(hidden.length ? [] : [{ title: "None" }]),
  ];
}

// Where a hidden terminal goes: a new space in a group (a group can have spaces of every machine), or a new
// tab in a space of its machine (it can not go to another one).
function assignItems(options, d) {
  const back = { key: "left", hint: "←", page: "hidden" };
  const h = hiddenTerminals(terminals(), panes()).find((x) => x.term.address === options.terminal);
  if (!h) return [{ label: "The terminal is no longer hidden", ...back }];
  const send = (space, group = null) => setShared(REQUEST, { kind: "assign", terminal: options.terminal, space, group, at: Date.now() });
  const active = spaces().find((s) => s.active)?.id;
  const own = (active && groupOf(d, active)?.id) ?? MAIN;
  const byId = new Map(spaces().filter((s) => (s.machine ?? null) === machineOf(options.terminal)).map((s) => [s.id, s]));
  let number = 0;
  return [
    { label: terminalName(h.term), detail: terminalDetail(h), ...back },
    { line: true },
    { title: "New space in" },
    // The keys of the groups: as on the page "Send to".
    ...d.groups.map((g, i) => ({ label: named(g), key: i < 9 ? `f${i + 1}` : undefined, hint: i < 9 ? `F${i + 1}` : undefined, start: g.id === own, close: true, action: () => send(null, g.id) })),
    { label: "New group…", key: "n", close: true, action: () => openDialog("new", { terminal: options.terminal }) },
    ...(byId.size ? [{ line: true }] : []),
    ...d.groups.map((g) => ({ g, here: g.spaces.filter((id) => byId.has(id)) })).filter(({ here }) => here.length).flatMap(({ g, here }) => [
      { title: `New tab in: ${named(g)}` },
      ...here.map((id) => ({ label: options.places?.[id] ?? byId.get(id).name, key: ++number <= 9 ? String(number) : undefined, close: true, action: () => send(id) })),
    ]),
  ];
}

// The rows of a page: { label, key?, action | page, close?, detail?, status?, start? } | { title } | { line: true }.
// `page` opens another page of the menu, `with` are more options for it; `start`: chosen when the page opens; `back` is the page that Left and Esc go to.
export function menuItems(options) {
  const d = data();
  if (options.menu === "group") {
    const group = d.groups.find((g) => g.id === options.group);
    return group ? [{ title: named(group) }, ...groupItems(group)] : [];
  }
  if (options.menu === "hidden") return hiddenItems(options);
  if (options.menu === "assign") return assignItems(options, d);
  const id = options.space;
  const space = spaces().find((s) => s.id === id);
  if (!space) return [];
  const group = groupOf(d, id);
  if (options.menu === "send") {
    // The key of a group is the one that goes to it from the column: F1 for the first group. The own
    // group of the space leaves a gap in the keys. When the key is bound to tasks.group1, the app
    // gives it to the column and not to the menu: see the command there.
    const others = d.groups.map((g, i) => ({ g, number: i + 1 })).filter(({ g }) => g.id !== group?.id);
    return [
      { label: "Send to", key: "left", hint: "←", page: "space" },
      { line: true },
      ...others.map(({ g, number }) => ({ label: named(g), key: number <= 9 ? `f${number}` : undefined, hint: number <= 9 ? `F${number}` : undefined, close: true, action: () => mutate((x) => sendTo(x, id, g.id)) })),
      { label: "New group…", key: "n", close: true, action: () => openDialog("new", { space: id }) },
    ];
  }
  // The spaces of the group in the order of the column: the first nine, each has a digit.
  const byId = new Map(spaces().map((s) => [s.id, s]));
  const here = (group?.spaces ?? []).filter((x) => byId.has(x)).slice(0, 9).map((x) => byId.get(x));
  // The manual mark "needs attention": not offered while the agent itself works or asks.
  const marks = readMarks(shared(MARKS));
  const hidden = hiddenTerminals(terminals(), panes()).length;
  const markable = Boolean(marks[id]) || !BUSY.includes(space.status);
  return [
    ...(markable ? [{ label: marks[id] ? "Remove the mark" : "Mark: needs attention", key: "m", close: true, action: () => {
      const next = toggleMark(readMarks(shared(MARKS)), id, space.status, Date.now());
      if (next) setShared(MARKS, next);
    } }] : []),
    ...(here.length > 1 ? [...(markable ? [{ line: true }] : []), { title: "Go to" }, ...here.map((s, i) => ({
      label: `${options.names?.[s.id] ?? s.name}${s.active ? " (shown)" : ""}`, key: String(i + 1), close: true, action: () => showFirst(s),
    }))] : []),
    { line: true },
    { label: "Space up", key: "u", action: () => mutate((x) => moveSpace(x, id, -1, present())) },
    { label: "Space down", key: "d", action: () => mutate((x) => moveSpace(x, id, 1, present())) },
    { label: "Send to", key: "s", hint: "s ›", page: "send" },
    // Programs for the place of the space (the column knows the place and starts them): lazygit
    // only where there is a work tree, yazi where the place is known.
    ...(options.lazygit || options.yazi ? [{ line: true }] : []),
    ...(options.lazygit ? [{ label: "lazygit", key: "g", close: true, action: () => setShared(REQUEST, { kind: "lazygit", space: id, at: Date.now() }) }] : []),
    ...(options.yazi ? [{ label: "yazi", key: "y", close: true, action: () => setShared(REQUEST, { kind: "yazi", space: id, at: Date.now() }) }] : []),
    ...(hidden || options.hide ? [{ line: true }] : []),
    // It goes on in the background; the list of the hidden terminals brings it back.
    ...(options.hide ? [{ label: `Hide ${options.hide.name}`, key: "H", close: true, action: () => run("terminal.park", { terminal: options.hide.terminal }) }] : []),
    ...(hidden ? [{ label: `Hidden terminals (${hidden})`, key: "h", hint: "h ›", page: "hidden" }] : []),
    ...(group ? [{ line: true }, { title: named(group) }, ...groupItems(group)] : []),
  ];
}

export function menuHeight(options) {
  if (wide(options)) return HIGH;
  const items = menuItems(options);
  return Math.min(HIGHEST, 2 * PAD + items.reduce((sum, item) => sum + (item.line ? LINE : item.title ? TITLE : ROW), 0));
}

// `at`: where the popup stands ({ x, y } of the window); the pages of one menu open at the same place.
export function openMenu(options, at) {
  const place = at ?? options.at;
  openOverlay({ mod: "tasks", kind: "popup", width: wide(options) ? WIDE : WIDTH, height: menuHeight(options),
    props: { ...options, ...(place ? { at: place } : {}) }, ...(place ? { at: place } : {}) });
}

export class Menu {
  constructor(options, cx) {
    this.options = options;
    this.focus = cx.focus_handle();
    this.focus.focus();
    // A page that another page opened: the close of that page gives the keyboard back to the
    // terminal after this one took it (seen: only the mouse worked). Take it again.
    for (const ms of [60, 200, 500]) cx.timer.after(ms, () => this.focus.focus());
    this.at = -1;
    this.scroll = ScrollHandle.new();
    this.overlay = props()?.overlay ?? null;
    this.want = null; // the terminal of the preview, set by the render
    this.seen = null; // { address, lines }: what was read of it
    this.asked = { address: null, at: 0 };
    if (wide(options)) cx.timer.every(100, (cx) => this.preview(cx));
    if (this.overlay) setShared(MENU, { overlay: this.overlay, menu: options.menu, space: options.space ?? null, terminal: options.terminal ?? null });
  }

  // Reads the screen of the chosen terminal: at once when the choice changes, then once a second. It is only
  // a read: the terminal keeps its size and does not know about it.
  preview(cx) {
    const address = this.want;
    const now = Date.now();
    if (!address || (this.asked.address === address && (this.asked.busy || now - this.asked.at < READ_EVERY))) return;
    const asked = this.asked = { address, at: now, busy: true };
    cx.spawn(async (cx) => {
      let lines;
      try {
        const r = await hc(["read", address]);
        lines = r.code === 0 ? screenTail(r.stdout, Math.floor((HIGH - 24) / TEXT)) : null;
      } catch { lines = null; }
      asked.busy = false;
      if (this.want !== address) return;
      const seen = { address, lines };
      if (JSON.stringify(seen) === JSON.stringify(this.seen)) return;
      this.seen = seen;
      cx.notify();
    });
  }

  screen(t) {
    const lines = this.seen?.address === this.want ? this.seen?.lines : undefined;
    const note = !this.want || lines === undefined ? "" : lines === null ? "The screen can not be read" : lines.length ? null : "The screen is empty";
    return v_flex().flex_1().min_w(0).h_full().p(12).overflow_hidden().border_l(1).border_color(t.border).bg(t.background)
      .font_family(settings().font_family ?? "JetBrains Mono").text_size(11).text_color(t.foreground)
      .children(note === null ? lines.map((line) => div().h(TEXT).flex_none().w_full().overflow_hidden().whitespace_nowrap().child(line || " "))
        : [div().text_color(t.dim).child(note)]);
  }

  dismiss() { closeOverlay(this.overlay); }

  // The overlay is gone (Esc, a click beside it, an item, the key).
  closed() { if (shared(MENU)?.overlay === this.overlay) setShared(MENU, null); }

  pick(item) {
    if (item.page) {
      const { overlay: _own, ...options } = this.options;
      this.dismiss();
      openMenu({ ...options, ...item.with, menu: item.page });
      return;
    }
    if (item.close) this.dismiss();
    item.action();
  }

  render(t) {
    const items = menuItems(this.options);
    const can = items.map((item, i) => (item.action || item.page ? i : -1)).filter((i) => i >= 0);
    if (!can.length) return div().p(10).text_size(12.5).text_color(t.dim).bg(t.popover).child("Nothing to do.");
    if (!can.includes(this.at)) this.at = Math.max(can[0], items.findIndex((item) => item.start));
    const both = wide(this.options);
    this.want = !both ? null : this.options.menu === "assign" ? this.options.terminal : items[this.at].with?.terminal ?? null;
    const back = items.find((item) => item.key === "left");
    const list = v_flex().id("tasks-menu").track_focus(this.focus).when(both, (el) => el.w(LIST).flex_none().h_full()).when(!both, (el) => el.w_full().max_h(HIGHEST)).p(PAD).overflow_y_scrollbar().track_scroll(this.scroll).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        const key = keyOf(e);
        const byKey = key ? items.find((item) => item.key === key) : null;
        const current = items[this.at];
        if (key === "escape" || key === "backspace") back ? this.pick(back) : this.dismiss();
        else if (key === "up" || key === "down") {
          const now = can.indexOf(this.at);
          this.at = can[(now + (key === "down" ? 1 : can.length - 1)) % can.length];
          this.scroll.scroll_to_item(this.at);
        } else if (key === "enter" || key === "space") this.pick(current);
        else if (key === "right" && current.page && current !== back) this.pick(current);
        else if (byKey) { this.at = items.indexOf(byKey); this.pick(byKey); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(items.map((item, i) => {
        if (item.line) return h_flex().h(LINE).flex_none().items_center().child(div().mx(7).h(1).flex_1().bg(t.border));
        if (item.title) return h_flex().h(TITLE).flex_none().px(8).items_center().text_size(11).text_color(t.dim)
          .child(div().min_w(0).truncate().child(item.title));
        // As it is typed: "u" is the key alone, "U" is the key with Shift.
        const hint = item.hint ?? item.key ?? "";
        return h_flex().id(`tasks-menu-${i}`).h(ROW).flex_none().px(8).gap(9).rounded(7).items_center()
          .text_color(item === back ? t.muted : t.foreground).when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => { this.at = i; this.pick(item); cx.notify(); })
          // The mouse over a terminal shows it in the preview.
          .when(Boolean(item.with), (el) => el.on_hover((over, cx) => { if (over && this.at !== i) { this.at = i; cx.notify(); } }))
          .when("status" in item, (el) => el.child(div().size(8).flex_none().rounded(4)
            .when(Boolean(item.status), (dot) => dot.bg(item.status === "working" ? t.ansi2 : t[item.status] ?? t.dim))))
          .child(div().flex_1().min_w(0).truncate().child(item.label))
          .when(Boolean(item.detail), (el) => el.child(div().flex_initial().min_w(0).max_w(140).truncate().text_size(11).text_color(t.dim).child(item.detail)))
          .when(Boolean(hint), (el) => el.child(div().flex_none().w(22).text_size(11).text_color(t.dim).child(hint)));
      }));
    return both ? h_flex().w_full().h(HIGH).items_start().bg(t.popover).child(list).child(this.screen(t)) : list;
  }
}
