namespace gn.event.manager {
    /**
     * Managers translate native DOM events into gn events.
     * Native listeners are registered once on document (capture phase), the target widget is the
     * closest gn widget of the native target, and events bubble through layoutParent.
     */
    class AbstractManager {
        constructor() {
            this._onEventBind = this._onEvent.bind(this);
            this._initObserver();
            gn.event.Emitter.instance().addManager(this);
        }
        get useCapture() {
            return true;
        }
        get passive() {
            return true;
        }
        get supportedEvents() {
            throw new Error("Abstract property supportedEvents must be implemented");
        }
        get internalEvents() {
            throw new Error("Abstract property internalEvents must be implemented");
        }
        _initObserver() {
            for (const type of this.supportedEvents) {
                document.addEventListener(type, this._onEventBind, { capture: this.useCapture, passive: this.passive });
            }
        }
        _exitObserver() {
            for (const type of this.supportedEvents) {
                document.removeEventListener(type, this._onEventBind, { capture: this.useCapture });
            }
        }
        _targetObject(domEvent) {
            return domEvent && domEvent.target ? gn.core.Object.getObjectByElement(domEvent.target) : null;
        }
        _isInteractive(element) {
            return !!(element && element.closest && element.closest('input, textarea, select, button, [contenteditable="true"], a, label'));
        }
        _sendEvent(object, type, domEvent, data = null, bubbles = true, additionalEventData = null) {
            if (!object || object.disposed) {
                return null;
            }
            const event = new gn.event.Event(type, object, data, bubbles);
            event.copyFromNative(domEvent);
            if (data && typeof data === "object") {
                globalThis.Object.assign(event, data);
            }
            if (additionalEventData) {
                globalThis.Object.assign(event, additionalEventData);
            }
            return gn.event.Emitter.instance().dispatchEvent(event);
        }
        _onEvent(domEvent) {
            throw new Error("Abstract method _onEvent must be implemented");
        }
        destroy() {
            this._exitObserver();
        }
    }

    /**
     * click, dblclick, contextmenu, pointerdown, pointerup, hoverover, hoverout
     *
     * - click is sent right away (no delay), dblclick is sent in addition on the second click
     * - hoverover/hoverout behave like mouseenter/mouseleave: they do not bubble and are not repeated
     *   when the pointer moves between children of a widget (no more tooltip flicker)
     */
    class PointerManager extends gn.event.manager.AbstractManager {
        constructor() {
            super();
            this._down = null;
            this._lastClick = null;
            this._hoverChain = [];
        }
        get supportedEvents() {
            return ["pointerdown", "pointerup", "pointercancel", "pointerover", "pointerout", "contextmenu"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["click", "dblclick", "contextmenu", "hoverover", "hoverout", "pointerdown", "pointerup"];
        }
        _onEvent(domEvent) {
            switch (domEvent.type) {
                case "pointerdown":
                    this._handleDown(domEvent);
                    break;
                case "pointerup":
                    this._handleUp(domEvent);
                    break;
                case "pointercancel":
                    this._down = null;
                    break;
                case "pointerover":
                    this._updateHover(this._targetObject(domEvent), domEvent);
                    break;
                case "pointerout":
                    if (!domEvent.relatedTarget) {
                        this._updateHover(null, domEvent);
                    }
                    break;
                case "contextmenu":
                    this._handleContextMenu(domEvent);
                    break;
            }
        }
        _handleDown(domEvent) {
            const target = this._targetObject(domEvent);
            this._down = target ? { target, x: domEvent.clientX, y: domEvent.clientY, button: domEvent.button, pointerId: domEvent.pointerId } : null;
            if (target) {
                this._sendEvent(target, "pointerdown", domEvent);
            }
            gn.event.Emitter.instance().sendEvent("pointerdown", { nativeEvent: domEvent, target });
        }
        _handleUp(domEvent) {
            const target = this._targetObject(domEvent);
            if (target) {
                this._sendEvent(target, "pointerup", domEvent);
            }
            const down = this._down;
            this._down = null;
            if (!down || !target || domEvent.button !== 0 || down.button !== 0) {
                return;
            }
            const moved = Math.hypot(domEvent.clientX - down.x, domEvent.clientY - down.y);
            if (moved > gn.event.manager.PointerManager.CLICK_DISTANCE || gn.event.manager.DragManager.dragging) {
                return;
            }
            const clickTarget = this._commonAncestor(down.target, target);
            if (!clickTarget || clickTarget.disabled) {
                return;
            }
            this._sendEvent(clickTarget, "click", domEvent);

            const now = Date.now();
            const last = this._lastClick;
            if (last && last.target === clickTarget && now - last.time < gn.event.manager.PointerManager.DOUBLE_CLICK_TIME
                && Math.hypot(domEvent.clientX - last.x, domEvent.clientY - last.y) < gn.event.manager.PointerManager.CLICK_DISTANCE) {
                this._lastClick = null;
                this._sendEvent(clickTarget, "dblclick", domEvent);
            } else {
                this._lastClick = { target: clickTarget, time: now, x: domEvent.clientX, y: domEvent.clientY };
            }
        }
        _commonAncestor(a, b) {
            if (a === b) {
                return a;
            }
            const chain = new Set();
            for (let cur = a; cur; cur = cur.layoutParent) {
                chain.add(cur);
            }
            for (let cur = b; cur; cur = cur.layoutParent) {
                if (chain.has(cur)) {
                    return cur;
                }
            }
            return null;
        }
        _handleContextMenu(domEvent) {
            const target = this._targetObject(domEvent);
            if (!target) {
                return;
            }
            const emitter = gn.event.Emitter.instance();
            if (emitter.chainHasListeners(target, ["contextmenu"])) {
                domEvent.preventDefault();
                this._sendEvent(target, "contextmenu", domEvent);
            }
        }
        _chainOf(obj) {
            const chain = [];
            for (let cur = obj; cur; cur = cur.layoutParent) {
                chain.push(cur);
            }
            return chain;
        }
        _updateHover(targetObj, domEvent) {
            const newChain = this._chainOf(targetObj);
            const newSet = new Set(newChain);
            const oldSet = new Set(this._hoverChain);
            // leave from deepest to top, enter from top to deepest (same as native mouseenter/leave)
            for (const obj of this._hoverChain) {
                if (!newSet.has(obj) && !obj.disposed) {
                    this._sendEvent(obj, "hoverout", domEvent, null, false);
                }
            }
            for (let i = newChain.length - 1; i >= 0; i--) {
                const obj = newChain[i];
                if (!oldSet.has(obj)) {
                    this._sendEvent(obj, "hoverover", domEvent, null, false);
                }
            }
            this._hoverChain = newChain;
        }
    }
    PointerManager.DOUBLE_CLICK_TIME = 400;
    PointerManager.CLICK_DISTANCE = 10;

    /**
     * dragstart, drag, dragend
     * Only widgets that listen to one of these events (or have a parent that does) start a drag, so
     * pointer capture and preventDefault do not break text selection or focus anywhere else.
     * Event data: startX, startY, deltaX, deltaY (relative to start), movementX, movementY
     */
    class DragManager extends gn.event.manager.AbstractManager {
        constructor(options = {}) {
            super();
            this._threshold = options.dragStartThreshold || 5;
            this._reset();
        }
        get supportedEvents() {
            return ["pointerdown", "pointermove", "pointerup", "pointercancel"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["dragstart", "drag", "dragend"];
        }
        _onEvent(domEvent) {
            switch (domEvent.type) {
                case "pointerdown":
                    this._onPointerDown(domEvent);
                    break;
                case "pointermove":
                    this._onPointerMove(domEvent);
                    break;
                case "pointerup":
                    this._onPointerUp(domEvent, false);
                    break;
                case "pointercancel":
                    this._onPointerUp(domEvent, true);
                    break;
            }
        }
        _onPointerDown(domEvent) {
            if (domEvent.button !== 0 || this._owner) {
                return;
            }
            const target = this._targetObject(domEvent);
            if (!target) {
                return;
            }
            const owner = gn.event.Emitter.instance().chainHasListeners(target, ["dragstart", "drag", "dragend"]);
            if (!owner || owner.disabled) {
                return;
            }
            if (!this._isInteractive(domEvent.target) || owner.element === domEvent.target) {
                domEvent.preventDefault();
            }
            this._owner = owner;
            this._pointerId = domEvent.pointerId;
            this._start = { x: domEvent.clientX, y: domEvent.clientY };
            this._last = { x: domEvent.clientX, y: domEvent.clientY };
        }
        _data(domEvent) {
            const d = {
                startX: this._start.x,
                startY: this._start.y,
                deltaX: domEvent.clientX - this._start.x,
                deltaY: domEvent.clientY - this._start.y,
                movementX: domEvent.clientX - this._last.x,
                movementY: domEvent.clientY - this._last.y,
            };
            this._last = { x: domEvent.clientX, y: domEvent.clientY };
            return d;
        }
        _onPointerMove(domEvent) {
            if (!this._owner || domEvent.pointerId !== this._pointerId) {
                return;
            }
            if (this._owner.disposed) {
                this._reset();
                return;
            }
            if (!this._started) {
                const dx = domEvent.clientX - this._start.x;
                const dy = domEvent.clientY - this._start.y;
                if (Math.abs(dx) < this._threshold && Math.abs(dy) < this._threshold) {
                    return;
                }
                this._started = true;
                gn.event.manager.DragManager.dragging = true;
                document.documentElement.classList.add("gn-dragging");
                try {
                    this._owner.element.setPointerCapture(this._pointerId);
                } catch (e) {
                    // element may not be in the document anymore
                }
                this._sendEvent(this._owner, "dragstart", domEvent, this._data(domEvent), false);
            }
            domEvent.preventDefault();
            this._sendEvent(this._owner, "drag", domEvent, this._data(domEvent), false);
        }
        _onPointerUp(domEvent, cancelled) {
            if (!this._owner || domEvent.pointerId !== this._pointerId) {
                return;
            }
            if (this._started && !this._owner.disposed) {
                const data = this._data(domEvent);
                data.cancelled = cancelled;
                this._sendEvent(this._owner, "dragend", domEvent, data, false);
            }
            // keep `dragging` true until the click of this pointerup was (not) generated
            setTimeout(() => { gn.event.manager.DragManager.dragging = false; }, 0);
            this._reset();
        }
        _reset() {
            if (this._owner && this._pointerId !== null && this._owner.element) {
                try {
                    this._owner.element.releasePointerCapture(this._pointerId);
                } catch (e) {
                    // ignore
                }
            }
            if (typeof document !== "undefined") {
                document.documentElement.classList.remove("gn-dragging");
            }
            this._owner = null;
            this._pointerId = null;
            this._started = false;
            this._start = null;
            this._last = null;
        }
        destroy() {
            this._reset();
            super.destroy();
        }
    }
    DragManager.dragging = false;

    /**
     * Native drag and drop of files/data from outside the page:
     * dropenter, dropleave, dropover, drop (event.files, event.dataTransfer)
     * Only widgets listening to "drop" (or with a parent that does) accept drops.
     */
    class DropManager extends gn.event.manager.AbstractManager {
        constructor() {
            super();
            this._current = null;
        }
        get supportedEvents() {
            return ["dragenter", "dragover", "dragleave", "drop"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["dropenter", "dropleave", "dropover", "drop"];
        }
        _onEvent(domEvent) {
            const target = this._targetObject(domEvent);
            const owner = target ? gn.event.Emitter.instance().chainHasListeners(target, ["drop"]) : null;
            switch (domEvent.type) {
                case "dragenter":
                case "dragover":
                    if (owner !== this._current) {
                        this._setCurrent(owner, domEvent);
                    }
                    if (owner) {
                        domEvent.preventDefault();
                        if (domEvent.dataTransfer) {
                            domEvent.dataTransfer.dropEffect = "copy";
                        }
                        if (domEvent.type === "dragover") {
                            this._sendEvent(owner, "dropover", domEvent, null, false);
                        }
                    }
                    break;
                case "dragleave":
                    if (!domEvent.relatedTarget) {
                        this._setCurrent(null, domEvent);
                    }
                    break;
                case "drop":
                    this._setCurrent(null, domEvent);
                    if (owner) {
                        domEvent.preventDefault();
                        const files = domEvent.dataTransfer ? Array.from(domEvent.dataTransfer.files || []) : [];
                        this._sendEvent(owner, "drop", domEvent, { files }, false);
                    }
                    break;
            }
        }
        _setCurrent(owner, domEvent) {
            if (this._current && !this._current.disposed) {
                this._current.removeClass && this._current.removeClass("gn-drop-over");
                this._sendEvent(this._current, "dropleave", domEvent, null, false);
            }
            this._current = owner;
            if (owner) {
                owner.addClass && owner.addClass("gn-drop-over");
                this._sendEvent(owner, "dropenter", domEvent, null, false);
            }
        }
    }

    /**
     * Kinetic touch scrolling for custom scroll containers (anything with a "scroll" listener in the chain).
     * Native scrolling is left alone everywhere else.
     */
    class MobileScrollManager extends gn.event.manager.AbstractManager {
        constructor(options = {}) {
            super();
            this._threshold = options.scrollStartThreshold || 5;
            this._minVelocity = options.minVelocity || 0.2;
            this._decay = options.velocityDecay || 0.95;
            this._animationId = null;
            this._reset();
        }
        get supportedEvents() {
            return ["touchstart", "touchmove", "touchend", "touchcancel"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["scroll"];
        }
        _onEvent(domEvent) {
            switch (domEvent.type) {
                case "touchstart":
                    this._onTouchStart(domEvent);
                    break;
                case "touchmove":
                    this._onTouchMove(domEvent);
                    break;
                case "touchend":
                case "touchcancel":
                    this._onTouchEnd(domEvent);
                    break;
            }
        }
        _pos(domEvent) {
            const t = (domEvent.touches && domEvent.touches[0]) || (domEvent.changedTouches && domEvent.changedTouches[0]);
            return t ? { x: t.clientX, y: t.clientY } : null;
        }
        _onTouchStart(domEvent) {
            this._cancelAnimation();
            if (domEvent.touches.length !== 1) {
                this._reset();
                return;
            }
            const target = this._targetObject(domEvent);
            if (!target || !gn.event.Emitter.instance().chainHasListeners(target, ["scroll"])) {
                return;
            }
            if (gn.event.Emitter.instance().chainHasListeners(target, ["dragstart", "drag", "dragend"])) {
                return; // dragging wins over scrolling
            }
            this._target = target;
            this._start = this._pos(domEvent);
            this._last = this._start;
            this._lastTime = domEvent.timeStamp;
            this._history = [];
        }
        _onTouchMove(domEvent) {
            if (!this._target) {
                return;
            }
            const pos = this._pos(domEvent);
            if (!pos) {
                return;
            }
            if (!this._started) {
                if (Math.abs(pos.x - this._start.x) < this._threshold && Math.abs(pos.y - this._start.y) < this._threshold) {
                    return;
                }
                this._started = true;
            }
            domEvent.preventDefault();
            const dt = Math.max(1, domEvent.timeStamp - this._lastTime);
            this._history.push({ vx: (pos.x - this._last.x) / dt, vy: (pos.y - this._last.y) / dt, t: domEvent.timeStamp });
            this._history = this._history.filter(h => h.t >= domEvent.timeStamp - 100);
            this._sendEvent(this._target, "scroll", domEvent, null, true, { deltaX: this._last.x - pos.x, deltaY: this._last.y - pos.y, touch: true });
            this._last = pos;
            this._lastTime = domEvent.timeStamp;
        }
        _onTouchEnd(domEvent) {
            if (!this._target) {
                return;
            }
            if (this._started && domEvent.type === "touchend" && this._history.length) {
                let vx = 0, vy = 0;
                for (const h of this._history) {
                    vx += h.vx;
                    vy += h.vy;
                }
                vx /= this._history.length;
                vy /= this._history.length;
                if (Math.hypot(vx, vy) >= this._minVelocity) {
                    this._startAnimation(this._target, vx, vy);
                }
            }
            this._reset();
        }
        _startAnimation(target, vx, vy) {
            let last = performance.now();
            const step = (now) => {
                const dt = Math.min(32, now - last);
                last = now;
                const decay = Math.pow(this._decay, dt / 16);
                vx *= decay;
                vy *= decay;
                if ((Math.abs(vx) < 0.01 && Math.abs(vy) < 0.01) || target.disposed) {
                    this._animationId = null;
                    return;
                }
                this._sendEvent(target, "scroll", null, null, true, { deltaX: -vx * dt, deltaY: -vy * dt, touch: true, kinetic: true });
                this._animationId = requestAnimationFrame(step);
            };
            this._animationId = requestAnimationFrame(step);
        }
        _cancelAnimation() {
            if (this._animationId) {
                cancelAnimationFrame(this._animationId);
                this._animationId = null;
            }
        }
        _reset() {
            this._target = null;
            this._started = false;
            this._start = null;
            this._last = null;
            this._history = [];
        }
        destroy() {
            this._cancelAnimation();
            super.destroy();
        }
    }

    /** focus, blur (do not bubble), focusin, focusout (bubble) */
    class FocusManager extends gn.event.manager.AbstractManager {
        constructor() {
            super();
            this._currentFocused = null;
        }
        get supportedEvents() {
            return ["focusin", "focusout"];
        }
        get internalEvents() {
            return ["focus", "blur", "focusin", "focusout"];
        }
        _onEvent(domEvent) {
            const targetObj = this._targetObject(domEvent);
            const relatedObj = domEvent.relatedTarget ? gn.core.Object.getObjectByElement(domEvent.relatedTarget) : null;
            if (!targetObj) {
                if (domEvent.type === "focusin") {
                    this._currentFocused = null;
                }
                return;
            }
            if (domEvent.type === "focusin") {
                this._currentFocused = targetObj;
                this._sendEvent(targetObj, "focusin", domEvent, { relatedObject: relatedObj }, true);
                this._sendEvent(targetObj, "focus", domEvent, { relatedObject: relatedObj }, false);
            } else {
                this._sendEvent(targetObj, "blur", domEvent, { relatedObject: relatedObj }, false);
                this._sendEvent(targetObj, "focusout", domEvent, { relatedObject: relatedObj }, true);
                if (this._currentFocused === targetObj) {
                    this._currentFocused = null;
                }
            }
        }
        getCurrentFocused() {
            return this._currentFocused && !this._currentFocused.disposed ? this._currentFocused : null;
        }
    }

    /**
     * keydown, keyup: sent to the focused widget (bubbling). If no widget handled it (stopPropagation or
     * preventDefault) the event is also sent globally: gn.event.Emitter.instance().addEventListener("keydown", cb, ctx)
     * Global shortcuts: gn.event.manager.KeyManager.addShortcut("ctrl+k", cb, ctx)
     */
    class KeyManager extends gn.event.manager.AbstractManager {
        get supportedEvents() {
            return ["keydown", "keyup"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["keydown", "keyup"];
        }
        _onEvent(domEvent) {
            const target = this._targetObject(domEvent);
            let ev = null;
            if (target) {
                ev = this._sendEvent(target, domEvent.type, domEvent);
                if (ev && (ev.propagationStopped || ev.defaultPrevented)) {
                    return;
                }
            }
            const global = new gn.event.Event(domEvent.type, gn.event.Emitter.instance(), null, false);
            global.copyFromNative(domEvent);
            global.targetObject = target;
            gn.event.Emitter.instance().dispatchEvent(global);
            if (global.propagationStopped || global.defaultPrevented || domEvent.type !== "keydown") {
                return;
            }
            const combo = gn.event.manager.KeyManager.comboOf(domEvent);
            const list = gn.event.manager.KeyManager._shortcuts.get(combo);
            if (!list || !list.length) {
                return;
            }
            const inEditable = this._isInteractive(domEvent.target) && domEvent.target.matches("input, textarea, [contenteditable=true]");
            for (const s of list.slice().reverse()) {
                if (s.context && s.context.disposed) {
                    continue;
                }
                if (inEditable && !s.inInputs) {
                    continue;
                }
                domEvent.preventDefault();
                s.callback.call(s.context, global);
                break;
            }
        }
        static comboOf(domEvent) {
            const parts = [];
            if (domEvent.ctrlKey) parts.push("ctrl");
            if (domEvent.altKey) parts.push("alt");
            if (domEvent.shiftKey) parts.push("shift");
            if (domEvent.metaKey) parts.push("meta");
            let key = (domEvent.key || "").toLowerCase();
            if (key === " ") key = "space";
            if (!["control", "alt", "shift", "meta"].includes(key)) {
                parts.push(key);
            }
            return parts.join("+");
        }
        static normalize(combo) {
            const order = ["ctrl", "alt", "shift", "meta"];
            const parts = combo.toLowerCase().split("+").map(p => p.trim()).map(p => p === "cmd" ? "meta" : p === "control" ? "ctrl" : p === "esc" ? "escape" : p);
            const mods = order.filter(m => parts.includes(m));
            const keys = parts.filter(p => !order.includes(p));
            return mods.concat(keys).join("+");
        }
        /**
         * @param {String} combo e.g. "ctrl+s", "escape", "shift+?"
         * @param {Function} callback
         * @param {Object} context listener is ignored once context is disposed
         * @param {Boolean} inInputs also trigger while typing in inputs
         * @returns {Function} call to remove the shortcut
         */
        static addShortcut(combo, callback, context = null, inInputs = false) {
            const key = gn.event.manager.KeyManager.normalize(combo);
            const map = gn.event.manager.KeyManager._shortcuts;
            if (!map.has(key)) {
                map.set(key, []);
            }
            const entry = { callback, context, inInputs };
            map.get(key).push(entry);
            return () => {
                const list = map.get(key);
                const idx = list ? list.indexOf(entry) : -1;
                if (idx >= 0) {
                    list.splice(idx, 1);
                }
            };
        }
    }
    KeyManager._shortcuts = new Map();

    /** "scroll" event from mouse wheel. deltaX/deltaY are in pixels. Listeners may preventDefault() */
    class WheelManager extends gn.event.manager.AbstractManager {
        get supportedEvents() {
            return ["wheel"];
        }
        get passive() {
            return false;
        }
        get internalEvents() {
            return ["scroll"];
        }
        _onEvent(domEvent) {
            const targetObj = this._targetObject(domEvent);
            if (!targetObj) {
                return;
            }
            let factor = 1;
            if (domEvent.deltaMode === 1) {
                factor = 16;
            } else if (domEvent.deltaMode === 2) {
                factor = window.innerHeight;
            }
            this._sendEvent(targetObj, "scroll", domEvent, null, true, {
                deltaX: domEvent.deltaX * factor,
                deltaY: domEvent.deltaY * factor,
            });
        }
    }

    /** input, change (bubble) */
    class InputManager extends gn.event.manager.AbstractManager {
        get supportedEvents() {
            return ["input", "change"];
        }
        get internalEvents() {
            return ["input", "change"];
        }
        _onEvent(domEvent) {
            const targetObj = this._targetObject(domEvent);
            if (!targetObj) {
                return;
            }
            let value = null;
            try {
                value = targetObj.value;
            } catch (e) {
                // widget without value
            }
            this._sendEvent(targetObj, domEvent.type, domEvent, value, true);
        }
    }

    /**
     * "resize" event for widgets. A ResizeObserver is attached only while a widget has resize listeners.
     * event data: { width, height }
     */
    class ResizeManager {
        constructor() {
            this._observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(entries => this._onResize(entries)) : null;
            this._observed = new Map(); // element -> widget
        }
        static instance() {
            if (!gn.event.manager.ResizeManager._instance) {
                gn.event.manager.ResizeManager._instance = new gn.event.manager.ResizeManager();
            }
            return gn.event.manager.ResizeManager._instance;
        }
        observe(widget) {
            if (!this._observer || !widget.element || this._observed.has(widget.element)) {
                return;
            }
            this._observed.set(widget.element, widget);
            this._observer.observe(widget.element);
        }
        unobserve(widget) {
            if (!this._observer || !widget.element || !this._observed.has(widget.element)) {
                return;
            }
            this._observed.delete(widget.element);
            this._observer.unobserve(widget.element);
        }
        _onResize(entries) {
            for (const entry of entries) {
                const widget = this._observed.get(entry.target);
                if (!widget || widget.disposed) {
                    continue;
                }
                const box = entry.contentRect;
                widget.sendEvent("resize", { width: box.width, height: box.height });
            }
        }
        static static() {
            const emitter = gn.event.Emitter.instance();
            emitter.registerTypeHook("resize",
                obj => { if (obj instanceof gn.ui.basic.Widget) gn.event.manager.ResizeManager.instance().observe(obj); },
                obj => { if (obj instanceof gn.ui.basic.Widget) gn.event.manager.ResizeManager.instance().unobserve(obj); });
        }
    }
    ResizeManager._instance = null;
}