namespace gn.event {
    class Event {
        constructor(type, sender, data = null, bubbles = false) {
            this._type = type;
            this._sender = sender;
            this._originalSender = sender;
            this._data = data;
            this._timestamp = Date.now();
            this._bubbles = bubbles;
            this._propagationStopped = false;
            this._immediateStopped = false;
            this._defaultPrevented = false;
            this._nativeEvent = null;
        }
        get type() {
            return this._type;
        }
        get data() {
            return this._data;
        }
        /** object whose listeners are currently called (changes while bubbling) */
        get sender() {
            return this._sender;
        }
        set sender(sender) {
            this._sender = sender;
        }
        get currentTarget() {
            return this._sender;
        }
        /** object that sent the event */
        get originalSender() {
            return this._originalSender;
        }
        get target() {
            return this._originalSender;
        }
        get bubbles() {
            return this._bubbles;
        }
        get timestamp() {
            return this._timestamp;
        }
        get nativeEvent() {
            return this._nativeEvent;
        }
        get propagationStopped() {
            return this._propagationStopped;
        }
        get defaultPrevented() {
            return this._defaultPrevented;
        }
        /** stops bubbling to parents, other listeners of the current object are still called */
        stopPropagation() {
            this._propagationStopped = true;
            if (this._nativeEvent) {
                this._nativeEvent.stopPropagation();
            }
        }
        /** stops bubbling and also skips remaining listeners of the current object */
        stopImmediatePropagation() {
            this._propagationStopped = true;
            this._immediateStopped = true;
        }
        preventDefault() {
            this._defaultPrevented = true;
            if (this._nativeEvent && this._nativeEvent.cancelable) {
                this._nativeEvent.preventDefault();
            }
        }
        copyFromNative(domEvent) {
            if (!domEvent) {
                return;
            }
            this._nativeEvent = domEvent;
            const standardProps = ["altKey", "ctrlKey", "shiftKey", "metaKey"];
            for (const prop of standardProps) {
                if (prop in domEvent) {
                    this[prop] = domEvent[prop];
                }
            }
            this.nativeTarget = domEvent.target;
            for (const [eventType, props] of globalThis.Object.entries(gn.event.Event.COPY_FROM_NATIVE)) {
                if (window[eventType] && domEvent instanceof window[eventType]) {
                    for (const prop of props) {
                        if (prop in domEvent) {
                            this[prop] = domEvent[prop];
                        }
                    }
                }
            }
        }
        set(obj) {
            if (obj && typeof obj === "object") {
                globalThis.Object.assign(this, obj);
            }
        }
        clone() {
            const clone = new gn.event.Event(this._type, this._sender, this._data, this._bubbles);
            clone._timestamp = this._timestamp;
            return clone;
        }
    }

    Event.COPY_FROM_NATIVE = {
        "MouseEvent": ["clientX", "clientY", "screenX", "screenY", "pageX", "pageY", "offsetX", "offsetY", "movementX", "movementY", "button", "buttons"],
        "PointerEvent": ["pointerId", "pointerType", "pressure", "isPrimary"],
        "WheelEvent": ["deltaX", "deltaY", "deltaZ", "deltaMode"],
        "KeyboardEvent": ["key", "code", "keyCode", "which", "repeat", "isComposing"],
        "TouchEvent": ["touches", "targetTouches", "changedTouches"],
        "FocusEvent": ["relatedTarget"],
        "DragEvent": ["dataTransfer"],
        "InputEvent": ["inputType"],
    };

    /**
     * Central event dispatcher. Every gn.core.Object uses it through addEventListener/sendEvent.
     *
     * Listeners are stored by target object id. They are also indexed by context so that when
     * the context object is disposed, its listeners on other objects are removed too
     * (no more callbacks into disposed widgets).
     */
    class Emitter {
        constructor() {
            this._listeners = new Map(); // targetId -> Map<type, Entry[]>
            this._byContext = new Map(); // contextId -> Set<Entry>
            this._byId = new Map();      // listenerId -> Entry
            this._forwards = new Map();  // "srcId|type|tgtId" -> listenerId
            this._nextId = 1;
            this._managersSupportedTypes = new Set();
            this._managers = [];
            this._typeHooks = new Map(); // type -> { added(obj), removed(obj) }
            this._internalId = "emitter";
        }
        static instance() {
            if (!gn.event.Emitter._instance) {
                gn.event.Emitter._instance = new gn.event.Emitter();
                gn.event.Emitter._instance.registerHandlers();
            }
            return gn.event.Emitter._instance;
        }
        registerHandlers() {
            if (typeof document === "undefined") {
                return; // headless (e.g. node tests)
            }
            const m = gn.event.manager;
            this._managers.push(
                new m.PointerManager(),
                new m.InputManager(),
                new m.FocusManager(),
                new m.KeyManager(),
                new m.DragManager(),
                new m.DropManager(),
                new m.WheelManager(),
                new m.MobileScrollManager(),
            );
        }
        getManager(cls) {
            return this._managers.find(m => m instanceof cls) || null;
        }
        addManager(manager) {
            for (const type of manager.internalEvents) {
                this._managersSupportedTypes.add(type);
            }
        }
        /**
         * Hooks are called when the first listener of a type is added to an object or the last one is removed.
         * Used e.g. by the resize event which needs a ResizeObserver only while somebody listens.
         */
        registerTypeHook(type, added, removed) {
            this._typeHooks.set(type, { added, removed });
        }

        addEventListener(object, type, listener, context, options) {
            if (gn.lang.Var.isString(object)) {
                return this.addEventListener(this, object, type, listener, context);
            }
            if (typeof listener !== "function") {
                throw new TypeError(`Listener for event "${type}" must be a function`);
            }
            if (object.disposed) {
                console.warn(`Adding listener "${type}" to a disposed object ignored`);
                return null;
            }

            const targetId = gn.core.Object.getInternalId(object);
            let objectEvents = this._listeners.get(targetId);
            if (!objectEvents) {
                objectEvents = new Map();
                this._listeners.set(targetId, objectEvents);
            }
            let entries = objectEvents.get(type);
            if (!entries) {
                entries = [];
                objectEvents.set(type, entries);
            }
            for (const existing of entries) {
                if (existing.listener === listener && existing.context === context) {
                    return existing.id;
                }
            }
            const entry = {
                id: (this._nextId++).toString(),
                targetId,
                target: object,
                type,
                listener,
                context,
                contextId: null,
                once: !!(options && options.once),
                removed: false,
            };
            entries.push(entry);
            this._byId.set(entry.id, entry);

            if (context && typeof context === "object" && context !== object && context._internalId) {
                entry.contextId = context._internalId;
                let set = this._byContext.get(entry.contextId);
                if (!set) {
                    set = new Set();
                    this._byContext.set(entry.contextId, set);
                }
                set.add(entry);
            }

            if (this._managersSupportedTypes.has(type) && type.startsWith("focus") && object.focusable === -1) {
                object.focusable = -1;
            }
            if (entries.length === 1 && this._typeHooks.has(type)) {
                this._typeHooks.get(type).added(object);
            }
            return entry.id;
        }

        _removeEntry(entry) {
            if (entry.removed) {
                return;
            }
            entry.removed = true;
            this._byId.delete(entry.id);
            if (entry.contextId) {
                const set = this._byContext.get(entry.contextId);
                if (set) {
                    set.delete(entry);
                    if (set.size === 0) {
                        this._byContext.delete(entry.contextId);
                    }
                }
            }
            const objectEvents = this._listeners.get(entry.targetId);
            if (!objectEvents) {
                return;
            }
            const entries = objectEvents.get(entry.type);
            if (!entries) {
                return;
            }
            const idx = entries.indexOf(entry);
            if (idx >= 0) {
                entries.splice(idx, 1);
            }
            if (entries.length === 0) {
                objectEvents.delete(entry.type);
                if (objectEvents.size === 0) {
                    this._listeners.delete(entry.targetId);
                }
                if (this._typeHooks.has(entry.type)) {
                    this._typeHooks.get(entry.type).removed(entry.target);
                }
            }
        }

        removeEventListener(object, type, listener, context) {
            if (gn.lang.Var.isString(object)) {
                return this.removeEventListener(this, object, type, listener);
            }
            const objectEvents = this._listeners.get(gn.core.Object.getInternalId(object));
            const entries = objectEvents && objectEvents.get(type);
            if (!entries) {
                return false;
            }
            for (const entry of entries) {
                if (entry.listener === listener && entry.context === context) {
                    this._removeEntry(entry);
                    return true;
                }
            }
            return false;
        }

        removeEventListenerById(object, id, type) {
            if (gn.lang.Var.isString(object)) {
                return this.removeEventListenerById(this, object, id);
            }
            const entry = this._byId.get(id);
            if (!entry || entry.targetId !== gn.core.Object.getInternalId(object) || (type && entry.type !== type)) {
                return false;
            }
            this._removeEntry(entry);
            return true;
        }

        sendEvent(object, type, data, bubbles = false) {
            if (gn.lang.Var.isString(object)) {
                return this.sendEvent(this, object, type, data);
            }
            const event = new gn.event.Event(type, object, data, bubbles);
            this.dispatchEvent(event);
            return event;
        }

        dispatchEvent(event) {
            if (!event || !event.sender) {
                return event;
            }
            if (!event.bubbles) {
                this._dispatchToTarget(event.sender, event);
                return event;
            }
            // path is computed up front (local array, dispatch can be re-entered from a listener)
            const path = [];
            let current = event.sender;
            while (current) {
                path.push(current);
                current = current.layoutParent || null;
            }
            for (const target of path) {
                if (target.disposed) {
                    continue;
                }
                event.sender = target;
                this._dispatchToTarget(target, event);
                if (event.propagationStopped) {
                    break;
                }
            }
            return event;
        }

        _dispatchToTarget(target, event) {
            const objectEvents = this._listeners.get(target._internalId);
            if (!objectEvents) {
                return;
            }
            const entries = objectEvents.get(event.type);
            if (!entries || entries.length === 0) {
                return;
            }
            for (const entry of entries.slice()) {
                if (entry.removed) {
                    continue;
                }
                if (entry.context && entry.context.disposed) {
                    this._removeEntry(entry);
                    continue;
                }
                if (entry.once) {
                    this._removeEntry(entry);
                }
                try {
                    entry.listener.call(entry.context || target, event);
                } catch (error) {
                    console.error(`Error in event listener for "${event.type}":`, error);
                }
                if (event._immediateStopped) {
                    break;
                }
            }
        }

        hasListeners(object, type) {
            if (gn.lang.Var.isString(object)) {
                return this.hasListeners(this, object);
            }
            const objectEvents = this._listeners.get(gn.core.Object.getInternalId(object));
            if (!objectEvents) {
                return false;
            }
            const entries = objectEvents.get(type);
            return !!entries && entries.length > 0;
        }

        /** true if object or any of its layout parents listens to one of the types */
        chainHasListeners(object, types) {
            let current = object;
            while (current) {
                for (const type of types) {
                    if (this.hasListeners(current, type)) {
                        return current;
                    }
                }
                current = current.layoutParent || null;
            }
            return null;
        }

        getListenerCount(object, type) {
            const objectEvents = this._listeners.get(gn.core.Object.getInternalId(object));
            const entries = objectEvents && objectEvents.get(type);
            return entries ? entries.length : 0;
        }

        removeAllEventListeners(object) {
            if (gn.lang.Var.isString(object)) {
                return this.removeAllEventListeners(this, object);
            }
            const id = gn.core.Object.getInternalId(object);
            let removed = false;
            const objectEvents = this._listeners.get(id);
            if (objectEvents) {
                for (const entries of Array.from(objectEvents.values())) {
                    for (const entry of entries.slice()) {
                        this._removeEntry(entry);
                    }
                }
                this._listeners.delete(id);
                removed = true;
            }
            const asContext = this._byContext.get(id);
            if (asContext) {
                for (const entry of Array.from(asContext)) {
                    this._removeEntry(entry);
                }
                this._byContext.delete(id);
                removed = true;
            }
            for (const key of Array.from(this._forwards.keys())) {
                const [src, , tgt] = key.split("|");
                if (src === id || tgt === id) {
                    this._forwards.delete(key);
                }
            }
            return removed;
        }

        /** every `type` event of source is resent by target (with the same data and bubbling) */
        forwardEvent(source, type, target) {
            if (gn.lang.Var.isString(source)) {
                return this.forwardEvent(this, source, type);
            }
            const key = `${gn.core.Object.getInternalId(source)}|${type}|${gn.core.Object.getInternalId(target)}`;
            if (this._forwards.has(key)) {
                return true;
            }
            const id = this.addEventListener(source, type, function (event) {
                target.sendEvent(event.type, event.data, event.bubbles);
            }, target);
            this._forwards.set(key, id);
            return true;
        }

        stopForwardEvent(source, type, target) {
            if (gn.lang.Var.isString(source)) {
                return this.stopForwardEvent(this, source, type);
            }
            const key = `${gn.core.Object.getInternalId(source)}|${type}|${gn.core.Object.getInternalId(target)}`;
            const id = this._forwards.get(key);
            if (!id) {
                return false;
            }
            this._forwards.delete(key);
            return this.removeEventListenerById(source, id, type);
        }

        dumpListeners() {
            const dump = {};
            for (const [objId, events] of this._listeners) {
                dump[objId] = {};
                for (const [type, entries] of events) {
                    dump[objId][type] = entries.length;
                }
            }
            return dump;
        }

        get listenerCount() {
            return this._byId.size;
        }

        static static() {
            gn.event.Emitter.instance(); // inits event system
        }
    }
    Emitter._instance = null;

    class Timer extends gn.core.Object {
        constructor(interval) {
            super();
            this._enabled = false;
            this._interval = interval || 1000;
            this._singleShot = false;
            this._intervalId = null;
            this._boundTimeout = this._timeout.bind(this);
        }
        _destructor() {
            this._stop();
        }
        get enabled() {
            return this._enabled;
        }
        set enabled(value) {
            if (this._enabled === !!value) {
                return;
            }
            if (value) {
                this._start();
            } else {
                this._stop();
            }
        }
        get interval() {
            return this._interval;
        }
        set interval(value) {
            if (this._interval !== value) {
                this._interval = Math.max(0, value);
                if (this._enabled) {
                    this.restart();
                }
            }
        }
        get singleShot() {
            return this._singleShot;
        }
        set singleShot(value) {
            this._singleShot = !!value;
        }
        _start() {
            this._stop();
            if (this._singleShot) {
                this._intervalId = window.setTimeout(this._boundTimeout, this._interval);
            } else {
                this._intervalId = window.setInterval(this._boundTimeout, this._interval);
            }
            this._enabled = true;
        }
        _stop() {
            if (this._intervalId !== null) {
                window.clearTimeout(this._intervalId);
                window.clearInterval(this._intervalId);
                this._intervalId = null;
            }
            this._enabled = false;
        }
        start(interval = null) {
            if (interval !== null) {
                this._interval = Math.max(0, interval);
            }
            this.restart();
        }
        restart() {
            this._start();
        }
        stop() {
            this._stop();
        }
        _timeout() {
            if (!this._enabled || this._disposed) {
                return;
            }
            if (this._singleShot) {
                this._intervalId = null;
                this._enabled = false;
            }
            this.sendEvent("timeout");
        }
        /**
         * Calls func with obj as this after timeout ms, unless obj is disposed by then.
         * @returns handle that can be passed to gn.event.Timer.cancel
         */
        static singleShot(obj, func, timeout = 0) {
            if (typeof func !== "function") {
                throw new TypeError("Must be a function");
            }
            return setTimeout(() => {
                if (!obj || !obj.disposed) {
                    func.call(obj);
                }
            }, timeout);
        }
        static cancel(handle) {
            clearTimeout(handle);
        }
        /** Calls func on the next animation frame unless obj is disposed */
        static nextFrame(obj, func) {
            return requestAnimationFrame(() => {
                if (!obj || !obj.disposed) {
                    func.call(obj);
                }
            });
        }
    }
}