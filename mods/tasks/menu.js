// The menu of the actions: for a space (right-click on its row, the key of tasks.menu) or for a
// group (right-click on its heading). "Send to" is a page of its own. Every item has a key (a
// lower case letter: the key alone; an upper case letter: with Shift); a move keeps the menu open,
// so it can be repeated.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay, props, setShared, shared, spaces } from "herdr";
import { BUSY, MAIN, MARKS, deleteGroup, foldGroup, groupOf, moveGroup, moveSpace, readMarks, sendTo, toggleMark } from "./model.js";
import { REQUEST, data, mutate, showFirst } from "./place.js";

const ROW = 28, TITLE = 24, LINE = 9, PAD = 5, WIDTH = 240;
// shared: the open menu { overlay, menu, space } - its overlay id, its page and its space. The column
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

// The rows of a page: { label, key?, action | page, close? } | { title } | { line: true }.
// `page` opens another page of the menu; `back` is the page that Left and Esc go to.
export function menuItems(options) {
  const d = data();
  if (options.menu === "group") {
    const group = d.groups.find((g) => g.id === options.group);
    return group ? [{ title: named(group) }, ...groupItems(group)] : [];
  }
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
    ...(group ? [{ line: true }, { title: named(group) }, ...groupItems(group)] : []),
  ];
}

export function menuHeight(options) {
  const items = menuItems(options);
  return 2 * PAD + items.reduce((sum, item) => sum + (item.line ? LINE : item.title ? TITLE : ROW), 0);
}

// `at`: where the popup stands ({ x, y } of the window); the pages of one menu open at the same place.
export function openMenu(options, at) {
  const place = at ?? options.at;
  openOverlay({ mod: "tasks", kind: "popup", width: WIDTH, height: menuHeight(options),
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
    this.overlay = props()?.overlay ?? null;
    if (this.overlay) setShared(MENU, { overlay: this.overlay, menu: options.menu, space: options.space ?? null });
  }

  dismiss() { closeOverlay(this.overlay); }

  // The overlay is gone (Esc, a click beside it, an item, the key).
  closed() { if (shared(MENU)?.overlay === this.overlay) setShared(MENU, null); }

  pick(item) {
    if (item.page) {
      const { overlay: _own, ...options } = this.options;
      this.dismiss();
      openMenu({ ...options, menu: item.page });
      return;
    }
    if (item.close) this.dismiss();
    item.action();
  }

  render(t) {
    const items = menuItems(this.options);
    const can = items.map((item, i) => (item.action || item.page ? i : -1)).filter((i) => i >= 0);
    if (!can.length) return div().p(10).text_size(12.5).text_color(t.dim).bg(t.popover).child("Nothing to do.");
    if (!can.includes(this.at)) this.at = can[0];
    const back = items.find((item) => item.key === "left");
    return v_flex().id("tasks-menu").track_focus(this.focus).w_full().p(PAD).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        const key = keyOf(e);
        const byKey = key ? items.find((item) => item.key === key) : null;
        const current = items[this.at];
        if (key === "escape" || key === "backspace") back ? this.pick(back) : this.dismiss();
        else if (key === "up" || key === "down") {
          const now = can.indexOf(this.at);
          this.at = can[(now + (key === "down" ? 1 : can.length - 1)) % can.length];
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
          .child(div().flex_1().min_w(0).truncate().child(item.label))
          .when(Boolean(hint), (el) => el.child(div().flex_none().w(22).text_size(11).text_color(t.dim).child(hint)));
      }));
  }
}
