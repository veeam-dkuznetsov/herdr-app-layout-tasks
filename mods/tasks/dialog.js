// The name of a group: a new group for a space or for a hidden terminal (it gets a space there), or another name for a group. Enter saves, Esc cancels.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { closeOverlay, props, setShared } from "herdr";
import { newGroup, renameGroup } from "./model.js";
import { REQUEST, data, mutate, newGroupId } from "./place.js";

export class NameDialog {
  constructor(options, cx) {
    this.options = options;
    this.text = options.dialog === "rename" ? data().groups.find((g) => g.id === options.group)?.name ?? "" : "";
    this.input = InputState.new({ value: this.text });
    if (this.text) this.input.set_selected_range({ start: 0, end: this.text.length });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); cx.notify(); });
    this.input.on("submit", () => this.submit());
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  submit() {
    const name = this.text.trim();
    if (!name) return;
    const { dialog, space, terminal, group, overlay } = { ...this.options, ...props() };
    closeOverlay(overlay);
    if (dialog === "rename") mutate((d) => renameGroup(d, group, name));
    else {
      const id = newGroupId();
      mutate((d) => newGroup(d, name, space ?? null, id));
      if (terminal) setShared(REQUEST, { kind: "assign", terminal, space: null, group: id, at: Date.now() });
    }
  }

  render(t) {
    const title = this.options.dialog === "rename" ? "Rename group" : "New group";
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover((s) => s.opacity(0.88)).on_click(action).child(text);
    return v_flex().id("tasks-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); } })
      .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center().child(div().flex_1().text_size(15).font_semibold().child(title))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child("Name"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1().border_color(t.accent).bg(t.background).text_size(12.8).text_color(t.foreground))
      .child(h_flex().pt(20).gap(8).justify_end()
        .child(button("tasks-dialog-cancel", "Cancel", false, () => closeOverlay(props().overlay)))
        .child(button("tasks-dialog-save", "Save", true, () => this.submit())));
  }
}
