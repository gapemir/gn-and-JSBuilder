# gn core concepts

## Objects and lifetime

Everything derives from `gn.core.Object`.

- Every object has a unique `internalId` that is never reused. Widget elements get the DOM id `gn_<internalId>`.
- `dispose()` destroys an object. It cannot be overridden; implement `_destructor()` instead. The destructor of every
  class in the chain is called, most derived first, so do not call `super._destructor()`.
- When an object is disposed:
  - it sends a `dispose` event,
  - its own listeners are removed,
  - **listeners other objects registered with it as context are removed too** (e.g. `app.addEventListener("resize", fn, widget)`
    no longer leaks or calls into a dead widget),
  - objects it `own()`s are disposed,
  - a widget is removed from its parent and the DOM, and its children are disposed.

```js
class Clock extends gn.ui.basic.Label {
    constructor() {
        super("");
        this._timer = this.own(new gn.event.Timer(1000));   // disposed with the label
        this._timer.addEventListener("timeout", this._tick, this);
        this._timer.start();
    }
    _tick() { this.text = new Date().toLocaleTimeString(); }
}
```

## Events

```js
const id = obj.addEventListener("changed", (e) => console.log(e.data), context);
obj.once("loaded", fn, context);
await obj.waitForEvent("loaded", 5000);
obj.sendEvent("changed", { value: 1 });            // not bubbling
obj.sendEvent("picked", item, true);                // bubbles through layoutParent
obj.removeEventListenerById(id);
source.forwardEvent("dataSet", target);             // target re-sends source's events
```

An event has `type`, `data`, `sender` (current object), `target` (original sender), `nativeEvent`,
`stopPropagation()`, `stopImmediatePropagation()` and `preventDefault()` (also prevents the native event).
Dispatch is safe when listeners add/remove listeners or send other events.

### Native events

Managers listen once on `document` and send gn events to the closest gn widget of the native target, bubbling
through layout parents:

| Event | Notes |
| --- | --- |
| `click`, `dblclick` | click is immediate; no click after a drag or when the pointer moved more than 10px |
| `pointerdown`, `pointerup` | bubbling |
| `hoverover`, `hoverout` | like mouseenter/mouseleave: not bubbling, not repeated for children |
| `contextmenu` | native menu is suppressed only if somebody listens |
| `dragstart`, `drag`, `dragend` | only widgets that listen (or have a parent that does) start drags; data: `deltaX/Y` from start, `movementX/Y` |
| `dropenter`, `dropover`, `dropleave`, `drop` | files dropped from the desktop (`e.files`); only for widgets listening to `drop` |
| `scroll` | wheel (deltas in pixels) and kinetic touch scrolling for custom scroll containers |
| `focus`, `blur`, `focusin`, `focusout` | |
| `keydown`, `keyup` | to the focused widget, then globally (`gn.event.Emitter.instance().addEventListener("keydown", ...)`) |
| `input`, `change` | `e.data` is the value |
| `resize` | per widget, a ResizeObserver is attached only while somebody listens |

Global shortcuts: `app.addShortcut("ctrl+s", save, this)` or `action.shortcut = "ctrl+s"`.

## Popups

All popups (`Dialog`, `Menu`, `FloatingWindow`, `ImageViewer` in podfolio, ...) derive from `gn.ui.popup.PopupBase`.
They are `position: fixed` (page scrolling no longer breaks them) and are managed by `PopupManager`:
z-order, modal blockers, Escape closes the top one, clicking outside closes `autoHide` popups (menus),
clicking a menu's own button closes it instead of reopening it.

```js
if (await gn.ui.popup.Dialog.confirm("Delete", "Delete the file?")) { ... }
const name = await gn.ui.popup.Dialog.prompt("Rename", "New name", old, "", v => v ? true : "Required");
gn.ui.popup.Toast.success("Saved");
gn.ui.popup.Toast.show("Deleted", { action: { label: "Undo", callback: undo } });

const menu = new gn.ui.control.Menu(button, true);
menu.actions = [openAction, gn.core.Action.separator(), deleteAction];
button.addEventListener("click", () => menu.toggle());
widget.contextMenu = menu;              // right click / long press, or a function returning a menu
popup.placeTo(anchorWidget, "bottom-end");   // flips and stays inside the viewport
widget.tooltip = this.tr("SAVE");       // one shared tooltip element, never clipped
```

## Windows and routing

```js
app.root.registerConstructable("files", FilesWindow);   // created on first use
app.root.startRouting("files");                         // #/files?folder=123, back/forward and reload work
app.root.activate("settings", { tab: "profile" });      // onActivated(params) is called
app.root.updateParams({ folder: id });                  // change the url of the current window
class Editor extends gn.ui.window.Window {
    canDeactivate() { return this.saved || gn.ui.popup.Dialog.confirm("Leave", "Discard changes?"); }
}
```

`FloatingWindow` is an in-app window: draggable title bar, resize grip, maximize (double click), several can be open.

## Animations

```js
await widget.animate("fadeIn");
await widget.animate("slideIn", { from: "right", duration: 250 });
await widget.excludeAnimated("collapse");
widget.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
gn.ui.anim.Animation.registerPreset("spin", () => ({ keyframes: [{ transform: "rotate(0)" }, { transform: "rotate(1turn)" }] }));
```

A new animation on the same widget and channel cancels the running one (no glitches on quick toggling),
promises resolve to `false` when cancelled, and `prefers-reduced-motion` turns animations off.
`Stack.setAnimationMode("left" | "right" | "up" | "down" | "fade")` animates page changes.

## Models, lists and tiles

```js
const model = new gn.model.TreeModel();
model.key = "storeid";
model.setDataFromFlat(rows, "parent");     // or setData(nested) with "subitems"
model.insertRow(obj, null, parentId); model.changeData(id, "name", "x"); model.moveRow(id, newParent); model.removeData(id);

const view = new gn.model.FilterSortTreeModel(model);
view.applyFilter("holiday 2024");          // all words, case and accent insensitive
view.applySort([{ name: true }]);          // groups first, natural order ("file2" < "file10")

const list = new gn.ui.list.List({ search: true });   // search bar, expands groups with matches, highlights
const tiles = new gn.ui.tile.TileContainer({ filter: true, sort: true, searchMode: "global" });
```

Views keep their widgets while filtering and sorting, so images in tiles do not reload.
The tile grid uses CSS grid, the old "fake tiles" are not needed anymore.

## State, requests

```js
const store = new gn.data.Store({ settings: { dark: false } }, { persist: "myapp" });
store.watch("settings.dark", dark => app.theme = dark ? "dark" : "light", this, true);
store.bind(darkSwitch, "settings.dark");

gn.io.Request.defaults.baseUrl = "/api";
const items = await gn.io.Request.get("items", { page: 2 });           // GET body becomes the query string
await gn.io.Request.upload("/upload", formData, { onProgress: (sent, total) => ... });
const ws = new gn.io.Socket("wss://host/ws");                          // reconnects, queues messages

```

## Locale

`this.tr("ID")` returns a `LocaleString` that always renders in the current locale. Widgets that show one
(labels, buttons, placeholders, tooltips, combo boxes) re-render when the locale changes.
`LocaleManager.instance().fallbackLocale = "en"` fills missing messages, `addTranslations()` registers messages from code,
`formatDate()` / `formatNumber()` follow the locale.

## Theme

`gn.css` uses CSS variables (`--gn-bg`, `--gn-accent`, ...) with light and dark values.
`app.theme = "dark" | "light" | "auto"` (stored in localStorage).
