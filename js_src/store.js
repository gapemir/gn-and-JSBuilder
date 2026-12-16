namespace gn.data {
    /**
     * Observable application state.
     *
     *   const store = new gn.data.Store({ user: null, settings: { dark: false } }, { persist: "myapp" });
     *   store.watch("settings.dark", v => app.theme = v ? "dark" : "light", this);
     *   store.set("settings.dark", true);
     *   store.bind(darkSwitch, "settings.dark");   // two way binding with a widget value
     *
     * Events: change ({ path, value, oldValue })
     */
    class Store extends gn.core.Object {
        constructor(initialState = {}, options = {}) {
            super();
            this._opts = globalThis.Object.assign({ persist: null, persistKeys: null, saveDelay: 300 }, options);
            this._state = gn.lang.Object.clone(initialState, true) || {};
            if (this._opts.persist) {
                const saved = gn.io.Storage.get(this._opts.persist, null);
                if (gn.lang.Var.isObject(saved)) {
                    gn.lang.Object.deepMerge(this._state, saved);
                }
                this._save = gn.util.Function.debounce(() => {
                    let data = this._state;
                    if (this._opts.persistKeys) {
                        data = {};
                        for (const k of this._opts.persistKeys) {
                            data[k] = this._state[k];
                        }
                    }
                    gn.io.Storage.set(this._opts.persist, data);
                }, this._opts.saveDelay, this);
            }
        }
        _destructor() {
            if (this._save) {
                this._save.flush();
            }
        }
        get state() {
            return this._state;
        }
        get(path, defaultValue) {
            if (gn.lang.Var.isNull(path) || path === "") {
                return this._state;
            }
            return gn.lang.Object.get(this._state, path, defaultValue);
        }
        set(path, value) {
            const parts = String(path).split(".");
            let obj = this._state;
            for (let i = 0; i < parts.length - 1; i++) {
                if (!gn.lang.Var.isObject(obj[parts[i]])) {
                    obj[parts[i]] = {};
                }
                obj = obj[parts[i]];
            }
            const key = parts[parts.length - 1];
            const oldValue = obj[key];
            if (oldValue === value) {
                return;
            }
            obj[key] = value;
            this.sendEvent("change", { path: String(path), value, oldValue });
            if (this._save) {
                this._save();
            }
        }
        /** sets several top level (or dotted) paths at once */
        update(values) {
            for (const [k, v] of globalThis.Object.entries(values)) {
                this.set(k, v);
            }
        }
        /**
         * Calls callback(value, oldValue, path) when path or anything inside it (or a parent of it) changes.
         * @param {Boolean} immediate also call it right away with the current value
         * @returns listener id (removeEventListenerById(id, "change"))
         */
        watch(path, callback, context, immediate = false) {
            path = String(path);
            const id = this.addEventListener("change", (e) => {
                const p = e.data.path;
                if (p === path || p.startsWith(path + ".") || path.startsWith(p + ".")) {
                    callback.call(context, this.get(path), p === path ? e.data.oldValue : undefined, p);
                }
            }, context);
            if (immediate) {
                callback.call(context, this.get(path), undefined, path);
            }
            return id;
        }
        /**
         * Two way binding between a path and a widget property (default "value").
         * The widget's "change" (or "input" if live) event writes back to the store.
         */
        bind(widget, path, property = "value", live = false) {
            const apply = (v) => {
                if (widget[property] !== v) {
                    widget[property] = gn.lang.Var.isNull(v) ? (property === "value" ? "" : v) : v;
                }
            };
            this.watch(path, apply, widget, true);
            widget.addEventListener(live ? "input" : "change", () => this.set(path, widget[property]), this);
        }
    }
}