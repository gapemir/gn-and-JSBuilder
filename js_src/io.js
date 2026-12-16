namespace gn.io {
    class Cookie {
        static get() {
            const cookies = {};
            if (!document.cookie) {
                return cookies;
            }
            for (const part of document.cookie.split(";")) {
                const idx = part.indexOf("=");
                if (idx < 0) {
                    continue;
                }
                const name = part.slice(0, idx).trim();
                try {
                    cookies[name] = decodeURIComponent(part.slice(idx + 1).trim());
                } catch (e) {
                    cookies[name] = part.slice(idx + 1).trim();
                }
            }
            return cookies;
        }
        /**
         * @param {Number} timeout lifetime in ms (session cookie if omitted)
         */
        static set(name, value, timeout, options = {}) {
            let cookie = encodeURIComponent(name) + "=" + encodeURIComponent(gn.lang.Var.isNull(value) ? "" : value);
            if (timeout) {
                const date = new Date();
                date.setTime(date.getTime() + timeout);
                cookie += "; expires=" + date.toUTCString();
            }
            cookie += "; path=" + (options.path || "/");
            cookie += "; SameSite=" + (options.sameSite || "Lax");
            if (options.secure || (options.secure === undefined && location.protocol === "https:")) {
                cookie += "; Secure";
            }
            document.cookie = cookie;
        }
        static del(name, path = "/") {
            document.cookie = encodeURIComponent(name) + "=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=" + path + ";";
        }
    }

    /** localStorage with JSON values that never throws (private mode, quota...) and falls back to memory */
    class Storage {
        static _store() {
            if (gn.io.Storage._ls === undefined) {
                try {
                    const ls = window.localStorage;
                    const k = "__gn_test__";
                    ls.setItem(k, "1");
                    ls.removeItem(k);
                    gn.io.Storage._ls = ls;
                } catch (e) {
                    gn.io.Storage._ls = null;
                }
            }
            return gn.io.Storage._ls;
        }
        static get(key, defaultValue = null) {
            const ls = gn.io.Storage._store();
            let raw = ls ? ls.getItem(key) : gn.io.Storage._memory.get(key);
            if (raw === null || raw === undefined) {
                return defaultValue;
            }
            try {
                return JSON.parse(raw);
            } catch (e) {
                return defaultValue;
            }
        }
        static set(key, value) {
            const raw = JSON.stringify(value);
            const ls = gn.io.Storage._store();
            try {
                if (ls) {
                    ls.setItem(key, raw);
                    return true;
                }
            } catch (e) {
                console.warn("Storage full, keeping " + key + " in memory");
            }
            gn.io.Storage._memory.set(key, raw);
            return false;
        }
        static remove(key) {
            const ls = gn.io.Storage._store();
            if (ls) {
                ls.removeItem(key);
            }
            gn.io.Storage._memory.delete(key);
        }
    }
    Storage._memory = new Map();

    class Clipboard {
        static async writeText(text) {
            try {
                await navigator.clipboard.writeText(text);
                return true;
            } catch (e) {
                // fallback for http pages / older browsers
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.style.position = "fixed";
                ta.style.opacity = "0";
                document.body.appendChild(ta);
                ta.select();
                let ok = false;
                try {
                    ok = document.execCommand("copy");
                } catch (e2) {
                    ok = false;
                }
                ta.remove();
                return ok;
            }
        }
        static async readText() {
            return await navigator.clipboard.readText();
        }
    }

    class Url {
        static getQueryParamKeys(urlString = window.location.href) {
            const url = new URL(urlString, window.location.origin);
            return Array.from(new Set(url.searchParams.keys()));
        }
        static getQueryParam(key, urlString = window.location.href) {
            return new URL(urlString, window.location.origin).searchParams.get(key);
        }
        static getAllQueryParamValues(key, urlString = window.location.href) {
            return new URL(urlString, window.location.origin).searchParams.getAll(key);
        }
        static addQueryParam(key, value, urlString = window.location.href) {
            return gn.io.Url.setQueryParams({ [key]: value }, urlString);
        }
        static setQueryParams(params, urlString = window.location.href) {
            const url = new URL(urlString, window.location.origin);
            globalThis.Object.entries(params).forEach(([key, value]) => {
                if (value === null || value === undefined || value === "") {
                    url.searchParams.delete(key);
                } else if (Array.isArray(value)) {
                    url.searchParams.delete(key);
                    value.forEach(v => url.searchParams.append(key, v));
                } else {
                    url.searchParams.set(key, value);
                }
            });
            return url.toString();
        }
        static removeQueryParam(key, urlString = window.location.href) {
            const url = new URL(urlString, window.location.origin);
            url.searchParams.delete(key);
            return url.toString();
        }
        /** state can be read back from history.state when the user goes back */
        static updateBrowserUrl(url, replace = false, state = {}) {
            const targetUrl = typeof url === "string" ? url : url.toString();
            if (replace) {
                window.history.replaceState(state, "", targetUrl);
            } else {
                window.history.pushState(state, "", targetUrl);
            }
        }
        /** "?a=1&b=x" from an object (null/undefined values are skipped) */
        static toQuery(params) {
            const q = new URLSearchParams();
            for (const [k, v] of globalThis.Object.entries(params || {})) {
                if (v === null || v === undefined) {
                    continue;
                }
                if (Array.isArray(v)) {
                    v.forEach(x => q.append(k, x));
                } else {
                    q.set(k, typeof v === "object" ? JSON.stringify(v) : v);
                }
            }
            const s = q.toString();
            return s ? "?" + s : "";
        }
    }

    class HttpError extends Error {
        constructor(message, status, data, response) {
            super(message);
            this.name = "HttpError";
            this.status = status;
            this.data = data;
            this.response = response || null;
        }
    }

    /**
     * fetch wrapper.
     *   const data = await gn.io.Request.post("/api/items", { name: "x" });     // JSON in, JSON/text out
     *   const blob = await gn.io.Request.post("/zip", body, { responseType: "blob" });
     *   gn.io.Request.defaults.baseUrl = "/api";
     *   gn.io.Request.authProvider = () => oidc.getAccessToken();                // adds Authorization: Bearer
     *   gn.io.Request.interceptors.request.push(cfg => { cfg.headers["X-Csrf"] = token; return cfg; });
     * Options: method, headers, timeout (ms, 0 = none), query (object), responseType (auto|json|text|blob|arraybuffer|response),
     *          signal, retries (network errors, idempotent methods only), credentials, auth (false to skip authProvider)
     * Errors: gn.io.HttpError with status and parsed data for non 2xx responses.
     */
    class Request {
        static async request(endpoint, body = null, options = {}) {
            const R = gn.io.Request;
            let cfg = globalThis.Object.assign({}, R.defaults, options);
            cfg.headers = globalThis.Object.assign({}, R.defaults.headers, options.headers || {});
            cfg.method = (cfg.method || "GET").toUpperCase();
            cfg.url = endpoint;
            cfg.body = body;
            for (const fn of R.interceptors.request) {
                cfg = (await fn(cfg)) || cfg;
            }
            let url = cfg.url;
            if (cfg.baseUrl && !/^([a-z]+:)?\/\//i.test(url) && !url.startsWith("/") && !url.startsWith(".")) {
                url = cfg.baseUrl.replace(/\/$/, "") + "/" + url;
            }
            let query = cfg.query ? globalThis.Object.assign({}, cfg.query) : null;
            let payload = cfg.body;
            if (payload !== null && payload !== undefined && (cfg.method === "GET" || cfg.method === "HEAD")) {
                query = globalThis.Object.assign(query || {}, gn.lang.Var.isObject(payload) ? payload : {});
                payload = undefined;
            }
            if (query) {
                url += (url.includes("?") ? "&" : "") + gn.io.Url.toQuery(query).replace(/^\?/, "");
            }
            const headers = globalThis.Object.assign({}, cfg.headers);
            if (payload !== null && payload !== undefined) {
                const raw = payload instanceof FormData || payload instanceof Blob || payload instanceof ArrayBuffer
                    || ArrayBuffer.isView(payload) || payload instanceof URLSearchParams || typeof payload === "string";
                if (!raw) {
                    payload = JSON.stringify(payload);
                    if (!globalThis.Object.keys(headers).some(h => h.toLowerCase() === "content-type")) {
                        headers["Content-Type"] = "application/json";
                    }
                }
            } else {
                payload = undefined;
            }
            if (cfg.auth !== false && R.authProvider) {
                const token = await R.authProvider();
                if (token) {
                    headers["Authorization"] = "Bearer " + token;
                }
            }

            const attempt = async (retriesLeft, refreshed) => {
                const controller = new AbortController();
                let timedOut = false;
                const timer = cfg.timeout > 0 ? setTimeout(() => {
                    timedOut = true;
                    controller.abort();
                }, cfg.timeout) : null;
                const onAbort = () => controller.abort();
                if (cfg.signal) {
                    if (cfg.signal.aborted) {
                        controller.abort();
                    } else {
                        cfg.signal.addEventListener("abort", onAbort, { once: true });
                    }
                }
                try {
                    const response = await fetch(url, {
                        method: cfg.method,
                        headers,
                        body: payload,
                        signal: controller.signal,
                        credentials: cfg.credentials,
                        cache: cfg.cache,
                        mode: cfg.mode,
                    });
                    if (response.status === 401 && !refreshed && R.onUnauthorized && cfg.auth !== false) {
                        const token = await R.onUnauthorized();
                        if (token) {
                            headers["Authorization"] = "Bearer " + token;
                            return attempt(retriesLeft, true);
                        }
                    }
                    let data = null;
                    if (cfg.responseType === "response") {
                        data = response;
                    } else if (response.status !== 204 && cfg.method !== "HEAD") {
                        data = await R._parseResponse(response, cfg.responseType);
                    }
                    for (const fn of R.interceptors.response) {
                        const r = await fn(data, response, cfg);
                        if (r !== undefined) {
                            data = r;
                        }
                    }
                    if (!response.ok) {
                        throw new gn.io.HttpError(`HTTP ${response.status}: ${response.statusText}`, response.status, data, response);
                    }
                    return data;
                } catch (error) {
                    if (error.name === "AbortError") {
                        if (timedOut) {
                            throw new gn.io.HttpError(`Request timed out after ${cfg.timeout}ms`, 0, null);
                        }
                        throw error;
                    }
                    const idempotent = ["GET", "HEAD", "PUT", "DELETE", "OPTIONS"].includes(cfg.method);
                    if (!(error instanceof gn.io.HttpError) && retriesLeft > 0 && idempotent) {
                        await new Promise(r => setTimeout(r, 300 * (1 + (cfg.retries - retriesLeft))));
                        return attempt(retriesLeft - 1, refreshed);
                    }
                    throw error;
                } finally {
                    if (timer) {
                        clearTimeout(timer);
                    }
                    if (cfg.signal) {
                        cfg.signal.removeEventListener("abort", onAbort);
                    }
                }
            };
            return attempt(cfg.retries || 0, false);
        }

        static async _parseResponse(response, type = "auto") {
            switch (type) {
                case "json":
                    return await response.json();
                case "text":
                    return await response.text();
                case "blob":
                    return await response.blob();
                case "arraybuffer":
                    return await response.arrayBuffer();
            }
            const contentType = (response.headers.get("content-type") || "").toLowerCase();
            if (contentType.includes("json")) {
                const text = await response.text();
                try {
                    return text ? JSON.parse(text) : null;
                } catch (e) {
                    return text;
                }
            }
            if (contentType.startsWith("text/") || contentType.includes("xml") || contentType === "") {
                const text = await response.text();
                if (contentType === "" && text && /^[\[{]/.test(text.trim())) {
                    try {
                        return JSON.parse(text);
                    } catch (e) {
                        return text;
                    }
                }
                return text;
            }
            return await response.blob();
        }

        static async get(endpoint, body = null, options = {}) {
            return gn.io.Request.request(endpoint, body, globalThis.Object.assign({}, options, { method: "GET" }));
        }
        static async post(endpoint, body = null, options = {}) {
            return gn.io.Request.request(endpoint, body, globalThis.Object.assign({}, options, { method: "POST" }));
        }
        static async put(endpoint, body = null, options = {}) {
            return gn.io.Request.request(endpoint, body, globalThis.Object.assign({}, options, { method: "PUT" }));
        }
        static async patch(endpoint, body = null, options = {}) {
            return gn.io.Request.request(endpoint, body, globalThis.Object.assign({}, options, { method: "PATCH" }));
        }
        static async delete(endpoint, body = null, options = {}) {
            return gn.io.Request.request(endpoint, body, globalThis.Object.assign({}, options, { method: "DELETE" }));
        }

        /**
         * Upload with progress (XMLHttpRequest, fetch has no upload progress).
         * @param {Function} options.onProgress function(loaded, total)
         * @returns {Promise} parsed response (JSON if possible)
         */
        static upload(url, formData, options = {}) {
            return new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open(options.method || "POST", url);
                for (const [k, v] of globalThis.Object.entries(options.headers || {})) {
                    xhr.setRequestHeader(k, v);
                }
                if (options.timeout) {
                    xhr.timeout = options.timeout;
                }
                if (options.onProgress) {
                    xhr.upload.addEventListener("progress", e => options.onProgress(e.loaded, e.lengthComputable ? e.total : 0));
                }
                if (options.signal) {
                    options.signal.addEventListener("abort", () => xhr.abort(), { once: true });
                }
                xhr.onload = () => {
                    let data = xhr.responseText;
                    try {
                        data = JSON.parse(data);
                    } catch (e) {
                        // not json
                    }
                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve(data);
                    } else {
                        reject(new gn.io.HttpError(`HTTP ${xhr.status}: ${xhr.statusText}`, xhr.status, data));
                    }
                };
                xhr.onerror = () => reject(new gn.io.HttpError("Network error", 0, null));
                xhr.ontimeout = () => reject(new gn.io.HttpError("Request timed out", 0, null));
                xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
                xhr.send(formData);
            });
        }
    }
    Request.defaults = { timeout: 30000, headers: {}, baseUrl: "", credentials: "same-origin", responseType: "auto", retries: 0 };
    Request.interceptors = { request: [], response: [] };
    Request.authProvider = null;
    Request.onUnauthorized = null;
    
    /**
     * WebSocket with automatic reconnect (exponential backoff), JSON messages and a send queue.
     *   const ws = new gn.io.Socket("wss://host/ws");
     *   ws.addEventListener("message", e => console.log(e.data));
     *   ws.send({ type: "hello" });
     * Events: open, close, message (data: parsed JSON or text), error, reconnecting (data: attempt)
     */
    class Socket extends gn.core.Object {
        constructor(url, options = {}) {
            super();
            this._url = url;
            this._opts = globalThis.Object.assign({ protocols: undefined, reconnect: true, maxDelay: 30000, json: true, autoConnect: true }, options);
            this._ws = null;
            this._queue = [];
            this._attempt = 0;
            this._timer = null;
            this._closedByUser = false;
            if (this._opts.autoConnect) {
                this.connect();
            }
        }
        _destructor() {
            this.close();
        }
        get connected() {
            return !!this._ws && this._ws.readyState === WebSocket.OPEN;
        }
        connect() {
            this._closedByUser = false;
            clearTimeout(this._timer);
            const ws = new WebSocket(this._url, this._opts.protocols);
            this._ws = ws;
            ws.onopen = () => {
                this._attempt = 0;
                const q = this._queue;
                this._queue = [];
                q.forEach(m => ws.send(m));
                this.sendEvent("open");
            };
            ws.onmessage = (ev) => {
                let data = ev.data;
                if (this._opts.json && typeof data === "string") {
                    try {
                        data = JSON.parse(data);
                    } catch (e) {
                        // plain text
                    }
                }
                this.sendEvent("message", data);
            };
            ws.onerror = () => this.sendEvent("error");
            ws.onclose = (ev) => {
                this.sendEvent("close", { code: ev.code, reason: ev.reason });
                if (this._ws === ws && !this._closedByUser && this._opts.reconnect && !this.disposed) {
                    const delay = Math.min(this._opts.maxDelay, 500 * Math.pow(2, this._attempt++)) * (0.8 + Math.random() * 0.4);
                    this.sendEvent("reconnecting", this._attempt);
                    this._timer = setTimeout(() => this.connect(), delay);
                }
            };
        }
        send(message) {
            const data = this._opts.json && typeof message !== "string" && !(message instanceof Blob) && !(message instanceof ArrayBuffer) ? JSON.stringify(message) : message;
            if (this.connected) {
                this._ws.send(data);
            } else {
                this._queue.push(data);
            }
        }
        close(code = 1000, reason = "") {
            this._closedByUser = true;
            clearTimeout(this._timer);
            if (this._ws) {
                this._ws.close(code, reason);
                this._ws = null;
            }
        }
    }
}