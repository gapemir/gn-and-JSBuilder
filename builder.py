#!/usr/bin/env python3
"""
JSBuilder - bundles namespaced JS files into one script.

No third party dependencies. (jsbeautifier is used for --beautify if installed.)

A source file looks like:

    namespace gn.ui.container {
        const PRIVATE_HELPER = 5;          // file private (block scoped)
        class Row extends gn.ui.basic.Widget { ... }
        function helper() { ... }          // becomes gn.ui.container.helper
        Row.DEFAULTS = { gap: 5 };         // becomes gn.ui.container.Row.DEFAULTS = ...
        direction = gn.lang.Enum({ ... })  // becomes gn.ui.container.direction = ...
    }

A file may contain several namespace blocks, and code outside of namespace blocks is copied as is.
Files are ordered by their dependencies: `extends X` and every namespaced name that top level
statements use while the script loads. Classes with a `static static()` method get it called
after all files are loaded.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import time
from graphlib import TopologicalSorter, CycleError

VERSION = "2.0.0"
VERBOSE = False

KEYWORDS_BEFORE_REGEX = {
    "return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw",
    "case", "do", "else", "yield", "await",
}
STATEMENT_KEYWORDS = {
    "let", "const", "var", "if", "for", "while", "do", "switch", "try", "return", "throw",
    "import", "export", "async", "await", "new", "this", "super", "typeof", "void", "delete",
    "debugger", "with", "break", "continue", "label",
}


class BuildError(Exception):
    pass


class Token:
    __slots__ = ("kind", "value", "start", "end", "line", "nl_before")

    def __init__(self, kind, value, start, end, line, nl_before):
        self.kind = kind          # ident, num, str, tmpl, regex, punct, comment
        self.value = value
        self.start = start
        self.end = end
        self.line = line
        self.nl_before = nl_before

    def __repr__(self):
        return f"Token({self.kind},{self.value!r},{self.line})"


PUNCT3 = {">>>=", "...", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??="}
PUNCT2 = {"=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=",
          "%=", "&=", "|=", "^=", "<<", ">>", "**"}
IDENT_START = re.compile(r"[A-Za-z_$\u0080-￿]")
IDENT_PART = re.compile(r"[A-Za-z0-9_$\u0080-￿]*")
NUMBER = re.compile(r"(0[xX][0-9a-fA-F_]+n?|0[oO][0-7_]+n?|0[bB][01_]+n?|(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][+-]?\d+)?n?)")


def tokenize(src: str, path: str):
    """Tokenizes JS. Handles strings, template literals (nested), regex literals and comments."""
    tokens = []
    i = 0
    n = len(src)
    line = 1
    nl_before = False
    brace_stack = []  # "{" for normal braces, "${" for template expressions

    def prev_significant():
        for t in reversed(tokens):
            if t.kind != "comment":
                return t
        return None

    def regex_allowed():
        p = prev_significant()
        if p is None:
            return True
        if p.kind in ("num", "str", "tmpl", "regex"):
            return False
        if p.kind == "ident":
            return p.value in KEYWORDS_BEFORE_REGEX
        if p.kind == "punct":
            return p.value not in (")", "]", "}", "++", "--")
        return True

    def read_template(i, line):
        """Reads template chars starting after ` or }. Returns (end_index, line, ended_with_expr)"""
        while i < n:
            c = src[i]
            if c == "\\":
                i += 2
                continue
            if c == "\n":
                line += 1
            if c == "`":
                return i + 1, line, False
            if c == "$" and i + 1 < n and src[i + 1] == "{":
                return i + 2, line, True
            i += 1
        raise BuildError(f"{path}:{line}: unterminated template literal")

    while i < n:
        c = src[i]
        if c == "\n":
            line += 1
            nl_before = True
            i += 1
            continue
        if c in " \t\r\f\v﻿ ":
            i += 1
            continue
        start = i
        start_line = line
        # comments
        if c == "/" and i + 1 < n and src[i + 1] == "/":
            j = src.find("\n", i)
            j = n if j < 0 else j
            tokens.append(Token("comment", src[i:j], i, j, start_line, nl_before))
            i = j
            continue
        if c == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2)
            if j < 0:
                raise BuildError(f"{path}:{line}: unterminated comment")
            j += 2
            line += src.count("\n", i, j)
            tokens.append(Token("comment", src[i:j], i, j, start_line, nl_before))
            i = j
            continue
        if c in "\"'":
            j = i + 1
            while j < n and src[j] != c:
                if src[j] == "\\":
                    j += 1
                elif src[j] == "\n":
                    raise BuildError(f"{path}:{line}: unterminated string")
                j += 1
            if j >= n:
                raise BuildError(f"{path}:{line}: unterminated string")
            j += 1
            tokens.append(Token("str", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            i = j
            continue
        if c == "`":
            j, line, expr = read_template(i + 1, line)
            tokens.append(Token("tmpl", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            if expr:
                brace_stack.append("${")
            i = j
            continue
        if c == "}" and brace_stack and brace_stack[-1] == "${":
            brace_stack.pop()
            j, line, expr = read_template(i + 1, line)
            tokens.append(Token("tmpl", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            if expr:
                brace_stack.append("${")
            i = j
            continue
        if c == "/" and regex_allowed():
            j = i + 1
            in_class = False
            while j < n:
                ch = src[j]
                if ch == "\\":
                    j += 2
                    continue
                if ch == "\n":
                    raise BuildError(f"{path}:{line}: unterminated regex")
                if ch == "[":
                    in_class = True
                elif ch == "]":
                    in_class = False
                elif ch == "/" and not in_class:
                    break
                j += 1
            j += 1
            m = IDENT_PART.match(src, j)
            j = m.end()
            tokens.append(Token("regex", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            i = j
            continue
        if IDENT_START.match(c) or c == "#":
            m = IDENT_PART.match(src, i + 1)
            j = m.end()
            tokens.append(Token("ident", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            i = j
            continue
        if c.isdigit() or (c == "." and i + 1 < n and src[i + 1].isdigit()):
            m = NUMBER.match(src, i)
            j = m.end() if m and m.end() > i else i + 1
            tokens.append(Token("num", src[i:j], i, j, start_line, nl_before))
            nl_before = False
            i = j
            continue
        # punctuators
        for size, group in ((4, {">>>="}), (3, PUNCT3), (2, PUNCT2)):
            if src[i:i + size] in group:
                # `?.5` is a conditional followed by a number
                if src[i:i + size] == "?." and i + 2 < n and src[i + 2].isdigit():
                    continue
                tokens.append(Token("punct", src[i:i + size], i, i + size, start_line, nl_before))
                i += size
                break
        else:
            if c == "{":
                brace_stack.append("{")
            elif c == "}":
                if not brace_stack:
                    raise BuildError(f"{path}:{line}: unexpected '}}'")
                brace_stack.pop()
            tokens.append(Token("punct", c, i, i + 1, start_line, nl_before))
            i += 1
        nl_before = False
    if brace_stack:
        raise BuildError(f"{path}: unbalanced braces, {len(brace_stack)} '{{' not closed")
    return tokens


def match_brackets(tokens, path):
    """Returns dict index_of_open -> index_of_close for (), [], {}"""
    pairs = {}
    stack = []
    opening = {"(": ")", "[": "]", "{": "}"}
    for idx, t in enumerate(tokens):
        if t.kind != "punct":
            continue
        if t.value in opening:
            stack.append(idx)
        elif t.value in (")", "]", "}"):
            if not stack:
                raise BuildError(f"{path}:{t.line}: unexpected '{t.value}'")
            o = stack.pop()
            if opening[tokens[o].value] != t.value:
                raise BuildError(f"{path}:{t.line}: '{t.value}' does not match '{tokens[o].value}' from line {tokens[o].line}")
            pairs[o] = idx
    if stack:
        t = tokens[stack[-1]]
        raise BuildError(f"{path}:{t.line}: '{t.value}' is never closed")
    return pairs


def dotted_names(tokens, start, end):
    """Yields dotted identifier chains a.b.c in tokens[start:end] (not preceded by a dot)."""
    k = start
    while k < end:
        t = tokens[k]
        if t.kind == "ident" and not (k > 0 and tokens[k - 1].kind == "punct" and tokens[k - 1].value in (".", "?.")):
            parts = [t.value]
            m = k + 1
            while m + 1 < end and tokens[m].kind == "punct" and tokens[m].value == "." and tokens[m + 1].kind == "ident":
                parts.append(tokens[m + 1].value)
                m += 2
            if len(parts) > 1:
                yield ".".join(parts)
            k = m
        else:
            k += 1


class FileInfo:
    def __init__(self, path):
        self.path = path
        self.namespaces = []
        self.provides = set()
        self.requires = set()
        self.static = []
        self.content = ""


def is_statement_start(tokens, k, body_start):
    """Is tokens[k] (at namespace top level) the first token of a statement"""
    j = k - 1
    while j >= body_start and tokens[j].kind == "comment":
        j -= 1
    if j < body_start:
        return True
    p = tokens[j]
    if p.kind == "punct" and p.value in (";", "}"):
        return True
    # ASI: newline after something that can end an expression
    if tokens[k].nl_before:
        if p.kind in ("ident", "num", "str", "tmpl", "regex"):
            return True
        if p.kind == "punct" and p.value in (")", "]"):
            return True
    return False


def process_file(path, keep_comments=False):
    with open(path, "r", encoding="utf-8") as f:
        src = f.read()
    tokens = tokenize(src, path)
    pairs = match_brackets(tokens, path)
    info = FileInfo(path)
    edits = []  # (start, end, replacement)

    if not keep_comments:
        for t in tokens:
            if t.kind == "comment":
                # keep line count so error lines still map to source lines
                edits.append((t.start, t.end, "\n" * t.value.count("\n")))

    k = 0
    n = len(tokens)
    while k < n:
        t = tokens[k]
        is_ns = (t.kind == "ident" and t.value == "namespace" and k + 1 < n and tokens[k + 1].kind == "ident"
                 and (k == 0 or tokens[k - 1].kind == "comment" or (tokens[k - 1].kind == "punct" and tokens[k - 1].value in (";", "}"))))
        if not is_ns:
            k += 1
            continue
        # namespace a.b.c {
        m = k + 1
        parts = [tokens[m].value]
        m += 1
        while m + 1 < n and tokens[m].value == "." and tokens[m + 1].kind == "ident":
            parts.append(tokens[m + 1].value)
            m += 2
        if m >= n or tokens[m].value != "{":
            raise BuildError(f"{path}:{t.line}: expected '{{' after namespace name")
        ns = ".".join(parts)
        info.namespaces.append(ns)
        open_idx = m
        close_idx = pairs[open_idx]
        # "namespace a.b {" -> "{"  (a block keeps const/let file private)
        edits.append((t.start, tokens[open_idx].start, ""))
        process_namespace_body(tokens, pairs, open_idx + 1, close_idx, ns, info, edits, path)
        k = close_idx + 1

    # apply edits
    edits.sort(key=lambda e: e[0])
    out = []
    pos = 0
    for s, e, rep in edits:
        if s < pos:
            raise BuildError(f"{path}: internal error, overlapping edits")
        out.append(src[pos:s])
        out.append(rep)
        pos = e
    out.append(src[pos:])
    code = "".join(out)
    code = re.sub(r"[ \t]+\n", "\n", code)
    code = re.sub(r"\n{3,}", "\n\n", code)
    info.content = code.strip() + "\n"
    info.requires -= info.provides
    return info


def process_namespace_body(tokens, pairs, start, end, ns, info, edits, path):
    k = start
    safe = ns.replace(".", "_")
    while k < end:
        t = tokens[k]
        if t.kind == "comment":
            k += 1
            continue
        if t.kind == "punct" and t.value in ("{", "(", "["):
            k = pairs[k] + 1
            continue
        if not (t.kind == "ident" and is_statement_start(tokens, k, start)):
            k += 1
            continue

        if t.value == "class":
            name_tok = tokens[k + 1]
            if name_tok.kind != "ident" or name_tok.value == "extends":
                raise BuildError(f"{path}:{t.line}: classes in a namespace need a name")
            full = f"{ns}.{name_tok.value}"
            info.provides.add(full)
            edits.append((t.start, name_tok.end, f"{full} = class {safe}_{name_tok.value}"))
            m = k + 2
            if tokens[m].kind == "ident" and tokens[m].value == "extends":
                base = []
                m += 1
                while tokens[m].value != "{":
                    base.append(tokens[m].value)
                    m += 1
                base_name = "".join(base)
                if base_name.count(".") > 0:
                    info.requires.add(base_name)
                elif base_name:
                    info.requires.add(f"{ns}.{base_name}")
            if tokens[m].value != "{":
                raise BuildError(f"{path}:{t.line}: expected class body")
            body_close = pairs[m]
            # static static() {...}  -> called after everything is loaded
            j = m + 1
            while j < body_close:
                tj = tokens[j]
                if tj.kind == "punct" and tj.value in ("{", "(", "["):
                    j = pairs[j] + 1
                    continue
                if (tj.kind == "ident" and tj.value == "static" and tokens[j + 1].kind == "ident"
                        and tokens[j + 1].value == "static" and tokens[j + 2].value == "("):
                    info.static.append(full)
                j += 1
            edits.append((tokens[body_close].end, tokens[body_close].end, ";"))
            k = body_close + 1
            continue

        if t.value in ("function", "async") :
            m = k
            if t.value == "async":
                m += 1
            if tokens[m].value == "function":
                m += 1
                if tokens[m].value == "*":
                    m += 1
                name_tok = tokens[m]
                if name_tok.kind == "ident":
                    full = f"{ns}.{name_tok.value}"
                    info.provides.add(full)
                    edits.append((t.start, t.start, f"{full} = "))
                    # skip to body end
                    while tokens[m].value != "(":
                        m += 1
                    m = pairs[m] + 1
                    if tokens[m].value == "{":
                        edits.append((tokens[pairs[m]].end, tokens[pairs[m]].end, ";"))
                        k = pairs[m] + 1
                        continue
            k += 1
            continue

        if t.value in STATEMENT_KEYWORDS:
            # private statement, but whatever it reads while loading is a dependency
            stmt_end = statement_end(tokens, pairs, k, end)
            for name in dotted_names(tokens, k, stmt_end):
                info.requires.add(name)
            k = stmt_end
            continue

        # Name = ... / Name.prop = ... / Name.method(...)
        edits.append((t.start, t.start, ns + "."))
        if k + 1 < end and tokens[k + 1].kind == "punct" and tokens[k + 1].value == "=":
            info.provides.add(f"{ns}.{t.value}")
        stmt_end = statement_end(tokens, pairs, k, end)
        for name in dotted_names(tokens, k + 1, stmt_end):
            info.requires.add(name)
        if not tokens[k + 1].value == "=" and tokens[k + 1].value == ".":
            info.requires.add(f"{ns}.{t.value}")
        k = stmt_end


def statement_end(tokens, pairs, k, end):
    """Index after the statement that starts at k."""
    m = k + 1
    while m < end:
        tm = tokens[m]
        if tm.kind == "punct" and tm.value in ("{", "(", "["):
            m = pairs[m] + 1
            continue
        if tm.kind == "punct" and tm.value == ";":
            return m + 1
        if tm.kind != "comment" and is_statement_start(tokens, m, k) and tm.nl_before:
            prev = tokens[m - 1]
            # a line starting with an operator or a dot continues the expression
            if not (tm.kind == "punct" and tm.value not in ("{", "(", "[")) and not (prev.kind == "punct" and prev.value in ("=", ",", ".", "?.", "+", "-", "*", "/", "&&", "||", "??", "?", ":")):
                return m
        m += 1
    return m


def sort_files(infos):
    provider = {}
    for info in infos:
        for p in info.provides:
            if p in provider and provider[p] is not info:
                print(f"warning: {p} is provided by {provider[p].path} and {info.path}", file=sys.stderr)
            provider[p] = info

    ts = TopologicalSorter()
    for info in sorted(infos, key=lambda x: x.path):
        preds = set()
        for req in info.requires:
            parts = req.split(".")
            while parts:
                name = ".".join(parts)
                if name in provider:
                    if provider[name] is not info:
                        preds.add(provider[name].path)
                    break
                parts.pop()
        ts.add(info.path, *sorted(preds))
    try:
        return list(ts.static_order())
    except CycleError as e:
        raise BuildError("circular dependency between files: " + " -> ".join(e.args[1]))


def read_config(path):
    cfg = {"files": []}
    with open(path, "r", encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#") or line.startswith("//"):
                continue
            if "=" in line:
                key, value = line.split("=", 1)
                cfg[key.strip()] = value.strip()
            else:
                cfg["files"].append(line)
    return cfg


def collect_files(js_folder, only_files):
    paths = []
    if only_files:
        for f in only_files:
            p = os.path.join(js_folder, f)
            if not os.path.isfile(p):
                raise BuildError(f"file from config not found: {p}")
            paths.append(p)
        return paths
    for root, dirs, files in os.walk(js_folder):
        dirs.sort()
        for filename in sorted(files):
            if filename.endswith(".js"):
                paths.append(os.path.join(root, filename))
    return paths


def build(js_folder, js_out, only_files=None, strict=True, keep_comments=False, beautify=False):
    infos = [process_file(p, keep_comments) for p in collect_files(js_folder, only_files)]
    order = sort_files(infos)
    lookup = {i.path: i for i in infos}

    out = []
    if strict:
        out.append('"use strict";\n')
    out.append(f"/* built with JSBuilder {VERSION} */\n")
    created = set()
    for path in order:
        for ns in lookup[path].namespaces:
            parts = ns.split(".")
            for i in range(1, len(parts) + 1):
                cur = ".".join(parts[:i])
                if cur in created:
                    continue
                created.add(cur)
                if i == 1:
                    out.append(f"var {cur} = {cur} || {{}};\n")
                else:
                    out.append(f"{cur} = {cur} || {{}};\n")
    out.append("\n")
    statics = []
    for path in order:
        info = lookup[path]
        rel = os.path.relpath(path, js_folder)
        out.append(f"// ---- {rel}\n")
        out.append(info.content)
        out.append("\n")
        statics.extend(info.static)
    for s in statics:
        out.append(f"{s}.static();\n")
    code = "".join(out)
    if beautify:
        try:
            import jsbeautifier
            opts = jsbeautifier.default_options()
            opts.indent_size = 4
            opts.max_preserve_newlines = 2
            code = jsbeautifier.beautify(code, opts)
        except ImportError:
            print("warning: jsbeautifier not installed, --beautify ignored", file=sys.stderr)
    out_dir = os.path.dirname(js_out)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    with open(js_out, "w", encoding="utf-8") as f:
        f.write(code)
    if VERBOSE:
        for p in order:
            i = lookup[p]
            print(f"  {os.path.relpath(p, js_folder)}: provides {len(i.provides)}, requires {sorted(i.requires)}")
    return len(infos)


def syntax_check(js_out):
    node = shutil.which("node")
    if not node:
        print("warning: node not found, skipping --check", file=sys.stderr)
        return True
    r = subprocess.run([node, "--check", js_out], capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr, file=sys.stderr)
        return False
    return True


def main():
    global VERBOSE
    parser = argparse.ArgumentParser(description="Bundles namespaced .js files into one .js file")
    parser.add_argument("-d", "--dir", help="root dir of the project (default: current dir)", default="")
    parser.add_argument("-s", "--src", help="dir where .js files are located (default: js_src)")
    parser.add_argument("-o", "--out", help="name of output .js file (default: gn.js)")
    parser.add_argument("--config", help="builder.config file (default: <dir>/builder.config if it exists)")
    parser.add_argument("-w", "--watch", help="rebuild when sources change", action="store_true")
    parser.add_argument("--check", help="check syntax of the output with node --check", action="store_true")
    parser.add_argument("--keep-comments", help="do not strip comments", action="store_true")
    parser.add_argument("--beautify", help="beautify output (needs jsbeautifier)", action="store_true")
    parser.add_argument("-c", "--clean", help="kept for compatibility, there is no cache anymore", action="store_true")
    parser.add_argument("-v", "--verbose", action="store_true")
    parser.add_argument("--version", action="store_true")
    args = parser.parse_args()

    if args.version:
        print(f"js_builder version: {VERSION}")
        return 0
    VERBOSE = args.verbose
    root = args.dir

    cfg = {"files": []}
    cfg_path = args.config or os.path.join(root, "builder.config")
    if os.path.isfile(cfg_path):
        cfg = read_config(cfg_path)
    elif args.config:
        print(f"config not found: {cfg_path}", file=sys.stderr)
        return 1

    js_folder = os.path.join(root, args.src or cfg.get("src", "js_src"))
    js_out = args.out or cfg.get("out", "gn.js")
    if not js_out.endswith(".js"):
        js_out += ".js"
    js_out = os.path.join(root, js_out)
    strict = cfg.get("strict", "true").lower() != "false"
    old_cache = os.path.join(root, ".bdata")
    if os.path.isdir(old_cache):
        shutil.rmtree(old_cache, ignore_errors=True)

    def once():
        start = time.time()
        try:
            count = build(js_folder, js_out, cfg["files"], strict, args.keep_comments, args.beautify)
        except BuildError as e:
            print(f"error: {e}", file=sys.stderr)
            return False
        if args.check and not syntax_check(js_out):
            return False
        print(f"Built {js_out} from {count} files in {time.time() - start:.3f}s")
        return True

    if not args.watch:
        return 0 if once() else 1

    def snapshot():
        state = {}
        for root_dir, _, files in os.walk(js_folder):
            for f in files:
                if f.endswith(".js"):
                    p = os.path.join(root_dir, f)
                    state[p] = os.path.getmtime(p)
        return state

    last = None
    print(f"watching {js_folder} (ctrl+c to stop)")
    try:
        while True:
            snap = snapshot()
            if snap != last:
                last = snap
                once()
            time.sleep(0.4)
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
