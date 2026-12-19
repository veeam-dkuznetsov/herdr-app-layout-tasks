#!/usr/bin/env bash
# Links the layout `tasks`, its two mods and its theme into the folder of herdr-app
# (~/.config/herdr-app, or $HERDR_APP_HOME), entry by entry:
#
#   layouts/*.json  ->  <app folder>/layouts/
#   mods/*/         ->  <app folder>/mods/
#   themes/*.json   ->  <app folder>/themes/
#
#   ./install.sh            dry run: prints what would be done, changes nothing
#   ./install.sh --apply    does it
#
# The folders are linked entry by entry because they also hold the files of the app and of other
# mods. Nothing is ever deleted: a file or a directory that is in the way is renamed to
# <name>.bak-<timestamp> next to its place, and then the link is made. A second run changes nothing.
#
# The script never edits keys.json, settings.json or shared.json: they are yours. It only says
# which keys of keys.tasks.json are missing in keys.json.
#
# It runs only from a normal clone, never from a git worktree: the links would point into a directory
# that can be removed. A copy of the files without .git runs.
# Works with bash 3.2 (macOS) and on Linux.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
APP_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
STAMP="$(date +%Y%m%d-%H%M%S)"

if [ -f "$REPO/.git" ]; then
    echo "error: install.sh runs only from a normal clone of the repository, not from a worktree." >&2
    echo "       $REPO: its .git is a file, so it is a worktree. Nothing was changed." >&2
    exit 1
fi

APPLY=0
case "${1:-}" in
    --apply) APPLY=1 ;;
    "") ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "usage: $0 [--apply]" >&2; exit 2 ;;
esac

run() {
    if [ "$APPLY" -eq 1 ]; then
        "$@"
    else
        echo "    would run: $*"
    fi
}

# link <source in the repository> <destination in the app folder>
link() {
    local source="$1" destination="$2"

    if [ -L "$destination" ] && [ "$(readlink "$destination")" = "$source" ]; then
        echo "  ok     $destination -> $source"
        return
    fi
    if [ -e "$destination" ] || [ -L "$destination" ]; then
        echo "  backup $destination -> $destination.bak-$STAMP"
        run mv "$destination" "$destination.bak-$STAMP"
        case "$destination" in
            */mods/*) echo "  note   the app may load the folder $destination.bak-$STAMP as a mod: move it out of mods/ after the check" ;;
        esac
    fi
    echo "  link   $destination -> $source"
    run mkdir -p "$(dirname "$destination")"
    run ln -s "$source" "$destination"
}

echo "repository:  $REPO"
echo "app folder:  $APP_DIR"
[ "$APPLY" -eq 1 ] || echo "DRY RUN - nothing is changed; run with --apply to do it"
echo

if [ ! -d "$APP_DIR" ]; then
    echo "error: $APP_DIR does not exist - start herdr-app once on this machine first" >&2
    echo "       (or set HERDR_APP_HOME to its folder)." >&2
    exit 1
fi

# The mods and the theme first: the layout names them, and it must not be read before they are there.
for kind in mods themes layouts; do
    echo "$kind:"
    if [ ! -d "$REPO/$kind" ]; then
        echo "  skip   no $REPO/$kind in the repository"
    else
        for entry in "$REPO/$kind"/*; do
            [ -e "$entry" ] || continue
            link "$entry" "$APP_DIR/$kind/$(basename "$entry")"
        done
    fi
    echo
done

echo "keys:"
if [ ! -f "$APP_DIR/keys.json" ]; then
    echo "  note   no $APP_DIR/keys.json: the app writes it at the first start. Then add the keys of"
    echo "         $REPO/keys.tasks.json to its sections \"global\" and \"layout:tasks\"."
elif grep -q '"tasks\.menu"' "$APP_DIR/keys.json"; then
    echo "  ok     $APP_DIR/keys.json has the keys of the layout tasks (not compared one by one)"
else
    echo "  note   $APP_DIR/keys.json has no keys of the layout tasks. Add the entries of"
    echo "         $REPO/keys.tasks.json to its sections \"global\" and \"layout:tasks\" by hand;"
    echo "         this script does not edit your keys."
fi
echo
echo "Show the layout with f12 once the keys are added (or with the layout switch of the app)."
echo "Own settings: $APP_DIR/layout-tasks.settings.json (see the README); this script does not make it."
