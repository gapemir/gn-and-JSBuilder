# gn — a small component framework for web apps, plus JSBuilder

gn is a class based UI framework: widgets wrap DOM elements, events bubble through widgets,
every object has an explicit lifetime (`dispose()`), and data views (lists, tiles) are driven by models.
JSBuilder bundles the namespaced source files into one script, so there are no modules or bundlers to configure.

```js
let cont = new gn.ui.container.Column("fileCont", 6);
cont.add(new gn.ui.basic.Label("Upload a file"));
const file = cont.add(new gn.ui.input.File(true));       // also accepts dropped files
const upload = cont.add(new gn.ui.control.Button("Upload", "gn-primary"));
upload.addEventListener("click", () => this._upload(file.files), this);
```

Open `example/demo.html` (served over http, e.g. `python3 -m http.server` in this folder) for a tour of
forms, lists, tiles, dialogs, menus, floating windows, routing and dark mode.

## Building

```
python3 builder.py                 # js_src/ -> gn.js   (no dependencies, Python 3.9+)
python3 builder.py --check         # also runs `node --check` on the output
python3 builder.py --watch         # rebuild on change
python3 builder.py -s src -o app.js
```

If a `builder.config` exists in the folder (or `--config file` is given) it is used:

```
src=pod_js/
out=pod.js
strict=true
# optional explicit file list (otherwise all .js files in src)
file1.js
```

A source file declares one or more namespaces:

```js
namespace gn.ui.container {
    const PRIVATE = 5;                     // file private
    class Row extends gn.ui.basic.Widget { // -> gn.ui.container.Row
        static static() { }                // called once after every file is loaded
    }
    Row.DEFAULTS = { gap: 5 };             // -> gn.ui.container.Row.DEFAULTS
    function helper() { }                  // -> gn.ui.container.helper
    direction = gn.lang.Enum({ Row: 1 })   // -> gn.ui.container.direction
}
```

Files are ordered by what they need while loading (`extends` and namespaced names used by top level statements).
The builder now has its own JS tokenizer (strings, template literals, regex, comments), so the old known issues are gone:
switch statements, trailing new lines and objects without trailing commas all work, and syntax errors are reported with file and line.

## What is in the box

| Namespace | Contents |
| --- | --- |
| `gn.core` | `Object` (ids, events, `dispose`, `own`), `Action` (menus, shortcuts) |
| `gn.event` | `Emitter`, `Event`, `Timer`; managers for pointer, drag, file drop, wheel, touch scroll, focus, keyboard + shortcuts, resize |
| `gn.ui.basic` | `Widget`, `Label`, `Icon`, `Image`, `Link`, `Spacer` |
| `gn.ui.container` | `Row`, `Column`, `Grid`, `Stack` (animated), `Split`, `Scroll` (custom), `ScrollSys` (native) |
| `gn.ui.input` | `Line`, `Email`, `Password`, `Number`, `MultiLine`, `CheckBox`, `Switch`, `Range`, `Color`, `Date`, `File`, `ComboBox` (filterable), `MultiComboBox` |
| `gn.ui.control` | `Button`, `ToggleButton`, `Menu` (sub menus, keyboard), `Breadcrumb`, `SearchBar`, `TabView` |
| `gn.ui.form` | `Form` (labels, validation, submit on Enter), `Validators` |
| `gn.ui.popup` | `PopupBase`, `Dialog` (`alert`, `confirm`, `prompt`), `Toast`, `PopupManager`, `Placement`, tooltips |
| `gn.ui.window` | `Window`, `WindowManager` (hash routing, title, guards), `FloatingWindow` (move, resize, maximize) |
| `gn.ui.list` / `gn.ui.tile` | tree `List` and folder style `TileContainer`, both with search and sorting |
| `gn.ui.anim` | `Animation` (Web Animations API, presets, cancellation, reduced motion) |
| `gn.model` | `TreeModel`, `FilterSortTreeModel`, `SelectionModel` |
| `gn.data` | `Store` (observable state, persistence, two way binding) |
| `gn.locale` | `LocaleManager`, `LocaleString` (live re-translation, plurals, fallback locale) |

See [docs/core.md](docs/core.md) for events, lifetime, popups, windows, animations, models, 
[docs/ui.md](docs/ui.md) and [docs/input.md](docs/input.md) for widgets

## Tests

```
python3 builder.py && node tests/node_test.js          # events, dispose, models, protobuf, locale, store
python3 -m http.server 8765 &                          # then
python3 tests/browser_test.py                          # demo interactions in headless Chromium (playwright)
```

## Known issues

- `gn.ui.container.Scroll` is a custom scroll (transform based). For long, simple pages `ScrollSys` (native scrolling) is cheaper.
- `TableModel` is not implemented yet.
- `OidcClient` checks the id token claims but not its signature; your API must validate access tokens (it has to anyway).
