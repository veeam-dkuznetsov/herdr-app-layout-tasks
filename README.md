# herdr-app-layout-tasks

A layout for herdr-app that groups your spaces by task. It has a column on the left
with the groups and a status block under the column. The status block has a pixel cat and usage bars.

![The layout: a column of groups, a status block, the terminal](docs/overview.svg)

*The picture is an illustration, not a screenshot.*

The repository has these parts:

| Part | What it is |
|------|------------|
| `layouts/tasks.json` | The layout: the column Tasks on the left, the terminal on the right. No tab bar |
| `mods/tasks/` | The mod that draws the column, its menu and its name dialog |
| `mods/status-block/` | The mod for the status block: a cat that taps while agents work, and usage bars |
| `mods/status-block/usage/claude-usage.sh` | A usage script for a Claude account (macOS) |
| `themes/catppuccin-mocha.json` | A dark theme |
| `keys.tasks.json` | The keys of the layout. You add them to your `keys.json` |
| `install.sh` | Links the files above into the folder of herdr-app |

The two mods are independent. You can use the column without the status block, and the status block
in a layout of your own.

## What you need

- herdr-app and herdr-core (`hc`). The layout was made with herdr-app 0.1.21 and herdr-core 0.1.23.
- `git`, to show `repository/branch` in the rows.
- A Nerd Font in the terminal font, for the mark of a space on another machine (the character
  U+F0318). Without it the mark shows as an empty box.
- Optional: `lazygit` and `yazi`, for the two items of the menu that start them.
- For the usage script `claude-usage.sh`: macOS, `curl`, `jq`, and a login of Claude Code in the Keychain.

## Install

```sh
git clone <url of this repository>
cd herdr-app-layout-tasks
./install.sh            # a dry run: it prints what it would do
./install.sh --apply    # it does it
```

`install.sh` makes links, one for each entry, in the folder of herdr-app (`~/.config/herdr-app`, or
`$HERDR_APP_HOME`):

- `layouts/tasks.json`
- `mods/tasks` and `mods/status-block`
- `themes/catppuccin-mocha.json`

Other files in these folders stay as they are. If a file is in the way, the script renames it to
`<name>.bak-<time>`. It never deletes a file. A second run changes nothing. Move a backup of a mod out of
`mods/`, because the app can load it as a mod.

The script never edits `keys.json`, `settings.json` or `shared.json`. Add the entries of
`keys.tasks.json` to your `keys.json` yourself: the entries of `global` to the section `global`, and
the entries of `layout:tasks` to the section `layout:tasks`. The script says if they are missing.
Then show the layout with `f12`, or with the layout switch of the app.

The script runs from a normal clone, not from a git worktree, because the links point into the clone.
Do not move or delete the clone after the install. The app saves `gpui-kit.d.ts` and `jsconfig.json`
in the folder of each mod. `.gitignore` hides these two files.

The app loads a linked mod when the link appears, but it does not notice an edit of a file inside a
linked folder (seen with herdr-app 0.1.21 on macOS). After you edit a mod in the clone, make its link
again, and the app loads the mod again:

```sh
ln -sfn "$PWD/mods/tasks" ~/.config/herdr-app/mods/tasks
```

To go back: delete the links, and move the `.bak` files back.

## The column

- Every space is in one group. A group has a free name and a number: its place in the column, from 1.
  The group `main` is always there. You cannot rename or delete it. A space that no rule places goes to
  `main`. A group stays until you delete it. Its spaces then go to `main`.
- A row shows `repository/branch` of the place where the program of the space works. If the place is
  not a repository, the row shows the name of the space. The tooltip shows the space, the machine and
  the folder. The row has the status mark of the agent and a mark when the space is on another machine.
- The row of a space is also its first tab: a click shows that tab, and the status mark is the one of
  that tab. The other tabs are rows under the space, one level deeper. Such a row shows the name of the
  tab. If the tab has no name of its own, the row shows:
  - for an agent, its title;
  - for a shell, `repository/branch`, or the name of the folder (`logs/`) if it is not in a repository. If the
    repository and the branch are those of the space, it shows the path in the work tree: `./mods/`;
  - for ssh, the host. If the other side sets the title of the terminal, the path or the program from
    that title comes after the host;
  - for another program, its name.
- The status marks: a green dot (an agent works), a red dot (it is blocked), a blue dot (it is done),
  a small grey dot (idle). The mark "needs attention" (see the keys) is a ring with a dot.
- A new space goes to the group of the space that its terminal names in the label `wt.from`. If there
  is no label, it goes to the group of the space that was shown when it appeared. If there was none, it
  goes to `main`. A tool that starts terminals can set the label, for example
  `hc run --label wt.from=<id of the space> ...`. The id is the one without the name of the machine.
- **Hidden terminals.** A live terminal without a space is not on the screen of the app: a terminal of
  `hc run --bg`, a helper that an agent started, or one that you hid with the menu. When there is one, the row "N hidden terminals" is under the
  groups, with the most urgent status mark. It counts the helpers too. A click on it shows the list (see the menu).
- The groups and the other data are in the shared values of the app (`shared.json`): `tasks.groups`,
  `tasks.last`, `tasks.marks`, `tasks.stack`, `tasks.home`, `tasks.prev`. The repository has none of
  them.

### The keys

| Key | Command | What it does |
|-----|---------|--------------|
| `f1` - `f9` | `tasks.group1` - `tasks.group9` | Go to the group with that number: its space that was shown last, or its first space |
| `alt-tab`, `alt-shift-tab`, `cmd-alt-]`, `cmd-alt-[` | `tasks.next`, `tasks.prev` | The next and the previous space, at its first tab. They go over all spaces of the column, or round the group of the shown space (the setting `cycle`) |
| `ctrl-tab`, `ctrl-shift-tab` | `tasks.next_tab`, `tasks.prev_tab` | The next and the previous tab of the shown space. They stop at the last and at the first tab |
| `f10` | `tasks.mark` | Put the mark "needs attention" on the shown space, or take it off |
| `f11` | `tasks.back` | Go to the space that was shown before this one |
| `f12` | `tasks.attention` | Go to the newest agent that asked for you (blocked or done) and that you have not shown since: to its space, its tab and its pane. If there is none, go to the space "home" |
| `ctrl-b` | `tasks.menu` | The menu of the shown space. The key again closes it |
| `cmd-shift-n` | `tasks.new_home` | A new space in your home folder, on the machine of the shown space (this computer, or the machine of an ssh space) |
| - | `tasks.next_task`, `tasks.prev_task` | The next and the previous group. No key is set |
| - | `tasks.new_home_local` | A new space in your home folder on this computer, also when the shown space is on another machine. No key is set |
| - | `tasks.lazygit`, `tasks.yazi` | The program for the place of the shown space. No key is set |

The key `f12` of the section `global` switches to this layout. In this layout `f12` is
`tasks.attention`. To leave the layout, use the layout switch of the app (`layout.switch`).

The app has its own keys for the tabs, `cmd-shift-]` and `cmd-shift-[`. They go round from the last tab to
the first one, and they also work while the column is hidden.

A key of the mod works only while the column is shown. `cmd-b` hides the column.

**The mark "needs attention".** It is a ring with a dot instead of the status mark. Use it for a space
that you want to come back to. The app takes its own marks off when you show the space. This mark stays.
It goes when you use the key or the menu item again, and when the agent of the space starts to work or
asks for you.

**The space "home".** The space that you showed last in another way than with `f12` is "home". While you
work in another space, the row of "home" has a ring round its mark. `f11` also makes the space that it
leaves "home".

### The menu

Right-click on a row or on a group heading, or press `ctrl-b`. Each item has a key. A lower case
letter is the key alone. An upper case letter is the key with Shift. Moves keep the menu open.

| Key | Item |
|-----|------|
| `m` | The mark "needs attention" |
| `1` - `9` | Go to a space of the same group, at its first tab. The number is its place in the group |
| `u`, `d` | Move the space up or down in its group |
| `s` | Send the space to another group. The key of a group is `F1` - `F9`, the same as to go to it, and `n` is a new group. On the other pages of the menu `F1` - `F9` do nothing, except on the page of a hidden terminal |
| `g` | lazygit over the terminal (only in a work tree) |
| `y` | yazi over the terminal |
| `H` | Hide a terminal, after a question that names it (`enter`: yes, `esc`: no): it goes on without a space, and `h` brings it back. From the key `ctrl-b` it is the terminal with the focus, from a right-click one of that row. A space without a terminal closes |
| `h` | The hidden terminals (only when there is one) |
| `r` | Rename the group |
| `U`, `D` | Move the group up or down |
| `f` | Fold or unfold the group |

The list of the hidden terminals has the plain ones first, then the helpers of agents. Beside it is the end
of the screen of the chosen terminal, as text without colors. It is read again every second, and long lines are cut.
The arrows or the mouse choose a terminal. `enter` or its number opens the page that gives it a space:

| Key | Item |
|-----|------|
| `F1` - `F9` | Give it a new space in the group with that number. The group of the shown space is chosen when the page opens |
| `n` | Give it a new space in a new group |
| `1` - `9` | Give it a space that is there: it becomes a new tab. Only the spaces on the machine of the terminal are in the list |

The shown space does not change. A helper with a space still ends together with the agent that started it,
unless it was started with `--outlive-parent`.

## Settings

A setting is a prop of a block in the layout file. The layout file of the repository has the defaults.
You cannot change it without a change in the clone, so there is a settings file for you:

`~/.config/herdr-app/layout-tasks.settings.json` (or `$HERDR_APP_HOME/layout-tasks.settings.json`).

The file is not in the repository. The mods read it again every five seconds. Its values replace the
props of the layout. If the file is not valid JSON, the mods keep the last good settings. The status
block shows the error in its tooltip.

```json
{
  "tasks": { "cycle": "all" },
  "blocks": {
    "default": {
      "cat": "pixel-right-2x",
      "agents": ["claude-code"],
      "usage": {
        "title": "Claude",
        "command": ["mods/status-block/usage/claude-usage.sh", "Claude Code-credentials"]
      }
    }
  }
}
```

### The column (`tasks`)

| Setting | Default | Meaning |
|---------|---------|---------|
| `cycle` | `"group"` | `"all"`: the keys of the next and the previous space go over every space of the column (the rows of a folded group are passed). `"group"`: they stay in the group of the shown space |

### The status block (`blocks.<name>`)

You find a block by its prop `name` in the layout file. The block of the layout is `default`. To make a
second block, add a block with another mod prop `name` to the layout, and a section with that name to
the settings file.

| Setting | Default | Meaning |
|---------|---------|---------|
| `cat` | `true` | `false`: no cat. A text: the name of the cat that is shown first. A click on the cat shows the next one |
| `agents` | all agents | A list of the programs whose working agents move the cat. A name is the `app` that the agent reports, for example `claude-code`. To see the name of an agent, run `hc get <terminal> --json` and read `status.app` |
| `usage` | none | The usage bars. Without it the block draws no bar |
| `usage.command` | - | The program and its arguments, as a list. See below |
| `usage.title` | `"Usage"` | The text for a meter that has no label |
| `usage.every` | `300` | Seconds between two runs of the script. The least is 30 |
| `usage.after_error` | `900` | Seconds to wait after an error. The least is 60 |
| `usage.timeout` | `30` | Seconds after which the block stops the script. From 1 to 120 |
| `usage.on` | this computer | The name of a machine of herdr-core. The script runs there |

`usage.command`: the first item is the program. A name that starts with `~/` is in your home folder.
A path with a `/` that is not absolute is in the folder of the app. A name without a `/` is searched in
`PATH`. The mod starts the program directly, without a shell. The other items are the arguments.

A wrong value is replaced by its default. A wrong setting never stops the block.

## The status block

The block is one row, and it has two parts. Each part is optional.

**The cat.** The cat follows the number of agents that work. Nobody works: it rests and blinks. One
agent: it lifts a paw now and then. Two: the paws tap in turn. Three or more: both paws tap. The mod does
not get the keys that you type in a terminal, so the cat cannot follow your typing. The choice of the cat
is saved for each block, under its name.

**The usage bars.** A script gives the numbers (see below). The block draws one bar of 20 segments for
each meter, with the percent. When a meter has a period, a taller segment shows how much of the period is
gone, and the text shows the time that is left. The bar has the color of a blocked agent when the use is
ahead of the time. If the script fails, the block shows "<title>: no data", and the tooltip has the
reason. The last good numbers stay on the screen. The block runs the script in the background, one run
at a time. A slow script does not stop the window.

The block keeps the last answer and its time in a shared value. When you reload the mod, it does not
ask again before the time. This protects services that limit the number of requests.

**Several blocks.** You can show several blocks. Each block has its own timers, its own cat (it counts
only its `agents`) and its own usage command. Blocks that have the same command share the answer.

**The size.** The block of the layout is 72 pixels high. A block with several meters needs more room:
change `size.px` of the block in a layout of your own.

### Your own cats

The cats of the mod are in `mods/status-block/cats/<name>/`. Your own cat is a folder
`cats/<name>/` in the folder of the app. A cat of yours replaces a cat of the mod that has the same name.
A cat has three frames at least:

| Frame | When it shows |
|-------|---------------|
| `up` | Nobody works |
| `left`, `right` | A paw is down: an agent works. The two frames change |

More frames are optional: `left2` and `right2` (the hit of a paw), `both` and `both2` (both paws down,
and their hit), `rest` (the cat at rest, with open eyes; it blinks with `both`). A cat without the
frames of a mode gets the nearest mode that it has. A frame of the type `svg` takes the color of the
theme. A frame of the type `png`, `jpg`, `gif` or `webp` shows as it is. An animated GIF or WebP shows only
its first frame. A cat is drawn at 60 x 40. A file `cat.json` with `{ "width": N, "height": N }` gives
another size, up to 160 x 80.

## Usage scripts

A usage script is any program that prints JSON on its standard output and exits with 0. If it fails,
it exits with another code and writes the reason on its standard error. The last line is the reason that
the block shows.

The answer is one object with a list of meters:

```json
{
  "meters": [
    {
      "label": "5 hours",
      "used": 37,
      "limit": 100,
      "unit": "%",
      "period": { "start": "2026-12-16T10:00:00Z", "end": "2026-12-16T15:00:00Z" }
    },
    { "label": "week", "used": 5, "limit": 20 }
  ]
}
```

One meter can also be the answer itself: `{ "used": 1234, "limit": 5000, "exponent": 2, "unit": "USD" }`.

| Field | Meaning |
|-------|---------|
| `used`, `limit` | Numbers. Required. `limit` is more than 0. A `used` above `limit` is shown as it is |
| `label` | The text over the bar. Default: `usage.title` |
| `exponent` | The numbers are in units of 10 to the power of minus `exponent`. For `1234` and `2`, the block shows `12.3`. Default 0 |
| `unit` | The text after the numbers, for example `USD` or `%`. `currency` is read as the same field |
| `period` | `start` and `end` as ISO 8601 times. The taller segment is the part of the period that is gone. Without it there is no taller segment |

A meter can be a monthly spend, a window of five hours, a week, or a percent. The script decides.
The block only draws what the script says.

If the answer is not JSON, has no meter, or has a meter with wrong numbers, the block treats it as an
error.

### The Claude script

`mods/status-block/usage/claude-usage.sh [KEYCHAIN_SERVICE]` prints the spend of a Claude account in
the calendar month (UTC) against its spend limit.

- It reads the login of Claude Code from the macOS Keychain. The record is named by the argument, or by
  `$CLAUDE_KEYCHAIN_SERVICE`, or it is `Claude Code-credentials`. For a second account, use the same
  script with the name of the second record as the argument.
- It asks the endpoint that Claude Code uses for its own usage screen. **That endpoint is not a public
  API.** It can change or stop at any time. Then the block shows "no data". The service can also answer
  with HTTP 429 when it is asked too often: do not set `usage.every` to a low value.
- The token goes to `curl` on its standard input. The script never prints it, and the mod never sees it.
- Only Claude Code renews the token. If the script says that the token is expired, start Claude Code.
- It shows a spend limit. An account with other limits (for example five hours and a week) needs another
  script. Write one with the contract above.

The repository has no scripts for other agents or providers.

## Limits

- A key of the mod works only while the column is shown.
- The mod never calls `space.move`. The layout `main` of the app moves the spaces itself, and the two
  would fight.
- `space.new` does not expand `~`. For that reason `tasks.new_home` takes the home folder from the app. For a space on another
  machine it asks that machine for its home folder (`pwd` through herdr-core) and shows a notification if the machine does not answer.
- lazygit 0.67.0 draws its commit graph with the characters U+F5D0 to U+F60D when the terminal says
  that it is Ghostty. herdr-app says so and does not draw them, so the graph shows boxes.
- Every new frame of the cat draws the window again. Each frame costs processor time, so the cat has
  a block of its own, and the column does not draw again at each frame.

## Tests

```sh
node tests/tasks-model.test.mjs     # the groups, the marks, the jump keys
node tests/status-model.test.mjs    # the settings, the cats, the usage answer
node tests/usage.test.mjs           # fake usage scripts and the Claude script (needs jq)
```

Check a mod in the app with `herdr-app check mods/<name>`. Run it on a copy of the folder, because the
check writes `gpui-kit.d.ts` and `jsconfig.json` into it.

## Licenses

The code is under the MIT license (`LICENSE`).

The frames of the cats `pixel-right` and `pixel-right-2x` come from the bitmaps of
[zmk-dongle-display-view](https://github.com/mctechnology17/zmk-dongle-display-view), which is under the
MIT license. The notice and the changes are in `NOTE.md` in each cat folder.
