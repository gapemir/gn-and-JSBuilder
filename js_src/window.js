namespace gn.ui.window {
    /**
     * A page of the application, managed by gn.ui.window.WindowManager (the app root).
     * Override onActivated(params) / onDeactivated() and optionally canDeactivate().
     */
    class Window extends gn.ui.basic.Widget {
        constructor(id, layout, classList) {
            super(layout, null, classList);
            this.addClass("gn-window");
            if (gn.lang.String.isEmpty(id)) {
                id = "window" + this.internalId;
            }
            this._id = id;
            this._title = null;
            this._params = {};
        }
        get id() {
            return this._id;
        }
        /** used as document.title while the window is active (if the manager has updateDocumentTitle on) */
        set title(value) {
            this._title = value;
            if (this.layoutParent instanceof gn.ui.window.WindowManager && this.layoutParent.currentWidget === this) {
                this.layoutParent._updateTitle();
            }
        }
        get title() {
            return this._title;
        }
        get params() {
            return this._params;
        }
        onActivated(params) {
        }
        onDeactivated() {
        }
        /** return false (or a promise resolving to false) to prevent leaving this window, e.g. unsaved changes */
        canDeactivate() {
            return true;
        }
    }

    /**
     * Stack of windows, one is visible. Windows can be added directly or registered as classes and
     * created on first activation. With routing on, the active window is kept in location.hash (#/id?a=1)
     * so browser back/forward and reload work.
     * Events: windowActivated { window, previous, params }
     */
    class WindowManager extends gn.ui.container.Stack {
        constructor() {
            super();
            this.addClass("gn-window-manager");
            this._windows = {};
            this._constructables = {};
            this._routing = false;
            this._defaultId = null;
            this._appTitle = typeof document !== "undefined" ? document.title : "";
            this._updateDocumentTitle = true;
            this._onHashChange = () => this._routeFromHash();
        }
        _destructor() {
            if (this._routing) {
                window.removeEventListener("hashchange", this._onHashChange);
            }
        }
        set updateDocumentTitle(value) {
            this._updateDocumentTitle = !!value;
        }
        registerConstructable(id, windowClass) {
            if (!gn.lang.Var.isConstructableChildOf(windowClass, gn.ui.window.Window)) {
                return false;
            }
            this._constructables[id] = windowClass;
            return true;
        }
        unregisterConstructable(id) {
            delete this._constructables[id];
        }
        add(win) {
            if (!(win instanceof gn.ui.window.Window)) {
                throw new TypeError("WindowManager accepts only gn.ui.window.Window");
            }
            const wasEmpty = !this._currentWidget;
            this._windows[win.id] = win;
            super.add(win);
            if (wasEmpty && this._currentWidget === win) {
                win.onActivated(win.params);
                this._updateTitle();
            }
            return win;
        }
        remove(windowOrId) {
            const win = this.window(windowOrId);
            if (!win) {
                return;
            }
            delete this._windows[win.id];
            super.remove(win);
            win.dispose();
        }
        /** window by id (or the window itself) */
        window(windowOrId) {
            if (windowOrId instanceof gn.ui.window.Window) {
                return windowOrId;
            }
            return this._windows[windowOrId] || null;
        }
        get currentWindow() {
            return this._currentWidget;
        }
        has(id) {
            return !!(this._windows[id] || this._constructables[id]);
        }
        /**
         * @param {String|gn.ui.window.Window} windowOrId
         * @param {Object} params passed to onActivated (and kept in the url when routing)
         * @returns {Promise<Boolean>|Boolean}
         */
        activate(windowOrId, params = {}, forward = true, fromRouter = false) {
            if (typeof params === "boolean") { // called as Stack.activate(widget, forward)
                forward = params;
                params = {};
            }
            let win = this.window(windowOrId);
            if (!win) {
                const cls = this._constructables[windowOrId];
                if (!cls) {
                    return false;
                }
                win = new cls();
                this.add(win);
            }
            const prev = this._currentWidget;
            const go = () => {
                win._params = params || {};
                if (prev === win) {
                    win.onActivated(win._params);
                } else {
                    super.activate(win, forward);
                    if (prev) {
                        prev.onDeactivated();
                    }
                    win.onActivated(win._params);
                }
                this._updateTitle();
                if (this._routing && !fromRouter) {
                    this._writeHash(win.id, win._params, false);
                }
                this.sendEvent("windowActivated", { window: win, previous: prev, params: win._params });
                return true;
            };
            if (prev && prev !== win) {
                const can = prev.canDeactivate();
                if (can instanceof Promise) {
                    return can.then(ok => {
                        if (ok === false) {
                            if (fromRouter) {
                                this._writeHash(prev.id, prev.params, true);
                            }
                            return false;
                        }
                        return go();
                    });
                }
                if (can === false) {
                    if (fromRouter) {
                        this._writeHash(prev.id, prev.params, true);
                    }
                    return false;
                }
            }
            return go();
        }
        _updateTitle() {
            if (!this._updateDocumentTitle || typeof document === "undefined") {
                return;
            }
            const w = this._currentWidget;
            document.title = w && w.title ? String(w.title) + (this._appTitle ? " - " + this._appTitle : "") : this._appTitle;
        }

        /**
         * Turns on hash routing: #/windowId?key=value
         * @param {String} defaultId window to show when the hash is empty or unknown
         */
        startRouting(defaultId = null) {
            this._defaultId = defaultId;
            if (!this._routing) {
                this._routing = true;
                window.addEventListener("hashchange", this._onHashChange);
            }
            this._routeFromHash();
        }
        stopRouting() {
            this._routing = false;
            window.removeEventListener("hashchange", this._onHashChange);
        }
        get routing() {
            return this._routing;
        }
        static parseHash(hash) {
            const h = (hash || "").replace(/^#\/?/, "");
            const [path, query] = h.split("?");
            const params = {};
            if (query) {
                for (const [k, v] of new URLSearchParams(query)) {
                    params[k] = v;
                }
            }
            return { id: decodeURIComponent(path || ""), params };
        }
        _writeHash(id, params, replace) {
            const q = new URLSearchParams();
            for (const [k, v] of globalThis.Object.entries(params || {})) {
                if (!gn.lang.Var.isNull(v) && typeof v !== "object") {
                    q.set(k, v);
                }
            }
            const hash = "#/" + encodeURIComponent(id) + (q.toString() ? "?" + q.toString() : "");
            if (window.location.hash === hash) {
                return;
            }
            if (replace) {
                history.replaceState(history.state, "", hash);
            } else {
                history.pushState(history.state, "", hash);
            }
        }
        _routeFromHash() {
            const { id, params } = gn.ui.window.WindowManager.parseHash(window.location.hash);
            if (id && this.has(id)) {
                this.activate(id, params, true, true);
            } else if (this._defaultId) {
                this.activate(this._defaultId, {}, true, true);
                this._writeHash(this._defaultId, {}, true);
            }
        }
        /** changes the params of the current window (and the url when routing) without re-activating it */
        updateParams(params, replace = true) {
            const w = this._currentWidget;
            if (!w) {
                return;
            }
            w._params = globalThis.Object.assign({}, params);
            if (this._routing) {
                this._writeHash(w.id, w._params, replace);
            }
        }
        /** navigate(id, params) - like activate but always adds a history entry */
        navigate(id, params = {}) {
            return this.activate(id, params);
        }
        back() {
            history.back();
        }
    }

    /**
     * Movable, resizable window floating above the page.
     *   let w = new gn.ui.window.FloatingWindow("Notes", { width: 400, height: 300 });
     *   w.add(new gn.ui.input.MultiLine());
     *   w.show();
     * Events: show, hide, close, maximized(bool), moved, resized
     */
    class FloatingWindow extends gn.ui.popup.PopupBase {
        constructor(title, options = {}) {
            super("gn-floating-window", !!options.modal, false);
            this._opts = globalThis.Object.assign({
                width: 480, height: 320, x: null, y: null,
                resizable: true, maximizable: true, closable: true, minWidth: 200, minHeight: 120,
            }, options);
            this._ready = false;
            this._maximized = false;
            this._restoreRect = null;
            this._showAnimation = "scaleIn";
            this._hideAnimation = "scaleOut";
            this.closeOnEscape = !!options.modal;

            this._titleBar = new gn.ui.container.Row("gn-floating-window-titlebar");
            this._titleLabel = new gn.ui.basic.Label("", "gn-floating-window-title");
            this._titleBar.add(this._titleLabel);
            this._titleBar.add(new gn.ui.basic.Spacer());
            if (this._opts.maximizable) {
                this._maxButton = new gn.ui.basic.Icon(13, "fa-expand", ["fa-solid"]);
                this._maxButton.tooltip = this.tr("MAXIMIZE");
                this._maxButton.addEventListener("click", this.toggleMaximized, this);
                this._titleBar.add(this._maxButton);
                this._titleBar.addEventListener("dblclick", this.toggleMaximized, this);
            }
            if (this._opts.closable) {
                const close = new gn.ui.basic.Icon(14, "fa-xmark", ["fa-solid"]);
                close.tooltip = this.tr("CLOSE");
                close.addEventListener("click", this.closeWindow, this);
                this._titleBar.add(close);
            }
            super._addInternal(this._titleBar);
            this._titleBar.addEventListener("dragstart", this._onMoveStart, this);
            this._titleBar.addEventListener("drag", this._onMove, this);

            this._body = new gn.ui.container.Column("gn-floating-window-body");
            super._addInternal(this._body);

            if (this._opts.resizable) {
                this._grip = new gn.ui.basic.Widget(null, "div", "gn-floating-window-grip");
                super._addInternal(this._grip);
                this._grip.addEventListener("dragstart", this._onResizeStart, this);
                this._grip.addEventListener("drag", this._onResize, this);
                this._grip.addEventListener("dragend", () => this.sendEvent("resized", this.rect), this);
            }
            this.addEventListener("pointerdown", () => gn.ui.popup.PopupManager.instance().bringToFront(this), this);
            this._onWindowResize = gn.util.Function.throttle(() => this._keepInViewport(), 100, this);
            window.addEventListener("resize", this._onWindowResize);
            this.title = title;
            this.setStyles({ width: this._opts.width + "px", height: this._opts.height + "px" });
            this._ready = true;
        }
        _destructor() {
            window.removeEventListener("resize", this._onWindowResize);
        }
        get body() {
            return this._body;
        }
        get titleBar() {
            return this._titleBar;
        }
        set title(value) {
            this._title = value;
            this._titleLabel.text = value || "";
        }
        get title() {
            return this._title;
        }
        get maximized() {
            return this._maximized;
        }
        _addInternal(child, where, refChild) {
            if (!this._ready) {
                super._addInternal(child, where, refChild);
                return;
            }
            this._body._addInternal(child, where, refChild);
        }
        remove(child) {
            if (child === this._body || child === this._titleBar || child === this._grip) {
                super.remove(child);
                return;
            }
            this._body.remove(child);
        }
        show() {
            const first = !this._placed;
            super.show();
            if (first) {
                this._placed = true;
                const vw = document.documentElement.clientWidth;
                const vh = document.documentElement.clientHeight;
                const w = Math.min(this._opts.width, vw - 16);
                const h = Math.min(this._opts.height, vh - 16);
                const n = gn.ui.window.FloatingWindow._cascade = ((gn.ui.window.FloatingWindow._cascade || 0) + 1) % 8;
                const x = this._opts.x ?? Math.round((vw - w) / 2 + n * 16 - 48);
                const y = this._opts.y ?? Math.round((vh - h) / 3 + n * 16 - 48);
                this.setStyles({ width: w + "px", height: h + "px" });
                this.moveTo(x, y);
            }
        }
        moveTo(x, y) {
            this.setStyles({ left: Math.round(x) + "px", top: Math.round(y) + "px" });
            this._keepInViewport();
        }
        resizeTo(w, h) {
            this.setStyles({ width: Math.max(this._opts.minWidth, w) + "px", height: Math.max(this._opts.minHeight, h) + "px" });
            this._keepInViewport();
        }
        _keepInViewport() {
            if (!this.element.isConnected || this._maximized) {
                return;
            }
            const r = this.element.getBoundingClientRect();
            const vw = document.documentElement.clientWidth;
            const vh = document.documentElement.clientHeight;
            // title bar must stay reachable
            const x = Math.max(-r.width + 80, Math.min(r.left, vw - 80));
            const y = Math.max(0, Math.min(r.top, vh - 40));
            if (x !== r.left || y !== r.top) {
                this.setStyles({ left: x + "px", top: y + "px" });
            }
        }
        _onMoveStart(e) {
            if (this._maximized) {
                return;
            }
            const r = this.element.getBoundingClientRect();
            this._moveStart = { x: r.left, y: r.top };
        }
        _onMove(e) {
            if (!this._moveStart || this._maximized) {
                return;
            }
            this.setStyles({ left: this._moveStart.x + e.deltaX + "px", top: this._moveStart.y + e.deltaY + "px" });
            this._keepInViewport();
            this.sendEvent("moved");
        }
        _onResizeStart() {
            const r = this.element.getBoundingClientRect();
            this._resizeStart = { w: r.width, h: r.height };
        }
        _onResize(e) {
            if (!this._resizeStart || this._maximized) {
                return;
            }
            this.setStyles({
                width: Math.max(this._opts.minWidth, this._resizeStart.w + e.deltaX) + "px",
                height: Math.max(this._opts.minHeight, this._resizeStart.h + e.deltaY) + "px",
            });
        }
        set maximized(value) {
            value = !!value;
            if (value === this._maximized) {
                return;
            }
            if (value) {
                this._restoreRect = { left: this.getStyle("left"), top: this.getStyle("top"), width: this.getStyle("width"), height: this.getStyle("height") };
                this.addClass("gn-maximized");
            } else {
                this.removeClass("gn-maximized");
                if (this._restoreRect) {
                    this.setStyles(this._restoreRect);
                }
            }
            this._maximized = value;
            if (this._maxButton) {
                this._maxButton.iconName = value ? "fa-compress" : "fa-expand";
            }
            this.sendEvent("maximized", value);
        }
        toggleMaximized() {
            this.maximized = !this._maximized;
        }
        reject() {
            this.closeWindow();
        }
        closeWindow() {
            const ev = this.sendEvent("close");
            if (ev && ev.defaultPrevented) {
                return;
            }
            this.hide();
        }
    }
}