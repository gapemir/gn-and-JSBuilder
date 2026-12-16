namespace gn.locale {
    /**
     * Translatable string. this.tr("MESSAGE_ID") creates one.
     * It always renders in the current locale (toString), so it can be kept and re-rendered when the locale changes.
     * Placeholders %1, %2, ... are filled with args().
     */
    class LocaleString {
        constructor(messageId, text, count) {
            this._messageId = messageId;
            this._source = gn.lang.Var.isNull(text) ? messageId : text;
            this._count = count; // for pluralization
            this._args = null;
        }
        get messageId() {
            return this._messageId;
        }
        get text() {
            return this.toString();
        }
        set text(value) {
            this._source = value;
        }
        get count() {
            return this._count;
        }
        set count(value) {
            this._count = value;
        }
        get argz() {
            return this._args;
        }
        get length() {
            return this.toString().length;
        }
        /** kept for compatibility, a LocaleString is always translated when rendered */
        translate() {
            return this;
        }
        args(...argz) {
            this._args = argz;
            return this;
        }
        toString() {
            let text = gn.locale.LocaleManager.instance().getText(this._messageId, this._count, this._source);
            if (this._args && this._args.length) {
                text = text.replace(/%(\d+)/g, (m, i) => {
                    const v = this._args[i - 1];
                    return v === undefined ? m : String(v);
                });
            }
            return text;
        }
        valueOf() {
            return this.toString();
        }
        toJSON() {
            return this.toString();
        }
        includes(value) {
            return this.toString().includes(value);
        }
    }

    class LocaleManager extends gn.core.Object {
        constructor() {
            super();
            this._locale = "";
            this._locales = {};
            this._loading = new Map();
            this._bindings = new Map(); // widget internalId -> { widget, map: Map<key, {value, apply}> }
            this._fallback = null;
        }
        static instance() {
            if (gn.locale.LocaleManager._instance == null) {
                gn.locale.LocaleManager._instance = new gn.locale.LocaleManager();
            }
            return gn.locale.LocaleManager._instance;
        }
        set locale(locale) {
            this.setLocale(locale);
        }
        get locale() {
            return this._locale;
        }
        /** locale used when a message is missing in the current one (it is loaded on demand) */
        set fallbackLocale(value) {
            this._fallback = value;
            if (value && !this._locales[value]) {
                this._loadLocale(value);
            }
        }
        get fallbackLocale() {
            return this._fallback;
        }
        get availableLocales() {
            return globalThis.Object.keys(this._locales);
        }
        /** loads (if needed) and activates a locale, resolves when done */
        async setLocale(locale) {
            if (gn.lang.Var.isNull(locale)) {
                return;
            }
            if (!this._locales[locale]) {
                const ok = await this._loadLocale(locale);
                if (!ok) {
                    return;
                }
            }
            if (locale !== this._locale) {
                this._locale = locale;
                if (typeof document !== "undefined") {
                    document.documentElement.lang = locale;
                }
                this._changeLocale();
            }
        }
        /** registers translations directly, e.g. addTranslations("en", { HELLO: "Hello" }) */
        addTranslations(locale, tr, plural) {
            if (!this._locales[locale]) {
                this._locales[locale] = { tr: {}, pluralCB: n => (n == 1 ? 0 : 1) };
            }
            globalThis.Object.assign(this._locales[locale].tr, tr);
            if (plural) {
                this._locales[locale].pluralCB = gn.lang.Var.isFunction(plural) ? plural : new Function("n", plural);
            }
            if (locale === this._locale) {
                this._changeLocale();
            }
        }
        _loadLocale(locale) {
            if (this._loading.has(locale)) {
                return this._loading.get(locale);
            }
            const promise = (async () => {
                let paths = ["./gn/translations/"];
                try {
                    paths = gn.app.App.instance().getLocalePath();
                } catch (e) {
                    // no app (yet), default path
                }
                let loaded = null;
                for (const path of paths) {
                    try {
                        const loc = await gn.io.Request.get(path + locale + ".json", null, { timeout: 15000 });
                        if (!loc || typeof loc !== "object") {
                            throw new Error("empty or invalid");
                        }
                        if (!loaded) {
                            loaded = { tr: {}, pluralCB: n => (n == 1 ? 0 : 1) };
                        }
                        globalThis.Object.assign(loaded.tr, loc.tr || {});
                        if (loc.plural) {
                            loaded.pluralCB = new Function("n", loc.plural);
                        }
                    } catch (e) {
                        console.warn("Failed to load locale file " + path + locale + ".json", e);
                    }
                }
                this._loading.delete(locale);
                if (!loaded) {
                    return false;
                }
                if (this._locales[locale]) {
                    globalThis.Object.assign(loaded.tr, this._locales[locale].tr);
                }
                this._locales[locale] = loaded;
                if (locale === this._fallback && this._locale) {
                    this._changeLocale();
                }
                return true;
            })();
            this._loading.set(locale, promise);
            return promise;
        }
        _lookup(localeName, messageId, count) {
            const loc = this._locales[localeName];
            if (!loc || !globalThis.Object.prototype.hasOwnProperty.call(loc.tr, messageId)) {
                return null;
            }
            const value = loc.tr[messageId];
            if (gn.lang.Var.isArray(value)) {
                if (!value.length) {
                    return null;
                }
                const idx = Number(loc.pluralCB(gn.lang.Var.isNull(count) ? 1 : count)) || 0;
                return value[Math.min(idx, value.length - 1)];
            }
            return value;
        }
        /** translated text of messageId, source (or messageId) if there is no translation */
        getText(messageId, count, source) {
            let text = this._lookup(this._locale, messageId, count);
            if (text === null && this._fallback) {
                text = this._lookup(this._fallback, messageId, count);
            }
            if (text === null) {
                text = gn.lang.Var.isNull(source) ? messageId : source;
            }
            return String(text);
        }
        _getLocalisedText(text, count) {
            return this.getText(text, count);
        }
        translate(ls) {
            return ls;
        }
        /**
         * Renders value with apply(value) now and again every time the locale changes (only if value is a LocaleString).
         * The binding is per widget and key, setting a new value for the same key replaces it,
         * and it is forgotten when the widget is disposed.
         */
        bind(widget, key, value, apply) {
            const id = widget.internalId;
            let rec = this._bindings.get(id);
            if (value instanceof gn.locale.LocaleString) {
                if (!rec) {
                    rec = { widget, map: new Map() };
                    this._bindings.set(id, rec);
                    widget.once("dispose", () => this._bindings.delete(id), this);
                }
                rec.map.set(key, { value, apply });
            } else if (rec) {
                rec.map.delete(key);
            }
            apply(value);
        }
        _changeLocale() {
            for (const rec of Array.from(this._bindings.values())) {
                if (rec.widget.disposed) {
                    continue;
                }
                for (const b of rec.map.values()) {
                    try {
                        b.apply(b.value);
                    } catch (e) {
                        console.error(e);
                    }
                }
            }
            this.sendEvent("changeLocale", this._locale);
        }
        /** Intl helpers that follow the current locale */
        formatDate(date, options = { dateStyle: "medium" }) {
            const d = date instanceof Date ? date : new Date(String(date).replace(" ", "T"));
            if (isNaN(d.getTime())) {
                return String(date);
            }
            return new Intl.DateTimeFormat(this._locale || undefined, options).format(d);
        }
        formatNumber(n, options) {
            return new Intl.NumberFormat(this._locale || undefined, options).format(n);
        }
    }
    LocaleManager._instance = null;
}