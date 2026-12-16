namespace gn.ui.form {
    /**
     * Validators return true when ok or an error message.
     *   form.addElement("email", new gn.ui.input.Email(), "Email", true, true, [gn.ui.form.Validators.email()]);
     */
    class Validators {
        static required(message) {
            return v => (!gn.lang.Var.isEmpty(v) && v !== false) || message || gn.core.Object.tr("FIELD_REQUIRED");
        }
        static email(message) {
            return v => gn.lang.Var.isEmpty(v) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) || message || gn.core.Object.tr("INVALID_EMAIL");
        }
        static minLength(n, message) {
            return v => gn.lang.Var.isEmpty(v) || String(v).length >= n || message || gn.core.Object.tr("MIN_LENGTH_%1").args(n);
        }
        static maxLength(n, message) {
            return v => gn.lang.Var.isEmpty(v) || String(v).length <= n || message || gn.core.Object.tr("MAX_LENGTH_%1").args(n);
        }
        static pattern(regex, message) {
            return v => gn.lang.Var.isEmpty(v) || regex.test(String(v)) || message || gn.core.Object.tr("INVALID_VALUE");
        }
        /** value must equal the value of another field of the same form (e.g. password repeat) */
        static match(otherId, message) {
            return (v, data) => v === data[otherId] || message || gn.core.Object.tr("VALUES_DO_NOT_MATCH");
        }
    }

    /**
     * Form with labels, validation and submit on Enter.
     * Events: submit (data: form data, only sent when valid)
     */
    class Form extends gn.ui.basic.Widget {
        /**
         * @param {Array} classList
         * @param {Number} gap
         * @param {gn.ui.layout.direction} direction of label and input
         */
        constructor(classList, gap = 5, direction = gn.ui.layout.direction.Column) {
            super(new gn.ui.layout.Column(gap), "form", classList);
            this.addClass("gn-form");
            this._formElements = {};
            this._errors = {};
            this._childDir = direction;
            this._element.noValidate = true;
            this._element.addEventListener("submit", (e) => {
                e.preventDefault();
                this.submit();
            });
            this.addEventListener("keydown", this._onKeyDown, this);
        }

        /**
         * @param {String} id
         * @param {gn.ui.basic.Widget} element
         * @param {String} label
         * @param {Boolean} showLabel
         * @param {Boolean} required
         * @param {Function[]} validators function(value, data) returning true or an error message
         */
        addElement(id, element, label = null, showLabel = true, required = false, validators = []) {
            const rec = { el: element, req: required, label, validators: validators || [] };
            this._formElements[id] = rec;
            let labelEl = null;
            if (element instanceof gn.ui.control.Button && element.type !== "submit") {
                element.element.type = "button";
            }
            if (gn.lang.Var.isString(label) && showLabel) {
                labelEl = new gn.ui.basic.Label(label, "gn-form-label");
                labelEl.buddy = element;
            } else if (gn.lang.Var.isString(label)) {
                element.setAttribute("aria-label", String(label));
            }
            const wrap = new gn.ui.container.Column("gn-form-row", 4);
            let wrap2;
            if (this._childDir === gn.ui.layout.direction.Column) {
                wrap2 = new gn.ui.container.Column(null, 4);
                if (labelEl) {
                    labelEl.setStyle("align-self", "start");
                }
                if (!(element instanceof gn.ui.input.Switch) && !(element instanceof gn.ui.input.CheckBox)) {
                    element.setStyle("width", "100%");
                } else {
                    element.setStyle("align-self", "start");
                }
            } else {
                wrap2 = new gn.ui.container.Row(null, 5);
                wrap2.setStyle("justify-content", "space-between");
            }
            rec.wrap = wrap;
            wrap.add(wrap2);
            wrap.setStyle("height", "unset");
            if (labelEl) {
                wrap2.add(labelEl);
            }
            wrap2.add(element);
            this.add(wrap);
            if (required && element.required !== undefined) {
                try {
                    element.setAttribute("aria-required", "true");
                } catch (e) {
                    // ignore
                }
            }
            element.addEventListener("input", () => {
                if (this._errors[id]) {
                    this._validateOne(id, this.data());
                }
            }, this);
            return element;
        }

        /** the input widget added under id */
        field(id) {
            return this._formElements[id] ? this._formElements[id].el : null;
        }

        elementAddEventListener(id, event, cb, ctx) {
            this._formElements[id].el.addEventListener(event, cb, ctx);
        }

        data() {
            const obj = {};
            for (const id in this._formElements) {
                const el = this._formElements[id].el;
                if (el instanceof gn.ui.control.Button) {
                    continue;
                }
                obj[id] = el.value;
            }
            return obj;
        }

        setData(obj) {
            for (const id in obj) {
                if (this._formElements[id] && !(this._formElements[id].el instanceof gn.ui.control.Button)) {
                    this._formElements[id].el.value = obj[id];
                }
            }
        }

        reset() {
            for (const id in this._formElements) {
                const el = this._formElements[id].el;
                if (!(el instanceof gn.ui.control.Button) && !(el instanceof gn.ui.input.File)) {
                    el.value = el instanceof gn.ui.input.CheckBox ? false : "";
                }
            }
            this.clearErrors();
        }

        clearErrors() {
            for (const id in this._errors) {
                this._setError(id, null);
            }
        }

        _setError(id, message) {
            const rec = this._formElements[id];
            if (this._errors[id]) {
                this._errors[id].dispose();
                delete this._errors[id];
            }
            if (rec && rec.el.error !== undefined) {
                rec.el.error = message || "";
            }
            if (message && rec) {
                const err = new gn.ui.basic.Label(message, "gn-form-error");
                err.setAttribute("role", "alert");
                this._errors[id] = err;
                rec.wrap.add(err);
            }
        }

        _validateOne(id, data) {
            const rec = this._formElements[id];
            const value = data[id];
            let message = null;
            if (rec.req && (gn.lang.Var.isEmpty(value) || (gn.lang.Var.isString(value) && !String(value).trim()))) {
                message = this.tr("%1_SHOULD_NOT_BE_EMPTY").args(rec.label || id);
            } else {
                for (const v of rec.validators) {
                    const r = v(value, data);
                    if (r !== true && r !== undefined && r !== null) {
                        message = r;
                        break;
                    }
                }
            }
            this._setError(id, message);
            return !message;
        }

        /** validates all fields, shows errors, returns true if valid */
        checkRules() {
            const data = this.data();
            let ok = true;
            let first = null;
            for (const id in this._formElements) {
                if (this._formElements[id].el instanceof gn.ui.control.Button) {
                    continue;
                }
                if (!this._validateOne(id, data)) {
                    ok = false;
                    first = first || id;
                }
            }
            if (first) {
                this._formElements[first].el.focus && this._formElements[first].el.focus();
            }
            return ok;
        }

        validate() {
            return this.checkRules();
        }

        /** validates and sends "submit" with the data. Returns the data or null if invalid. */
        submit() {
            if (!this.checkRules()) {
                return null;
            }
            const data = this.data();
            this.sendEvent("submit", data);
            return data;
        }

        _onKeyDown(e) {
            if (e.key === "Enter" && e.nativeTarget && e.nativeTarget.tagName === "INPUT" && !["checkbox", "radio", "file", "button"].includes(e.nativeTarget.type)) {
                e.preventDefault();
                this.submit();
            }
        }
    }
}