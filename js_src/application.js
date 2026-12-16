namespace gn.app {
    /**
     * Application singleton. Subclass it and start it with gn.app.App.startup(MyApp).
     * main() creates the root window manager (unless headless).
     * Events: resize, online, offline, visibilityChanged (data: visible), popup, themeChanged
     */
    class App extends gn.core.Object {
        constructor(headless = false) {
            super();
            this._root = null;
            this._header = null;
            this._footer = null;
            this._headless = headless;
            this._theme = "auto";
        }
        static instance() {
            if (gn.app.App._instance == null) {
                throw new Error("Application class not initialized. Call startup() first.");
            }
            return gn.app.App._instance;
        }
        static hasInstance() {
            return gn.app.App._instance != null;
        }
        static startup(appClass) {
            if (gn.app.App._instance == null) {
                if (appClass == null) {
                    throw new Error("Application class cannot be null");
                }
                if (appClass === gn.app.App) {
                    throw new Error("Application class cannot be the abstract class");
                }
                gn.app.App._instance = new appClass();
                const r = gn.app.App._instance.main();
                if (r instanceof Promise) {
                    r.catch(e => console.error("Error in App.main", e));
                }
            }
            return gn.app.App._instance;
        }
        main() {
            document.body.classList.add("gn-app");
            if (!this._headless) {
                this.root = new gn.ui.window.WindowManager();
            }
            let frame = null;
            window.addEventListener("resize", () => {
                if (frame) {
                    return;
                }
                frame = requestAnimationFrame(() => {
                    frame = null;
                    this.sendEvent("resize", { width: window.innerWidth, height: window.innerHeight });
                });
            });
            window.addEventListener("online", () => this.sendEvent("online"));
            window.addEventListener("offline", () => this.sendEvent("offline"));
            document.addEventListener("visibilitychange", () => this.sendEvent("visibilityChanged", document.visibilityState === "visible"));
            this._applyTheme(this._loadTheme());
        }
        set root(root) {
            if (this._root && this._root !== root) {
                this._root.dispose();
            }
            this._root = root;
            root.addClass("gn-app-root");
            document.body.appendChild(root.element);
        }
        get root() {
            return this._root;
        }
        set header(header) {
            if (this._header && this._header !== header) {
                this._header.dispose();
            }
            document.body.prepend(header.element);
            this._header = header;
        }
        get header() {
            return this._header;
        }
        set footer(footer) {
            if (this._footer && this._footer !== footer) {
                this._footer.dispose();
            }
            document.body.appendChild(footer.element);
            this._footer = footer;
        }
        get footer() {
            return this._footer;
        }
        get online() {
            return navigator.onLine;
        }
        getLocalePath() {
            return ["./gn/translations/"];
        }
        /** global keyboard shortcut, returns a function that removes it */
        addShortcut(combo, callback, context, inInputs = false) {
            return gn.event.manager.KeyManager.addShortcut(combo, callback, context || this, inInputs);
        }
        /** small notification, see gn.ui.popup.Toast */
        notify(text, options) {
            return gn.ui.popup.Toast.show(text, options);
        }
        /** "light" | "dark" | "auto" (follows the system), stored in localStorage */
        set theme(value) {
            if (!["light", "dark", "auto"].includes(value)) {
                return;
            }
            gn.io.Storage.set("gn.theme", value);
            this._applyTheme(value);
        }
        get theme() {
            return this._theme;
        }
        _loadTheme() {
            return gn.io.Storage.get("gn.theme", "auto");
        }
        _applyTheme(value) {
            this._theme = value;
            if (value === "auto") {
                document.documentElement.removeAttribute("data-theme");
            } else {
                document.documentElement.setAttribute("data-theme", value);
            }
            this.sendEvent("themeChanged", value);
        }
    }
    App._instance = null;
}