namespace gn.ui.popup {
    /**
     * Computes where to put a popup next to an anchor rect so that it stays in the viewport.
     * placement: top|bottom|left|right with optional -start|-end, e.g. "bottom-start"
     */
    class Placement {
        static compute(anchor, size, placement = "bottom-start", offset = 4, margin = 4) {
            const vw = document.documentElement.clientWidth;
            const vh = document.documentElement.clientHeight;
            let [side, align] = placement.split("-");
            const fits = (s) => {
                switch (s) {
                    case "bottom": return anchor.bottom + offset + size.height <= vh - margin;
                    case "top": return anchor.top - offset - size.height >= margin;
                    case "right": return anchor.right + offset + size.width <= vw - margin;
                    case "left": return anchor.left - offset - size.width >= margin;
                }
                return true;
            };
            const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" };
            if (!fits(side) && fits(opposite[side])) {
                side = opposite[side];
            }
            let x, y;
            if (side === "bottom" || side === "top") {
                y = side === "bottom" ? anchor.bottom + offset : anchor.top - offset - size.height;
                if (align === "start") {
                    x = anchor.left;
                } else if (align === "end") {
                    x = anchor.right - size.width;
                } else {
                    x = anchor.left + anchor.width / 2 - size.width / 2;
                }
            } else {
                x = side === "right" ? anchor.right + offset : anchor.left - offset - size.width;
                if (align === "start") {
                    y = anchor.top;
                } else if (align === "end") {
                    y = anchor.bottom - size.height;
                } else {
                    y = anchor.top + anchor.height / 2 - size.height / 2;
                }
            }
            x = Math.max(margin, Math.min(x, vw - size.width - margin));
            y = Math.max(margin, Math.min(y, vh - size.height - margin));
            return { x: Math.round(x), y: Math.round(y), placement: side + (align ? "-" + align : "") };
        }
        /** Widget | HTMLElement | gn.geometry.Rect | DOMRect | {x, y} -> rect like object */
        static anchorRect(anchor) {
            if (anchor instanceof gn.ui.basic.Widget) {
                return anchor.element.getBoundingClientRect();
            }
            if (typeof HTMLElement !== "undefined" && anchor instanceof HTMLElement) {
                return anchor.getBoundingClientRect();
            }
            if (anchor && anchor.width !== undefined && anchor.height !== undefined) {
                return {
                    left: anchor.left ?? anchor.x, top: anchor.top ?? anchor.y,
                    right: anchor.right ?? (anchor.x + anchor.width), bottom: anchor.bottom ?? (anchor.y + anchor.height),
                    width: anchor.width, height: anchor.height,
                };
            }
            const x = anchor.x ?? anchor.clientX ?? 0;
            const y = anchor.y ?? anchor.clientY ?? 0;
            return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 };
        }
    }

    /**
     * Keeps track of open popups: z-order, modal blockers, Escape key and clicks outside of popups.
     */
    class PopupManager extends gn.core.Object {
        constructor() {
            super();
            this._stack = [];
            this._baseZ = 1000;
            const emitter = gn.event.Emitter.instance();
            emitter.addEventListener("keydown", this._onKeyDown, this);
            emitter.addEventListener("pointerdown", this._onGlobalPointerDown, this);
        }
        static instance() {
            if (!gn.ui.popup.PopupManager._instance) {
                gn.ui.popup.PopupManager._instance = new gn.ui.popup.PopupManager();
            }
            return gn.ui.popup.PopupManager._instance;
        }
        get openPopups() {
            return this._stack.slice();
        }
        get top() {
            return this._stack[this._stack.length - 1] || null;
        }
        open(popup) {
            gn.lang.Array.remove(this._stack, popup);
            this._stack.push(popup);
            this._restack();
        }
        close(popup) {
            gn.lang.Array.remove(this._stack, popup);
            this._restack();
        }
        bringToFront(popup) {
            if (this._stack.includes(popup) && this.top !== popup) {
                this.open(popup);
            }
        }
        _restack() {
            this._stack.forEach((p, i) => {
                const z = this._baseZ + i * 10;
                if (p._blocker) {
                    p._blocker.setStyle("z-index", z);
                }
                p.setStyle("z-index", z + 1);
            });
        }
        /** popups that are "inside" popup (child menus etc) */
        _isRelated(popup, widget) {
            for (let p = widget; p; p = p.layoutParent || p.owner) {
                if (p === popup) {
                    return true;
                }
            }
            return false;
        }
        _onKeyDown(e) {
            if (e.key !== "Escape") {
                return;
            }
            const top = this.top;
            if (top && top.closeOnEscape) {
                e.preventDefault();
                top.reject ? top.reject() : top.hide();
            }
        }
        _onGlobalPointerDown(e) {
            const target = e.data && e.data.target;
            // close auto hide popups from the top until one contains the target
            for (let i = this._stack.length - 1; i >= 0; i--) {
                const p = this._stack[i];
                if (target && (this._isRelated(p, target) || (p._blocker && target === p._blocker))) {
                    break;
                }
                if (p.modal) {
                    break;
                }
                if (p.autoHide) {
                    if (p.anchor && target && p.anchor instanceof gn.ui.basic.Widget && p.anchor.contains(target)) {
                        // the click on the anchor (e.g. the menu button) that follows must not reopen it
                        p._ignoreShowUntil = Date.now() + 700;
                    }
                    p.hide();
                }
            }
        }
    }
    PopupManager._instance = null;

    /**
     * Base of everything that floats above the page (dialogs, menus, windows...).
     * The element is appended to document.body with position: fixed while shown.
     * Events: show, hide
     */
    class PopupBase extends gn.ui.container.Column {
        /**
         * @param {String[]} classList
         * @param {Boolean} modal blocks the page under the popup
         * @param {Boolean} hideOnModalClick clicking the blocker closes the popup
         */
        constructor(classList, modal = false, hideOnModalClick = false) {
            super("gn-popup-base");
            this.addClasses(classList);
            this._modal = modal;
            this._isShown = false;
            this._hideOnBlockerClick = hideOnModalClick;
            this._blocker = null;
            this._autoHide = false;
            this._closeOnEscape = true;
            this._autoDispose = false;
            this._owner = null;
            this._anchor = null;
            this._placement = "bottom-start";
            this._showAnimation = "popIn";
            this._hideAnimation = "popOut";
            this._showToken = 0;
            this.setAttribute("role", "dialog");
        }
        _destructor() {
            if (this._isShown) {
                gn.ui.popup.PopupManager.instance().close(this);
                this._isShown = false;
            }
            if (this._blocker) {
                this._blocker.dispose();
                this._blocker = null;
            }
        }
        set modal(value) {
            this._modal = !!value;
        }
        get modal() {
            return this._modal;
        }
        /** close when clicking outside of the popup */
        set autoHide(value) {
            this._autoHide = !!value;
        }
        get autoHide() {
            return this._autoHide;
        }
        set closeOnEscape(value) {
            this._closeOnEscape = !!value;
        }
        get closeOnEscape() {
            return this._closeOnEscape;
        }
        /** dispose the popup after it was hidden */
        set autoDispose(value) {
            this._autoDispose = !!value;
        }
        get autoDispose() {
            return this._autoDispose;
        }
        /** popup that opened this one (outside clicks into the owner do not close it) */
        set owner(value) {
            this._owner = value;
        }
        get owner() {
            return this._owner;
        }
        get anchor() {
            return this._anchor;
        }
        set showAnimation(value) {
            this._showAnimation = value;
        }
        set hideAnimation(value) {
            this._hideAnimation = value;
        }
        get isShown() {
            return this._isShown;
        }
        exclude() {
            this.hide();
        }
        show() {
            if (this._disposed) {
                return;
            }
            if (this._ignoreShowUntil) {
                const ignore = Date.now() < this._ignoreShowUntil;
                this._ignoreShowUntil = 0;
                if (ignore) {
                    return;
                }
            }
            if (this._isShown) {
                gn.ui.popup.PopupManager.instance().bringToFront(this);
                return;
            }
            this._showToken++;
            this._isShown = true;
            if (this._modal) {
                if (!this._blocker) {
                    this._blocker = new gn.ui.popup.Blocker(this, this._hideOnBlockerClick);
                }
                this._blocker.show();
            }
            gn.ui.anim.Animation.cancel(this, "popup");
            document.body.appendChild(this.element);
            gn.ui.popup.PopupManager.instance().open(this);
            if (this._anchor) {
                this._reposition();
            }
            if (this._showAnimation) {
                this.animate(this._showAnimation, { channel: "popup" });
            }
            this.sendEvent("show");
            try {
                gn.app.App.instance().sendEvent("popup", this);
            } catch (e) {
                // no app
            }
        }
        hide() {
            if (!this._isShown) {
                return;
            }
            this._isShown = false;
            const token = ++this._showToken;
            gn.ui.popup.PopupManager.instance().close(this);
            if (this._blocker) {
                this._blocker.hide();
            }
            const finish = () => {
                if (token !== this._showToken || this._disposed) {
                    return; // shown again in the meantime
                }
                this.element.remove();
                if (this._autoDispose) {
                    this.dispose();
                }
            };
            this.sendEvent("hide");
            if (this._hideAnimation && this.element.isConnected) {
                this.animate(this._hideAnimation, { channel: "popup" }).then(finish);
            } else {
                finish();
            }
        }
        toggle() {
            this._isShown ? this.hide() : this.show();
        }
        close() {
            this.hide();
            if (!this._autoDispose) {
                this.dispose();
            }
        }
        /**
         * Positions the popup next to anchor and keeps it in the viewport.
         * @param anchor Widget | HTMLElement | Rect | {x, y}
         * @param {String} placement e.g. bottom-start, bottom-end, right-start, top
         */
        placeTo(anchor, placement, offset = 4) {
            this._anchor = anchor;
            if (placement) {
                this._placement = placement;
            }
            this._offset = offset;
            if (this._isShown) {
                this._reposition();
            }
        }
        /** shows the popup at a point (e.g. mouse position) */
        showAt(x, y) {
            this.placeTo({ x, y }, "bottom-start", 0);
            this.show();
        }
        _reposition() {
            if (!this._anchor || !this.element.isConnected) {
                return;
            }
            if (this._anchor instanceof gn.ui.basic.Widget && this._anchor.disposed) {
                return;
            }
            this.setStyles({ left: "0px", top: "0px" });
            const anchorRect = gn.ui.popup.Placement.anchorRect(this._anchor);
            const size = this.element.getBoundingClientRect();
            const pos = gn.ui.popup.Placement.compute(anchorRect, size, this._placement, this._offset ?? 4);
            this.setStyles({ left: pos.x + "px", top: pos.y + "px", transform: "none" });
            this.setAttribute("data-placement", pos.placement);
        }
        _onBlockerClick() {
            if (this._hideOnBlockerClick) {
                this.reject ? this.reject() : this.hide();
            }
        }
    }

    class Blocker extends gn.ui.basic.Widget {
        constructor(popup, closePopupOnClick = false) {
            super();
            this.addClass("gn-blocker");
            this._popup = popup;
            this._isHideOnActivated = closePopupOnClick;
            this.addEventListener("pointerdown", e => e.preventDefault(), this);
            this.addEventListener("click", this._onClicked, this);
        }
        hide() {
            const token = this._token = (this._token || 0) + 1;
            this.animate("fadeOut", { channel: "blocker", duration: 150 }).then(() => {
                if (token === this._token && !this.disposed) {
                    this.element.remove();
                }
            });
        }
        show() {
            this._token = (this._token || 0) + 1;
            gn.ui.anim.Animation.cancel(this, "blocker");
            document.body.appendChild(this.element);
            this.animate("fadeIn", { channel: "blocker", duration: 150 });
        }
        _onClicked() {
            if (this._popup && !this._popup.disposed) {
                this._popup._onBlockerClick();
            }
        }
        _destructor() {
            this._popup = null;
        }
    }

    /**
     * Modal dialog with header (title + close), body and footer with buttons.
     *   const dlg = gn.ui.popup.Dialog.ConfirmationDialog("Delete", "Are you sure?");
     *   if (await dlg.exec() === gn.ui.popup.Dialog.DialogCode.Accepted) { ... }
     * or simply: if (await gn.ui.popup.Dialog.confirm("Delete", "Are you sure?")) { ... }
     */
    class Dialog extends gn.ui.popup.PopupBase {
        /**
         * @param {String} title
         * @param {String|gn.ui.basic.Widget} content
         * @param {Number} buttons gn.ui.popup.Button flags
         * @param {Boolean} blocker modal
         */
        constructor(title, content, buttons, blocker = true) {
            super("gn-dialog", blocker, false);
            this._showAnimation = "scaleIn";
            this._hideAnimation = "scaleOut";
            this._resolvePromise = null;
            this._result = null;
            this._validator = null;
            this._buttons = {};
            this.setAttribute("aria-modal", blocker ? "true" : null);

            this.header = new gn.ui.container.Row("gn-dialog-header");
            this.body = new gn.ui.container.Column("gn-dialog-body");
            this.footer = new gn.ui.container.Row("gn-dialog-footer");

            this._titleLabel = new gn.ui.basic.Label("", "gn-dialog-title");
            this._header.add(this._titleLabel);
            this.title = title;
            this.content = content;

            const B = gn.ui.popup.Button;
            if (buttons & B.CLOSE) {
                const close = new gn.ui.basic.Icon(14, "fa-xmark", ["fa-solid"]);
                close.addClass("gn-dialog-close");
                close.tooltip = this.tr("CLOSE");
                close.addEventListener("click", this.reject, this);
                this._header.add(close);
            }
            if (buttons & B.CANCEL) {
                this.addButton("cancel", this.tr("CANCEL"), false);
            }
            if (buttons & B.NO) {
                this.addButton("no", this.tr("NO"), false);
            }
            if (buttons & B.OK) {
                this.addButton("ok", this.tr("OK"), true);
            }
            if (buttons & B.YES) {
                this.addButton("yes", this.tr("YES"), true);
            }
            this.addEventListener("keydown", this._onKeyDown, this);
        }
        set header(header) {
            this._header = header;
            this.add(header);
        }
        get header() {
            return this._header;
        }
        set body(body) {
            this._body = body;
            this.add(body);
        }
        get body() {
            return this._body;
        }
        set footer(footer) {
            this._footer = footer;
            this.add(footer);
        }
        get footer() {
            return this._footer;
        }
        set title(value) {
            this._title = value;
            this._titleLabel.text = value || "";
        }
        get title() {
            return this._title;
        }
        set content(value) {
            if (this._content instanceof gn.ui.basic.Widget && this._content !== value) {
                this._content.dispose();
            } else if (this._contentLabel) {
                this._contentLabel.dispose();
                this._contentLabel = null;
            }
            this._content = value;
            if (value instanceof gn.ui.basic.Widget) {
                this._body.add(value);
            } else if (gn.lang.Var.isString(value)) {
                this._contentLabel = new gn.ui.basic.Label(value, "gn-dialog-text");
                this._body.add(this._contentLabel);
            }
        }
        get content() {
            return this._content;
        }
        get result() {
            return this._result;
        }
        /** function(dialog) returning false (or a promise of false) prevents accepting */
        set validator(fn) {
            this._validator = fn;
        }
        get validator() {
            return this._validator;
        }
        /**
         * Adds a footer button. accept=true accepts, false rejects, a function is called instead.
         */
        addButton(id, text, accept = true) {
            const button = new gn.ui.control.Button(text, accept === true ? "gn-primary" : null);
            button.addEventListener("click", () => {
                if (gn.lang.Var.isFunction(accept)) {
                    accept.call(this, this);
                } else if (accept) {
                    this.accept(id);
                } else {
                    this.reject(id);
                }
            }, this);
            this._buttons[id] = button;
            this._footer.add(button);
            return button;
        }
        button(id) {
            return this._buttons[id] || null;
        }
        show() {
            super.show();
            gn.event.Timer.nextFrame(this, () => {
                const first = this.element.querySelector("input:not([type=hidden]):not([disabled]), textarea, select");
                const primary = this.element.querySelector(".gn-dialog-footer .gn-primary");
                (first || primary || this.element).focus({ preventScroll: true });
            });
        }
        async exec() {
            this.show();
            return new Promise((resolve) => {
                this._resolvePromise = resolve;
            });
        }
        async accept(result = null) {
            if (this._validator) {
                const ok = await this._validator.call(this, this);
                if (ok === false) {
                    this.animate("shake", { channel: "feedback" });
                    return;
                }
            }
            this._finish(gn.ui.popup.Dialog.DialogCode.Accepted, result);
        }
        reject(result = null) {
            this._finish(gn.ui.popup.Dialog.DialogCode.Rejected, result);
        }
        _accept() {
            this.accept();
        }
        _reject() {
            this.reject();
        }
        _finish(code, result) {
            this._result = result;
            this.sendEvent(code === gn.ui.popup.Dialog.DialogCode.Accepted ? "accepted" : "rejected", result);
            const resolve = this._resolvePromise;
            this._resolvePromise = null;
            this._autoDispose = true;
            this.hide();
            if (resolve) {
                resolve(code);
            }
        }
        _onKeyDown(e) {
            if (e.key === "Enter" && !(e.nativeTarget && e.nativeTarget.tagName === "TEXTAREA") && !(e.nativeTarget && e.nativeTarget.tagName === "BUTTON")) {
                const primary = globalThis.Object.entries(this._buttons).find(([id, b]) => b.hasClass("gn-primary"));
                if (primary) {
                    e.preventDefault();
                    this.accept(primary[0]);
                }
            }
        }
        _onBlockerClick() {
            this.animate("pulse", { channel: "feedback" });
        }
        static InformationDialog(title, content) {
            return new gn.ui.popup.Dialog(title, content, gn.ui.popup.Button.OK | gn.ui.popup.Button.CLOSE, true);
        }
        static ConfirmationDialog(title, content) {
            return new gn.ui.popup.Dialog(title, content, gn.ui.popup.Button.YES | gn.ui.popup.Button.NO | gn.ui.popup.Button.CLOSE, true);
        }
        /** await Dialog.alert("Title", "text") */
        static async alert(title, text) {
            await gn.ui.popup.Dialog.InformationDialog(title, text).exec();
        }
        /** resolves true if accepted */
        static async confirm(title, text) {
            return (await gn.ui.popup.Dialog.ConfirmationDialog(title, text).exec()) === gn.ui.popup.Dialog.DialogCode.Accepted;
        }
        /**
         * Asks for a line of text. Resolves with the text or null if cancelled.
         * @param {Function} validate optional function(text) returning true or an error message
         */
        static async prompt(title, label, value = "", placeholder = "", validate = null) {
            const B = gn.ui.popup.Button;
            const col = new gn.ui.container.Column("gn-dialog-prompt", 6);
            if (label) {
                col.add(new gn.ui.basic.Label(label));
            }
            const input = new gn.ui.input.Line(value, placeholder);
            col.add(input);
            const error = new gn.ui.basic.Label("", "gn-form-error");
            error.exclude();
            col.add(error);
            const dlg = new gn.ui.popup.Dialog(title, col, B.OK | B.CANCEL | B.CLOSE, true);
            dlg.validator = () => {
                const r = validate ? validate(input.value) : true;
                if (r === true || r === undefined) {
                    return true;
                }
                error.text = r || "";
                error.show();
                return false;
            };
            gn.event.Timer.nextFrame(input, () => input.element.select());
            const code = await dlg.exec();
            return code === gn.ui.popup.Dialog.DialogCode.Accepted ? input.value : null;
        }
    }
    Dialog.DialogCode = gn.lang.Enum({
        Accepted: 0,
        Rejected: 1,
    });

    Button = gn.lang.Enum({
        OK: 1,
        CANCEL: 2,
        CLOSE: 4,
        YES: 8,
        NO: 16,
    });

    /**
     * Small notifications in the corner.
     *   gn.ui.popup.Toast.show("Saved");
     *   gn.ui.popup.Toast.show("Upload failed", { type: "error", duration: 6000 });
     *   gn.ui.popup.Toast.show("Deleted", { action: { label: "Undo", callback: () => ... } });
     */
    class Toast extends gn.ui.container.Row {
        constructor(text, options = {}) {
            super("gn-toast");
            this._options = globalThis.Object.assign({ type: "info", duration: 3500, closable: true }, options);
            this.addClass("gn-toast-" + this._options.type);
            this.setAttribute("role", this._options.type === "error" ? "alert" : "status");
            const icons = { info: "fa-circle-info", success: "fa-circle-check", warning: "fa-triangle-exclamation", error: "fa-circle-exclamation" };
            if (icons[this._options.type]) {
                this.add(new gn.ui.basic.Icon(16, icons[this._options.type], ["fa-solid"]));
            }
            this._label = new gn.ui.basic.Label(text, "gn-toast-text");
            this.add(this._label);
            if (this._options.action) {
                const a = this._options.action;
                const btn = new gn.ui.control.Button(a.label, "gn-toast-action");
                btn.addEventListener("click", () => {
                    a.callback && a.callback.call(a.context || this);
                    this.close();
                }, this);
                this.add(btn);
            }
            if (this._options.closable) {
                const close = new gn.ui.basic.Icon(12, "fa-xmark", ["fa-solid"]);
                close.addClass("gn-toast-close");
                close.addEventListener("click", this.close, this);
                this.add(close);
            }
            this._timer = null;
            this.addEventListener("hoverover", () => this._stopTimer(), this);
            this.addEventListener("hoverout", () => this._startTimer(), this);
        }
        set text(value) {
            this._label.text = value;
        }
        _startTimer() {
            this._stopTimer();
            if (this._options.duration > 0) {
                this._timer = gn.event.Timer.singleShot(this, this.close, this._options.duration);
            }
        }
        _stopTimer() {
            if (this._timer) {
                gn.event.Timer.cancel(this._timer);
                this._timer = null;
            }
        }
        open() {
            gn.ui.popup.Toast._container().add(this);
            this.animate("slideIn", { from: "right", distance: "24px", duration: 200 });
            this._startTimer();
            return this;
        }
        close() {
            if (this._closing || this.disposed) {
                return;
            }
            this._closing = true;
            this._stopTimer();
            this.animate("fadeOut", { duration: 150 }).then(() => this.dispose());
        }
        static show(text, options) {
            return new gn.ui.popup.Toast(text, options).open();
        }
        static success(text, options) {
            return gn.ui.popup.Toast.show(text, globalThis.Object.assign({ type: "success" }, options));
        }
        static error(text, options) {
            return gn.ui.popup.Toast.show(text, globalThis.Object.assign({ type: "error", duration: 6000 }, options));
        }
        static warning(text, options) {
            return gn.ui.popup.Toast.show(text, globalThis.Object.assign({ type: "warning" }, options));
        }
        static _container() {
            let c = gn.ui.popup.Toast._containerWidget;
            if (!c || c.disposed) {
                c = new gn.ui.container.Column("gn-toast-container", 8);
                gn.ui.popup.Toast._containerWidget = c;
            }
            if (!c.element.isConnected) {
                document.body.appendChild(c.element);
            }
            return c;
        }
    }
    Toast._containerWidget = null;

    /**
     * One shared tooltip element, positioned with gn.ui.popup.Placement so it is never clipped
     * by overflow: hidden parents. Widgets use it through widget.tooltip = "text".
     */
    class TooltipManager {
        constructor() {
            this._current = null;
            this._timer = null;
            this._delay = 450;
            this._el = null;
        }
        static instance() {
            if (!gn.ui.popup.TooltipManager._instance) {
                gn.ui.popup.TooltipManager._instance = new gn.ui.popup.TooltipManager();
            }
            return gn.ui.popup.TooltipManager._instance;
        }
        set delay(value) {
            this._delay = value;
        }
        _element() {
            if (!this._el) {
                this._el = document.createElement("div");
                this._el.className = "gn-tooltip";
                this._el.setAttribute("role", "tooltip");
                window.addEventListener("scroll", () => this.hide(), true);
                window.addEventListener("blur", () => this.hide());
            }
            return this._el;
        }
        show(widget, delay = this._delay) {
            clearTimeout(this._timer);
            if (gn.lang.Var.isNull(widget.tooltip)) {
                return;
            }
            const visible = this._el && this._el.isConnected;
            this._timer = setTimeout(() => this._show(widget), visible ? 0 : delay);
        }
        _show(widget) {
            if (widget.disposed || !widget.element.isConnected || gn.lang.Var.isNull(widget.tooltip)) {
                return;
            }
            this._current = widget;
            const el = this._element();
            const content = widget.tooltip;
            el.replaceChildren();
            if (content instanceof gn.ui.basic.Widget) {
                el.appendChild(content.element);
            } else {
                el.textContent = String(content);
            }
            el.style.left = "0px";
            el.style.top = "0px";
            document.body.appendChild(el);
            const pos = gn.ui.popup.Placement.compute(widget.element.getBoundingClientRect(), el.getBoundingClientRect(), widget.tooltipPlacement || "top", 6);
            el.style.left = pos.x + "px";
            el.style.top = pos.y + "px";
            el.setAttribute("data-placement", pos.placement.split("-")[0]);
            el.classList.add("gn-visible");
        }
        hide(widget) {
            if (widget && this._current && widget !== this._current) {
                clearTimeout(this._timer);
                return;
            }
            clearTimeout(this._timer);
            this._current = null;
            if (this._el) {
                this._el.classList.remove("gn-visible");
                this._el.remove();
            }
        }
        refresh(widget) {
            if (this._current === widget) {
                this._show(widget);
            }
        }
        forget(widget) {
            if (this._current === widget) {
                this.hide();
            }
        }
    }
    TooltipManager._instance = null;
}