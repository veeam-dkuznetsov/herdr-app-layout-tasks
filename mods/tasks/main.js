// The mod of the layout "tasks": the column Tasks (the spaces grouped by task), its menu, the
// dialogs (the name of a group, the question before a terminal is hidden). The props choose the part.
import { View, div } from "gpui-kit";
import { props, theme } from "herdr";
import { Column } from "./column.js";
import { HideDialog, NameDialog } from "./dialog.js";
import { Menu } from "./menu.js";

export default class Tasks extends View {
  init(_props, cx) {
    const options = props() ?? {};
    if (options.menu) this.part = new Menu(options, cx);
    else if (options.dialog === "hide") this.part = new HideDialog(options, cx);
    else if (options.dialog) this.part = new NameDialog(options, cx);
    else if (options.part !== "top") this.part = new Column(cx, options);
  }

  // The last call of a copy: an overlay tells the column that it is gone.
  async close() { this.part?.closed?.(); }

  // The strip over the column: only room for the window buttons (the layout drags the window by it).
  top() {
    return div().size_full();
  }

  render() {
    const t = theme();
    return this.part ? this.part.render(t) : this.top();
  }
}
