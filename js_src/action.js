namespace gn.core {
    /**
     * Something the user can trigger (menu entry, toolbar button, shortcut).
     * Events: triggered, toggled (data: state), changed (any property changed)
     */
    class Action extends gn.core.Object {
        constructor(id, label = null, icon = null) {
            super();
            this._id = id;
            this._label = label;
            this._checkable = false;
            this._icon = icon;
            this._enabled = true;
            this._hidden = false;
            this._toggleState = false;
            this._actions = [];
            this._shortcut = null;
            this._removeShortcut = null;
            this._separator = false;
            if (icon) {
                this.own(icon);
            }
        }
        _destructor() {
            if (this._removeShortcut) {
                this._removeShortcut();
                this._removeShortcut = null;
            }
        }
        /** an action that is rendered as a separator line in menus */
        static separator() {
            const a = new gn.core.Action("-");
            a._separator = true;
            return a;
        }
        get separator() {
            return this._separator;
        }
        get id() {
            return this._id;
        }
        set label(label) {
            this._label = label;
            this.sendEvent("changed", "label");
        }
        get label() {
            return this._label;
        }
        set enabled(enabled) {
            this._enabled = !!enabled;
            this.sendEvent("changed", "enabled");
        }
        get enabled() {
            return this._enabled;
        }
        set hidden(hidden) {
            this._hidden = !!hidden;
            this.sendEvent("changed", "hidden");
        }
        get hidden() {
            return this._hidden;
        }
        set checkable(value) {
            this._checkable = !!value;
            this.sendEvent("changed", "checkable");
        }
        get checkable() {
            return this._checkable;
        }
        set actions(value) {
            this._actions = value || [];
            this.sendEvent("changed", "actions");
        }
        get actions() {
            return this._actions;
        }
        get hasSubActions() {
            return this._actions.length > 0;
        }
        get toggleState() {
            return this._toggleState;
        }
        set toggleState(value) {
            value = !!value;
            if (value !== this._toggleState) {
                this._toggleState = value;
                this.sendEvent("toggled", value);
                this.sendEvent("changed", "toggleState");
            }
        }
        get checked() {
            return this._toggleState;
        }
        set checked(value) {
            this.toggleState = value;
        }
        set icon(icon) {
            this._icon = icon;
            if (icon) {
                this.own(icon);
            }
            this.sendEvent("changed", "icon");
        }
        get icon() {
            return this._icon;
        }
        /** keyboard shortcut, e.g. "ctrl+s". Triggers the action globally while it is enabled. */
        set shortcut(value) {
            if (this._removeShortcut) {
                this._removeShortcut();
                this._removeShortcut = null;
            }
            this._shortcut = value || null;
            if (this._shortcut) {
                this._removeShortcut = gn.event.manager.KeyManager.addShortcut(this._shortcut, () => {
                    if (this._enabled && !this._hidden) {
                        this.checkable ? this.toggle() : this.trigger();
                    }
                }, this);
            }
            this.sendEvent("changed", "shortcut");
        }
        get shortcut() {
            return this._shortcut;
        }
        addAction(action) {
            this._actions.push(action);
            this.sendEvent("changed", "actions");
        }
        addActions(actions) {
            this._actions = this._actions.concat(actions);
            this.sendEvent("changed", "actions");
        }
        toggle() {
            if (this._checkable && this._enabled) {
                this.toggleState = !this._toggleState;
                this.sendEvent("triggered", this._toggleState);
            }
        }
        trigger(data) {
            if (this._enabled) {
                this.sendEvent("triggered", data);
            }
        }
    }
}
