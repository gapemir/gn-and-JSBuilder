namespace gn.util{
    class Geometry{
        static _boundingClientRect(element) {
            let el = element
            if (el instanceof gn.ui.basic.Widget) {
                el = element.element;
            }
            if (el instanceof HTMLElement) {
                let rect = el.getBoundingClientRect();
                return new gn.geometry.Rect(rect.x, rect.y, rect.width, rect.height);
            } else {
                throw new Error("Invalid element type for boundingClientRect");
            }
        }
        static _outerBoundingClientRect(element){
            let el = element
            if (el instanceof gn.ui.basic.Widget) {
                el = element.element;
            }
            let rect = gn.util.Geometry._boundingClientRect(el);
            let cs = window.getComputedStyle(el);
            let l = parseInt(cs.getPropertyValue("margin-left")) || 0;
            let r = parseInt(cs.getPropertyValue("margin-right")) || 0;
            let t = parseInt(cs.getPropertyValue("margin-top")) || 0;
            let b = parseInt(cs.getPropertyValue("margin-bottom")) || 0;
            return new gn.geometry.Rect(rect.x - l, rect.y - t, rect.width + l + r, rect.height + t + b);
        }
        static rect(el){
            return gn.util.Geometry._boundingClientRect(el);
        }
        static size(el){
            let rect = gn.util.Geometry._boundingClientRect(el);
            return new gn.geometry.Size( rect.width, rect.height );
        }
        static width(el) {
            return gn.util.Geometry._boundingClientRect(el).width;
        }
        static height(el) {
            return gn.util.Geometry._boundingClientRect(el).height;
        }
        static outerRect(el) {
            return gn.util.Geometry._outerBoundingClientRect(el);
        }
        static outerWidth(el) {
            return gn.util.Geometry._outerBoundingClientRect(el).width;
        }
        static outerHeight(el) {
            return gn.util.Geometry._outerBoundingClientRect(el).height;
        }
    }
    class UUID {
        static new() {
            if(crypto && crypto.randomUUID) {
                return crypto.randomUUID();
            } else {
                return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
                .replace(/[xy]/g, function (c) {
                    const r = Math.random() * 16 | 0, 
                        v = c == 'x' ? r : (r & 0x3 | 0x8);
                    return v.toString(16);
                });
            }
        }
    }
    class Function {
        /**
         * Returns a function that calls fn only after it was not called for `wait` ms.
         * The returned function has cancel() and flush().
         */
        static debounce(fn, wait = 200, context = null) {
            let timer = null;
            let lastArgs = null;
            const debounced = function (...args) {
                lastArgs = args;
                const ctx = context || this;
                if (timer) {
                    clearTimeout(timer);
                }
                timer = setTimeout(() => {
                    timer = null;
                    if (ctx && ctx.disposed) {
                        return;
                    }
                    fn.apply(ctx, lastArgs);
                }, wait);
            };
            debounced.cancel = () => {
                if (timer) {
                    clearTimeout(timer);
                }
                timer = null;
            };
            debounced.flush = () => {
                if (timer) {
                    clearTimeout(timer);
                    timer = null;
                    fn.apply(context, lastArgs || []);
                }
            };
            return debounced;
        }
        /** Calls fn at most once every `wait` ms (first and last call are executed) */
        static throttle(fn, wait = 100, context = null) {
            let last = 0;
            let timer = null;
            let lastArgs = null;
            return function (...args) {
                const ctx = context || this;
                const now = Date.now();
                lastArgs = args;
                const remaining = wait - (now - last);
                if (remaining <= 0) {
                    last = now;
                    fn.apply(ctx, args);
                } else if (!timer) {
                    timer = setTimeout(() => {
                        timer = null;
                        last = Date.now();
                        if (!(ctx && ctx.disposed)) {
                            fn.apply(ctx, lastArgs);
                        }
                    }, remaining);
                }
            };
        }
    }
}