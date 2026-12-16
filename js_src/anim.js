namespace gn.ui.anim {
    /**
     * Small layer over the Web Animations API.
     *
     *   await widget.animate("fadeIn");
     *   await widget.animate("slideIn", { from: "right", duration: 300 });
     *   await widget.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
     *
     * - returns a promise resolving to true when finished, false when cancelled
     * - a new animation on the same widget and channel cancels the running one (no glitches when
     *   something is opened/closed quickly)
     * - prefers-reduced-motion and gn.ui.anim.Animation.enabled = false skip animations
     */
    class Animation {
        static get enabled() {
            return gn.ui.anim.Animation._enabled;
        }
        static set enabled(value) {
            gn.ui.anim.Animation._enabled = !!value;
        }
        static get reducedMotion() {
            return typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        }
        static registerPreset(name, factory) {
            gn.ui.anim.Animation.presets[name] = factory;
        }
        /**
         * @param {gn.ui.basic.Widget|HTMLElement} widget
         * @param {String|Array|Object} keyframesOrPreset preset name or WAAPI keyframes
         * @param {Object} options WAAPI options plus: channel (default "main"), from (slide direction), distance
         * @returns {Promise<Boolean>}
         */
        static play(widget, keyframesOrPreset, options = {}) {
            const element = widget instanceof HTMLElement ? widget : widget.element;
            const A = gn.ui.anim.Animation;
            let keyframes = keyframesOrPreset;
            let opts = globalThis.Object.assign({}, options);
            if (gn.lang.Var.isString(keyframesOrPreset)) {
                const factory = A.presets[keyframesOrPreset];
                if (!factory) {
                    throw new Error("Unknown animation preset " + keyframesOrPreset);
                }
                const preset = factory(element, opts);
                keyframes = preset.keyframes;
                opts = globalThis.Object.assign({}, preset.options || {}, opts);
            }
            const channel = opts.channel || "main";
            delete opts.channel;
            delete opts.from;
            delete opts.distance;
            A.cancel(widget, channel);
            if (!A.enabled || A.reducedMotion || !element.animate || !element.isConnected) {
                return Promise.resolve(true);
            }
            if (opts.duration === undefined) {
                opts.duration = A.defaultDuration;
            }
            if (opts.easing === undefined) {
                opts.easing = A.defaultEasing;
            }
            const anim = element.animate(keyframes, opts);
            let channels = A._running.get(element);
            if (!channels) {
                channels = new Map();
                A._running.set(element, channels);
            }
            channels.set(channel, anim);
            const cleanup = () => {
                const ch = A._running.get(element);
                if (ch && ch.get(channel) === anim) {
                    ch.delete(channel);
                    if (ch.size === 0) {
                        A._running.delete(element);
                    }
                }
            };
            return anim.finished.then(() => {
                cleanup();
                return true;
            }, () => {
                cleanup();
                return false;
            });
        }
        static cancel(widget, channel = "main") {
            const element = widget instanceof HTMLElement ? widget : widget && widget.element;
            const channels = element && gn.ui.anim.Animation._running.get(element);
            const anim = channels && channels.get(channel);
            if (anim) {
                anim.cancel();
            }
        }
        static cancelAll(widget) {
            const element = widget instanceof HTMLElement ? widget : widget && widget.element;
            const channels = element && gn.ui.anim.Animation._running.get(element);
            if (channels) {
                for (const anim of Array.from(channels.values())) {
                    anim.cancel();
                }
            }
        }
        static isRunning(widget, channel = "main") {
            const element = widget instanceof HTMLElement ? widget : widget.element;
            const channels = gn.ui.anim.Animation._running.get(element);
            return !!(channels && channels.get(channel));
        }
        static _slideOffset(from, distance) {
            const d = distance || "100%";
            switch (from) {
                case "left": return `translateX(-${d})`;
                case "right": return `translateX(${d})`;
                case "up": case "top": return `translateY(-${d})`;
                case "down": case "bottom": return `translateY(${d})`;
            }
            return "none";
        }
    }
    Animation._enabled = true;
    Animation._running = new WeakMap();
    Animation.defaultDuration = 200;
    Animation.defaultEasing = "cubic-bezier(0.2, 0.8, 0.2, 1)";
    Animation.presets = {
        fadeIn: () => ({ 
            keyframes: [{ opacity: 0 }, { opacity: 1 }] 
        }),
        fadeOut: () => ({ 
            keyframes: [{ opacity: 1 }, { opacity: 0 }] 
        }),
        scaleIn: () => ({ 
            keyframes: [{ opacity: 0, transform: "scale(0.95)" }, { opacity: 1, transform: "none" }] 
        }),
        scaleOut: () => ({ 
            keyframes: [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.95)" }] 
        }),
        popIn: () => ({ 
            keyframes: [{ opacity: 0, transform: "translateY(-4px) scale(0.98)" }, { opacity: 1, transform: "none" }], options: { duration: 140 } 
        }),
        popOut: () => ({ 
            keyframes: [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-4px) scale(0.98)" }], options: { duration: 110 } 
        }),
        slideIn: (el, o) => ({ 
            keyframes: [{ transform: gn.ui.anim.Animation._slideOffset(o.from || "right", o.distance) }, { transform: "none" }], options: { duration: 280 } 
        }),
        slideOut: (el, o) => ({ 
            keyframes: [{ transform: "none" }, { transform: gn.ui.anim.Animation._slideOffset(o.from || "left", o.distance) }], options: { duration: 280 } 
        }),
        expand: (el) => ({
             keyframes: [{ height: "0px", opacity: 0, overflow: "hidden" }, { height: el.scrollHeight + "px", opacity: 1, overflow: "hidden" }] 
        }),
        collapse: (el) => ({
             keyframes: [{ height: el.offsetHeight + "px", opacity: 1, overflow: "hidden" }, { height: "0px", opacity: 0, overflow: "hidden" }] 
        }),
        shake: () => ({ 
            keyframes: [{ transform: "none" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "none" }], options: { duration: 350, easing: "ease-in-out" } 
        }),
        pulse: () => ({ 
            keyframes: [{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], options: { duration: 300 } 
        }),
        highlight: () => ({ 
            keyframes: [{ boxShadow: "0 0 0 0 var(--gn-accent, #3b82f6)" }, { boxShadow: "0 0 0 4px transparent" }], options: { duration: 700, easing: "ease-out" } 
        }),
    };
}