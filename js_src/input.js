namespace gn.ui.input {
    /**
     * Base of native inputs. Events (bubbling): input (every change, data: value), change (committed, data: value)
     */
    class BaseInput extends gn.ui.basic.Widget {
        constructor(type, classList) {
            if (type === "textarea") {
                super(null, "textarea", "gn-text-area");
            } else {
                super(null, "input", "gn-input");
                this._element.type = type;
            }
            this._plcText = "";
            this.addClasses(classList);
        }
        get type() {
            return this._element.type;
        }
        get value() {
            return this._element.value;
        }
        set value(value) {
            this._element.value = gn.lang.Var.isNull(value) ? "" : String(value);
        }
        set name(value) {
            this._element.name = value;
        }
        get name() {
            return this._element.name;
        }
        set disabled(value) {
            super.disabled = value;
            this._element.disabled = !!value;
        }
        get disabled() {
            return this._element.disabled;
        }
        set placeholder(value) {
            if (!["text", "textarea", "search", "url", "tel", "email", "password", "number"].includes(this.type)) {
                throw new TypeError("Placeholder for this input type is not supported by standard html");
            }
            this._plcText = gn.lang.Var.isNull(value) ? "" : value;
            gn.locale.LocaleManager.instance().bind(this, "placeholder", this._plcText, v => {
                this._element.placeholder = String(v);
            });
        }
        get placeholder() {
            return this._element.placeholder;
        }
        set readonly(value) {
            if (typeof value != "boolean" && (typeof value != "number" || (value != 1 && value != 0))) {
                throw new TypeError("Readonly property can be boolean or 0/1");
            }
            this._element.readOnly = !!value;
        }
        get readonly() {
            return this._element.readOnly;
        }
        set required(value) {
            if (typeof value != "boolean" && (typeof value != "number" || (value != 1 && value != 0))) {
                throw new TypeError("Required property can be boolean or 0/1");
            }
            this._element.required = !!value;
        }
        get required() {
            return this._element.required;
        }
        set maxlength(value) {
            if (typeof value !== "number" || value < 0) {
                throw new TypeError("Maxlength must be a positive number");
            }
            this._element.maxLength = value;
        }
        get maxlength() {
            return this._element.maxLength;
        }
        set minlength(value) {
            if (typeof value !== "number" || value < 0) {
                throw new TypeError("Minlength must be a positive number");
            }
            this._element.minLength = value;
        }
        get minlength() {
            return this._element.minLength;
        }
        set autocomplete(value) {
            this._element.autocomplete = value;
        }
        get autocomplete() {
            return this._element.autocomplete;
        }
        set pattern(value) {
            this._element.pattern = gn.lang.Var.isNull(value) ? "" : value;
        }
        get pattern() {
            return this._element.pattern;
        }
        /** sets a custom validity message ("" clears it) and marks the input invalid */
        set error(message) {
            this._element.setCustomValidity(message ? String(message) : "");
            this.toggleClass("gn-invalid", !!message);
            this.setAttribute("aria-invalid", message ? "true" : null);
        }
        get valid() {
            return this._element.checkValidity();
        }
        select() {
            this._element.select && this._element.select();
        }
        click() {
            this._element.click();
        }
        _onLocaleChanged() {
        }
    }

    class Line extends gn.ui.input.BaseInput {
        constructor(value, placeholder, classList) {
            super("text", classList);
            this.placeholder = placeholder;
            this.value = value;
        }
    }

    class Email extends gn.ui.input.BaseInput {
        constructor(value, placeholder, classList) {
            super("email", classList);
            this.placeholder = placeholder;
            this.value = value;
            this.autocomplete = "email";
        }
    }

    class MultiLine extends gn.ui.input.BaseInput {
        constructor(value, placeholder, classList, rows, cols) {
            super("textarea", classList);
            this.placeholder = placeholder;
            this.rows = rows || 3;
            this.cols = cols || 20;
            this.value = value;
        }
        set rows(value) {
            this._element.rows = value;
        }
        get rows() {
            return this._element.rows;
        }
        set cols(value) {
            this._element.cols = value;
        }
        get cols() {
            return this._element.cols;
        }
        get type() {
            return "textarea";
        }
        set defaultValue(value) {
            this._element.defaultValue = value;
        }
        get defaultValue() {
            return this._element.defaultValue;
        }
    }

    class Number extends gn.ui.input.BaseInput {
        constructor(value, placeholder, classList) {
            super("number", classList);
            this.placeholder = placeholder;
            this.value = value;
        }
        get value() {
            return this._element.value === "" ? null : this._element.valueAsNumber;
        }
        set value(value) {
            this._element.value = gn.lang.Var.isNull(value) ? "" : String(value);
        }
        get step() {
            return this._element.step;
        }
        set step(value) {
            if (typeof value !== "number" || value <= 0) {
                throw new TypeError("Step must be a positive number");
            }
            this._element.step = value;
        }
        set min(value) {
            if (typeof value !== "number") {
                throw new TypeError("Min must be a number");
            }
            this._element.min = value;
        }
        get min() {
            return this._element.min;
        }
        set max(value) {
            if (typeof value !== "number") {
                throw new TypeError("Max must be a number");
            }
            this._element.max = value;
        }
        get max() {
            return this._element.max;
        }
    }

    class Password extends gn.ui.input.BaseInput {
        constructor(value, placeholder, classList) {
            super("password", classList);
            this.placeholder = placeholder;
            this.value = value;
            this.autocomplete = "current-password";
        }
    }

    class Color extends gn.ui.input.BaseInput {
        constructor(value, classList) {
            super("color", classList);
            this.value = value;
        }
        get value() {
            return this._element.value;
        }
        set value(value) {
            if (gn.lang.Var.isString(value) && /^#[0-9a-fA-F]{6}$/.test(String(value))) {
                this._element.value = String(value);
            }
        }
    }

    class CheckBox extends gn.ui.input.BaseInput {
        constructor(value, classList) {
            super("checkbox", classList);
            this.value = value;
        }
        get value() {
            return this._element.checked;
        }
        set value(value) {
            this._element.checked = !!value;
        }
        get checked() {
            return this._element.checked;
        }
        set checked(value) {
            this._element.checked = !!value;
        }
    }

    class Range extends gn.ui.input.BaseInput {
        constructor(value, min, max, classList) {
            super("range", classList);
            this.min = min;
            this.max = max;
            this.value = value;
        }
        get value() {
            return this._element.valueAsNumber;
        }
        set value(value) {
            if (!gn.lang.Var.isNull(value)) {
                this._element.value = String(value);
            }
        }
        get min() {
            return this._element.min;
        }
        set min(value) {
            this._element.min = value || 0;
        }
        set max(value) {
            this._element.max = gn.lang.Var.isNull(value) ? 100 : value;
        }
        get max() {
            return this._element.max;
        }
        get step() {
            return this._element.step;
        }
        set step(value) {
            if (typeof value !== "number" || value <= 0) {
                throw new TypeError("Step must be a positive number");
            }
            this._element.step = value;
        }
    }

    /**
     * File picker with a button and the names of selected files. Files can also be dropped on it.
     * Events: change (data: FileList), cancel
     */
    class File extends gn.ui.container.Column {
        constructor(multi = false, classList) {
            super(classList);
            this.addClass("gn-input-file");
            this._input = new gn.ui.input.BaseInput("file", "gn-exclude");
            this._input.element.multiple = multi;
            this.add(this._input);
            this._button = new gn.ui.control.Button(this.tr("SELECT_FILE"), null, null, null, new gn.ui.basic.Icon(13, "fa-paperclip", ["fa-solid"]));
            this._button.addEventListener("click", () => this._input.click(), this);
            this.add(this._button);
            this._label = new gn.ui.basic.Label("", "gn-input-file-names");
            this.add(this._label);
            this._input.element.addEventListener("cancel", () => this.onCancel());
            this._input.addEventListener("input", this.onInput, this);
            this._input.addEventListener("change", this.onChange, this);
            this.addEventListener("drop", this._onDrop, this);
        }
        get value() {
            return this._input.element.files || null;
        }
        set value(value) {
            if (value) {
                throw new TypeError("File value can only be set to null to clear it");
            }
            this._input.element.value = "";
            this._updateLabel();
        }
        get files() {
            return Array.from(this._input.element.files || []);
        }
        set files(files) {
            const dt = new DataTransfer();
            for (const f of files || []) {
                dt.items.add(f);
            }
            this._input.element.files = dt.files;
            this._updateLabel();
        }
        set multiple(value) {
            this._input.element.multiple = !!value;
        }
        get multiple() {
            return this._input.element.multiple;
        }
        set accept(value) {
            this._input.element.accept = value;
        }
        get accept() {
            return this._input.element.accept;
        }
        get type() {
            return this._input.type;
        }
        set disabled(value) {
            super.disabled = value;
            this._button.disabled = value;
        }
        get disabled() {
            return this._button.disabled;
        }
        clear() {
            this.value = null;
        }
        _updateLabel() {
            const files = this.files;
            this._label.text = files.map(f => f.name).join(", ");
            this._label.tooltip = files.length ? files.map(f => f.name + " (" + gn.lang.String.formatBytes(f.size) + ")").join("\n") : null;
        }
        _onDrop(e) {
            if (this.disabled || !e.files || !e.files.length) {
                return;
            }
            this.files = this.multiple ? e.files : [e.files[0]];
            this.sendEvent("change", this.value);
        }
        onCancel() {
            this._updateLabel();
            this.sendEvent("cancel", null);
        }
        onInput(e) {
            e.stopPropagation();
            this._updateLabel();
            this.sendEvent("input", this.value);
        }
        onChange(e) {
            e.stopPropagation();
            this._updateLabel();
            this.sendEvent("change", this.value);
        }
    }

    class Date extends gn.ui.input.BaseInput {
        constructor(value, classList) {
            super("date", classList);
            this.value = value;
        }
        get value() {
            return this._element.value;
        }
        set value(value) {
            if (value instanceof globalThis.Date) {
                value = value.toISOString().split("T")[0];
            }
            this._element.value = value || "";
        }
        get date() {
            return this._element.valueAsDate;
        }
    }

    /**
     * Drop down selection. options: [{ value, label, icon }]
     * Editable combos filter the options while typing.
     * Events: change (data: value)
     */
    class ComboBox extends gn.ui.basic.Widget {
        constructor(placeholder = "", nonEditable = false, classList = "") {
            super(null, "div", "gn-input-combo");
            this.addClasses(classList);
            this._options = [];
            this._value = null;
            this._editable = !nonEditable;

            this._input = new gn.ui.input.Line("", placeholder);
            this._input.setAttribute("role", "combobox");
            if (nonEditable) {
                this._input.readonly = true;
                this._input.addClass("gn-readonly");
                this._input.addEventListener("click", this.togglePopup, this);
            } else {
                this._input.addEventListener("input", this._onTyping, this);
            }
            this._input.addEventListener("change", e => e.stopPropagation(), this);
            this._input.addEventListener("keydown", this._onKeyDown, this);
            this.add(this._input);

            this._popup = new gn.ui.control.Menu(this, true, true);
            this._popup.focusOnShow = false;
            this._popup.addEventListener("aboutToHide", () => this.sendEvent("closed"), this);

            this._toggleBtn = new gn.ui.basic.Icon(12, "fa-chevron-down", ["fa-solid"]);
            this._toggleBtn.addClass("gn-toggle");
            this._toggleBtn.addEventListener("click", this.togglePopup, this);
            this.add(this._toggleBtn);
        }
        _destructor() {
            this._popup.dispose();
        }
        set options(items) {
            this._options = items || [];
            this._rebuild("");
            this._syncSelection();
        }
        get options() {
            return this._options;
        }
        _actionFor(opt) {
            const action = new gn.core.Action(opt.value, opt.label || String(opt.value), opt.icon ? new gn.ui.basic.Icon(14, opt.icon, ["fa-solid"]) : null);
            action.checkable = this._isMulti();
            action.addEventListener("triggered", () => this._onOptionSelect(opt), this);
            this._popup.own(action);
            return action;
        }
        _isMulti() {
            return false;
        }
        _rebuild(filter) {
            const actions = this._options
                .filter(o => !filter || gn.lang.String.matches(o.label || o.value, filter))
                .map(o => this._actionFor(o));
            this._popup.actions = actions;
            this._syncSelection();
        }
        set text(value) {
            this._input.value = value;
        }
        get text() {
            return this._input.value;
        }
        get value() {
            return this._value;
        }
        set value(val) {
            this._value = val;
            const opt = this._options.find(a => a.value == val);
            const label = opt ? (opt.label || opt.value) : (gn.lang.Var.isNull(val) ? "" : val);
            gn.locale.LocaleManager.instance().bind(this, "text", label, v => {
                this._input.value = String(v);
            });
            this._syncSelection();
        }
        _syncSelection() {
            for (const item of this._popup.items) {
                const selected = this._isSelected(item.action.id);
                item.toggleClass("gn-selected", selected);
                item.setAttribute("aria-selected", selected ? "true" : "false");
                if (item.action.checkable) {
                    item.action.toggleState = selected;
                }
            }
        }
        _isSelected(v) {
            return v == this._value;
        }
        set disabled(value) {
            super.disabled = value;
            this._input.disabled = value;
        }
        get disabled() {
            return super.disabled;
        }
        togglePopup() {
            if (this.disabled) {
                return;
            }
            if (this._popup.isShown) {
                this._popup.hide();
            } else {
                this._rebuild("");
                this._popup.show();
            }
        }
        _onTyping() {
            this._rebuild(this.text);
            if (!this._popup.isShown) {
                this._popup.show();
            }
        }
        _onKeyDown(e) {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                if (!this._popup.isShown) {
                    this._rebuild(this._editable ? "" : "");
                    this._popup.show();
                }
                this._popup._focusItem(0);
            } else if (e.key === "Enter" && this._popup.isShown && this._editable) {
                const first = this._popup.items[0];
                if (first) {
                    e.preventDefault();
                    first.action.trigger();
                }
            }
        }
        _onOptionSelect(option) {
            this.value = option.value;
            this._popup.hide();
            this.sendEvent("change", this.value);
        }
    }

    class MultiComboBox extends gn.ui.input.ComboBox {
        constructor(placeholder = "", nonEditable = false, classList = "") {
            super(placeholder, true, classList);
            this._popup.closeOnSelect = false;
            this._value = [];
        }
        _isMulti() {
            return true;
        }
        _isSelected(v) {
            return gn.lang.Var.isArray(this._value) && this._value.includes(v);
        }
        get value() {
            return this._value;
        }
        set value(val) {
            if (!Array.isArray(val)) {
                throw new TypeError("Value for MultiComboBox must be an array");
            }
            this._value = val;
            const opts = this._options.filter(a => val.includes(a.value));
            this.text = opts.map(o => o.label || o.value).join(", ");
            this._syncSelection();
        }
        _onOptionSelect(option) {
            if (this._value.includes(option.value)) {
                this.value = this._value.filter(v => v !== option.value);
            } else {
                this.value = this._value.concat(option.value);
            }
            this.sendEvent("change", this.value);
        }
    }

    /** On/off switch. Events: change (data: checked) */
    class Switch extends gn.ui.basic.Widget {
        constructor(checked, classList) {
            super(null, "label", classList);
            this.addClass("gn-switch");
            this._input = new gn.ui.input.CheckBox(checked);
            this._input.setAttribute("role", "switch");
            this.add(this._input);
            this._span = new gn.ui.basic.Widget(null, "span", "gn-switch-slider");
            this.add(this._span);
            this.checked = checked || false;
            this._input.addEventListener("change", (e) => {
                e.stopPropagation();
                this.sendEvent("change", this.checked);
            }, this);
        }
        set checked(value) {
            this._input.value = value;
        }
        get checked() {
            return this._input.value;
        }
        set value(value) {
            this.checked = value;
        }
        get value() {
            return this.checked;
        }
        set disabled(value) {
            super.disabled = value;
            this._input.disabled = value;
        }
        get disabled() {
            return super.disabled;
        }
    }
}