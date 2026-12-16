namespace gn.ui.control {
    class Button extends gn.ui.basic.Widget {
        /**
         * @param {String} text
         * @param {String} classList
         * @param {Function} callback click callback
         * @param {Object} context
         * @param {gn.ui.basic.Icon} icon optional icon in front of the text
         */
        constructor(text, classList, callback, context, icon) {
            super(null, "button", classList);
            this.addClass("gn-button");
            this._element.type = "button";
            this._text = "";
            this._icon = null;
            this._label = document.createElement("span");
            this._label.className = "gn-button-text";
            this.addNativeElement(this._label);
            if (icon) {
                this.icon = icon;
            }
            this.text = text;
            if (!gn.lang.Var.isNull(callback) && callback instanceof Function) {
                this.addEventListener("click", callback, context || this);
            }
        }
        set text(value) {
            this._text = gn.lang.Var.isNull(value) ? "" : value;
            gn.locale.LocaleManager.instance().bind(this, "text", this._text, v => {
                this._label.textContent = String(v);
                this.toggleClass("gn-icon-only", !String(v) && !!this._icon);
            });
        }
        get text() {
            return String(this._text);
        }
        set icon(icon) {
            if (this._icon) {
                this._icon.dispose();
            }
            this._icon = icon || null;
            if (this._icon) {
                this.add(this._icon);
                this._element.insertBefore(this._icon.element, this._label);
            }
            this.toggleClass("gn-icon-only", !!this._icon && !String(this._text || ""));
        }
        get icon() {
            return this._icon;
        }
        set disabled(value) {
            super.disabled = value;
            this._element.disabled = !!value;
        }
        get disabled() {
            return this._element.disabled;
        }
        set type(value) {
            if (!["submit", "reset", "button"].includes(value)) {
                return;
            }
            this._element.type = value;
        }
        get type() {
            return this._element.type;
        }
        click() {
            this._element.click();
            this.sendEvent("click");
        }
    }

    /** Button that can be pressed/unpressed. Events: toggled (data: checked) */
    class ToggleButton extends gn.ui.control.Button {
        constructor(text, classList, checked = false) {
            super(text, classList);
            this.addClass("gn-toggle-button");
            this._checked = false;
            this.checked = checked;
            this.addEventListener("click", () => {
                this.checked = !this._checked;
                this.sendEvent("toggled", this._checked);
            }, this);
        }
        set checked(value) {
            this._checked = !!value;
            this.toggleClass("gn-checked", this._checked);
            this.setAttribute("aria-pressed", this._checked ? "true" : "false");
        }
        get checked() {
            return this._checked;
        }
        get value() {
            return this._checked;
        }
        set value(v) {
            this.checked = v;
        }
    }

    /**
     * Path navigation for tree models (folders). Shows root > parent > current.
     * Modes: history (back/forward buttons) or layer (up button).
     * Events: triggered (data: index, null for root)
     */
    class Breadcrumb extends gn.ui.container.Row {
        constructor(mode) {
            super("gn-breadcrumb");
            this._model = null;
            this._mode = mode || gn.ui.control.Breadcrumb.Type.history;
            this._history = [null];
            this._historyIdx = 0;
            this._currentIndex = null;
            this._pathWidgets = [];

            if (this._mode === gn.ui.control.Breadcrumb.Type.layer) {
                this._up = this._makeNavButton("fa-angle-up", this.tr("UP"), () => {
                    if (this._currentIndex === null) {
                        return;
                    }
                    this._go(this._model.parent(this._currentIndex));
                });
            } else {
                this._back = this._makeNavButton("fa-angle-left", this.tr("BACK"), this.back);
                this._forw = this._makeNavButton("fa-angle-right", this.tr("FORWARD"), this.forward);
            }
            this._path = new gn.ui.container.Row("gn-breadcrumb-path");
            this.add(this._path);
            this._topLevelName = new gn.ui.basic.Label(this.tr("HOME"), "gn-breadcrumb-item");
            this._topLevelName.addEventListener("click", () => this._go(null), this);
            this._render();
        }
        _makeNavButton(icon, tooltip, cb) {
            const b = new gn.ui.basic.Icon(18, icon, ["fa-solid"]);
            b.addClass("gn-breadcrumb-nav");
            b.tooltip = tooltip;
            b.addEventListener("click", cb, this);
            this.add(b);
            return b;
        }
        triggered(idx) {
            this.sendEvent("triggered", idx);
        }
        set model(value) {
            if (gn.lang.Var.isNull(value)) {
                throw new Error("Model cannot be null");
            }
            if (this._model) {
                this._model.removeEventListener("dataChanged", this._onModelChanged, this);
                this._model.removeEventListener("reset", this._onModelReset, this);
                this._model.removeEventListener("dataSet", this._onModelReset, this);
                this._model.removeEventListener("dataRemoved", this._onModelRemoved, this);
            }
            this._model = value;
            this._model.addEventListener("dataChanged", this._onModelChanged, this);
            this._model.addEventListener("reset", this._onModelReset, this);
            this._model.addEventListener("dataSet", this._onModelReset, this);
            this._model.addEventListener("dataRemoved", this._onModelRemoved, this);
            this._render();
        }
        get model() {
            return this._model;
        }
        set topLevelName(value) {
            this._topLevelName.text = value;
        }
        get topLevelName() {
            return this._topLevelName.text;
        }
        get currentIndex() {
            return this._currentIndex;
        }
        /** sets the current index without sending triggered */
        setIndex(index) {
            this._setIndex(index);
        }
        _go(index) {
            if (index === this._currentIndex) {
                return;
            }
            this._setIndex(index);
            this.triggered(index);
        }
        back() {
            if (this._historyIdx === 0) {
                return;
            }
            this._setIndex(this._history[--this._historyIdx], true);
            this.triggered(this._currentIndex);
        }
        forward() {
            if (this._historyIdx + 1 >= this._history.length) {
                return;
            }
            this._setIndex(this._history[++this._historyIdx], true);
            this.triggered(this._currentIndex);
        }
        _setIndex(index, ignoreHistory = false) {
            if (gn.lang.Var.isNull(index)) {
                index = null;
            }
            if (index === this._currentIndex) {
                return;
            }
            if (this._mode === gn.ui.control.Breadcrumb.Type.history && !ignoreHistory) {
                this._history = this._history.slice(0, this._historyIdx + 1);
                this._history.push(index);
                this._historyIdx = this._history.length - 1;
            }
            this._currentIndex = index;
            this._render();
        }
        _exists(idx) {
            try {
                return idx === null || !gn.lang.Var.isNull(this._model.data(idx, gn.model.Model.DataType.all));
            } catch (e) {
                return false;
            }
        }
        _render() {
            for (const w of this._pathWidgets) {
                if (w === this._topLevelName) {
                    this._path.remove(w);
                } else {
                    w.dispose();
                }
            }
            this._pathWidgets = [];
            const chain = [];
            if (this._model) {
                let idx = this._currentIndex;
                while (idx !== null && idx !== undefined && this._exists(idx)) {
                    chain.unshift(idx);
                    idx = this._model.parent(idx);
                }
            }
            const addItem = (w) => {
                this._path.add(w);
                this._pathWidgets.push(w);
            };
            addItem(this._topLevelName);
            addItem(this._generateSeparator(null));
            chain.forEach((idx, i) => {
                const label = new gn.ui.basic.Label(this._model.data(idx), "gn-breadcrumb-item");
                if (i === chain.length - 1) {
                    label.addClass("gn-current");
                } else {
                    label.addEventListener("click", () => this._go(idx), this);
                }
                addItem(label);
                if (this._hasSubGroups(idx)) {
                    addItem(this._generateSeparator(idx));
                }
            });
            this._topLevelName.toggleClass("gn-current", chain.length === 0);
            if (this._back) {
                this._back.disabled = this._historyIdx === 0;
                this._forw.disabled = this._historyIdx + 1 >= this._history.length;
            }
            if (this._up) {
                this._up.disabled = this._currentIndex === null;
            }
        }
        _hasSubGroups(idx) {
            const children = this._model ? (this._model.children(idx) || []) : [];
            return children.some(c => this._model.data(c, gn.model.Model.DataType.type) === gn.model.Model.Type.group);
        }
        _generateSeparator(idx) {
            const sep = new gn.ui.basic.Icon(12, "fa-angle-right", ["fa-solid"]);
            sep.addClass("gn-breadcrumb-separator");
            sep.addEventListener("click", () => {
                if (!this._model) {
                    return;
                }
                const menu = new gn.ui.control.Menu(sep, true);
                menu.autoDispose = true;
                const children = this._model.children(idx) || [];
                for (const child of children) {
                    if (this._model.data(child, gn.model.Model.DataType.type) !== gn.model.Model.Type.group) {
                        continue;
                    }
                    const action = new gn.core.Action(child, this._model.data(child));
                    menu.own(action);
                    action.addEventListener("triggered", () => this._go(child), this);
                    menu.addAction(action);
                }
                if (menu.actions.length) {
                    menu.placeTo(sep, "bottom-start");
                    menu.show();
                } else {
                    menu.dispose();
                }
            }, this);
            return sep;
        }
        _onModelChanged() {
            this._render();
        }
        _onModelReset() {
            this._history = [null];
            this._historyIdx = 0;
            this._currentIndex = null;
            this._render();
        }
        _onModelRemoved() {
            if (!this._exists(this._currentIndex)) {
                this._currentIndex = null;
            }
            this._history = this._history.filter(h => this._exists(h));
            if (!this._history.length) {
                this._history = [null];
            }
            this._historyIdx = Math.min(this._historyIdx, this._history.length - 1);
            this._render();
        }
    }
    Breadcrumb.Type = gn.lang.Enum({
        history: 1,
        layer: 2,
    });

    /**
     * Popup menu built from gn.core.Action objects.
     *   let menu = new gn.ui.control.Menu(button, true);
     *   menu.actions = [openAction, gn.core.Action.separator(), deleteAction];
     *   button.addEventListener("click", () => menu.toggle());
     * or as a context menu: widget.contextMenu = menu;
     * Keyboard: up/down, enter, right/left for sub menus, escape.
     * Events: triggered (data: action), aboutToHide
     */
    class Menu extends gn.ui.popup.PopupBase {
        constructor(menuParent, closeOnSelected = false, bParentWide = false) {
            super("gn-popup-menu", false, false);
            this.autoHide = true;
            this._items = [];
            this._menuParent = menuParent || null;
            this._bParentWide = bParentWide;
            this._closeOnSelected = closeOnSelected;
            this._actions = [];
            this._constructed = false;
            this._childMenu = null;
            this._focusOnShow = true;
            this.setAttribute("role", "menu");
            this.addEventListener("keydown", this._onKeyDown, this);
        }
        _destructor() {
            if (this._childMenu) {
                this._childMenu.dispose();
                this._childMenu = null;
            }
        }
        set actions(actions) {
            this._actions = (actions || []).slice();
            this._reconstruct();
        }
        get actions() {
            return this._actions.slice();
        }
        addAction(action) {
            this._actions.push(action);
            this._reconstruct();
            return action;
        }
        removeAction(action) {
            gn.lang.Array.remove(this._actions, action);
            this._reconstruct();
        }
        clear() {
            this._actions = [];
            this._reconstruct();
        }
        set closeOnSelect(value) {
            this._closeOnSelected = !!value;
        }
        get closeOnSelect() {
            return this._closeOnSelected;
        }
        /** move focus to the first item when shown (default true) */
        set focusOnShow(value) {
            this._focusOnShow = !!value;
        }
        get items() {
            return this._items.slice();
        }
        show() {
            this._construct();
            if (!this._anchor && this._menuParent) {
                const isSub = this._menuParent instanceof gn.ui.control.MenuItem;
                this.placeTo(this._menuParent, isSub ? "right-start" : (this._bParentWide ? "bottom-start" : "bottom-end"), isSub ? 0 : 4);
            }
            if (this._bParentWide && this._menuParent instanceof gn.ui.basic.Widget) {
                this.setStyle("min-width", this._menuParent.width + "px");
            }
            const wasShown = this._isShown;
            super.show();
            if (!wasShown && this._isShown && this._focusOnShow) {
                gn.event.Timer.nextFrame(this, () => this._focusItem(0));
            }
        }
        hide() {
            if (!this._isShown) {
                return;
            }
            this.sendEvent("aboutToHide");
            if (this._childMenu) {
                this._childMenu.hide();
            }
            super.hide();
        }
        _reconstruct() {
            for (const item of this._items) {
                item.dispose();
            }
            this._items = [];
            this._constructed = false;
            if (this._isShown) {
                this._construct();
                this._reposition();
            }
        }
        _construct() {
            if (this._constructed) {
                return;
            }
            for (const action of this._actions) {
                if (action.hidden) {
                    continue;
                }
                const item = new gn.ui.control.MenuItem(this, action);
                item.addEventListener("click", () => this._activateItem(item), this);
                item.addEventListener("hoverover", () => this._onItemHover(item), this);
                this.add(item);
                this._items.push(item);
            }
            this._constructed = true;
        }
        _onItemHover(item) {
            if (item.action.separator) {
                return;
            }
            item.focus({ preventScroll: true });
            if (item.action.hasSubActions && item.action.enabled) {
                this._openSubMenu(item);
            } else if (this._childMenu && this._childMenu._menuParent !== item) {
                this._childMenu.hide();
            }
        }
        _openSubMenu(item, focus = false) {
            if (this._childMenu && this._childMenu._menuParent === item && this._childMenu.isShown) {
                return;
            }
            if (this._childMenu) {
                this._childMenu.dispose();
            }
            this._childMenu = new gn.ui.control.Menu(item, this._closeOnSelected, false);
            this._childMenu.owner = this;
            this._childMenu.focusOnShow = focus;
            this._childMenu.actions = item.action.actions;
            this._childMenu.addEventListener("triggered", this._handleMenuTriggered, this);
            this._childMenu.show();
        }
        _activateItem(item) {
            const action = item.action;
            if (!action.enabled || action.separator) {
                return;
            }
            if (action.hasSubActions) {
                this._openSubMenu(item, true);
                return;
            }
            if (action.checkable) {
                action.toggle();
            } else {
                action.trigger();
            }
            this.sendEvent("triggered", action);
            if (this._closeOnSelected && !action.checkable) {
                this.hide();
            }
        }
        _handleClick(e) {
            this._activateItem(e.sender);
        }
        _handleMenuTriggered(e) {
            this.sendEvent("triggered", e.data);
            if (this._closeOnSelected && !e.data.checkable) {
                this.hide();
            }
        }
        _focusable() {
            return this._items.filter(i => !i.action.separator && i.action.enabled);
        }
        _focusItem(index) {
            const items = this._focusable();
            if (!items.length) {
                this.element.focus({ preventScroll: true });
                return;
            }
            const i = ((index % items.length) + items.length) % items.length;
            items[i].focus({ preventScroll: true });
        }
        _onKeyDown(e) {
            const items = this._focusable();
            const current = items.findIndex(i => i.hasFocus());
            switch (e.key) {
                case "ArrowDown":
                    this._focusItem(current + 1);
                    break;
                case "ArrowUp":
                    this._focusItem(current < 0 ? -1 : current - 1);
                    break;
                case "Home":
                    this._focusItem(0);
                    break;
                case "End":
                    this._focusItem(-1);
                    break;
                case "Enter":
                case " ":
                    if (current >= 0) {
                        this._activateItem(items[current]);
                    }
                    break;
                case "ArrowRight":
                    if (current >= 0 && items[current].action.hasSubActions) {
                        this._openSubMenu(items[current], true);
                    }
                    break;
                case "ArrowLeft":
                    if (this._owner instanceof gn.ui.control.Menu) {
                        this.hide();
                        this._menuParent.focus();
                    }
                    break;
                case "Escape":
                    this.hide();
                    if (this._menuParent instanceof gn.ui.basic.Widget && !(this._owner instanceof gn.ui.control.Menu)) {
                        this._menuParent.focus();
                    }
                    break;
                case "Tab":
                    this.hide();
                    return;
                default:
                    return;
            }
            e.preventDefault();
            e.stopPropagation();
        }
    }

    class MenuItem extends gn.ui.container.Row {
        constructor(menu, action) {
            super("gn-popup-menu-item");
            this._menu = menu;
            this._action = action;
            this._checkbox = null;
            this._actionIcon = null;
            if (action.separator) {
                this.addClass("gn-separator");
                this.setAttribute("role", "separator");
                return;
            }
            this.setAttribute("role", action.checkable ? "menuitemcheckbox" : "menuitem");
            this._element.tabIndex = -1;
            this._iconSlot = new gn.ui.basic.Widget(null, "span", "gn-menu-icon");
            this.add(this._iconSlot);
            this._label = new gn.ui.basic.Label("", "gn-menu-label");
            this.add(this._label);
            this._shortcutLabel = new gn.ui.basic.Label("", "gn-menu-shortcut");
            this.add(this._shortcutLabel);
            this._arrow = new gn.ui.basic.Icon(10, "fa-chevron-right", ["fa-solid"]);
            this._arrow.addClass("gn-menu-arrow");
            this.add(this._arrow);
            this._update();
            action.addEventListener("changed", this._update, this);
        }
        _destructor() {
            if (this._actionIcon && this._actionIcon.layoutParent) {
                this._actionIcon.layoutParent.remove(this._actionIcon); // the icon belongs to the action
            }
        }
        _update() {
            const a = this._action;
            this._label.text = a.label || "";
            if (a.icon && a.icon !== this._actionIcon) {
                this._actionIcon = a.icon;
                this._iconSlot.add(a.icon);
            }
            if (a.checkable) {
                if (!this._checkbox) {
                    this._checkbox = new gn.ui.basic.Icon(12, "fa-check", ["fa-solid"]);
                    this._iconSlot.addFirst(this._checkbox);
                }
                this._checkbox.visibility = a.toggleState ? "visible" : "hidden";
                this.setAttribute("aria-checked", a.toggleState ? "true" : "false");
            }
            this._shortcutLabel.text = a.shortcut ? a.shortcut.split("+").map(p => p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)).join("+") : "";
            this._arrow.visibility = a.hasSubActions ? "visible" : "excluded";
            this.disabled = !a.enabled;
        }
        get action() {
            return this._action;
        }
        set label(label) {
            this._label.text = label;
        }
        get label() {
            return this._label;
        }
        get checkbox() {
            return this._checkbox;
        }
    }

    /**
     * Search field with icon, clear button and debounced "search" event.
     * Events: search (data: text) after typing stopped for `delay` ms or on Enter, change (data: text) on every key
     */
    class SearchBar extends gn.ui.container.Row {
        constructor(placeholder, delay = 200, classList) {
            super("gn-searchbar");
            this.addClasses(classList);
            this._icon = new gn.ui.basic.Icon(13, "fa-magnifying-glass", ["fa-solid"]);
            this._icon.addClass("gn-searchbar-icon");
            this.add(this._icon);
            this._input = new gn.ui.input.BaseInput("search", "gn-searchbar-input");
            this._input.placeholder = gn.lang.Var.isNull(placeholder) ? this.tr("SEARCH") : placeholder;
            this._input.setAttribute("aria-label", String(this._input.placeholder));
            this._input.setAttribute("autocomplete", "off");
            this.add(this._input);
            this._clear = new gn.ui.basic.Icon(12, "fa-xmark", ["fa-solid"]);
            this._clear.addClass("gn-searchbar-clear");
            this._clear.tooltip = this.tr("CLEAR");
            this._clear.addEventListener("click", () => {
                this.text = "";
                this._emit();
                this._input.focus();
            }, this);
            this.add(this._clear);
            this._lastSent = "";
            this._debounced = gn.util.Function.debounce(this._emit, delay, this);
            this._input.addEventListener("input", (e) => {
                e.stopPropagation();
                this._updateClear();
                this.sendEvent("change", this.text);
                this._debounced();
            }, this);
            this._input.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    this._debounced.cancel();
                    this._emit(true);
                } else if (e.key === "Escape" && this.text) {
                    e.stopPropagation();
                    e.preventDefault();
                    this.text = "";
                    this._emit();
                }
            }, this);
            this._updateClear();
        }
        _destructor() {
            this._debounced.cancel();
        }
        get input() {
            return this._input;
        }
        get text() {
            return this._input.value;
        }
        set text(value) {
            this._input.value = value || "";
            this._updateClear();
        }
        get value() {
            return this.text;
        }
        set value(v) {
            this.text = v;
        }
        set placeholder(value) {
            this._input.placeholder = value;
        }
        focus() {
            this._input.focus();
        }
        _updateClear() {
            this._clear.visibility = this.text ? "visible" : "hidden";
        }
        _emit(force = false) {
            const text = this.text.trim();
            if (!force && text === this._lastSent) {
                return;
            }
            this._lastSent = text;
            this.sendEvent("search", text);
        }
    }

    /**
     * Tabs on top of a stack of pages.
     *   let tabs = new gn.ui.control.TabView();
     *   tabs.addTab("General", generalPage);
     * Events: currentChanged (data: index)
     */
    class TabView extends gn.ui.container.Column {
        constructor(classList) {
            super("gn-tabview");
            this.addClasses(classList);
            this._bar = new gn.ui.container.Row("gn-tabbar");
            this._bar.setAttribute("role", "tablist");
            super._addInternal(this._bar);
            this._stack = new gn.ui.container.Stack("gn-tabpages");
            this._stack.setAnimationMode("fade");
            super._addInternal(this._stack);
            this._tabs = [];
            this._stack.addEventListener("currentChanged", () => {
                const idx = this._stack.currentIndex;
                this._tabs.forEach((t, i) => {
                    t.toggleClass("gn-current", i === idx);
                    t.setAttribute("aria-selected", i === idx ? "true" : "false");
                });
                this.sendEvent("currentChanged", idx);
            }, this);
        }
        addTab(title, page, icon) {
            const tab = new gn.ui.control.Button(title, "gn-tab", null, null, icon);
            tab.setAttribute("role", "tab");
            tab.addEventListener("click", () => this.currentIndex = this._tabs.indexOf(tab), this);
            this._bar.add(tab);
            this._tabs.push(tab);
            this._stack.add(page);
            if (this._tabs.length === 1) {
                tab.addClass("gn-current");
            }
            return tab;
        }
        removeTab(index) {
            const tab = this._tabs[index];
            if (!tab) {
                return;
            }
            this._tabs.splice(index, 1);
            const page = this._stack.children[index];
            tab.dispose();
            if (page) {
                page.dispose();
            }
        }
        get currentIndex() {
            return this._stack.currentIndex;
        }
        set currentIndex(index) {
            this._stack.activateIndex(index);
        }
        get stack() {
            return this._stack;
        }
    }
}