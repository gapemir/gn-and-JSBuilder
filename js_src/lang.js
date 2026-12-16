namespace gn.lang {
    class Var {
        static isNull(value){
            return value === undefined || value === null;
        }
        static isEmpty(value){
            return gn.lang.Var.isNull(value) || ((gn.lang.Var.isArray(value) || gn.lang.Var.isString(value)) && value.length === 0) || value.size === 0 || (gn.lang.Var.isObject(value) && Object.keys(value).length === 0);
        }
        static isArray(value){
            return Array.isArray(value);
        }
        static isString(value){
            return typeof value === 'string' || value instanceof String || value instanceof gn.locale.LocaleString;
        }
        static isNumber(value){
            return typeof value === 'number' && !isNaN(value);
        }
        static isBoolean(value){
            return typeof value === 'boolean';
        }
        static isFunction(value){
            return typeof value === 'function';
        }
        /** plain object ({} or Object.create(null)), also from other frames */
        static isObject(value) {
            if (typeof value !== 'object' || value === null || Object.prototype.toString.call(value) !== '[object Object]') {
                return false;
            }
            const proto = Object.getPrototypeOf(value);
            return proto === null || Object.getPrototypeOf(proto) === null;
        }
        static isConstructable(value) {
            return typeof value === 'function' && /^class\s/.test(Function.prototype.toString.call(value))
        }
        static isConstructableChildOf(value, parentConstructable) {
            if(!gn.lang.Var.isConstructable(value) || !gn.lang.Var.isConstructable(parentConstructable)) {
                return false;
            }
            return parentConstructable.prototype.isPrototypeOf(value.prototype);
        }
    }
    class Array {
        static isArray(value){
            return gn.lang.Var.isArray(value);
        }
        static isEmpty( array ) {
            return !!(gn.lang.Var.isNull(array) || array.length === 0);
        }
        static clone( array ) {
            return gn.lang.Object.clone( array );
        }
        static remove( array, element ) {
            let index = array.indexOf( element );
            if ( index > -1 ) {
                array.splice( index, 1 );
            }
        }
        static insertBefore( array, element, refElement ) {
            let index = array.indexOf( refElement );
            array.splice( index >= 0 ? index : array.length , 0, element );
        }
        static insertAfter( array, element, refElement ) {
            let index = array.indexOf( refElement );
            array.splice( index >= 0 ? index + 1 : array.length, 0, element );
        }
    }
    class String {
        static isString(value){
            return gn.lang.Var.isString(value);
        }
        static isEmpty (value){
            return !!(gn.lang.Var.isNull(value) || globalThis.String(value).length === 0);
        }
        /** lower case, without diacritics (č -> c), useful for search */
        static normalize(value) {
            if (gn.lang.Var.isNull(value)) {
                return "";
            }
            return globalThis.String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        }
        /** true if every word of query is found in text (case and diacritics insensitive) */
        static matches(text, query) {
            const t = gn.lang.String.normalize(text);
            const words = gn.lang.String.normalize(query).split(/\s+/).filter(w => w.length);
            return words.every(w => t.includes(w));
        }
        static escapeHtml(value) {
            return globalThis.String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
        }
        /** format("%1 of %2", 3, 10) -> "3 of 10" */
        static format(text, ...args) {
            return globalThis.String(text).replace(/%(\d+)/g, (m, i) => (args[i - 1] !== undefined ? args[i - 1] : m));
        }
        static formatBytes(bytes, decimals = 1) {
            if (!bytes) {
                return "0 B";
            }
            const units = ["B", "KB", "MB", "GB", "TB"];
            const i = Math.min(units.length - 1, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024)));
            return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : decimals) + " " + units[i];
        }
    }
    class Number { // TODO ?
        static isNumber(value){
            return gn.lang.Var.isNumber(value);
        }
    }
    //class Object is for handling native Objects, it is not designed to handle class objects as inherited properties are skipped
    class Object{
        static isObject(value){
            return gn.lang.Var.isObject(value);
        }
        static isEmpty(obj){
            return gn.lang.Var.isNull(obj) || Object.keys(obj).length === 0;
        }
        /** deep merge of plain objects, arrays are replaced */
        static deepMerge(target, ...sources) {
            for (const source of sources) {
                if (!gn.lang.Var.isObject(source)) {
                    continue;
                }
                for (const key of Object.keys(source)) {
                    if (gn.lang.Var.isObject(source[key]) && gn.lang.Var.isObject(target[key])) {
                        gn.lang.Object.deepMerge(target[key], source[key]);
                    } else {
                        target[key] = source[key];
                    }
                }
            }
            return target;
        }
        /** reads "a.b.c" from obj */
        static get(obj, path, defaultValue) {
            let cur = obj;
            for (const part of globalThis.String(path).split(".")) {
                if (cur === null || cur === undefined) {
                    return defaultValue;
                }
                cur = cur[part];
            }
            return cur === undefined ? defaultValue : cur;
        }
        /**
         * Adds properties from source to target
         * @param {Object} target 
         * @param {Object} source 
         * @returns {Object} 
         */
        static merge(obj1, ...objs) {
            return Object.assign(obj1, ...objs.filter(o => !gn.lang.Var.isNull(o)));
        }
        static clone( value, deep )
        {
            if ( gn.lang.Var.isObject( value ) ) {
                var clone = {};
                for( var key in value ) {
                    clone[ key ] = deep ? gn.lang.Object.clone( value[key], deep ) : value[ key ];
                }
                return clone;
            }
            else if ( gn.lang.Var.isArray( value ) ) {
                var clone = [];
                for( let item of value ) {
                    clone.push( deep ? gn.lang.Object.clone( item, deep ) : item );
                }
                return clone;
            }
            return value;
        }
        static invert(obj) {
            if( gn.lang.Var.isObject(obj) ) {
                return Object.fromEntries(Object.entries(obj).map(([key, value]) => [value, key]));
            }
            return null;
        }
    }
    Enum = function( obj ) {
        return Object.freeze ? ( Object.freeze( obj ) ) : obj;
    };
}