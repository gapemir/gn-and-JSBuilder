namespace gn.core {
    /**
     * Base of every gn object.
     *
     * Lifetime:
     *  - every object gets a unique, never reused internalId (DOM ids of widgets are "gn_" + internalId)
     *  - dispose() is the only way to destroy an object. It cannot be overwritten, overwrite _destructor() instead.
     *    _destructor of every class in the prototype chain is called, most derived first, so a subclass does not
     *    need to call super._destructor().
     *  - after dispose: every listener registered on the object is removed, every listener that other objects
     *    registered with this object as context is removed too, owned objects are disposed and "disposed" is true.
     */
    class Object {
        constructor() {
            this._internalId = (gn.core.Object._nextId++).toString();
            this._disposed = false;
            this._disposing = false;
            this._owned = null;
            gn.core.Object._ObjectMap.set(this._internalId, this);
            globalThis.Object.defineProperty(this, "dispose", {
                value: gn.core.Object._dispose,
                writable: false,
                configurable: false,
                enumerable: false,
            });
        }

        _destructor() {
            if (this._owned) {
                const owned = this._owned;
                this._owned = null;
                for (const obj of owned) {
                    if (obj && !obj.disposed && gn.lang.Var.isFunction(obj.dispose)) {
                        obj.dispose();
                    }
                }
            }
            gn.event.Emitter.instance().removeAllEventListeners(this);
            gn.core.Object._ObjectMap.delete(this._internalId);
            this._disposed = true;
        }

        get internalId() {
            return this._internalId;
        }

        get disposed() {
            return this._disposed;
        }

        get disposing() {
            return this._disposing;
        }

        /**
         * Ties the lifetime of obj to this object: when this object is disposed so is obj.
         * @returns obj, so it can be used inline: this._timer = this.own(new gn.event.Timer(100));
         */
        own(obj) {
            if (gn.lang.Var.isNull(obj)) {
                return obj;
            }
            if (!this._owned) {
                this._owned = new Set();
            }
            this._owned.add(obj);
            return obj;
        }

        disown(obj) {
            if (this._owned) {
                this._owned.delete(obj);
            }
            return obj;
        }

        tr(messageId, count) {
            return new gn.locale.LocaleString(messageId, messageId, count);
        }

        static tr(messageId, count) {
            return new gn.locale.LocaleString(messageId, messageId, count);
        }

        /**
         * @param {String} type
         * @param {Function} callback
         * @param {Object} thisObj context of callback, if it is a gn.core.Object the listener is removed when it is disposed
         * @param {{once: Boolean}} options
         * @returns listener id
         */
        addEventListener(type, callback, thisObj, options) {
            return gn.event.Emitter.instance().addEventListener(this, type, callback, thisObj, options);
        }

        once(type, callback, thisObj) {
            return gn.event.Emitter.instance().addEventListener(this, type, callback, thisObj, { once: true });
        }

        removeEventListener(type, callback, thisObj) {
            return gn.event.Emitter.instance().removeEventListener(this, type, callback, thisObj);
        }

        removeEventListenerById(id, type) {
            return gn.event.Emitter.instance().removeEventListenerById(this, id, type);
        }

        /**
         * Resolves with the event the next time it is sent. Rejects if the object is disposed before that.
         */
        waitForEvent(type, timeout = 0) {
            return new Promise((resolve, reject) => {
                let timer = null;
                const id = this.once(type, e => {
                    if (timer) {
                        clearTimeout(timer);
                    }
                    resolve(e);
                });
                if (timeout > 0) {
                    timer = setTimeout(() => {
                        this.removeEventListenerById(id, type);
                        reject(new Error(`Timeout waiting for event "${type}"`));
                    }, timeout);
                }
            });
        }

        sendEvent(type, data, bubbles = false) {
            if (this._disposed) {
                return null;
            }
            return gn.event.Emitter.instance().sendEvent(this, type, data, bubbles);
        }

        forwardEvent(type, object) {
            return gn.event.Emitter.instance().forwardEvent(this, type, object);
        }

        stopForwardEvent(type, object) {
            return gn.event.Emitter.instance().stopForwardEvent(this, type, object);
        }

        hasListeners(type) {
            return gn.event.Emitter.instance().hasListeners(this, type);
        }

        static getInternalId(obj) {
            if (obj == null) {
                return null;
            }
            if (obj._internalId) {
                return obj._internalId;
            }
            // plain (non gn) objects can still be used as event targets/contexts
            const id = (gn.core.Object._nextId++).toString();
            globalThis.Object.defineProperty(obj, "_internalId", { value: id, enumerable: false, configurable: true });
            return id;
        }

        static getObjectById(id) {
            if (!id || !gn.lang.Var.isString(id) || !id.startsWith("gn_")) {
                return null;
            }
            return gn.core.Object._ObjectMap.get(id.substring(3)) || null;
        }

        /**
         * Finds the gn object of a DOM node or its closest ancestor that belongs to a gn widget.
         */
        static getObjectByElement(element) {
            let el = element;
            while (el && el.nodeType !== 1) {
                el = el.parentNode;
            }
            while (el) {
                if (el.id && el.id.startsWith("gn_")) {
                    const obj = gn.core.Object.getObjectById(el.id);
                    if (obj && !obj.disposed) {
                        return obj;
                    }
                }
                el = el.parentElement;
            }
            return null;
        }

        static getObjectCount() {
            return gn.core.Object._ObjectMap.size;
        }

        static _dispose() {
            if (this._disposed || this._disposing) {
                return;
            }
            this._disposing = true;
            try {
                gn.event.Emitter.instance().sendEvent(this, "dispose");
            } catch (e) {
                console.error(e);
            }
            const getProto = globalThis.Object.getPrototypeOf;
            const getOwn = globalThis.Object.getOwnPropertyDescriptor;
            let proto = getProto(this);
            while (proto && proto !== globalThis.Object.prototype) {
                const descriptor = getOwn(proto, "_destructor");
                if (descriptor && typeof descriptor.value === "function") {
                    try {
                        descriptor.value.call(this);
                    } catch (e) {
                        console.error("Error in _destructor of " + (proto.constructor && proto.constructor.name), e);
                    }
                }
                proto = getProto(proto);
            }
            this._disposing = false;
            this._disposed = true;
        }
    }

    Object._nextId = 1;
    Object._ObjectMap = new Map();
}