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

## Known issues
- builderJS doesnt recognize well switch statements so each case/default should have its own break
- last thing in a file must be "}" as any new lines mess with builderJS
- all values in normal js objects "{}" should have commas after them
- webside should not be scolable as this breaks popups