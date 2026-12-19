// The status block: a cat and the usage bars. It is a block of its own in the layout, so a new
// frame of the cat draws only this block again and not the column (measured on 2026-12-15: the
// column drawn again at every frame cost 6 to 13 points of processor).
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, appHome, checking, exec, home, readTextFile, setShared, shared, window } from "herdr";
import {
  CAT_FRAMES, CAT_SIZE, SEGMENTS, amount, blockConfig, catFrame, catSize, catsOf, countWorking, elapsed,
  readDue, readUsage, share, timeLeft, usageKey,
} from "./model.js";
import { FILE, blockSettings, parseSettings } from "./settings-core.js";

const BEAT = 25; // ms: how often the frame of the cat is looked at (the shortest frame is 50 ms)
const SETTINGS_EVERY = 5000; // how often the settings file is read again

// The cats. A cat is a folder with the frames `up`, `left`, `right` (more frames are optional, see
// `catSteps` of the model). The cats of the mod are in `mods/status-block/cats`, the cats of the user
// in `cats` of the folder of the app; a cat of the user replaces a cat of the mod with the same name.
const CAT_ROOTS = ["mods/status-block/cats", "cats"];
const CAT_DEFAULT = "pixel-right";
// shared: { cats, sizes } - the cats found at the last read of the folders. A new copy of the block
// draws the chosen cat at once with it.
const CATS_KEY = "status.cats";
const catKey = (name) => `status.cat.${name}`; // shared: the name of the cat chosen in the block `name`

export class Block {
  constructor(cx, props) {
    this.props = props;
    this.name = blockConfig(props).name; // the name is not taken from the settings file: it finds the section
    this.cfg = blockConfig(props);
    this.fileText = null;
    this.fileError = null;
    this.fileAt = 0;
    this.reading = false;
    this.working = 0; // how many agents work now
    this.meters = null;
    this.error = null;
    this.readAt = 0;
    this.useUsage();
    this.cats = { [CAT_DEFAULT]: Object.fromEntries(CAT_FRAMES.map((f) => [f, `mods/status-block/cats/${CAT_DEFAULT}/${f}.svg`])) };
    this.sizes = {}; // cat -> { width, height } of its cat.json
    const known = shared(CATS_KEY);
    if (known?.cats && Object.values(known.cats).every((c) => CAT_FRAMES.every((f) => typeof c?.[f] === "string")) && Object.keys(known.cats).length) {
      this.cats = known.cats;
      this.sizes = known.sizes ?? {};
    }
    this.listed = false;
    if (checking()) return;
    cx.timer.every(250, (cx) => { if (window()?.visible) this.tick(cx); });
    cx.timer.every(BEAT, (cx) => { if (window()?.visible) this.beat(cx); });
  }

  // ---- the settings file ----

  readSettings(cx) {
    this.fileAt = Date.now();
    cx.spawn(async (cx) => {
      let text = null;
      try { text = await readTextFile(`${appHome()}/${FILE}`); } catch { /* no file: the props of the layout */ }
      if (text === this.fileText) return;
      this.fileText = text;
      const { value, error } = parseSettings(text);
      this.fileError = error;
      if (!error) {
        this.cfg = blockConfig({ ...this.props, ...blockSettings(value, this.name), name: this.name });
        this.useUsage();
      }
      cx.notify();
    });
  }

  // Takes the stored answer of the script of the block (the same command shares it).
  useUsage() {
    const u = this.cfg.usage;
    const kept = u ? shared(usageKey(u)) : null;
    this.meters = Array.isArray(kept?.meters) && kept.meters.length ? kept.meters : null;
    this.error = typeof kept?.error === "string" ? kept.error : null;
    this.readAt = Number(kept?.at) || 0;
  }

  // ---- the cats ----

  // Reads the cats that are there. `then`: called with the names after the read.
  list(cx, then) {
    cx.spawn(async (cx) => {
      try {
        const root = appHome();
        const r = await exec("find", [...CAT_ROOTS, "-mindepth", "2", "-maxdepth", "2", "-type", "f"], { cwd: root, timeout: 10_000 });
        const cats = catsOf(r.stdout.split("\n").filter(Boolean), CAT_ROOTS); // a root that is not there: its error is not a failure
        if (Object.keys(cats).length) {
          const sizes = {};
          for (const [name, frames] of Object.entries(cats)) {
            if (frames.meta) sizes[name] = catSize((await readTextFile(`${root}/${frames.meta}`)) ?? "");
          }
          this.cats = cats;
          this.sizes = sizes;
          const now = { cats, sizes };
          if (JSON.stringify(shared(CATS_KEY)) !== JSON.stringify(now)) setShared(CATS_KEY, now);
        }
      } catch { /* the cats known before stay */ }
      then?.(Object.keys(this.cats).sort());
      cx.notify();
    });
  }

  chosen() {
    const own = shared(catKey(this.name));
    const first = typeof this.cfg.cat === "string" ? this.cfg.cat : null;
    return [own, first, CAT_DEFAULT].find((n) => n && this.cats[n]) ?? Object.keys(this.cats).sort()[0];
  }

  // A click on the cat: the next cat. The folders are read again, so a new cat is found.
  nextCat(cx) {
    this.wanted = false;
    const now = this.chosen();
    this.list(cx, (names) => setShared(catKey(this.name), names[(names.indexOf(now) + 1) % names.length]));
  }

  // The fast timer: draws again only when the frame of the cat changed.
  beat(cx) {
    if (this.cfg.cat && this.frame() !== this.drawn) cx.notify();
  }

  frame() {
    return catFrame(this.cats[this.chosen()], this.working, Date.now());
  }

  // ---- the slow timer ----

  tick(cx) {
    const working = countWorking(agents(), this.cfg.agents);
    if (working !== this.working) cx.notify();
    this.working = working;
    if (this.wanted) this.nextCat(cx);
    if (checking()) return;
    if (!this.listed) { this.listed = true; this.list(cx); }
    if (Date.now() - this.fileAt >= SETTINGS_EVERY) this.readSettings(cx);
    this.pollUsage(cx);
  }

  pollUsage(cx) {
    const u = this.cfg.usage;
    if (!u || this.reading) return;
    // Another block with the same command may have asked already: the stored value decides.
    const kept = shared(usageKey(u)) ?? null;
    if (Number(kept?.at) > this.readAt) { this.useUsage(); cx.notify(); }
    if (!readDue(kept, Date.now(), u)) return;
    this.reading = true;
    const asked = Date.now();
    this.readAt = asked;
    setShared(usageKey(u), { at: Number(kept?.at) || 0, meters: this.meters, error: this.error, pending: asked }); // the claim
    cx.spawn(async (cx) => {
      try {
        this.meters = await readUsage(exec, u, home(), appHome());
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e).slice(0, 200); // the last good numbers stay
      }
      this.reading = false;
      setShared(usageKey(u), { at: asked, meters: this.meters, error: this.error });
      cx.notify();
    });
  }

  // ---- the drawing ----

  cat(t) {
    const name = this.chosen();
    const { width, height } = this.sizes[name] ?? CAT_SIZE;
    this.drawn = this.frame();
    const path = this.cats[name][this.drawn];
    const picture = path.endsWith(".svg")
      ? svg(path).w(width).h(height).text_color(t.muted) // one color in every mode, as on the 1-bit display of the widget
      : image(path).w(width).h(height).rounded(4);
    return div().id("status-cat").flex_none().cursor_pointer().tooltip(`Cat: ${name}. Click: the next cat`)
      .on_click(() => { this.wanted = true; }).child(picture); // done by the next tick, which can start a read
  }

  meter(t, m, single) {
    const now = Date.now();
    const part = share(m.used, m.limit);
    const passed = elapsed(m.period, now);
    const ahead = passed !== null && part > passed; // the use goes faster than the time
    const ink = ahead ? t.blocked : t.accent;
    const filled = Math.min(SEGMENTS, Math.round(part * SEGMENTS));
    const marker = passed === null ? -1 : Math.min(SEGMENTS - 1, Math.floor(passed * SEGMENTS));
    const left = timeLeft(m.period, now);
    const detail = `${amount(m.used, m.exponent)} / ${amount(m.limit, m.exponent)}${m.unit ? ` ${m.unit}` : ""}${left ? ` · ${left} left` : ""}`;
    return v_flex().min_w(0).gap(5)
      .child(h_flex().items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(m.label ?? this.cfg.usage.title))
        .child(div().flex_none().text_size(11.5).font_semibold().text_color(ink).child(`${Math.round(part * 100)}%`)))
      .child(h_flex().h(6).gap(1).items_center().children(Array.from({ length: SEGMENTS }, (_, i) =>
        // The segment of the time that has passed is taller: left of it the period is over.
        div().flex_1().h(i === marker ? 6 : 4).rounded(1).bg(i < filled ? ink : t.hover))))
      .when(single, (el) => el.child(div().truncate().text_size(10.5).text_color(t.dim).child(detail)));
  }

  usage(t) {
    const title = this.cfg.usage.title;
    if (!this.meters) return div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(this.error ? `${title}: no data` : `${title}: …`);
    const single = this.meters.length === 1;
    return v_flex().flex_1().min_w(0).gap(6).children(this.meters.map((m) => this.meter(t, m, single)));
  }

  render(t) {
    const u = this.cfg.usage;
    const tip = this.fileError ? `Settings file: ${this.fileError}`
      : this.error ? `${u?.title}: ${this.error}` : this.meters ? `${u?.title}: the use against the limit. The taller segment is the time that has passed.` : `${u?.title}: reading`;
    // A big cat gets the room of the side fields (a design choice): only for it.
    const big = this.cfg.cat && (this.sizes[this.chosen()] ?? CAT_SIZE).width > CAT_SIZE.width;
    return h_flex().id("status-block").size_full().px(big ? 4 : 16).gap(big ? 6 : 10).items_center()
      .child(div().absolute().top(0).left(8).right(8).h(1).bg(t.border)).relative()
      .when(Boolean(this.cfg.cat), (el) => el.child(this.cat(t)))
      .when(Boolean(u), (el) => el.child(div().id("status-usage").flex_1().min_w(0).tooltip(tip).child(this.usage(t))));
  }
}
