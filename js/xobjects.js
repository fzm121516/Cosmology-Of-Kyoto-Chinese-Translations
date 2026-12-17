'use strict';
function installXObjects(vm, P) {
  const B = vm.builtins;
  const symName = (v) => (v instanceof Sym ? v.name : lstr(v));
  let zTop = 20;
  const stageBox = () => { const r = P.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 640 }; };
  class XWindow {
    constructor(kind, title) {
      this.title = lstr(title); this.x = 100; this.y = 100; this.w = 200; this.h = 80; this.panels = []; this.handler = null;
      const el = this.el = document.createElement('div');
      el.className = 'xwin';
      el.innerHTML = '<div class="xwin-title"><span></span><button title="Закрыть">×</button></div><div class="xwin-body"></div>';
      el.querySelector('span').textContent = this.title;
      el.querySelector('button').onclick = () => { if (!this.callHandler('mgoaway')) this.dispose(); };
      el.style.display = 'none'; el.style.zIndex = ++zTop;
      document.body.appendChild(el);
      this.body = el.querySelector('.xwin-body');
      this.onResize = () => this.layout();
      window.addEventListener('resize', this.onResize);
      XWindow.open.add(this);
    }
    layout() {
      const s = stageBox();
      Object.assign(this.el.style, { left: (s.x + this.x * s.k) + 'px', top: (s.y + this.y * s.k) + 'px', width: (this.w * s.k) + 'px' });
      this.body.style.height = (this.h * s.k) + 'px';
      for (const p of this.panels) p.layout(s.k);
    }
    callHandler(name) {
      const h = this.handler;
      if (!(h instanceof Instance) || !h.factory) return false;
      const m = h.factory.methods.get(name.toLowerCase());
      if (!m) return false;
      vm.invoke(null, h.script, m, [], true, h);
      return true;
    }
    lingoString() { return '<Object window>'; }
    xobjMethod(m, a) {
      switch (m) {
        case 'mmove': this.x = toNum(a[0]); this.y = toNum(a[1]); this.layout(); return 0;
        case 'msize': this.w = toNum(a[0]); this.h = toNum(a[1]); this.layout(); return 0;
        case 'mshow': this.el.style.display = 'block'; this.el.style.zIndex = ++zTop; this.layout(); return 0;
        case 'mhide': this.el.style.display = 'none'; return 0;
        case 'msethandler': this.handler = a[0]; return 0;
        case 'mgetpanel': { const k = symName(a[0]).toLowerCase(); return this.panels.find((p) => p.handlerName === k) || 0; }
        case 'mdispose': this.dispose(); return 0;
        case 'msettitle': this.title = lstr(a[0]); this.el.querySelector('span').textContent = this.title; return 0;
        case 'merror': return '';
        default: return 0;
      }
    }
    dispose() { this.el.remove(); window.removeEventListener('resize', this.onResize); XWindow.open.delete(this); }
  }
  XWindow.open = new Set();
  class XPanel {
    constructor(kind, label, handler, win) {
      this.kind = symName(kind).toLowerCase(); this.label = lstr(label); this.handlerName = symName(handler).toLowerCase();
      this.win = win instanceof XWindow ? win : null; this.x = 0; this.y = 0; this.w = 80; this.h = 20; this.value = 0;
      const el = this.el = document.createElement(this.kind === 'castbitmap' ? 'canvas' : 'label');
      el.className = 'xpanel xpanel-' + this.kind;
      if (this.kind === 'radiobutton' || this.kind === 'checkbox') {
        this.input = document.createElement('input');
        this.input.type = this.kind === 'radiobutton' ? 'radio' : 'checkbox';
        el.appendChild(this.input);
        el.appendChild(document.createTextNode(' ' + this.label));
      } else if (this.kind !== 'castbitmap') {
        this.input = document.createElement('button'); this.input.textContent = this.label; el.appendChild(this.input);
      }
      el.style.display = 'none';
      el.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.win && this.handlerName) this.win.callHandler(this.handlerName);
      });
      if (this.win) { this.win.body.appendChild(el); this.win.panels.push(this); }
    }
    layout(k) {
      Object.assign(this.el.style, { left: (this.x * k) + 'px', top: (this.y * k) + 'px', width: (this.w * k) + 'px', height: (this.h * k) + 'px', fontSize: Math.max(10, 12 * k) + 'px' });
      if (this.kind === 'castbitmap') this.drawPicture();
    }
    drawPicture() {
      const r = this.value && P.member(toNum(this.value));
      const c = this.el;
      if (!r || r.m.type !== 'bitmap') { c.width = 1; c.height = 1; return; }
      const img = P.bitmapCanvas(r.mv, r.m, 36, 255, 0);
      if (!img) return;
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
    }
    lingoString() { return '<Object panel>'; }
    xobjMethod(m, a) {
      switch (m) {
        case 'mmove': this.x = toNum(a[0]); this.y = toNum(a[1]); if (this.win) this.layout(stageBox().k); return 0;
        case 'msize': this.w = toNum(a[0]); this.h = toNum(a[1]); if (this.win) this.layout(stageBox().k); return 0;
        case 'mshow': this.el.style.display = this.kind === 'castbitmap' ? 'block' : 'flex'; if (this.win) this.layout(stageBox().k); return 0;
        case 'mhide': this.el.style.display = 'none'; return 0;
        case 'msetvalue':
          this.value = a[0];
          if (this.input && this.input.type !== undefined && (this.input.type === 'radio' || this.input.type === 'checkbox')) this.input.checked = truthy(a[0]);
          if (this.kind === 'castbitmap') this.drawPicture();
          return 0;
        case 'mgetvalue': return this.input && (this.input.type === 'radio' || this.input.type === 'checkbox') ? (this.input.checked ? 1 : 0) : this.value;
        case 'mupdate': if (this.kind === 'castbitmap') this.drawPicture(); return 0;
        case 'mdispose': this.el.remove(); return 0;
        default: return 0;
      }
    }
  }
  B.window = (a) => {
    const m = symName(a[0]).toLowerCase();
    if (m === 'mnew') { const w = new XWindow(a[1], a[2]); return w; }
    if (m === 'merror') return '';
    return 0;
  };
  B.panel = (a) => {
    const m = symName(a[0]).toLowerCase();
    if (m === 'mnew') return new XPanel(a[1], a[2], a[3], a[4]);
    return 0;
  };
  B.rearwindow = (a) => ({ lingoString: () => '<Object rearwindow>', xobjMethod: (m) => (m === 'mgetmemoryneeded' ? 0 : 0) });
  P.closeXWindows = () => { for (const w of [...XWindow.open]) w.dispose(); };
}
