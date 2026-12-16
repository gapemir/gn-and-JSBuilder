namespace gn.model {
    /**
     * Interface of tree models used by gn.ui.list.List, gn.ui.tile.TileContainer and gn.ui.control.Breadcrumb.
     * Items are plain objects identified by their key (default "id"). null is the root.
     * Events: dataSet, reset, dataAdded (id), dataChanged ({index, key, value}), beforeDataRemoved (id),
     *         dataRemoved (id), dataMoved ({index, oldParent, newParent}), decorationChanged (filter/sort changed)
     */
    class AbstractTreeModel extends gn.core.Object {
        set key(value) {
            throw new TypeError("Abstract AbstractTreeModel::key");
        }
        set subKey(value) {
            throw new TypeError("Abstract AbstractTreeModel::subKey");
        }
        rowCount(parent = null) {
            throw new TypeError("Abstract AbstractTreeModel::rowCount");
        }
        index(row, parent = null) {
            throw new TypeError("Abstract AbstractTreeModel::index");
        }
        setDataFromFlat(data, parentKey) {
            throw new TypeError("Abstract AbstractTreeModel::setDataFromFlat");
        }
        setData(data) {
            throw new TypeError("Abstract AbstractTreeModel::setData");
        }
        insertRow(obj, row, parent = null) {
            throw new TypeError("Abstract AbstractTreeModel::insertRow");
        }
        changeData(index, key, value) {
            throw new TypeError("Abstract AbstractTreeModel::changeData");
        }
        moveRow(index, newParent, row) {
            throw new TypeError("Abstract AbstractTreeModel::moveRow");
        }
        removeData(index) {
            throw new TypeError("Abstract AbstractTreeModel::removeData");
        }
        data(index, role = gn.model.Model.DataType.display) {
            throw new TypeError("Abstract AbstractTreeModel::data");
        }
        reset() {
            throw new TypeError("Abstract AbstractTreeModel::reset");
        }
        parent(index) {
            throw new TypeError("Abstract AbstractTreeModel::parent");
        }
        children(index) {
            throw new TypeError("Abstract AbstractTreeModel::children");
        }
        has(index) {
            throw new TypeError("Abstract AbstractTreeModel::has");
        }
        /** list of ancestors from the root to index (index included) */
        path(index) {
            const out = [];
            let cur = index;
            const seen = new Set();
            while (cur !== null && cur !== undefined && this.has(cur) && !seen.has(cur)) {
                seen.add(cur);
                out.unshift(cur);
                cur = this.parent(cur);
            }
            return out;
        }
        /** all indexes under parent (depth first) */
        descendants(parent = null) {
            const out = [];
            const walk = (p) => {
                const n = this.rowCount(p);
                for (let i = 0; i < n; i++) {
                    const idx = this.index(i, p);
                    out.push(idx);
                    if (this.data(idx, gn.model.Model.DataType.type) === gn.model.Model.Type.group) {
                        walk(idx);
                    }
                }
            };
            walk(parent);
            return out;
        }
    }

    class TreeModel extends gn.model.AbstractTreeModel {
        constructor(autoIndex = false) {
            super();
            this._key = "id";
            this._subKey = "subitems";
            this._autoIndex = autoIndex;
            this._reset();
        }
        set key(value) {
            this._key = value;
        }
        get key() {
            return this._key;
        }
        set subKey(value) {
            this._subKey = value;
        }
        get subKey() {
            return this._subKey;
        }
        get count() {
            return this._data.size;
        }
        has(index) {
            return this._data.has(index);
        }
        rowCount(parent = null) {
            const c = this._children.get(gn.lang.Var.isNull(parent) ? null : parent);
            return c ? c.length : 0;
        }
        index(row, parent = null) {
            const c = this._children.get(gn.lang.Var.isNull(parent) ? null : parent);
            if (c && row >= 0 && row < c.length) {
                return c[row];
            }
            return null;
        }
        rowOf(index) {
            const c = this._children.get(this.parent(index));
            return c ? c.indexOf(index) : -1;
        }
        /**
         * @param {Array} data flat list of objects
         * @param {String} parentKey property holding the key of the parent (null/missing/unknown = root)
         */
        setDataFromFlat(data, parentKey) {
            this._reset();
            const items = Array.from(data || []);
            for (const obj of items) {
                this._checkIndex(obj);
                this._data.set(obj[this._key], obj);
                if (gn.lang.Var.isArray(obj[this._subKey]) || obj.type === gn.model.Model.Type.group) {
                    this._children.set(obj[this._key], []);
                }
            }
            for (const obj of items) {
                const id = obj[this._key];
                let parent = obj[parentKey];
                if (gn.lang.Var.isNull(parent) || parent === "" || !this._data.has(parent) || parent === id) {
                    parent = null;
                }
                if (!this._children.has(parent)) {
                    this._children.set(parent, []);
                }
                this._children.get(parent).push(id);
                this._parent.set(id, parent);
            }
            this.sendEvent("dataSet");
        }
        setData(data) {
            this._reset();
            this._setData(data, null);
            this.sendEvent("dataSet");
        }
        _setData(data, parent) {
            if (!gn.lang.Var.isArray(data)) {
                return;
            }
            this._ensureChildMapping(parent);
            for (const obj of data) {
                this._checkIndex(obj);
                const id = obj[this._key];
                this._data.set(id, obj);
                this._children.get(parent).push(id);
                this._parent.set(id, parent);
                if (gn.lang.Var.isArray(obj[this._subKey]) || obj.type === gn.model.Model.Type.group) {
                    this._ensureChildMapping(id);
                    this._setData(obj[this._subKey], id);
                }
            }
        }
        insertRow(obj, row, parent = null) {
            if (gn.lang.Var.isNull(obj)) {
                throw new Error("Data cannot be null");
            }
            parent = gn.lang.Var.isNull(parent) || parent === "" ? null : parent;
            if (parent !== null && !this._data.has(parent)) {
                throw new Error("Parent " + parent + " does not exist");
            }
            this._checkIndex(obj);
            this._ensureChildMapping(parent);
            const list = this._children.get(parent);
            if (gn.lang.Var.isNull(row) || row < 0 || row > list.length) {
                row = list.length;
            }
            const id = obj[this._key];
            this._data.set(id, obj);
            list.splice(row, 0, id);
            this._parent.set(id, parent);
            if (gn.lang.Var.isArray(obj[this._subKey]) || obj.type === gn.model.Model.Type.group) {
                this._ensureChildMapping(id);
                const sub = obj[this._subKey];
                if (gn.lang.Var.isArray(sub) && sub.length) {
                    this._setData(sub, id);
                }
            }
            this.sendEvent("dataAdded", id);
            return id;
        }
        changeData(index, key, value) {
            if (gn.lang.Var.isNull(index)) {
                throw new Error("Data identifier cannot be null");
            }
            if (!this._data.has(index)) {
                throw new Error("Data with this id doesn't exist");
            }
            this._data.get(index)[key] = value;
            this.sendEvent("dataChanged", { index, key, value });
        }
        /** moves index under newParent at position row (end if omitted) */
        moveRow(index, newParent = null, row = null) {
            if (!this._data.has(index)) {
                throw new Error("Data with this id doesn't exist");
            }
            newParent = gn.lang.Var.isNull(newParent) ? null : newParent;
            for (let p = newParent; p !== null; p = this._parent.get(p)) {
                if (p === index) {
                    throw new Error("Cannot move an item into itself");
                }
            }
            const oldParent = this._parent.get(index);
            gn.lang.Array.remove(this._children.get(oldParent), index);
            this._ensureChildMapping(newParent);
            const list = this._children.get(newParent);
            if (gn.lang.Var.isNull(row) || row < 0 || row > list.length) {
                row = list.length;
            }
            list.splice(row, 0, index);
            this._parent.set(index, newParent);
            this.sendEvent("dataMoved", { index, oldParent, newParent });
        }
        removeData(index) {
            if (gn.lang.Var.isNull(index) || !this._data.has(index)) {
                throw new Error("Data item does not exist");
            }
            this.sendEvent("beforeDataRemoved", index);
            const parent = this._parent.get(index);
            const list = this._children.get(parent);
            if (list) {
                gn.lang.Array.remove(list, index);
            }
            this._removeData(index);
            this.sendEvent("dataRemoved", index);
        }
        _removeData(index) {
            const children = this._children.get(index);
            if (children) {
                for (const c of children.slice()) {
                    this._removeData(c);
                }
            }
            this._children.delete(index);
            this._parent.delete(index);
            this._data.delete(index);
        }
        data(index, role = gn.model.Model.DataType.display) {
            if (gn.lang.Var.isNull(index)) {
                throw new Error("Data identifier cannot be null");
            }
            const obj = this._data.get(index);
            if (obj === undefined) {
                return null;
            }
            switch (role) {
                case gn.model.Model.DataType.display:
                    return gn.lang.Var.isNull(obj.display) ? (obj.name ?? obj.title ?? obj[this._key]) : obj.display;
                case gn.model.Model.DataType.type:
                    return (this._children.has(index) || obj.type === gn.model.Model.Type.group) ? gn.model.Model.Type.group : gn.model.Model.Type.item;
                case gn.model.Model.DataType.all:
                    return obj;
                default:
                    throw new Error("Invalid role");
            }
        }
        reset() {
            this._reset();
            this.sendEvent("reset");
        }
        _reset() {
            this._data = new Map();
            this._children = new Map([[null, []]]);
            this._parent = new Map();
        }
        _ensureChildMapping(index) {
            if (!this._children.has(index)) {
                this._children.set(index, []);
            }
        }
        _checkIndex(data) {
            if (gn.lang.Var.isNull(data[this._key])) {
                if (this._autoIndex) {
                    data[this._key] = gn.util.UUID.new();
                } else {
                    throw new Error("Data item does not have identifier (" + this._key + ")");
                }
            } else if (this._data.has(data[this._key]) && this._data.get(data[this._key]) !== data) {
                if (this._autoIndex) {
                    data[this._key] = gn.util.UUID.new();
                } else {
                    throw new Error("Every item must have a unique id, duplicate: " + data[this._key]);
                }
            }
        }
        parent(index) {
            const p = this._parent.get(index);
            return p === undefined ? null : p;
        }
        children(index) {
            return this._children.get(gn.lang.Var.isNull(index) ? null : index);
        }
        /** indexes of all items for which predicate(data) is true */
        find(predicate) {
            const out = [];
            for (const [id, obj] of this._data) {
                if (predicate(obj, id)) {
                    out.push(id);
                }
            }
            return out;
        }
    }

    class TableModel extends gn.core.Object {
        constructor() {
            super();
            throw new TypeError("Not implemented yet");
        }
    }

    /**
     * Filters and sorts another tree model without changing it.
     *
     *   let model = new gn.model.FilterSortTreeModel(new gn.model.TreeModel());
     *   model.applyFilter("holiday photo");           // all words, case and accent insensitive, in filterKeys
     *   model.applyFilter({ name: "abc" });            // per key
     *   model.filterCB = (data, filter) => ...;        // custom
     *   model.applySort([{ name: true }]);             // ascending by name, more objects = secondary keys
     *   model.applySort(null); model.applyFilter(null) // off
     *
     * Groups stay visible if they match or contain a match. Contents of a matching group stay visible
     * (showChildrenOfMatchingGroups). Groups are sorted before items (groupsFirst).
     */
    class FilterSortTreeModel extends gn.model.AbstractTreeModel {
        constructor(model) {
            super();
            this._source = null;
            this._mapping = null;
            this._filterCB = null;
            this._filter = null;
            this._sortCB = null;
            this._sort = null;
            this._filterKeys = ["display", "name", "title"];
            this._groupsFirst = true;
            this._showChildrenOfMatchingGroups = true;
            this._matchCount = 0;
            this._events = ["reset", "dataSet", "dataChanged", "beforeDataRemoved", "dataRemoved", "dataAdded", "dataMoved"];
            this.sourceModel = model;
        }
        get sourceModel() {
            return this._source;
        }
        set sourceModel(value) {
            if (this._source) {
                for (const type of this._events) {
                    this._source.removeEventListener(type, this._onSourceEvent, this);
                }
            }
            this._source = value || null;
            if (this._source) {
                for (const type of this._events) {
                    this._source.addEventListener(type, this._onSourceEvent, this);
                }
            }
            this._recompute();
        }
        set filterCB(value) {
            this._filterCB = value;
        }
        set sortCB(value) {
            this._sortCB = value;
        }
        /** keys searched by a string filter */
        set filterKeys(value) {
            this._filterKeys = value;
        }
        get filterKeys() {
            return this._filterKeys;
        }
        set groupsFirst(value) {
            this._groupsFirst = !!value;
            this._applyFilterSort();
        }
        set showChildrenOfMatchingGroups(value) {
            this._showChildrenOfMatchingGroups = !!value;
            this._applyFilterSort();
        }
        get filter() {
            return this._filter;
        }
        get sort() {
            return this._sort;
        }
        get active() {
            return this._isFiltering() || !gn.lang.Var.isNull(this._sort) || this._groupsFirstActive();
        }
        /** number of items (not groups) that matched the filter */
        get matchCount() {
            return this._matchCount;
        }
        _isFiltering() {
            if (gn.lang.Var.isNull(this._filter)) {
                return false;
            }
            if (gn.lang.Var.isString(this._filter)) {
                return String(this._filter).trim().length > 0;
            }
            return true;
        }
        _groupsFirstActive() {
            return this._groupsFirst && !gn.lang.Var.isNull(this._sort);
        }
        /**
         * @param {String|Object} value string = search in filterKeys, object = { key: text }, null = off
         */
        applyFilter(value) {
            this._filter = value === "" ? null : value;
            this._applyFilterSort();
        }
        /**
         * @param {Array<Object>|Object} value [{ name: true }, { createdAt: false }] true = ascending; null = off
         */
        applySort(value) {
            if (gn.lang.Var.isObject(value)) {
                value = [value];
            }
            this._sort = value;
            this._applyFilterSort();
        }
        _applyFilterSort() {
            this._recompute();
            this.sendEvent("decorationChanged");
        }
        _onSourceEvent(e) {
            if (e.type !== "beforeDataRemoved") {
                this._recompute();
            }
            if (e.type === "dataChanged" && this.active) {
                // a change may move the item or hide it
                this.sendEvent("dataChanged", e.data);
                this.sendEvent("decorationChanged");
                return;
            }
            this.sendEvent(e.type, e.data);
        }
        /** true if the item itself matched the current filter (not only something inside it) */
        matches(index) {
            return !this._isFiltering() || (this._selfMatches ? this._selfMatches.has(index) : false);
        }
        _recompute() {
            this._matchCount = 0;
            this._selfMatches = new Set();
            if (!this._source || !this.active) {
                this._mapping = null;
                return;
            }
            this._mapping = new Map();
            const filtering = this._isFiltering();
            this._build(null, filtering, false);
            if (!gn.lang.Var.isNull(this._sort)) {
                for (const list of this._mapping.values()) {
                    this._sortList(list);
                }
            }
        }
        /** fills mapping for parent, returns true if anything inside matched */
        _build(parent, filtering, ancestorMatched) {
            const src = this._source;
            const list = [];
            this._mapping.set(parent, list);
            const n = src.rowCount(parent);
            let any = false;
            for (let i = 0; i < n; i++) {
                const idx = src.index(i, parent);
                const isGroup = src.data(idx, gn.model.Model.DataType.type) === gn.model.Model.Type.group;
                let accept = !filtering || ancestorMatched;
                let selfMatch = false;
                if (filtering && !ancestorMatched) {
                    selfMatch = this._matches(src.data(idx, gn.model.Model.DataType.all), idx);
                    accept = selfMatch;
                    if (selfMatch) {
                        this._selfMatches.add(idx);
                    }
                }
                if (isGroup) {
                    const inside = this._build(idx, filtering, ancestorMatched || (selfMatch && this._showChildrenOfMatchingGroups));
                    accept = accept || inside;
                } else if (accept && filtering) {
                    this._matchCount++;
                }
                if (accept) {
                    list.push(idx);
                    any = true;
                }
            }
            return any;
        }
        _matches(data, idx) {
            if (this._filterCB) {
                return !!this._filterCB.call(this, data, this._filter, idx);
            }
            return this._defaultFilter(data, this._filter);
        }
        _defaultFilter(data, filter) {
            if (!data) {
                return false;
            }
            if (gn.lang.Var.isString(filter)) {
                const text = this._filterKeys.map(k => data[k]).filter(v => !gn.lang.Var.isNull(v)).join(" ");
                return gn.lang.String.matches(text, filter);
            }
            for (const key in filter) {
                if (!gn.lang.String.matches(data[key], filter[key])) {
                    return false;
                }
            }
            return true;
        }
        _sortList(list) {
            const src = this._source;
            const T = gn.model.Model;
            const decorated = list.map((idx, i) => ({
                idx, i,
                data: src.data(idx, T.DataType.all),
                group: src.data(idx, T.DataType.type) === T.Type.group,
            }));
            decorated.sort((a, b) => {
                if (this._groupsFirst && a.group !== b.group) {
                    return a.group ? -1 : 1;
                }
                let r = this._sortCB ? this._sortCB.call(this, a.data, b.data, this._sort) : this._defaultSort(a.data, b.data, this._sort);
                return r || (a.i - b.i); // stable
            });
            for (let i = 0; i < list.length; i++) {
                list[i] = decorated[i].idx;
            }
        }
        _defaultSort(dataA, dataB, sort) {
            if (!gn.lang.Var.isArray(sort)) {
                return 0;
            }
            for (const sortObj of sort) {
                for (const key in sortObj) {
                    const dir = sortObj[key] ? 1 : -1;
                    const r = gn.model.FilterSortTreeModel.compare(dataA[key], dataB[key]);
                    if (r) {
                        return r * dir;
                    }
                }
            }
            return 0;
        }
        /** compares numbers numerically, strings naturally ("file2" < "file10"), null last */
        static compare(a, b) {
            const an = gn.lang.Var.isNull(a) || a === "";
            const bn = gn.lang.Var.isNull(b) || b === "";
            if (an || bn) {
                return an === bn ? 0 : (an ? 1 : -1);
            }
            if (typeof a === "number" && typeof b === "number") {
                return a - b;
            }
            if (typeof a === "boolean" || typeof b === "boolean") {
                return (a ? 1 : 0) - (b ? 1 : 0);
            }
            if (a instanceof Date && b instanceof Date) {
                return a - b;
            }
            return gn.model.FilterSortTreeModel._collator.compare(String(a), String(b));
        }
        // model interface
        set key(value) {
            this._source.key = value;
        }
        get key() {
            return this._source.key;
        }
        set subKey(value) {
            this._source.subKey = value;
        }
        has(index) {
            if (!this._mapping) {
                return this._source ? this._source.has(index) : false;
            }
            if (!this._source.has(index)) {
                return false;
            }
            const p = this._source.parent(index);
            const list = this._mapping.get(p);
            return !!list && list.includes(index);
        }
        rowCount(parent = null) {
            parent = gn.lang.Var.isNull(parent) ? null : parent;
            if (!this._mapping) {
                return this._source ? this._source.rowCount(parent) : 0;
            }
            const list = this._mapping.get(parent);
            return list ? list.length : 0;
        }
        index(row, parent = null) {
            parent = gn.lang.Var.isNull(parent) ? null : parent;
            if (!this._mapping) {
                return this._source ? this._source.index(row, parent) : null;
            }
            const list = this._mapping.get(parent);
            return list && row >= 0 && row < list.length ? list[row] : null;
        }
        setDataFromFlat(...args) {
            return this._source ? this._source.setDataFromFlat(...args) : null;
        }
        setData(data) {
            return this._source ? this._source.setData(data) : null;
        }
        changeData(index, key, value) {
            return this._source ? this._source.changeData(index, key, value) : null;
        }
        data(index, role) {
            return this._source ? this._source.data(index, role) : null;
        }
        reset() {
            return this._source ? this._source.reset() : null;
        }
        insertRow(...args) {
            return this._source ? this._source.insertRow(...args) : null;
        }
        moveRow(...args) {
            return this._source ? this._source.moveRow(...args) : null;
        }
        removeData(index) {
            return this._source ? this._source.removeData(index) : null;
        }
        parent(index) {
            return this._source ? this._source.parent(index) : null;
        }
        children(index) {
            if (!this._mapping) {
                return this._source ? this._source.children(index) : null;
            }
            return this._mapping.get(gn.lang.Var.isNull(index) ? null : index);
        }
        find(predicate) {
            return this._source ? this._source.find(predicate).filter(i => this.has(i)) : [];
        }
    }
    FilterSortTreeModel._collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

    /**
     * Selected indexes of a view. mode: "single" | "multi" | "none"
     * Events: selectionChanged (data: array of indexes)
     */
    class SelectionModel extends gn.core.Object {
        constructor(mode = "single") {
            super();
            this._mode = mode;
            this._selected = new Set();
            this._anchor = null;
        }
        set mode(value) {
            this._mode = value;
            if (value === "none") {
                this.clear();
            } else if (value === "single" && this._selected.size > 1) {
                this.select(Array.from(this._selected)[0]);
            }
        }
        get mode() {
            return this._mode;
        }
        get selected() {
            return Array.from(this._selected);
        }
        get current() {
            return this._anchor;
        }
        isSelected(index) {
            return this._selected.has(index);
        }
        select(index, add = false) {
            if (this._mode === "none") {
                return;
            }
            if (!add || this._mode === "single") {
                this._selected.clear();
            }
            this._selected.add(index);
            this._anchor = index;
            this._changed();
        }
        toggle(index) {
            if (this._selected.has(index)) {
                this.deselect(index);
            } else {
                this.select(index, true);
            }
        }
        deselect(index) {
            if (this._selected.delete(index)) {
                this._changed();
            }
        }
        setSelection(indexes) {
            this._selected = new Set(this._mode === "single" ? indexes.slice(0, 1) : indexes);
            this._changed();
        }
        clear() {
            if (this._selected.size) {
                this._selected.clear();
                this._anchor = null;
                this._changed();
            }
        }
        _changed() {
            this.sendEvent("selectionChanged", this.selected);
        }
    }

    Model = {};
    Model.DataType = gn.lang.Enum({
        display: 1,
        type: 2,
        all: 3,
    });
    Model.Type = gn.lang.Enum({
        item: 1,
        group: 2,
    });
}