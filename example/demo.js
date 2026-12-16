// gn showcase: open example/demo.html after building gn.js (python3 builder.py)

class DemoApp extends gn.app.App {
    main() {
        super.main();
        gn.locale.LocaleManager.instance().locale = "en";
        const header = new gn.ui.Header({ progress: true });
        header.left.add(new gn.ui.basic.Label("gn demo", "demo-logo"));
        const nav = [["widgets", "Widgets"], ["list", "List"], ["tiles", "Tiles"], ["popups", "Popups & windows"]];
        this._navButtons = {};
        for (const [id, label] of nav) {
            const b = new gn.ui.control.Button(label, "demo-nav");
            b.addEventListener("click", () => this.root.activate(id), this);
            header.center.add(b);
            this._navButtons[id] = b;
        }
        const theme = new gn.ui.basic.Icon(18, "fa-circle-half-stroke", ["fa-solid"]);
        theme.tooltip = "Toggle dark mode";
        theme.addEventListener("click", () => this.theme = this.theme === "dark" ? "light" : "dark", this);
        header.right.add(theme);
        this.header = header;

        this.root.setAnimationMode("fade");
        this.root.registerConstructable("widgets", WidgetsWindow);
        this.root.registerConstructable("list", ListWindow);
        this.root.registerConstructable("tiles", TilesWindow);
        this.root.registerConstructable("popups", PopupsWindow);
        this.root.addEventListener("windowActivated", e => {
            for (const [id, b] of Object.entries(this._navButtons)) {
                b.toggleClass("gn-primary", id === e.data.window.id);
            }
        }, this);
        this.root.startRouting("widgets");
        this.addShortcut("ctrl+k", () => this.notify("Shortcut ctrl+k"), this);
    }
    getLocalePath() {
        return ["../translations/"];
    }
}

class WidgetsWindow extends gn.ui.window.Window {
    constructor() {
        super("widgets", new gn.ui.layout.Column(12));
        this.title = "Widgets";
        this.addClass("demo-page");
        const form = new gn.ui.form.Form("demo-form", 8);
        form.addElement("name", new gn.ui.input.Line("", "Your name"), "Name", true, true);
        form.addElement("email", new gn.ui.input.Email("", "you@example.com"), "E-mail", true, true, [gn.ui.form.Validators.email()]);
        form.addElement("password", new gn.ui.input.Password("", ""), "Password", true, true, [gn.ui.form.Validators.minLength(6)]);
        form.addElement("repeat", new gn.ui.input.Password("", ""), "Repeat password", true, true, [gn.ui.form.Validators.match("password")]);
        const combo = new gn.ui.input.ComboBox("Fruit", false);
        combo.options = ["Apple", "Banana", "Cherry", "Dragon fruit", "Elderberry"].map(v => ({ value: v.toLowerCase(), label: v }));
        form.addElement("fruit", combo, "Favourite fruit (type to filter)");
        form.addElement("news", new gn.ui.input.Switch(true), "Newsletter", true, false);
        form.addElement("file", new gn.ui.input.File(true), "Attachments (drop files here)");
        const submit = new gn.ui.control.Button("Submit", "gn-primary");
        submit.type = "submit";
        form.addElement("submit", submit);
        form.addEventListener("submit", e => gn.ui.popup.Toast.success("Submitted: " + e.data.name), this);
        submit.addEventListener("click", () => form.submit(), this);
        this.add(form);

        const row = new gn.ui.container.Row("demo-row", 10);
        const bar = new gn.ui.progress.ProgressBar();
        bar.value = 35;
        row.add(bar);
        const range = new gn.ui.input.Range(35, 0, 100);
        range.addEventListener("input", () => {
            bar.value = range.value;
            gn.app.App.instance().header.progress.value = range.value;
        }, this);
        row.add(range);
        const toggle = new gn.ui.control.ToggleButton("Toggle", null, false);
        toggle.tooltip = "A toggle button";
        row.add(toggle);
        const shake = new gn.ui.control.Button("Animate", null, () => shake.animate("shake"), this);
        row.add(shake);
        this.add(row);
    }
}

class ListWindow extends gn.ui.window.Window {
    constructor() {
        super("list", new gn.ui.layout.Row(16));
        this.title = "List";
        this.addClass("demo-page");
        const model = new gn.model.TreeModel(true);
        model.setData([
            { title: "Fruit", icon: "fa-apple-whole", subitems: [{ title: "Apple" }, { title: "Banana" }, { title: "Cherry" }] },
            { title: "Vegetables", icon: "fa-carrot", subitems: [{ title: "Carrot" }, { title: "Potato" }, { title: "Leafy", subitems: [{ title: "Spinach" }, { title: "Kale" }] }] },
            { title: "Čokolada (accent search)" },
            { title: "Bread" },
        ]);
        const scroll = new gn.ui.container.ScrollSys(null, "demo-list-scroll");
        this.list = new gn.ui.list.List({ search: true });
        this.list.model = model;
        this.list.addEventListener("itemActivated", e => gn.ui.popup.Toast.show("Activated " + model.data(e.data)), this);
        scroll.add(this.list);
        this.add(scroll);

        const split = new gn.ui.container.Split(new gn.ui.layout.Row(), 4);
        split.addClass("demo-split");
        const a = new gn.ui.container.Column("demo-pane");
        a.add(new gn.ui.basic.Label("Drag the handle"));
        const b = new gn.ui.container.Column("demo-pane");
        b.add(new gn.ui.basic.Label("Right pane"));
        split.add(a);
        split.add(b);
        split.sizes = [0.35, 0.65];
        this.add(split);
    }
}

class DemoTile extends gn.ui.tile.TileItem {
    constructor(data, container) {
        super(data, container);
        this.layoutManager = new gn.ui.layout.Column(6);
        this.add(new gn.ui.basic.Icon(42, "fa-file-lines", ["fa-regular"]));
        this._label = this.add(new gn.ui.basic.Label(""));
        this.updateItem(data);
    }
    updateItem(data, key) {
        super.updateItem(data, key);
        gn.ui.list.Renderer.highlight(this._label, data.name, this._container && this._container.searchText);
    }
}
class DemoFolder extends gn.ui.tile.TileSubItemContainer {
    constructor(data, container) {
        super(data, container);
        this.layoutManager = new gn.ui.layout.Column(6);
        this.add(new gn.ui.basic.Icon(42, "fa-folder", ["fa-solid"]));
        this.add(new gn.ui.basic.Label(data.name));
        this.addEventListener("click", () => this.sendEvent("openGroup", data.id), this);
    }
}

class TilesWindow extends gn.ui.window.Window {
    constructor() {
        super("tiles", new gn.ui.layout.Column());
        this.title = "Tiles";
        this.tiles = new gn.ui.tile.TileContainer({ filter: true, sort: true });
        this.tiles.tileClass = DemoTile;
        this.tiles.subItemContClass = DemoFolder;
        const items = [];
        const folders = ["Projects", "Photos", "Taxes"];
        folders.forEach((f, i) => items.push({ id: "d" + i, name: f, type: gn.model.Model.Type.group, createdAt: "2026-0" + (i + 1) + "-01" }));
        for (let i = 1; i <= 24; i++) {
            items.push({ id: "f" + i, name: ["report", "holiday", "invoice", "notes"][i % 4] + " " + i + ".txt", parent: i % 3 === 0 ? "d" + (i % 9 === 0 ? 1 : 0) : null, createdAt: "2026-02-" + String(i).padStart(2, "0") });
        }
        this.tiles.model.setDataFromFlat(items, "parent");
        this.add(this.tiles);
    }
}

class PopupsWindow extends gn.ui.window.Window {
    constructor() {
        super("popups", new gn.ui.layout.Column(12));
        this.title = "Popups";
        this.addClass("demo-page");
        const row = new gn.ui.container.Row("demo-row", 8, true);
        const btn = (text, cb) => row.add(new gn.ui.control.Button(text, null, cb, this));
        btn("Confirm", async () => {
            const ok = await gn.ui.popup.Dialog.confirm("Delete file", "Are you sure you want to delete report.txt?");
            gn.ui.popup.Toast.show(ok ? "Deleted" : "Kept", { type: ok ? "success" : "info" });
        });
        btn("Prompt", async () => {
            const name = await gn.ui.popup.Dialog.prompt("Rename", "New name", "report.txt", "", v => v.trim() ? true : "Name cannot be empty");
            if (name !== null) {
                gn.ui.popup.Toast.show("Renamed to " + name);
            }
        });
        btn("Toast with action", () => gn.ui.popup.Toast.show("File deleted", { action: { label: "Undo", callback: () => gn.ui.popup.Toast.success("Restored") } }));
        btn("Error toast", () => gn.ui.popup.Toast.error("Upload failed"));
        btn("Floating window", () => {
            const w = new gn.ui.window.FloatingWindow("Notes " + (++this._n), { width: 360, height: 240 });
            w.autoDispose = true;
            w.add(new gn.ui.input.MultiLine("Drag the title bar, resize from the corner, double click to maximize.", "", "demo-note"));
            w.show();
        });
        this._n = 0;
        const menuButton = new gn.ui.control.Button("Menu", null, null, null, new gn.ui.basic.Icon(12, "fa-bars", ["fa-solid"]));
        const menu = new gn.ui.control.Menu(menuButton, true);
        const open = new gn.core.Action("open", "Open", new gn.ui.basic.Icon(13, "fa-folder-open", ["fa-solid"]));
        open.shortcut = "ctrl+o";
        const share = new gn.core.Action("share", "Share");
        share.actions = [new gn.core.Action("link", "Copy link"), new gn.core.Action("mail", "Send by e-mail")];
        const pin = new gn.core.Action("pin", "Pinned");
        pin.checkable = true;
        const del = new gn.core.Action("delete", "Delete");
        del.enabled = false;
        menu.actions = [open, share, pin, gn.core.Action.separator(), del];
        menu.addEventListener("triggered", e => gn.ui.popup.Toast.show("Menu: " + e.data.label), this);
        menuButton.addEventListener("click", () => menu.toggle(), this);
        row.add(menuButton);
        this.add(row);
        const ctx = new gn.ui.container.Column("demo-context");
        ctx.add(new gn.ui.basic.Label("Right click here for a context menu"));
        ctx.contextMenu = menu;
        this.add(ctx);
        const tabs = new gn.ui.control.TabView("demo-tabs");
        for (const t of ["First", "Second", "Third"]) {
            const page = new gn.ui.container.Column();
            page.add(new gn.ui.basic.Label(t + " tab"));
            tabs.addTab(t, page);
        }
        this.add(tabs);
    }
}

gn.app.App.startup(DemoApp);
