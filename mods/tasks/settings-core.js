// The settings file of the layout `tasks`, in the folder of the app: layout-tasks.settings.json.
// It is not part of this repository, so a user changes the settings without a changed file in the
// checkout. Its values are laid over the props of the blocks in the layout file:
//   { "tasks":  { "cycle": "all" },
//     "blocks": { "<name of a status block>": { "cat": ..., "agents": [...], "usage": {...} } } }
// This file is the same in the folders of both mods (a mod must not import from another one); the
// test compares the two copies. No imports: the file is tested with node.

export const FILE = "layout-tasks.settings.json";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The text of the file -> { value, error }. No file or an empty one is not an error.
export function parseSettings(text) {
  if (text === null || text === undefined || !String(text).trim()) return { value: {}, error: null };
  try {
    const value = JSON.parse(text);
    if (!isObject(value)) return { value: {}, error: "the file must hold one JSON object" };
    return { value, error: null };
  } catch (e) {
    return { value: {}, error: `not valid JSON (${String(e?.message ?? e).slice(0, 80)})` };
  }
}

// The settings of the column, and of the status block with that name; {} when there are none.
export const columnSettings = (file) => (isObject(file?.tasks) ? file.tasks : {});
export const blockSettings = (file, name) => (isObject(file?.blocks?.[name]) ? file.blocks[name] : {});
