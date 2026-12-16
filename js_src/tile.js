namespace gn.ui.tile {
    /**
     * Grid of tiles showing one group (folder) of a tree model at a time, with breadcrumb, search and sorting.
     *
     *   let tiles = new gn.ui.tile.TileContainer({ filter: true, sort: true });
     *   tiles.tileClass = MyFileTile;          // extends gn.ui.tile.TileItem
     *   tiles.subItemContClass = MyFolderTile; // extends gn.ui.tile.TileSubItemContainer, sends "openGroup"
     *   tiles.model.key = "storeid";
     *   tiles.model.setDataFromFlat(items, "parent");
     *
     * Search: "global" (default) shows matching items from all groups, "group" filters only the opened group.
     * Tiles are created lazily and reused while navigating, searching and sorting.
     * Widgets added with add() stay in front of the tiles (e.g. an "upload" tile).
     * Events: groupOpened (id), searchChanged (text)
     */
    class TileContainer extends gn.ui.basic.Widget {
        constructor(details, classList) {
            super(new gn.ui.layout.Column(), "div", classList);
            this.addClass("gn-tileContainer");
            this._details = globalThis.Object.assign({
                breadcrumb: true,
                header: true,
                sort: false,
                filter: false,
                searchMode: "global",
                sortOptions: null,
                defaultSort: [{ name: true }],
                emptyText: this.tr("EMPTY_FOLDER"),
                noResultsText: this.tr("NO_RESULTS"),
            }, details);

            this._model = null;
            this._ownProxy = null;
            this._items = new Map(); // index -> tile
            this._staticItems = [];
            this._currentGroup = null;
            this._breadcrumb = null;
            this._searchBar = null;
            this._sortCombo = null;
            this._fakeTiles = [];
            this._searchText = "";

            this._tileClass = gn.ui.tile.TileItem;
            this._fakeTileClass = gn.ui.tile.FakeTileItem;
            this._subItemContClass = gn.ui.tile.TileSubItemContainer;

            const d = this._details;
            this._header = null;
            if (d.header && (d.breadcrumb || d.sort || d.filter)) {
                this._header = new gn.ui.container.Row("gn-tileContainerHeader");
                super._addInternal(this._header);
            }
            if (d.breadcrumb) {
                this._breadcrumb = new gn.ui.control.Breadcrumb();
                this._breadcrumb.addEventListener("triggered", this.openGroup, this);
                this._header.add(this._breadcrumb);
            }
            if (this._header) {
                this._header.add(new gn.ui.basic.Spacer());
            }
            if (d.filter) {
                this._searchBar = new gn.ui.control.SearchBar(null, 200, "gn-tile-search");
                this._searchBar.addEventListener("search", e => this.search(e.data), this);
                this._header.add(this._searchBar);
            }
            if (d.sort) {
                this._sortCombo = new gn.ui.input.ComboBox("", true, "gn-tile-sort");
                const opts = d.sortOptions || gn.ui.tile.TileContainer.defaultSortOptions();
                this._sortOptions = opts;
                this._sortCombo.options = opts.map((o, i) => ({ value: i, label: o.label, icon: o.icon }));
                this._sortCombo.value = 0;
                this._sortCombo.tooltip = this.tr("SORT");
                this._sortCombo.addEventListener("change", e => this.sortBy(this._sortOptions[e.data].sort), this);
                this._header.add(this._sortCombo);
            }

            this._scroll = new gn.ui.container.Scroll(new gn.ui.basic.Widget(null, "div", "gn-tile-grid"));
            this._scroll.fitWidth = true;
            this._scroll.addClass("gn-tile-scroll");
            super._addInternal(this._scroll);
            this._grid = this._scroll.body;

            this._status = new gn.ui.basic.Label("", "gn-tile-status");
            this._status.exclude();
            super._addInternal(this._status);

            this.model = new gn.model.FilterSortTreeModel(this.own(new gn.model.TreeModel()));
            this.own(this._model);
        }
        _destructor() {
            if (this._ownProxy) {
                this._ownProxy.dispose();
            }
        }
        static defaultSortOptions() {
            const tr = (id) => gn.core.Object.tr(id);
            return [
                { label: tr("NAME_A_Z"), sort: [{ name: true }] },
                { label: tr("NAME_Z_A"), sort: [{ name: false }] },
                { label: tr("NEWEST_FIRST"), sort: [{ createdAt: false }] },
                { label: tr("OLDEST_FIRST"), sort: [{ createdAt: true }] },
            ];
        }
        set tileClass(value) {
            this._tileClass = value;
        }
        get tileClass() {
            return this._tileClass;
        }
        set subItemContClass(value) {
            this._subItemContClass = value;
        }
        get subItemContClass() {
            return this._subItemContClass;
        }
        set fakeTileClass(value) {
            this._fakeTileClass = value;
        }
        get fakeTileClass() {
            return this._fakeTileClass;
        }
        get scroll() {
            return this._scroll;
        }
        get header() {
            return this._header;
        }
        get searchBar() {
            return this._searchBar;
        }
        get currentGroup() {
            return this._currentGroup;
        }
        set model(value) {
            if (this._ownProxy) {
                this._ownProxy.dispose();
                this._ownProxy = null;
            }
            if (this._model) {
                for (const t of gn.ui.tile.TileContainer._EVENTS) {
                    this._model.removeEventListener(t, this._onModelEvent, this);
                }
            }
            if (value && !(value instanceof gn.model.FilterSortTreeModel)) {
                this._ownProxy = new gn.model.FilterSortTreeModel(value);
                value = this._ownProxy;
            }
            this._model = value;
            if (this._breadcrumb && value) {
                this._breadcrumb.model = value;
            }
            if (this._model) {
                for (const t of gn.ui.tile.TileContainer._EVENTS) {
                    this._model.addEventListener(t, this._onModelEvent, this);
                }
                if (this._details.defaultSort && gn.lang.Var.isNull(this._model.sort)) {
                    this._model.applySort(this._details.defaultSort);
                }
            }
            this._clearTiles();
            this._render();
        }
        get model() {
            return this._model;
        }
        get breadcrumb() {
            return this._breadcrumb;
        }
        /** widgets added directly stay in front of the tiles */
        add(child) {
            if (!this._staticItems.includes(child)) {
                this._staticItems.push(child);
            }
            child.addClass("gn-tile-static");
            this._grid.addAt(child, this._staticItems.indexOf(child));
            return child;
        }
        addBefore(child, refChild) {
            return this._grid.addBefore(child, refChild);
        }
        addAfter(child, refChild) {
            return this._grid.addAfter(child, refChild);
        }
        remove(child) {
            gn.lang.Array.remove(this._staticItems, child);
            this._grid.remove(child);
        }
        /** tile widget for index (null if not created yet) */
        tile(index) {
            return this._items.get(index) || null;
        }
        search(text) {
            text = (text || "").trim();
            if (this._searchBar && this._searchBar.text.trim() !== text) {
                this._searchBar.text = text;
            }
            this._searchText = text;
            this.toggleClass("gn-searching", !!text);
            if (this._model) {
                this._model.applyFilter(text || null);
            }
            this.sendEvent("searchChanged", text);
        }
        get searchText() {
            return this._searchText;
        }
        sortBy(criteria) {
            if (this._model) {
                this._model.applySort(criteria);
            }
        }
        openGroup(e) {
            const id = e instanceof gn.event.Event ? e.data : e;
            this._openGroup(id);
        }
        _openGroup(id) {
            if (gn.lang.Var.isNull(id) || (this._model && !this._model.has(id))) {
                id = null;
            }
            if (this._searchText) {
                this.search("");
            }
            this._currentGroup = id;
            if (this._breadcrumb) {
                this._breadcrumb.setIndex(id);
            }
            this._render();
            this._scroll.scrollTo(0, 0);
            this.sendEvent("groupOpened", id);
        }
        _onModelEvent(e) {
            switch (e.type) {
                case "dataChanged": {
                    const tile = this._items.get(e.data.index);
                    if (tile && tile.updateItem) {
                        tile.updateItem(this._model.data(e.data.index, gn.model.Model.DataType.all), e.data.key);
                    }
                    return;
                }
                case "reset":
                case "dataSet":
                    this._clearTiles();
                    if (this._currentGroup !== null && !this._model.has(this._currentGroup)) {
                        this._currentGroup = null;
                    }
                    break;
                case "beforeDataRemoved":
                    return;
                case "dataRemoved":
                    for (const [idx, tile] of Array.from(this._items)) {
                        if (!this._model.sourceModel.has(idx)) {
                            this._items.delete(idx);
                            tile.dispose();
                        }
                    }
                    if (this._currentGroup !== null && !this._model.sourceModel.has(this._currentGroup)) {
                        this._openGroup(this._model.parent(this._currentGroup));
                        return;
                    }
                    break;
            }
            this._render();
        }
        _clearTiles() {
            for (const tile of this._items.values()) {
                tile.dispose();
            }
            this._items.clear();
        }
        _visibleIndexes() {
            const m = this._model;
            if (!m) {
                return [];
            }
            if (this._searchText && this._details.searchMode === "global") {
                // flat list of everything that matched, in tree order
                return m.descendants(null).filter(idx => m.matches(idx));
            }
            const out = [];
            const n = m.rowCount(this._currentGroup);
            for (let i = 0; i < n; i++) {
                out.push(m.index(i, this._currentGroup));
            }
            return out;
        }
        _makeTile(idx) {
            const data = this._model.data(idx, gn.model.Model.DataType.all);
            const type = this._model.data(idx, gn.model.Model.DataType.type);
            let tile;
            if (type === gn.model.Model.Type.group) {
                tile = new this._subItemContClass(data, this);
                tile.addEventListener("openGroup", this.openGroup, this);
                this._groupCreated(tile);
            } else {
                tile = new this._tileClass(data, this);
                this._itemCreated(tile);
            }
            tile._tileIndex = idx;
            return tile;
        }
        _render() {
            if (this._disposed) {
                return;
            }
            const ids = this._visibleIndexes();
            const wanted = new Set(ids);
            // take out tiles that are not shown now (they are kept for later)
            for (const child of this._grid.children) {
                if (child._tileIndex !== undefined && !wanted.has(child._tileIndex)) {
                    this._grid.remove(child);
                }
            }
            let pos = this._staticItems.length;
            for (const idx of ids) {
                let tile = this._items.get(idx);
                if (!tile) {
                    tile = this._makeTile(idx);
                    this._items.set(idx, tile);
                }
                if (this._grid.indexOf(tile) !== pos) {
                    this._grid.addAt(tile, pos);
                }
                tile.toggleClass("gn-tile-match", !!this._searchText);
                pos++;
            }
            const empty = ids.length === 0;
            if (empty) {
                this._status.text = this._searchText ? gn.core.Object.tr("NO_RESULTS_FOR_%1").args(this._searchText) : this._details.emptyText;
            } else if (this._searchText) {
                this._status.text = gn.core.Object.tr("%1_RESULTS", ids.length).args(ids.length);
            }
            this._status.visibility = empty || this._searchText ? "visible" : "excluded";
            this.genFakeTileItems();
        }
        /** kept for compatibility: the grid layout fills rows by itself, fake tiles are not needed anymore */
        genFakeTileItems() {
        }
        _itemCreated(item) {}
        _groupCreated(group) {}
        _fakeItemCreated(item) {}
    }
    TileContainer._EVENTS = ["dataSet", "dataAdded", "reset", "beforeDataRemoved", "dataRemoved", "dataChanged", "dataMoved", "decorationChanged"];

    class TileItem extends gn.ui.basic.Widget {
        constructor(data, container) {
            super(null, "div", "gn-tileItem");
            this._data = data;
            this._container = container || null;
        }
        get data() {
            return this._data;
        }
        updateItem(data, key) {
            this._data = data;
        }
    }
    class FakeTileItem extends gn.ui.basic.Widget {
        constructor() {
            super(null, "div", "gn-fakeTileItem");
        }
        updateItem(key) {
        }
    }
    class TileSubItemContainer extends gn.ui.basic.Widget {
        constructor(data, container) {
            super(null, "div", "gn-tileSubItemContainer");
            this._data = data;
            this._container = container || null;
        }
        get data() {
            return this._data;
        }
        updateItem(data, key) {
            this._data = data;
        }
    }
}