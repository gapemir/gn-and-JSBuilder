namespace gn.ui.basic {
    /**
     * Base of all visual elements. Wraps one DOM element.
     * Children added with add()/addFirst()/addBefore()/addAfter() get this widget as layoutParent,
     * events bubble through layoutParent and children are disposed together with the parent.
     */
    class Widget extends gn.core.Object {
        constructor(layout, type, classList) {
            super();
            this._element = this._createElement(type);
            this._element.id = "gn_" + this._internalId;
            this._element.setAttribute("gn_name", this.constructor.name);
            this.addClasses(classList);
            this._tooltipContent = null;
            this._tooltipPlacement = "top";
            this._contextMenu = null;
            this._children = [];
            this._nativeChildren = [];
            this._visibility = "visible";
            this._disabled = false;

            this._layoutManager = null;
            this._layoutParent = null;
            if (layout) {
                this.layoutManager = layout;
            }
        }
        _destructor() {
            if (gn.ui.popup && gn.ui.popup.TooltipManager) {
                gn.ui.popup.TooltipManager.instance().forget(this);
            }
            if (gn.ui.anim && gn.ui.anim.Animation) {
                gn.ui.anim.Animation.cancelAll(this);
            }
            if (this._layoutParent && !this._layoutParent.disposed) {
                this._layoutParent.remove(this);
            }
            this._layoutParent = null;
            for (const child of this._children.slice()) {
                child.dispose();
            }
            this._children = [];
            this._nativeChildren = [];
            if (this._element.isConnected) {
                this._element.remove();
            }
            if (this._layoutManager) {
                this.layoutManager = null;
            }
        }
        get layoutParent() {
            return this._layoutParent;
        }
        set layoutParent(value) {
            if (gn.lang.Var.isNull(value)) {
                this._layoutParent = null;
            } else if (!(value instanceof gn.ui.basic.Widget)) {
                throw new TypeError("Layout parent must be a gn.ui.basic.Widget");
            } else if (value === this) {
                throw new Error("Widget cannot be its own layout parent");
            } else {
                this._layoutParent = value;
            }
        }
        /** alias of layoutParent */
        get parent() {
            return this._layoutParent;
        }
        get element() {
            return this._element;
        }
        get children() {
            return this._children.slice();
        }
        get childCount() {
            return this._children.length;
        }
        indexOf(child) {
            return this._children.indexOf(child);
        }
        set layoutManager(value) {
            if (this._layoutManager === value) {
                return;
            }
            const isValueNull = gn.lang.Var.isNull(value);
            if (!isValueNull && !(value instanceof gn.ui.layout.AbstractLayout)) {
                throw new TypeError("Layout manager must be a subclass of AbstractLayout");
            }
            if (!gn.lang.Var.isNull(this._layoutManager)) {
                this._layoutManager.widget = null;
                this._layoutManager.dispose();
            }
            this._layoutManager = value;
            if (!isValueNull) {
                this._layoutManager.widget = this;
            }
        }
        get layoutManager() {
            return this._layoutManager;
        }
        get rect() {
            return gn.util.Geometry.rect(this._element);
        }
        get size() {
            return gn.util.Geometry.size(this._element);
        }
        get width() {
            return gn.util.Geometry.width(this._element);
        }
        set width(value) {
            this.setStyle("width", gn.lang.Var.isNumber(value) ? value + "px" : value);
        }
        get height() {
            return gn.util.Geometry.height(this._element);
        }
        set height(value) {
            this.setStyle("height", gn.lang.Var.isNumber(value) ? value + "px" : value);
        }
        addClass(className) {
            if (gn.lang.Var.isEmpty(className)) {
                return;
            }
            this._element.classList.add(className);
        }
        addClasses(classNames) {
            if (!gn.lang.Var.isArray(classNames)) {
                if (gn.lang.Var.isString(classNames) && !gn.lang.Var.isEmpty(classNames)) {
                    this.addClasses(String(classNames).split(" "));
                }
                return;
            }
            for (const c of classNames) {
                this.addClass(c);
            }
        }
        removeClass(className) {
            if (gn.lang.Var.isEmpty(className)) {
                return;
            }
            this._element.classList.remove(className);
        }
        removeClasses(classNames) {
            if (!gn.lang.Var.isArray(classNames)) {
                if (gn.lang.Var.isString(classNames)) {
                    this.removeClasses(String(classNames).split(" "));
                }
                return;
            }
            for (const c of classNames) {
                this.removeClass(c);
            }
        }
        toggleClass(className, force) {
            return this._element.classList.toggle(className, force);
        }
        hasClass(className) {
            return this._element.classList.contains(className);
        }
        classes() {
            return Array.from(this._element.classList);
        }
        /**
         * @param {String} styleName css name in kebab-case or camelCase, or a --custom-property
         * @param value null, undefined or "" removes the style. Numbers (also 0) are used as is.
         */
        setStyle(styleName, value = null, important = false) {
            const name = gn.ui.basic.Widget._cssName(styleName);
            if (value === null || value === undefined || value === "") {
                this._element.style.removeProperty(name);
                return;
            }
            this._element.style.setProperty(name, String(value), important ? "important" : "");
        }
        resetStyle(styleName) {
            this.setStyle(styleName, null);
        }
        getStyle(styleName) {
            return this._element.style.getPropertyValue(gn.ui.basic.Widget._cssName(styleName));
        }
        getComputedStyle(styleName) {
            return window.getComputedStyle(this._element).getPropertyValue(gn.ui.basic.Widget._cssName(styleName));
        }
        setStyles(map) {
            for (const key in map) {
                if (globalThis.Object.prototype.hasOwnProperty.call(map, key)) {
                    this.setStyle(key, map[key]);
                }
            }
        }
        setAttribute(name, value) {
            if (value === null || value === undefined || value === false) {
                this._element.removeAttribute(name);
            } else {
                this._element.setAttribute(name, value === true ? "" : String(value));
            }
        }
        getAttribute(name) {
            return this._element.getAttribute(name);
        }

        /**
         * Tooltip shown on hover (and long press on touch). String, LocaleString or a Widget; null removes it.
         */
        set tooltip(value) {
            this._tooltipContent = gn.lang.Var.isNull(value) ? null : value;
            const tm = gn.ui.popup.TooltipManager.instance();
            if (this._tooltipContent === null) {
                tm.forget(this);
                this.removeEventListener("hoverover", this._onTooltipHoverOver, this);
                this.removeEventListener("hoverout", this._onTooltipHoverOut, this);
                this.removeEventListener("pointerdown", this._onTooltipHoverOut, this);
            } else {
                this.addEventListener("hoverover", this._onTooltipHoverOver, this);
                this.addEventListener("hoverout", this._onTooltipHoverOut, this);
                this.addEventListener("pointerdown", this._onTooltipHoverOut, this);
                tm.refresh(this);
            }
            if (gn.lang.Var.isString(this._tooltipContent) || this._tooltipContent === null) {
                gn.locale.LocaleManager.instance().bind(this, "aria-label", this._tooltipContent, v => {
                    this.setAttribute("aria-label", v === null ? null : String(v));
                });
            }
        }
        get tooltip() {
            return this._tooltipContent;
        }
        set tooltipContent(value) {
            this.tooltip = value;
        }
        get tooltipContent() {
            return this._tooltipContent;
        }
        /** top|bottom|left|right */
        set tooltipPlacement(value) {
            this._tooltipPlacement = value;
        }
        get tooltipPlacement() {
            return this._tooltipPlacement;
        }
        showTooltip() {
            if (!gn.lang.Var.isNull(this._tooltipContent)) {
                gn.ui.popup.TooltipManager.instance().show(this, 0);
            }
        }
        hideTooltip() {
            gn.ui.popup.TooltipManager.instance().hide(this);
        }
        _onTooltipHoverOver() {
            gn.ui.popup.TooltipManager.instance().show(this);
        }
        _onTooltipHoverOut() {
            gn.ui.popup.TooltipManager.instance().hide(this);
        }

        /**
         * Menu shown on right click / long press.
         * @param {gn.ui.control.Menu|Function} value a menu, or a function(event) returning a menu (or null for none)
         */
        set contextMenu(value) {
            this._contextMenu = value;
            if (value) {
                this.addEventListener("contextmenu", this._onContextMenu, this);
            } else {
                this.removeEventListener("contextmenu", this._onContextMenu, this);
            }
        }
        get contextMenu() {
            return this._contextMenu;
        }
        _onContextMenu(e) {
            let menu = this._contextMenu;
            if (gn.lang.Var.isFunction(menu) && !(menu instanceof gn.ui.basic.Widget)) {
                menu = menu.call(this, e);
            }
            if (menu) {
                e.stopPropagation();
                menu.showAt(e.clientX, e.clientY);
            }
        }

        setHTML(value) {
            for (const child of this._children.slice()) {
                child.dispose();
            }
            this._nativeChildren = [];
            this._element.innerHTML = value;
        }
        addNativeElement(nativeElement) {
            this._element.appendChild(nativeElement);
            this._nativeChildren.push(nativeElement);
        }
        removeNativeElement(nativeElement) {
            gn.lang.Array.remove(this._nativeChildren, nativeElement);
            if (nativeElement.parentNode === this._element) {
                this._element.removeChild(nativeElement);
            }
        }
        add(child) {
            this._addInternal(child);
            return child;
        }
        addFirst(child) {
            if (this._children.length) {
                this._addInternal(child, "before", this._children[0]);
            } else {
                this._addInternal(child);
            }
            return child;
        }
        addBefore(child, refChild) {
            this._addInternal(child, "before", refChild);
            return child;
        }
        addAfter(child, refChild) {
            this._addInternal(child, "after", refChild);
            return child;
        }
        addAt(child, index) {
            if (index >= this._children.length) {
                this._addInternal(child);
            } else {
                this._addInternal(child, "before", this._children[Math.max(0, index)]);
            }
            return child;
        }
        _addInternal(child, where = null, refChild = null) {
            if (this._disposed || this._disposing) {
                return;
            }
            if (!(child instanceof gn.ui.basic.Widget)) {
                throw new TypeError("Child must be a gn.ui.basic.Widget");
            }
            if (child.disposed) {
                throw new Error("Cannot add a disposed widget");
            }
            for (let p = this; p; p = p.layoutParent) {
                if (p === child) {
                    throw new Error("Cannot add a widget to itself or to one of its children");
                }
            }
            if (refChild === child) {
                return;
            }
            if (child.layoutParent) {
                child.layoutParent.remove(child);
            }
            child.layoutParent = this;
            const refIndex = refChild ? this._children.indexOf(refChild) : -1;
            if (where === "before" && refIndex >= 0) {
                this._children.splice(refIndex, 0, child);
                this._element.insertBefore(child.element, refChild.element.parentNode === this._element ? refChild.element : null);
            } else if (where === "after" && refIndex >= 0) {
                this._children.splice(refIndex + 1, 0, child);
                const next = refChild.element.parentNode === this._element ? refChild.element.nextSibling : null;
                this._element.insertBefore(child.element, next);
            } else {
                this._children.push(child);
                this._element.appendChild(child.element);
            }
            this._childAdded(child);
        }
        remove(child) {
            if (!child) {
                return;
            }
            const idx = this._children.indexOf(child);
            if (idx < 0) {
                return;
            }
            this._children.splice(idx, 1);
            if (child.layoutParent === this) {
                child.layoutParent = null;
            }
            if (child.element.parentNode === this._element) {
                this._element.removeChild(child.element);
            }
            this._childRemoved(child);
        }
        /** removes all children, disposes them if dispose is true */
        removeAll(dispose = false) {
            for (const child of this._children.slice()) {
                if (dispose) {
                    child.dispose();
                } else {
                    this.remove(child);
                }
            }
        }
        _childAdded(child) {}
        _childRemoved(child) {}
        walkChildren(cb, ctx) {
            this._children.slice().forEach(item => cb.call(ctx, item));
        }
        /** true if widget is this or a (grand)child of this */
        contains(widget) {
            for (let p = widget; p; p = p.layoutParent) {
                if (p === this) {
                    return true;
                }
            }
            return false;
        }
        get visibility() {
            return this._visibility;
        }
        /** visible | hidden (takes space) | excluded (display: none) */
        set visibility(value) {
            if (this._visibility === value) {
                return;
            }
            this._visibility = value;
            if (value === "visible") {
                this.removeClass("gn-exclude");
                this.setStyle("visibility");
            } else if (value === "hidden") {
                this.removeClass("gn-exclude");
                this.setStyle("visibility", "hidden");
            } else if (value === "excluded") {
                this.addClass("gn-exclude");
            }
            this.sendEvent("visibilityChanged", value);
        }
        show() {
            this.visibility = "visible";
        }
        hide() {
            this.visibility = "hidden";
        }
        exclude() {
            this.visibility = "excluded";
        }
        isVisible() {
            return this._visibility === "visible";
        }
        /** visible and in the document and all parents visible */
        isSeen() {
            return this._element.isConnected && this._element.getClientRects().length > 0;
        }
        /** Plays an animation, see gn.ui.anim.Animation. Returns a promise that resolves when finished. */
        animate(keyframesOrPreset, options) {
            return gn.ui.anim.Animation.play(this, keyframesOrPreset, options);
        }
        /** show with an animation (default "fade") */
        showAnimated(preset = "fadeIn", options) {
            this.show();
            return this.animate(preset, options);
        }
        /** animates out and then excludes the widget */
        excludeAnimated(preset = "fadeOut", options) {
            if (this._visibility === "excluded") {
                return Promise.resolve();
            }
            return this.animate(preset, options).then(finished => {
                if (finished !== false && !this.disposed) {
                    this.exclude();
                }
                return finished;
            });
        }
        set disabled(value) {
            this._disabled = !!value;
            this.toggleClass("gn-disabled", this._disabled);
            this.setAttribute("aria-disabled", this._disabled ? "true" : null);
        }
        get disabled() {
            return this._disabled;
        }
        set enabled(value) {
            this.disabled = !value;
        }
        get enabled() {
            return !this.disabled;
        }
        set focusable(value) {
            this._element.tabIndex = (value === true || value >= 0) ? 0 : -1;
        }
        get focusable() {
            return this._element.tabIndex;
        }
        focus(options) {
            this._element.focus(options);
        }
        blur() {
            this._element.blur();
        }
        hasFocus() {
            return document.activeElement === this._element || this._element.contains(document.activeElement);
        }
        scrollIntoView(options = { block: "nearest", behavior: "smooth" }) {
            this._element.scrollIntoView(options);
        }
        _createElement(type) {
            return document.createElement(type ? type : "div");
        }
        static _cssName(name) {
            if (name.startsWith("--") || name.includes("-")) {
                return name;
            }
            return name.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
        }
    }

    class Label extends gn.ui.basic.Widget {
        constructor(text, classList) {
            super(null, "label", "gn-label");
            this._text = "";
            this.text = text;
            this.addClasses(classList);
        }
        set text(value) {
            this._text = gn.lang.Var.isNull(value) ? "" : value;
            gn.locale.LocaleManager.instance().bind(this, "text", this._text, v => {
                this._element.innerText = String(v);
            });
        }
        get text() {
            return this._text;
        }
        /** for <label for=...> */
        set buddy(widget) {
            this.setAttribute("for", widget ? widget.element.id : null);
        }
    }

    class Icon extends gn.ui.basic.Widget {
        constructor(size, iconName, iconSet) {
            super(null, "i", "gn-icon");
            this._size = null;
            this._iconName = null;
            if (gn.lang.Var.isString(iconSet)) {
                iconSet = [iconSet];
            }
            if (!gn.lang.Var.isNull(iconSet) && !gn.lang.Var.isArray(iconSet)) {
                throw new Error("Icon set must be an array");
            }
            this._iconSet = iconSet || [];
            this.addClasses(this._iconSet);
            this.iconName = iconName;
            this.size = size;
            this.setAttribute("aria-hidden", "true");
        }
        set iconName(value) {
            if (this._iconName) {
                this.removeClass(this._iconName);
            }
            this._iconName = value || null;
            if (this._iconName) {
                this.addClass(this._iconName);
            }
        }
        get iconName() {
            return this._iconName;
        }
        set iconSet(value) {
            this.removeClasses(this._iconSet);
            this._iconSet = gn.lang.Var.isString(value) ? [value] : (value || []);
            this.addClasses(this._iconSet);
        }
        get iconSet() {
            return this._iconSet;
        }
        set size(value) {
            this._size = gn.lang.Var.isNull(value) ? null : value;
            this.setStyle("font-size", this._size === null ? null : (gn.lang.Var.isNumber(this._size) ? this._size + "px" : this._size));
        }
        get size() {
            return this._size;
        }
    }

    class Image extends gn.ui.basic.Widget {
        constructor(src, classList, lazy = true) {
            super(null, "img", "gn-img");
            this.addClasses(classList);
            if (lazy) {
                this._element.loading = "lazy";
            }
            this._element.decoding = "async";
            this._element.draggable = false;
            this._element.addEventListener("load", () => this.sendEvent("load"));
            this._element.addEventListener("error", () => this.sendEvent("error"));
            this.src = src;
        }
        set src(value) {
            if (gn.lang.Var.isNull(value)) {
                this._element.removeAttribute("src");
            } else {
                this._element.src = value;
            }
        }
        get src() {
            return this._element.src;
        }
        set alt(value) {
            this._element.alt = value;
        }
        get alt() {
            return this._element.alt;
        }
    }

    class Link extends gn.ui.basic.Widget {
        constructor(text, href, classList, newTab = false) {
            super(null, "a", "gn-link");
            this.addClasses(classList);
            this.text = text;
            this.href = href;
            if (newTab) {
                this._element.target = "_blank";
                this._element.rel = "noopener noreferrer";
            }
        }
        set text(value) {
            this._text = gn.lang.Var.isNull(value) ? "" : value;
            gn.locale.LocaleManager.instance().bind(this, "text", this._text, v => {
                this._element.textContent = String(v);
            });
        }
        get text() {
            return this._text;
        }
        set href(value) {
            this.setAttribute("href", value);
        }
        get href() {
            return this._element.href;
        }
    }

    /** flexible empty space in a row/column */
    class Spacer extends gn.ui.basic.Widget {
        constructor(size) {
            super(null, "div", "gn-spacer");
            if (!gn.lang.Var.isNull(size)) {
                this.setStyle("flex", "0 0 " + (gn.lang.Var.isNumber(size) ? size + "px" : size));
            }
        }
    }
}