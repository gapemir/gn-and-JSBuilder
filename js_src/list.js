namespace gn.ui.list {
    /**
     * Tree list over a gn.model tree model, with collapsible groups, selection and optional search.
     *
     *   let list = new gn.ui.list.List({ search: true });
     *   list.model = new gn.model.TreeModel();
     *   list.model.setData([{ id: 1, title: "Fruit", subitems: [{ id: 2, title: "Apple" }] }]);
     *
     * Rendering is done by renderers (itemRenderer for items, titleRenderer for groups). Widgets are reused
     * while filtering and sorting.
     * Events: groupOpened (id), groupClosed (id), selectionChanged (ids), itemActivated (id, double click/Enter)
     */
    class List extends gn.ui.container.Column {
        constructor(options = {}) {
            super("gn-list");
            this._opts = globalThis.Object.assign({
                search: false,
                searchPlaceholder: null,
                expandOnSearch: true,
                selectionMode: "single",
                animate: true,
                emptyText: this.tr("NO_ITEMS"),
                noResultsText: this.tr("NO_RESULTS"),
            }, options);
            this._model = null;
            this._view = null;
            this._ownProxy = null;
            this._items = new Map();   // index -> element
            this._groups = new Map();  // index -> Group (container of children)
            this._opened = new Set();
            this._itemRenderer = new gn.ui.list.ItemRenderer();
            this._titleRenderer = new gn.ui.list.TitleRenderer();
            this._renderScheduled = false;

            this._selection = this.own(new gn.model.SelectionModel(this._opts.selectionMode));
            this._selection.addEventListener("selectionChanged", this._onSelectionChanged, this);

            if (this._opts.search) {
                this._searchBar = new gn.ui.control.SearchBar(this._opts.searchPlaceholder);
                this._searchBar.addEventListener("search", e => this.filter(e.data), this);
                this.add(this._searchBar);
            }
            this._root = new gn.ui.list.Group(null);
            this._root.addClass("gn-list-root");
            this.add(this._root);
            this._empty = new gn.ui.basic.Label("", "gn-list-empty");
            this._empty.exclude();
            this.add(this._empty);
            this.focusable = true;
            this.addEventListener("keydown", this._onKeyDown, this);
        }
        set itemRenderer(value) {
            this._itemRenderer = value;
            this._rebuild();
        }
        get itemRenderer() {
            return this._itemRenderer;
        }
        set titleRenderer(value) {
            this._titleRenderer = value;
            this._rebuild();
        }
        get titleRenderer() {
            return this._titleRenderer;
        }
        get selection() {
            return this._selection;
        }
        get searchBar() {
            return this._searchBar || null;
        }
        get model() {
            return this._model;
        }
        /** the model rendered (the filter/sort proxy) */
        get viewModel() {
            return this._view;
        }
        set model(value) {
            if (!(value instanceof gn.model.AbstractTreeModel)) {
                throw new TypeError("Wrong model type");
            }
            if (this._view) {
                for (const t of gn.ui.list.List._EVENTS) {
                    this._view.removeEventListener(t, this._onModelEvent, this);
                }
            }
            if (this._ownProxy) {
                this._ownProxy.dispose();
                this._ownProxy = null;
            }
            this._model = value;
            if (value instanceof gn.model.FilterSortTreeModel) {
                this._view = value;
            } else {
                this._ownProxy = new gn.model.FilterSortTreeModel(value);
                this._ownProxy.groupsFirst = false;
                this._view = this._ownProxy;
            }
            for (const t of gn.ui.list.List._EVENTS) {
                this._view.addEventListener(t, this._onModelEvent, this);
            }
            this._rebuild();
        }
        _destructor() {
            if (this._ownProxy) {
                this._ownProxy.dispose();
            }
        }
        /** filters the list (string searched in title/name/display), null/"" = all */
        filter(text) {
            if (!this._view) {
                return;
            }
            if (this._searchBar && this._searchBar.text !== (text || "")) {
                this._searchBar.text = text || "";
            }
            if (this._view.filterKeys && !this._view.filterKeys.includes("title")) {
                this._view.filterKeys = this._view.filterKeys.concat("title");
            }
            this._view.applyFilter(text || null);
        }
        sort(criteria) {
            if (this._view) {
                this._view.applySort(criteria);
            }
        }
        get filtering() {
            return !!(this._view && this._view._isFiltering && this._view._isFiltering());
        }
        isOpen(index) {
            return this._opened.has(index) || (this.filtering && this._opts.expandOnSearch);
        }
        openGroup(e) {
            const id = e instanceof gn.event.Event ? e.data : e;
            this._openGroup(id);
        }
        _openGroup(id = null) {
            if (id === null || id === undefined) {
                return;
            }
            for (const p of this._view.path(id)) {
                this._opened.add(p);
            }
            this._render();
            const g = this._groups.get(id);
            if (g && this._opts.animate) {
                g.animate("expand", { channel: "toggle" });
            }
            this.sendEvent("groupOpened", id);
        }
        closeGroup(id) {
            if (!this._opened.has(id)) {
                return;
            }
            const g = this._groups.get(id);
            const done = () => {
                this._opened.delete(id);
                this._render();
                this.sendEvent("groupClosed", id);
            };
            if (g && this._opts.animate && g.isSeen()) {
                g.animate("collapse", { channel: "toggle" }).then(ok => ok && !this.disposed && done());
            } else {
                done();
            }
        }
        _toggleGroup(id) {
            if (this.isOpen(id) && this._opened.has(id)) {
                this.closeGroup(id);
            } else {
                this._openGroup(id);
            }
        }
        expandAll() {
            for (const idx of this._view.descendants(null)) {
                if (this._view.data(idx, gn.model.Model.DataType.type) === gn.model.Model.Type.group) {
                    this._opened.add(idx);
                }
            }
            this._render();
        }
        collapseAll() {
            this._opened.clear();
            this._render();
        }
        /** widget rendered for index (or null) */
        itemWidget(index) {
            return this._items.get(index) || null;
        }
        _onModelEvent(e) {
            switch (e.type) {
                case "dataChanged": {
                    const el = this._items.get(e.data.index);
                    if (el) {
                        this._getRenderer(e.data.index).updateElement(el, this._createDataForRenderer(e.data.index), e.data.key);
                    }
                    return;
                }
                case "reset":
                case "dataSet":
                    this._opened.clear();
                    this._selection.clear();
                    this._rebuild();
                    return;
                case "beforeDataRemoved":
                    return;
                case "dataRemoved":
                    this._opened.delete(e.data);
                    this._selection.deselect(e.data);
                    break;
            }
            this._scheduleRender();
        }
        _scheduleRender() {
            this._render();
        }
        _rebuild() {
            for (const [idx, el] of this._items) {
                this._getRendererForElement(el).disposeElement(el);
            }
            this._items.clear();
            for (const g of this._groups.values()) {
                g.dispose();
            }
            this._groups.clear();
            this._render();
        }
        _render() {
            if (!this._view || this._disposed) {
                return;
            }
            const seen = new Set();
            const seenGroups = new Set();
            this._renderInto(null, this._root, 0, seen, seenGroups);
            for (const [idx, el] of Array.from(this._items)) {
                if (!seen.has(idx)) {
                    this._items.delete(idx);
                    this._getRendererForElement(el).disposeElement(el);
                }
            }
            for (const [idx, g] of Array.from(this._groups)) {
                if (!seenGroups.has(idx)) {
                    this._groups.delete(idx);
                    g.dispose();
                }
            }
            const empty = seen.size === 0;
            this._empty.text = this.filtering ? this._opts.noResultsText : this._opts.emptyText;
            this._empty.visibility = empty ? "visible" : "excluded";
        }
        _renderInto(parent, container, level, seen, seenGroups) {
            const view = this._view;
            const n = view.rowCount(parent);
            let pos = 0;
            for (let i = 0; i < n; i++) {
                const idx = view.index(i, parent);
                seen.add(idx);
                let el = this._items.get(idx);
                const data = this._createDataForRenderer(idx, level);
                const renderer = this._getRenderer(idx);
                if (!el) {
                    el = renderer.createElement(data);
                    el._list = this;
                    el._listRenderer = renderer;
                    el._listIndex = idx;
                    el.addClass("gn-list-item");
                    el.setAttribute("role", "treeitem");
                    el.addEventListener("click", (e) => this._onItemClick(idx, e), this);
                    el.addEventListener("dblclick", () => this.sendEvent("itemActivated", idx), this);
                    this._items.set(idx, el);
                }
                renderer.updateElement(el, data);
                el.toggleClass("gn-selected", this._selection.isSelected(idx));
                el.setStyle("--gn-list-level", level);
                if (container.indexOf(el) !== pos) {
                    container.addAt(el, pos);
                }
                pos++;
                if (data.type === gn.model.Model.Type.group) {
                    let g = this._groups.get(idx);
                    if (!g) {
                        g = new gn.ui.list.Group(idx);
                        this._groups.set(idx, g);
                    }
                    g.level = level + 1;
                    seenGroups.add(idx);
                    if (container.indexOf(g) !== pos) {
                        container.addAt(g, pos);
                    }
                    pos++;
                    const open = this.isOpen(idx);
                    el.setAttribute("aria-expanded", open ? "true" : "false");
                    if (open) {
                        g.show();
                        this._renderInto(idx, g, level + 1, seen, seenGroups);
                    } else {
                        g.exclude();
                    }
                }
            }
            // anything after pos in this container that was not placed again is stale
            for (const child of container.children.slice(pos)) {
                const isItem = child._listIndex !== undefined && this._items.get(child._listIndex) === child && seen.has(child._listIndex);
                const isGroup = child instanceof gn.ui.list.Group && this._groups.get(child.id) === child && seenGroups.has(child.id);
                if (!isItem && !isGroup) {
                    container.remove(child);
                }
            }
        }
        _onItemClick(idx, e) {
            const isGroup = this._view.data(idx, gn.model.Model.DataType.type) === gn.model.Model.Type.group;
            if (isGroup) {
                this._toggleGroup(idx);
            }
            if (e.ctrlKey || e.metaKey) {
                this._selection.toggle(idx);
            } else {
                this._selection.select(idx);
            }
        }
        _onSelectionChanged() {
            for (const [idx, el] of this._items) {
                el.toggleClass("gn-selected", this._selection.isSelected(idx));
                el.setAttribute("aria-selected", this._selection.isSelected(idx) ? "true" : "false");
            }
            this.sendEvent("selectionChanged", this._selection.selected);
        }
        _visibleOrder() {
            const out = [];
            const walk = (parent) => {
                const n = this._view.rowCount(parent);
                for (let i = 0; i < n; i++) {
                    const idx = this._view.index(i, parent);
                    out.push(idx);
                    if (this._view.data(idx, gn.model.Model.DataType.type) === gn.model.Model.Type.group && this.isOpen(idx)) {
                        walk(idx);
                    }
                }
            };
            walk(null);
            return out;
        }
        _onKeyDown(e) {
            if (e.nativeTarget && e.nativeTarget.tagName === "INPUT") {
                return;
            }
            const order = this._visibleOrder();
            if (!order.length) {
                return;
            }
            const cur = this._selection.current;
            const i = order.indexOf(cur);
            let handled = true;
            switch (e.key) {
                case "ArrowDown":
                    this._selection.select(order[Math.min(order.length - 1, i + 1)]);
                    break;
                case "ArrowUp":
                    this._selection.select(order[Math.max(0, i - 1)]);
                    break;
                case "ArrowRight":
                    if (cur !== null && this._groups.has(cur)) {
                        this._openGroup(cur);
                    }
                    break;
                case "ArrowLeft":
                    if (cur !== null && this._opened.has(cur)) {
                        this.closeGroup(cur);
                    } else if (cur !== null && this._view.parent(cur) !== null) {
                        this._selection.select(this._view.parent(cur));
                    }
                    break;
                case "Enter":
                    if (cur !== null) {
                        this.sendEvent("itemActivated", cur);
                    }
                    break;
                default:
                    handled = false;
            }
            if (handled) {
                e.preventDefault();
                const el = this._items.get(this._selection.current);
                if (el) {
                    el.element.scrollIntoView({ block: "nearest" });
                }
            }
        }
        _getRenderer(idx) {
            const type = this._view.data(idx, gn.model.Model.DataType.type);
            return type === gn.model.Model.Type.group ? this._titleRenderer : this._itemRenderer;
        }
        _getRendererForElement(el) {
            return el._listRenderer || this._itemRenderer;
        }
        _createDataForRenderer(idx, level = 0) {
            const view = this._view;
            return {
                index: idx,
                level,
                opened: this.isOpen(idx),
                data: view.data(idx, gn.model.Model.DataType.all),
                text: view.data(idx, gn.model.Model.DataType.display),
                type: view.data(idx, gn.model.Model.DataType.type),
                selected: this._selection.isSelected(idx),
                query: this.filtering && gn.lang.Var.isString(view.filter) ? String(view.filter) : null,
            };
        }
    }
    List._EVENTS = ["dataSet", "dataAdded", "reset", "beforeDataRemoved", "dataRemoved", "dataChanged", "dataMoved", "decorationChanged"];

    class Group extends gn.ui.container.Column {
        constructor(id) {
            super("gn-list-group");
            this._id = id;
            this._level = 0;
            this.setAttribute("role", id === null ? "tree" : "group");
        }
        get id() {
            return this._id;
        }
        get level() {
            return this._level;
        }
        set level(value) {
            this._level = value;
            this.setStyle("--gn-list-group-level", value);
        }
    }

    class Renderer {
        createElement(data) {
            throw new TypeError("Abstract class");
        }
        updateElement(element, data, key) {
            throw new TypeError("Abstract class");
        }
        disposeElement(element) {
            element.dispose();
        }
        /** label text with the searched words wrapped in <mark> */
        static highlight(label, text, query) {
            text = gn.lang.Var.isNull(text) ? "" : String(text);
            if (!query) {
                label.element.textContent = text;
                return;
            }
            const words = gn.lang.String.normalize(query).split(/\s+/).filter(w => w);
            const norm = gn.lang.String.normalize(text);
            const marks = new Array(text.length).fill(false);
            for (const w of words) {
                let i = norm.indexOf(w);
                while (i >= 0) {
                    for (let k = i; k < i + w.length && k < marks.length; k++) {
                        marks[k] = true;
                    }
                    i = norm.indexOf(w, i + w.length);
                }
            }
            const el = label.element;
            el.replaceChildren();
            let i = 0;
            while (i < text.length) {
                const m = marks[i];
                let j = i;
                while (j < text.length && marks[j] === m) {
                    j++;
                }
                const part = text.slice(i, j);
                if (m) {
                    const mark = document.createElement("mark");
                    mark.textContent = part;
                    el.appendChild(mark);
                } else {
                    el.appendChild(document.createTextNode(part));
                }
                i = j;
            }
        }
        static _iconOf(data) {
            const icon = data.data && data.data.icon;
            if (!icon) {
                return null;
            }
            if (gn.lang.Var.isString(icon)) {
                return { size: 14, iconName: String(icon), iconSet: ["fa-solid"] };
            }
            return icon;
        }
    }

    class ItemRenderer extends gn.ui.list.Renderer {
        createElement(data) {
            const el = new gn.ui.container.Row("gn-list-row");
            el.icon = new gn.ui.basic.Icon(14, null, ["fa-solid"]);
            el.icon.addClass("gn-list-icon");
            el.add(el.icon);
            el.label = new gn.ui.basic.Label("", "gn-list-label");
            el.add(el.label);
            return el;
        }
        updateElement(element, data) {
            const d = data.data || {};
            gn.ui.list.Renderer.highlight(element.label, d.title ?? data.text, data.query);
            const icon = gn.ui.list.Renderer._iconOf(data);
            element.icon.visibility = icon ? "visible" : "excluded";
            if (icon) {
                element.icon.size = icon.size || 14;
                element.icon.iconSet = icon.iconSet || ["fa-solid"];
                element.icon.iconName = icon.iconName;
            }
        }
    }

    class TitleRenderer extends gn.ui.list.Renderer {
        createElement(data) {
            const el = new gn.ui.container.Row("gn-list-row gn-list-title");
            el.expandIcon = new gn.ui.basic.Icon(11, "fa-chevron-right", ["fa-solid"]);
            el.expandIcon.addClass("gn-list-expand");
            el.add(el.expandIcon);
            el.icon = new gn.ui.basic.Icon(14, null, ["fa-solid"]);
            el.icon.addClass("gn-list-icon");
            el.add(el.icon);
            el.label = new gn.ui.basic.Label("", "gn-list-label");
            el.add(el.label);
            return el;
        }
        updateElement(element, data) {
            const d = data.data || {};
            gn.ui.list.Renderer.highlight(element.label, d.title ?? data.text, data.query);
            const icon = gn.ui.list.Renderer._iconOf(data);
            element.icon.visibility = icon ? "visible" : "excluded";
            if (icon) {
                element.icon.size = icon.size || 14;
                element.icon.iconSet = icon.iconSet || ["fa-solid"];
                element.icon.iconName = icon.iconName;
            }
            element.toggleClass("gn-opened", !!data.opened);
        }
    }
}