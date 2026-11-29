/* dc-lite: tiny runtime that renders the portfolio's component templates
   ({{holes}}, <sc-if>, <sc-for>, <dc-import>) and patches the live DOM on state changes. */
(function () {
  'use strict';
  var reg = {};
  var handlers = {};
  var refs = [];
  var hid = 0;
  var root = null, rootName = null, rootProps = null, rootInst = null;
  var pending = false;
  var mounted = [];
  var SVG = 'http://www.w3.org/2000/svg';

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (o) {
    var next = typeof o === 'function' ? o(this.state) : o;
    this.state = Object.assign({}, this.state, next);
    schedule();
  };
  DCLogic.prototype.forceUpdate = function () { schedule(); };
  DCLogic.prototype.renderVals = function () { return {}; };

  function define(name, html, code) {
    var t = document.createElement('template');
    t.innerHTML = html;
    var Cls;
    try {
      Cls = new Function('DCLogic', code + '\n;return Component;')(DCLogic);
    } catch (e) {
      console.error('[dc-lite] ' + name, e);
      Cls = function (p) { DCLogic.call(this, p); };
      Cls.prototype = Object.create(DCLogic.prototype);
    }
    reg[name] = { t: t, Cls: Cls };
  }

  var LIT = /^(true|false|null|undefined|-?\d+(\.\d+)?|'[^']*'|"[^"]*")$/;
  function lookup(path, scope) {
    path = path.trim();
    if (LIT.test(path)) {
      if (path === 'true') return true;
      if (path === 'false') return false;
      if (path === 'null') return null;
      if (path === 'undefined') return undefined;
      if (path[0] === "'" || path[0] === '"') return path.slice(1, -1);
      return Number(path);
    }
    var parts = path.split('.');
    var v = scope[parts[0]];
    for (var i = 1; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  var WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  function interp(s, scope) {
    return s.replace(HOLE, function (_, p) { var v = lookup(p, scope); return v == null ? '' : String(v); });
  }

  function Ctx(inst) { this.inst = inst; this.n = 0; }

  function renderComponent(name, props, ctx, parent, owner) {
    var def = reg[name];
    if (!def) { console.warn('[dc-lite] missing component', name); return; }
    var key = name + '#' + (ctx.n++);
    owner.kids = owner.kids || {};
    var inst = owner.kids[key];
    if (!inst) {
      inst = new def.Cls(props);
      inst.__new = true;
      owner.kids[key] = inst;
    } else {
      inst.props = props;
    }
    var vals = inst.renderVals ? (inst.renderVals() || {}) : {};
    var scope = Object.assign(Object.create(null), vals);
    var c = new Ctx(inst);
    renderKids(def.t.content, scope, c, parent, false);
    if (inst.__new) { inst.__new = false; mounted.push(inst); }
  }

  function renderKids(node, scope, ctx, parent, inSvg) {
    for (var ch = node.firstChild; ch; ch = ch.nextSibling) renderNode(ch, scope, ctx, parent, inSvg);
  }

  function renderNode(n, scope, ctx, parent, inSvg) {
    if (n.nodeType === 3) {
      var tx = n.nodeValue;
      parent.appendChild(document.createTextNode(tx.indexOf('{{') < 0 ? tx : interp(tx, scope)));
      return;
    }
    if (n.nodeType !== 1) return;
    var tag = n.localName;
    if (tag === 'helmet') return;
    if (tag === 'sc-if') {
      var m = WHOLE.exec(n.getAttribute('value') || '');
      if (m && lookup(m[1], scope)) renderKids(n, scope, ctx, parent, inSvg);
      return;
    }
    if (tag === 'sc-for') {
      var lm = WHOLE.exec(n.getAttribute('list') || '');
      var list = lm ? lookup(lm[1], scope) : null;
      var as = n.getAttribute('as') || 'item';
      (list || []).forEach(function (item, i) {
        var s = Object.create(scope);
        s[as] = item; s.$index = i;
        renderKids(n, s, ctx, parent, inSvg);
      });
      return;
    }
    if (tag === 'dc-import') {
      var props = {};
      for (var a = 0; a < n.attributes.length; a++) {
        var at = n.attributes[a];
        if (at.name === 'name' || at.name.indexOf('hint-') === 0) continue;
        var pn = at.name.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
        var wm = WHOLE.exec(at.value);
        props[pn] = wm ? lookup(wm[1], scope) : interp(at.value, scope);
      }
      renderComponent(n.getAttribute('name'), props, ctx, parent, ctx.inst);
      return;
    }
    var svg = inSvg || tag === 'svg';
    var el = svg ? document.createElementNS(SVG, n.tagName === n.localName ? n.localName : n.localName) : document.createElement(tag);
    for (var j = 0; j < n.attributes.length; j++) {
      var att = n.attributes[j];
      var name = att.name, val = att.value;
      var whole = WHOLE.exec(val);
      if (/^on[a-z]+$/.test(name)) {
        if (whole) {
          var fn = lookup(whole[1], scope);
          if (typeof fn === 'function') {
            var id = el.getAttribute('data-dce') || String(++hid);
            el.setAttribute('data-dce', id);
            handlers[id] = handlers[id] || {};
            handlers[id][name.slice(2)] = fn;
          }
        }
        continue;
      }
      if (name === 'ref') {
        if (whole) {
          var rf = lookup(whole[1], scope);
          if (typeof rf === 'function') { var rid = String(++hid); el.setAttribute('data-dcr', rid); refs.push([rid, rf]); }
        }
        continue;
      }
      if (whole) {
        var v = lookup(whole[1], scope);
        if (/^(aria|data)-/.test(name)) { if (v != null) el.setAttribute(name, String(v)); continue; }
        if (v === false || v == null) continue;
        el.setAttribute(name, v === true ? '' : String(v));
      } else {
        el.setAttribute(name, val.indexOf('{{') < 0 ? val : interp(val, scope));
      }
    }
    var src = tag === 'template' ? n.content : n;
    renderKids(src, scope, ctx, el, svg && tag !== 'foreignobject');
    parent.appendChild(el);
  }

  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    var i, at;
    for (i = a.attributes.length - 1; i >= 0; i--) { at = a.attributes[i]; if (!b.hasAttribute(at.name)) a.removeAttribute(at.name); }
    for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    morphKids(a, b);
  }
  function morphKids(a, b) {
    var bk = Array.prototype.slice.call(b.childNodes);
    for (var i = 0; i < bk.length; i++) {
      var ac = a.childNodes[i];
      if (!ac) a.appendChild(bk[i]); else morph(ac, bk[i]);
    }
    while (a.childNodes.length > bk.length) a.removeChild(a.lastChild);
  }

  function render() {
    pending = false;
    handlers = {}; refs = []; hid = 0; mounted = [];
    var frag = document.createElement('div');
    var ctx = new Ctx(rootInst);
    renderComponent(rootName, rootProps, ctx, frag, rootInst);
    morphKids(root, frag);
    refs.forEach(function (r) {
      var el = root.querySelector('[data-dcr="' + r[0] + '"]');
      try { r[1](el); } catch (e) { console.error(e); }
    });
    mounted.forEach(function (inst) { if (inst.componentDidMount) { try { inst.componentDidMount(); } catch (e) { console.error(e); } } });
  }
  function schedule() {
    if (pending || !root) return;
    pending = true;
    (window.requestAnimationFrame || setTimeout)(render);
  }

  function dispatch(e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.nodeType === 1 && t.hasAttribute('data-dce')) {
        var h = handlers[t.getAttribute('data-dce')];
        var fn = h && h[e.type];
        if (fn) {
          try { Object.defineProperty(e, 'currentTarget', { value: t, configurable: true }); } catch (x) {}
          fn(e);
          return;
        }
      }
      t = t.parentNode;
    }
  }
  ['click', 'input', 'change', 'submit', 'keydown'].forEach(function (ev) { document.addEventListener(ev, dispatch); });

  function mount(el, name, props) {
    root = el; rootName = name; rootProps = props || {};
    rootInst = { kids: {} };
    render();
  }

  window.DC = { define: define, mount: mount, DCLogic: DCLogic };
})();
