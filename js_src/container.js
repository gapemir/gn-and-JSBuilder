namespace gn.ui.container {
    class Row extends gn.ui.basic.Widget {
        constructor(classList, gap, wrap) {
            super(new gn.ui.layout.Row(gap, wrap), "div", classList);
        }
    }
    class Column extends gn.ui.basic.Widget {
        constructor(classList, gap, wrap) {
            super(new gn.ui.layout.Column(gap, wrap), "div", classList);
        }
    }
    class Grid extends gn.ui.basic.Widget {
        constructor(classList, gap, columns, rows) {
            super(new gn.ui.layout.Grid(gap, columns, rows), "div", classList);
        }
    }

    /**
     * Shows one child at a time. Switching can be animated:
     *   stack.setAnimationMode("left")  // slide, new page comes from the right when going forward
     *   stack.setAnimationMode("fade")
     *   stack.setAnimationMode(null)    // no animation
     * Events: currentChanged {current, previous}
     */
    class Stack extends gn.ui.basic.Widget {
        constructor(classList) {
            super(null, "div", classList);
            this.addClass("gn-stack");
            this._currentWidget = null;
            this._prevWidget = null;
            this._animDir = null;
            this._animLoop = true;
            this._duration = 280;
        }
        get currentWidget() {
            return this._currentWidget;
        }
        get currentIndex() {
            return this._children.indexOf(this._currentWidget);
        }
        get count() {
            return this._children.length;
        }
        set duration(value) {
            this._duration = value;
        }
        get duration() {
            return this._duration;
        }
        _childAdded(child) {
            child.addClass("gn-stack-child");
            if (!this._currentWidget) {
                this._currentWidget = child;
                child.show();
            } else {
                child.exclude();
            }
        }
        _childRemoved(child) {
            child.removeClass("gn-stack-child");
            gn.ui.anim.Animation.cancel(child, "stack");
            if (child === this._prevWidget) {
                this._prevWidget = null;
            }
            if (child === this._currentWidget) {
                this._currentWidget = null;
                const next = this._children[0] || null;
                if (next) {
                    this._currentWidget = next;
                    next.show();
                    this.sendEvent("currentChanged", { current: next, previous: null });
                }
            }
        }
        /**
         * @param {String} dir left|right|up|down (slide) | fade | null
         * @param {Boolean} loop next() after the last child goes to the first one (otherwise it stays)
         */
        setAnimationMode(dir, loop = true) {
            this._animDir = ["left", "right", "up", "down", "fade"].includes(dir) ? dir : null;
            this._animLoop = loop;
        }
        get animationMode() {
            return this._animDir;
        }
        activate(widget, forward = true) {
            if (gn.lang.Var.isNull(widget) || widget === this._currentWidget || this._children.indexOf(widget) < 0) {
                return false;
            }
            const prev = this._currentWidget;
            this._prevWidget = prev;
            this._currentWidget = widget;
            gn.ui.anim.Animation.cancel(widget, "stack");
            widget.show();
            this.sendEvent("currentChanged", { current: widget, previous: prev });

            if (!prev) {
                return true;
            }
            if (!this._animDir || !this.element.isConnected) {
                prev.exclude();
                return true;
            }
            let inAnim, outAnim;
            if (this._animDir === "fade") {
                inAnim = ["fadeIn", {}];
                outAnim = ["fadeOut", {}];
            } else {
                const opposite = { left: "right", right: "left", up: "down", down: "up" };
                const exitTo = forward ? this._animDir : opposite[this._animDir];
                inAnim = ["slideIn", { from: opposite[exitTo] }];
                outAnim = ["slideOut", { from: exitTo }];
            }
            prev.addClass("gn-stack-leaving");
            widget.animate(inAnim[0], globalThis.Object.assign({ channel: "stack", duration: this._duration }, inAnim[1]));
            prev.animate(outAnim[0], globalThis.Object.assign({ channel: "stack", duration: this._duration }, outAnim[1])).then(() => {
                if (prev.disposed) {
                    return;
                }
                prev.removeClass("gn-stack-leaving");
                if (prev !== this._currentWidget) {
                    prev.exclude();
                }
            });
            return true;
        }
        activateIndex(index, forward) {
            const w = this._children[index];
            if (gn.lang.Var.isNull(forward)) {
                forward = index > this.currentIndex;
            }
            return this.activate(w, forward);
        }
        next() {
            let i = this.currentIndex + 1;
            if (i >= this._children.length) {
                if (!this._animLoop) {
                    return false;
                }
                i = 0;
            }
            return this.activate(this._children[i], true);
        }
        previous() {
            let i = this.currentIndex - 1;
            if (i < 0) {
                if (!this._animLoop) {
                    return false;
                }
                i = this._children.length - 1;
            }
            return this.activate(this._children[i], false);
        }
    }

    /**
     * Panes with draggable handles between them.
     *   let split = new gn.ui.container.Split(new gn.ui.layout.Row());  // side by side
     *   split.add(left); split.add(right);
     *   split.sizes = [0.3, 0.7];
     * Events: splitterMoved (data: sizes)
     */
    class Split extends gn.ui.basic.Widget {
        constructor(layout, handleSize = 1) {
            super(layout || new gn.ui.layout.Row(), "div", "gn-split");
            this._handleSize = handleSize;
            this._panes = [];
            this._minPaneSize = 30;
        }
        get panes() {
            return this._panes.slice();
        }
        get horizontal() {
            return this.layoutManager.direction === gn.ui.layout.direction.Row;
        }
        set minPaneSize(value) {
            this._minPaneSize = value;
        }
        get minPaneSize() {
            return this._minPaneSize;
        }
        _addInternal(child, where, refChild) {
            if (child instanceof gn.ui.container.SplitHandle) {
                super._addInternal(child, where, refChild);
                return;
            }
            if (this._panes.length) {
                const handle = new gn.ui.container.SplitHandle(this.layoutManager.direction, this._handleSize);
                super._addInternal(handle);
            }
            super._addInternal(child);
            child.addClass("gn-split-pane");
            this._panes.push(child);
            this._relinkHandles();
            this.sizes = this._panes.map(() => 1 / this._panes.length);
        }
        remove(child) {
            const idx = this._panes.indexOf(child);
            if (idx >= 0) {
                this._panes.splice(idx, 1);
                child.removeClass("gn-split-pane");
                child.setStyle("flex");
                super.remove(child);
                // remove one handle next to it
                const handles = this._children.filter(c => c instanceof gn.ui.container.SplitHandle);
                const extra = handles.length - Math.max(0, this._panes.length - 1);
                for (let i = 0; i < extra; i++) {
                    handles[Math.min(idx, handles.length - 1 - i)].dispose();
                }
                this._relinkHandles();
                if (this._panes.length) {
                    this.sizes = this._panes.map(() => 1 / this._panes.length);
                }
                return;
            }
            super.remove(child);
        }
        _relinkHandles() {
            // handles are between panes in DOM order
            let pane = 0;
            for (const c of this._children) {
                if (c instanceof gn.ui.container.SplitHandle) {
                    c.before = this._panes[pane - 1];
                    c.after = this._panes[pane];
                } else {
                    pane++;
                }
            }
        }
        /** relative sizes of panes, e.g. [0.25, 0.75] */
        get sizes() {
            const grows = this._panes.map(p => parseFloat(p.getStyle("flex-grow")) || 1);
            const total = grows.reduce((a, b) => a + b, 0) || 1;
            return grows.map(g => g / total);
        }
        set sizes(values) {
            this._panes.forEach((p, i) => {
                const v = Math.max(0.0001, values[i] || 0);
                p.setStyles({ "flex-grow": v, "flex-shrink": 1, "flex-basis": "0px" });
                if (this.horizontal) {
                    p.setStyles({ "min-width": "0px", "height": "100%" });
                } else {
                    p.setStyles({ "min-height": "0px", "width": "100%" });
                }
            });
        }
        _devideSize() {
            this.sizes = this._panes.map(() => 1 / this._panes.length);
        }
    }

    class SplitHandle extends gn.ui.basic.Widget {
        constructor(direction, size) {
            super(null, "div", "gn-split-handle");
            this._grip = new gn.ui.basic.Widget(null, "div", "gn-split-grip");
            this.add(this._grip);
            this._direction = direction;
            this._before = null;
            this._after = null;
            this._start = null;
            this.setStyle("align-self", "stretch");
            this.setStyle("flex", "0 0 " + size + "px");
            if (direction === gn.ui.layout.direction.Row) {
                this.addClass("horizontal");
            } else {
                this.addClass("vertical");
            }
            this.addEventListener("dragstart", this._onDragStart, this);
            this.addEventListener("drag", this._onDrag, this);
            this.addEventListener("dragend", this._onDragStop, this);
        }
        set before(value) {
            this._before = value;
        }
        get before() {
            return this._before;
        }
        set after(value) {
            this._after = value;
        }
        get after() {
            return this._after;
        }
        _onDragStart() {
            if (!this._before || !this._after) {
                return;
            }
            const horizontal = this._direction === gn.ui.layout.direction.Row;
            const b = horizontal ? this._before.width : this._before.height;
            const a = horizontal ? this._after.width : this._after.height;
            const growB = parseFloat(this._before.getStyle("flex-grow")) || 1;
            const growA = parseFloat(this._after.getStyle("flex-grow")) || 1;
            this._start = { b, a, growSum: growA + growB };
            this.addClass("gn-active");
        }
        _onDrag(e) {
            if (!this._start) {
                return;
            }
            const horizontal = this._direction === gn.ui.layout.direction.Row;
            const delta = horizontal ? e.deltaX : e.deltaY;
            const total = this._start.a + this._start.b;
            const min = (this.layoutParent && this.layoutParent.minPaneSize) || 30;
            const nb = Math.max(min, Math.min(total - min, this._start.b + delta));
            const growB = this._start.growSum * nb / total;
            const growA = this._start.growSum - growB;
            this._before.setStyle("flex-grow", growB);
            this._after.setStyle("flex-grow", growA);
            if (this.layoutParent) {
                this.layoutParent.sendEvent("splitterMoved", this.layoutParent.sizes);
            }
        }
        _onDragStop() {
            this._start = null;
            this.removeClass("gn-active");
        }
    }

    /**
     * Scroll container with custom scrollbars. Children are added to an inner body.
     * - wheel, touch (kinetic) and scrollbar dragging
     * - an inner scroll that is at its edge lets the outer one scroll
     * - shift + wheel scrolls horizontally, and so does a plain wheel if there is only horizontal overflow
     * Events: scrolled {x, y}
     */
    class ScrollCustom extends gn.ui.basic.Widget {
        constructor(content, classList) {
            super(null, null, classList);
            this.addClass("gn-scroll");

            this._x = 0;
            this._y = 0;
            this._speed = 1;
            this._smoothAnim = null;

            this._body = content || new gn.ui.basic.Widget();
            this._body.addClass("body");
            super._addInternal(this._body);

            this._hBar = new gn.ui.container.ScrollBar(this, gn.ui.layout.direction.Row);
            this._vBar = new gn.ui.container.ScrollBar(this, gn.ui.layout.direction.Column);
            super._addInternal(this._hBar);
            super._addInternal(this._vBar);

            this.addEventListener("scroll", this._onScroll, this);
            this.addEventListener("resize", this._onResize, this);
            this._body.addEventListener("resize", this._onResize, this);
            // the browser scrolls overflow: hidden elements itself when something inside gets focus
            // (tab key, find in page); move that into our own offset
            this._onNativeScroll = () => {
                const el = this._element;
                if (el.scrollTop || el.scrollLeft) {
                    const dx = el.scrollLeft, dy = el.scrollTop;
                    el.scrollTop = 0;
                    el.scrollLeft = 0;
                    this._apply(this._x + dx, this._y + dy);
                }
            };
            this._element.addEventListener("scroll", this._onNativeScroll, { passive: true });
        }
        _destructor() {
            if (this._smoothAnim) {
                cancelAnimationFrame(this._smoothAnim);
            }
        }
        get body() {
            return this._body;
        }
        /** body takes the width of the scroll, only vertical scrolling */
        set fitWidth(value) {
            this.toggleClass("gn-scroll-fit-width", !!value);
            this._onResize();
        }
        get fitWidth() {
            return this.hasClass("gn-scroll-fit-width");
        }
        set speed(value) {
            this._speed = value;
        }
        get speed() {
            return this._speed;
        }
        get scrollX() {
            return this._x;
        }
        get scrollY() {
            return this._y;
        }
        get children() {
            return this._body.children;
        }
        get childCount() {
            return this._body.childCount;
        }
        indexOf(child) {
            return this._body.indexOf(child);
        }
        _addInternal(child, where, refChild) {
            this._body._addInternal(child, where, refChild);
        }
        addFirst(child) {
            return this._body.addFirst(child);
        }
        addAt(child, index) {
            return this._body.addAt(child, index);
        }
        remove(child) {
            if (child === this._body || child === this._hBar || child === this._vBar) {
                super.remove(child);
                return;
            }
            this._body.remove(child);
        }
        removeAll(dispose = false) {
            this._body.removeAll(dispose);
        }
        get maxScroll() {
            return {
                x: Math.max(0, this._body.element.scrollWidth - this.element.clientWidth),
                y: Math.max(0, this._body.element.scrollHeight - this.element.clientHeight),
            };
        }
        _getClampedOffsets(y, x) {
            const max = this.maxScroll;
            return {
                y: Math.max(0, Math.min(max.y, y)),
                x: Math.max(0, Math.min(max.x, x)),
            };
        }
        _apply(x, y) {
            const c = this._getClampedOffsets(y, x);
            const changed = c.x !== this._x || c.y !== this._y;
            this._x = c.x;
            this._y = c.y;
            this._body.element.style.transform = `translate3d(${-this._x}px, ${-this._y}px, 0)`;
            if (changed) {
                this._hBar.update();
                this._vBar.update();
                this.sendEvent("scrolled", { x: this._x, y: this._y });
            }
            return changed;
        }
        scrollTo(x, y, smooth = false) {
            x = gn.lang.Var.isNull(x) ? this._x : x;
            y = gn.lang.Var.isNull(y) ? this._y : y;
            if (this._smoothAnim) {
                cancelAnimationFrame(this._smoothAnim);
                this._smoothAnim = null;
            }
            if (!smooth || gn.ui.anim.Animation.reducedMotion) {
                return this._apply(x, y);
            }
            const target = this._getClampedOffsets(y, x);
            const sx = this._x, sy = this._y;
            const start = performance.now();
            const dur = 250;
            const step = (now) => {
                const t = Math.min(1, (now - start) / dur);
                const k = 1 - Math.pow(1 - t, 3);
                this._apply(sx + (target.x - sx) * k, sy + (target.y - sy) * k);
                this._smoothAnim = t < 1 && !this.disposed ? requestAnimationFrame(step) : null;
            };
            this._smoothAnim = requestAnimationFrame(step);
            return true;
        }
        scrollBy(x, y, smooth = false) {
            return this.scrollTo(this._x + (x || 0), this._y + (y || 0), smooth);
        }
        /** scrolls so that widget (a child somewhere in the body) is visible */
        scrollIntoView(widget, smooth = true) {
            if (!(widget instanceof gn.ui.basic.Widget)) {
                return super.scrollIntoView(widget);
            }
            const body = this._body.rect;
            const r = widget.rect;
            const top = r.top - body.top;
            const left = r.left - body.left;
            const vw = this.element.clientWidth;
            const vh = this.element.clientHeight;
            let x = this._x, y = this._y;
            if (top < y) {
                y = top;
            } else if (top + r.height > y + vh) {
                y = top + r.height - vh;
            }
            if (left < x) {
                x = left;
            } else if (left + r.width > x + vw) {
                x = left + r.width - vw;
            }
            this.scrollTo(x, y, smooth);
        }
        _onResize() {
            this._apply(this._x, this._y);
            this._hBar.update();
            this._vBar.update();
        }
        _onScroll(e) {
            let dx = (e.deltaX || 0) * this._speed;
            let dy = (e.deltaY || 0) * this._speed;
            const max = this.maxScroll;
            if (!e.touch && (e.shiftKey || (max.y === 0 && max.x > 0)) && dx === 0) {
                dx = dy;
                dy = 0;
            }
            if (this._smoothAnim) {
                cancelAnimationFrame(this._smoothAnim);
                this._smoothAnim = null;
            }
            if (this._apply(this._x + dx, this._y + dy)) {
                e.stopPropagation();
                e.preventDefault();
            }
        }
    }

    class ScrollBar extends gn.ui.basic.Widget {
        constructor(scroll, orientation, classList) {
            super(null, "div", classList);
            this.addClass("gn-scrollbar");
            this._orientation = orientation;
            this._scroll = scroll;
            this._thumb = new gn.ui.basic.Widget(null, "div", "thumb");
            this.addClass(orientation === gn.ui.layout.direction.Row ? "horizontal" : "vertical");
            this._thumb.addEventListener("dragstart", this._onDragStart, this);
            this._thumb.addEventListener("drag", this._onDrag, this);
            this._thumb.addEventListener("dragend", this._onDragStop, this);
            this.addEventListener("pointerdown", this._onTrackDown, this);
            this.add(this._thumb);
            this.exclude();
        }
        get horizontal() {
            return this._orientation === gn.ui.layout.direction.Row;
        }
        update() {
            const s = this._scroll;
            const view = this.horizontal ? s.element.clientWidth : s.element.clientHeight;
            const content = this.horizontal ? s.body.element.scrollWidth : s.body.element.scrollHeight;
            if (!view || content <= view + 1) {
                this.exclude();
                return;
            }
            this.show();
            const track = this.horizontal ? this.element.clientWidth : this.element.clientHeight;
            const thumb = Math.max(24, track * view / content);
            const max = content - view;
            const pos = max > 0 ? (track - thumb) * ((this.horizontal ? s.scrollX : s.scrollY) / max) : 0;
            if (this.horizontal) {
                this._thumb.setStyles({ width: thumb + "px", transform: `translateX(${pos}px)` });
            } else {
                this._thumb.setStyles({ height: thumb + "px", transform: `translateY(${pos}px)` });
            }
            this._ratio = max / Math.max(1, track - thumb);
        }
        _updateLengthOfThumb() {
            this.update();
        }
        _updatePositionOfThumb() {
            this.update();
        }
        _onDragStart() {
            this._startScroll = this.horizontal ? this._scroll.scrollX : this._scroll.scrollY;
            this.addClass("gn-active");
        }
        _onDrag(e) {
            const delta = (this.horizontal ? e.deltaX : e.deltaY) * (this._ratio || 1);
            if (this.horizontal) {
                this._scroll.scrollTo(this._startScroll + delta, null);
            } else {
                this._scroll.scrollTo(null, this._startScroll + delta);
            }
        }
        _onDragStop() {
            this.removeClass("gn-active");
        }
        _onTrackDown(e) {
            if (e.target !== this) {
                return; // on thumb
            }
            const thumb = this._thumb.rect;
            const page = this.horizontal ? this._scroll.element.clientWidth : this._scroll.element.clientHeight;
            const before = this.horizontal ? e.clientX < thumb.left : e.clientY < thumb.top;
            const d = (before ? -1 : 1) * page * 0.9;
            this.horizontal ? this._scroll.scrollBy(d, 0, true) : this._scroll.scrollBy(0, d, true);
        }
    }

    /** Scroll container that uses the native browser scrolling. Events: scrolled {x, y} */
    class ScrollSys extends gn.ui.basic.Widget {
        constructor(content, classList) {
            super(null, null, classList);
            this.addClass("gn-scroll-sys");
            this._body = content || new gn.ui.basic.Widget();
            this._body.addClass("body");
            super._addInternal(this._body);
            this._onNativeScroll = () => this.sendEvent("scrolled", { x: this._element.scrollLeft, y: this._element.scrollTop });
            this._element.addEventListener("scroll", this._onNativeScroll, { passive: true });
        }
        get body() {
            return this._body;
        }
        get children() {
            return this._body.children;
        }
        get scrollX() {
            return this._element.scrollLeft;
        }
        get scrollY() {
            return this._element.scrollTop;
        }
        _addInternal(child, where, refChild) {
            this._body._addInternal(child, where, refChild);
        }
        addFirst(child) {
            return this._body.addFirst(child);
        }
        remove(child) {
            if (child === this._body) {
                super.remove(child);
                return;
            }
            this._body.remove(child);
        }
        removeAll(dispose = false) {
            this._body.removeAll(dispose);
        }
        scrollTo(x, y, smooth = false) {
            this.element.scrollTo({ left: x ?? this.scrollX, top: y ?? this.scrollY, behavior: smooth ? "smooth" : "auto" });
        }
        scrollBy(x, y, smooth = false) {
            this.element.scrollBy({ left: x || 0, top: y || 0, behavior: smooth ? "smooth" : "auto" });
        }
        scrollIntoView(widget) {
            if (widget instanceof gn.ui.basic.Widget) {
                widget.element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
            } else {
                super.scrollIntoView(widget);
            }
        }
    }
    class Scroll extends gn.ui.container.ScrollCustom {
    }
}