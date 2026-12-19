// The mod `status-block`: one status row for a block of a layout - an optional cat that taps while
// agents work, and optional usage bars filled by a script. The props of the block (see README) and
// the settings file `layout-tasks.settings.json` choose what it shows.
import { View } from "gpui-kit";
import { props, theme } from "herdr";
import { Block } from "./block.js";

export default class StatusBlock extends View {
  init(_props, cx) {
    this.block = new Block(cx, props() ?? {});
  }

  render() {
    return this.block.render(theme());
  }
}
