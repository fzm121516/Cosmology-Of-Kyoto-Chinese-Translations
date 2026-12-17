'use strict';
class Sym { constructor(name) { this.name = name; } toString() { return '#' + this.name; } }
const SYMS = new Map();
function sym(name) { const k = name.toLowerCase(); if (!SYMS.has(k)) SYMS.set(k, new Sym(name)); return SYMS.get(k); }
class PropList { constructor(keys = [], vals = []) { this.keys = keys; this.vals = vals; } }
class ArgList { constructor(args, noRet) { this.args = args; this.noRet = noRet; } }
class VarRef { constructor(kind, name) { this.kind = kind; this.name = name; } }
class ChunkRef { constructor(spec) { this.spec = spec; } }
const OPS1 = { 0x01: 'ret', 0x02: 'retfactory', 0x03: 'pushzero', 0x04: 'mul', 0x05: 'add', 0x06: 'sub', 0x07: 'div',
  0x08: 'mod', 0x09: 'inv', 0x0a: 'joinstr', 0x0b: 'joinpadstr', 0x0c: 'lt', 0x0d: 'lteq', 0x0e: 'nteq', 0x0f: 'eq',
  0x10: 'gt', 0x11: 'gteq', 0x12: 'and', 0x13: 'or', 0x14: 'not', 0x15: 'containsstr', 0x16: 'contains0str',
  0x17: 'getchunk', 0x18: 'hilitechunk', 0x19: 'ontospr', 0x1a: 'intospr', 0x1b: 'getfield', 0x1c: 'starttell',
  0x1d: 'endtell', 0x1e: 'pushlist', 0x1f: 'pushproplist', 0x21: 'swap' };
const OPSN = { 0x01: 'pushint8', 0x02: 'pusharglistnoret', 0x03: 'pusharglist', 0x04: 'pushcons', 0x05: 'pushsymb',
  0x06: 'pushvarref', 0x08: 'getglobal2', 0x09: 'getglobal', 0x0a: 'getprop', 0x0b: 'getparam', 0x0c: 'getlocal',
  0x0e: 'setglobal2', 0x0f: 'setglobal', 0x10: 'setprop', 0x11: 'setparam', 0x12: 'setlocal', 0x13: 'jmp',
  0x14: 'endrepeat', 0x15: 'jmpifz', 0x16: 'localcall', 0x17: 'extcall', 0x18: 'objcallv4', 0x19: 'put',
  0x1a: 'putchunk', 0x1b: 'deletechunk', 0x1c: 'get', 0x1d: 'set', 0x1f: 'getmovieprop', 0x20: 'setmovieprop',
  0x21: 'getobjprop', 0x22: 'setobjprop', 0x23: 'tellcall', 0x24: 'peek', 0x25: 'pop', 0x26: 'thebuiltin',
  0x27: 'objcall', 0x29: 'pushchunkvarref', 0x2a: 'pushint16', 0x2b: 'pushint32', 0x2c: 'getchainedprop',
  0x2d: 'pushfloat32', 0x2e: 'gettoplevelprop', 0x2f: 'newobj' };
function decodeHandler(h) {
  if (h.ops) return h.ops;
  const c = h.code, ops = [], byPos = new Map();
  let p = 0;
  while (p < c.length) {
    const b = c[p];
    let op, arg = null, size = 1;
    if (b < 0x40) op = OPS1[b] || ('op' + b.toString(16));
    else {
      const base = b & 0x3f;
      op = OPSN[base] || ('op' + b.toString(16));
      if (b >= 0xc0) { arg = (c[p + 1] << 24 | c[p + 2] << 16 | c[p + 3] << 8 | c[p + 4]) >>> 0; size = 5; }
      else if (b >= 0x80) {
        arg = c[p + 1] << 8 | c[p + 2]; size = 3;
        if (op === 'pushint16' || op === 'pushint8') arg = arg << 16 >> 16;
      } else { arg = c[p + 1]; size = 2; }
      if (op === 'pushint32' && b >= 0xc0) arg = arg | 0;
    }
    byPos.set(p, ops.length);
    ops.push({ pos: p, op, arg, size });
    p += size;
  }
  h.ops = ops;
  h.byPos = byPos;
  return ops;
}
const truthy = (v) => !(v === undefined || v === null || v === 0 || v === false || v === '');
const isNum = (v) => typeof v === 'number';
function toNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const n = parseFloat(v); return isNaN(n) ? v : n; }
  if (v === undefined || v === null) return 0;
  return v;
}
function lstr(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0');
  if (v instanceof Sym) return v.name;
  if (Array.isArray(v)) return '[' + v.map(lrepr).join(', ') + ']';
  if (v instanceof PropList) return '[' + v.keys.map((k, i) => lrepr(k) + ': ' + lrepr(v.vals[i])).join(', ') + ']';
  if (v && v.lingoString) return v.lingoString();
  return String(v);
}
function lrepr(v) { return typeof v === 'string' ? '"' + v + '"' : v instanceof Sym ? '#' + v.name : lstr(v); }
function leq(a, b) {
  if (typeof a === 'string' || typeof b === 'string') {
    if (isNum(a) || isNum(b)) { const x = toNum(a), y = toNum(b); if (isNum(x) && isNum(y)) return x === y; }
    return lstr(a).toLowerCase() === lstr(b).toLowerCase();
  }
  if (a instanceof Sym || b instanceof Sym) return a === b;
  if (a === undefined || a === null) return b === undefined || b === null || b === 0;
  if (b === undefined || b === null) return a === 0;
  return a === b;
}
function lcmp(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
  const x = toNum(a), y = toNum(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
function arith(op, a, b) {
  a = toNum(a); b = toNum(b);
  if (!isNum(a) || !isNum(b)) return 0;
  switch (op) {
    case 'add': return a + b;
    case 'sub': return a - b;
    case 'mul': return a * b;
    case 'div': if (b === 0) return 0; return Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;
    case 'mod': if (b === 0) return 0; return Math.trunc(a) % Math.trunc(b);
  }
}
function chunkOf(str, spec) {
  let s = lstr(str);
  const pick = (parts, a, b) => { if (!a) return null; if (!b || b < a) b = a; return parts.slice(a - 1, b); };
  if (spec.firstLine) { const r = pick(s.split(/\r|\n/), spec.firstLine, spec.lastLine); s = r ? r.join('\r') : s; }
  if (spec.firstItem) { const r = pick(s.split(','), spec.firstItem, spec.lastItem); s = r ? r.join(',') : s; }
  if (spec.firstWord) { const r = pick(s.split(/[ \t\r\n]+/).filter((w) => w), spec.firstWord, spec.lastWord); s = r ? r.join(' ') : s; }
  if (spec.firstChar) { const a = spec.firstChar, b = spec.lastChar && spec.lastChar >= a ? spec.lastChar : a; s = s.substring(a - 1, b); }
  return s;
}
class Instance {
  constructor(script, vm) { this.script = script; this.props = new Map(); for (const p of script.properties) if (p) this.props.set(p.toLowerCase(), undefined); this.vm = vm; }
  lingoString() { return '<Object ' + (this.script.factoryName || 'script') + '>'; }
}
class Frame {
  constructor(script, handler, args, me) {
    this.script = script; this.handler = handler; this.ops = decodeHandler(handler);
    this.pc = 0; this.stack = []; this.args = args; this.locals = new Map(); this.me = me;
    this.noRet = false;
  }
}
class VM {
  constructor(player) {
    this.p = player;
    this.globals = new Map();
    this.calls = [];          // our own call stack (Frame[])
    this.result = undefined;  // value returned by the last finished handler
    this.warned = new Set();
    this.builtins = {};
    this.theProps = {};
  }
  warn(msg) { if (!this.warned.has(msg)) { this.warned.add(msg); console.warn('[lingo]', msg); this.p.debug('? ' + msg); } }
  get running() { return this.calls.length > 0; }
  call(script, handler, args = [], me = null) {
    const f = new Frame(script, handler, args, me);
    f.noRet = true;
    this.calls.push(f);
    return f;
  }
  run(budget = 200000) {
    this.yieldRequested = false;
    while (this.calls.length) {
      if (--budget <= 0 || this.yieldRequested || this.suspended) return false;
      const f = this.calls[this.calls.length - 1];
      if (f.pc >= f.ops.length) { this.finish(f, undefined); continue; }
      const ins = f.ops[f.pc++];
      const isCall = ins.op === 'extcall' || ins.op === 'objcallv4' || ins.op === 'localcall';
      const snapshot = isCall ? f.stack.slice() : null;
      try { this.exec(f, ins); } catch (e) {
        if (e && e.suspend && snapshot) {
          f.stack.length = 0; f.stack.push(...snapshot); f.pc--;
          this.suspended = true;
          e.suspend.then(() => { this.suspended = false; }, () => { this.suspended = false; });
          return false;
        }
        console.error(e, f, ins);
        this.p.debug('Ошибка Lingo в ' + f.handler.name + ' (роль ' + f.script.cast + ', ' + ins.op + ' ' + ins.arg + ' @' + ins.pos + '): ' + e.message);
        this.calls.length = 0;
        return true;
      }
    }
    return true;
  }
  finish(f, value) {
    this.calls.pop();
    if (f.returnInstance) value = f.me;     // factory mNew always returns the new object
    if (value !== undefined || f.returnInstance) this.result = value;   // 'the result' = last value a handler returned
    const caller = this.calls[this.calls.length - 1];
    if (caller && !f.noRet) caller.stack.push(value);
  }
  jumpTo(f, pos) { const i = f.handler.byPos.get(pos); if (i === undefined) throw new Error('bad jump ' + pos); f.pc = i; }
  name(f, id) { return f.script.names[id]; }
  getVar(f, kind, name) {
    const k = name.toLowerCase();
    if (kind === 'global') return this.globals.get(k);
    if (kind === 'prop') return f.me ? f.me.props.get(k) : this.globals.get(k);
    if (kind === 'local') return f.locals.get(k);
    return undefined;
  }
  exec(f, ins) {
    const S = f.stack, pop = () => S.pop(), push = (v) => S.push(v);
    const { op, arg } = ins;
    switch (op) {
      case 'ret': this.finish(f, S.length ? S[S.length - 1] : undefined); return;
      case 'retfactory': this.finish(f, f.me); return;
      case 'pushzero': push(0); return;
      case 'mul': case 'add': case 'sub': case 'div': case 'mod': { const b = pop(), a = pop(); push(arith(op, a, b)); return; }
      case 'inv': { const a = toNum(pop()); push(isNum(a) ? -a : 0); return; }
      case 'joinstr': { const b = pop(), a = pop(); push(lstr(a) + lstr(b)); return; }
      case 'joinpadstr': { const b = pop(), a = pop(); push(lstr(a) + ' ' + lstr(b)); return; }
      case 'lt': { const b = pop(), a = pop(); push(lcmp(a, b) < 0 ? 1 : 0); return; }
      case 'lteq': { const b = pop(), a = pop(); push(lcmp(a, b) <= 0 ? 1 : 0); return; }
      case 'gt': { const b = pop(), a = pop(); push(lcmp(a, b) > 0 ? 1 : 0); return; }
      case 'gteq': { const b = pop(), a = pop(); push(lcmp(a, b) >= 0 ? 1 : 0); return; }
      case 'eq': { const b = pop(), a = pop(); push(leq(a, b) ? 1 : 0); return; }
      case 'nteq': { const b = pop(), a = pop(); push(leq(a, b) ? 0 : 1); return; }
      case 'and': { const b = pop(), a = pop(); push(truthy(a) && truthy(b) ? 1 : 0); return; }
      case 'or': { const b = pop(), a = pop(); push(truthy(a) || truthy(b) ? 1 : 0); return; }
      case 'not': push(truthy(pop()) ? 0 : 1); return;
      case 'containsstr': { const b = pop(), a = pop(); push(lstr(a).toLowerCase().includes(lstr(b).toLowerCase()) ? 1 : 0); return; }
      case 'contains0str': { const b = pop(), a = pop(); push(lstr(a).toLowerCase().startsWith(lstr(b).toLowerCase()) ? 1 : 0); return; }
      case 'getchunk': { const str = pop(); const spec = this.popChunkSpec(S); push(chunkOf(str, spec)); return; }
      case 'hilitechunk': { pop(); this.popChunkSpec(S); return; }
      case 'ontospr': { const b = pop(), a = pop(); push(this.p.spritesIntersect(a, b) ? 1 : 0); return; }
      case 'intospr': { const b = pop(), a = pop(); push(this.p.spriteWithin(a, b) ? 1 : 0); return; }
      case 'getfield': push(this.p.fieldText(pop())); return;
      case 'starttell': case 'endtell': pop(); return;
      case 'pushlist': push(pop().args.slice()); return;
      case 'pushproplist': { const a = pop().args; const pl = new PropList(); for (let i = 0; i + 1 < a.length; i += 2) { pl.keys.push(a[i]); pl.vals.push(a[i + 1]); } push(pl); return; }
      case 'swap': { const b = pop(), a = pop(); push(b); push(a); return; }
      case 'pushint8': case 'pushint16': case 'pushint32': push(arg); return;
      case 'pushfloat32': { const dv = new DataView(new ArrayBuffer(4)); dv.setUint32(0, arg); push(dv.getFloat32(0)); return; }
      case 'pusharglist': case 'pusharglistnoret': { const args = arg ? S.splice(S.length - arg, arg) : []; push(new ArgList(args, op === 'pusharglistnoret')); return; }
      case 'pushcons': push(f.script.literals[Math.floor(arg / 6)]); return;
      case 'pushsymb': push(sym(this.name(f, arg))); return;
      case 'pushvarref': push(new VarRef('name', this.name(f, arg))); return;
      case 'getglobal': case 'getglobal2': push(this.globals.get(this.name(f, arg).toLowerCase())); return;
      case 'setglobal': case 'setglobal2': this.globals.set(this.name(f, arg).toLowerCase(), pop()); return;
      case 'getprop': { const n = this.name(f, arg).toLowerCase(); push(f.me ? f.me.props.get(n) : this.globals.get(n)); return; }
      case 'setprop': { const n = this.name(f, arg).toLowerCase(); const v = pop(); if (f.me) f.me.props.set(n, v); else this.globals.set(n, v); return; }
      case 'getparam': push(f.args[Math.floor(arg / 6)]); return;
      case 'setparam': f.args[Math.floor(arg / 6)] = pop(); return;
      case 'getlocal': push(f.locals.get(Math.floor(arg / 6))); return;
      case 'setlocal': f.locals.set(Math.floor(arg / 6), pop()); return;
      case 'jmp': this.jumpTo(f, ins.pos + arg); return;
      case 'endrepeat': this.jumpTo(f, ins.pos - arg); if (this.p.pollingYield()) this.yieldRequested = true; return;
      case 'jmpifz': if (!truthy(pop())) this.jumpTo(f, ins.pos + arg); return;
      case 'localcall': { const al = pop(); this.invoke(f, f.script, f.script.handlers[arg], al.args, al.noRet, f.me); return; }
      case 'extcall': { const al = pop(); this.callName(f, this.name(f, arg), al.args, al.noRet); return; }
      case 'thebuiltin': { const al = pop(); this.callName(f, this.name(f, arg), al.args, false, true); return; }
      case 'objcallv4': {
        const ref = pop(); const al = pop();
        let obj;
        const method = al.args[0];
        if (ref instanceof VarRef) {
          if (ref.name.toLowerCase() === 'me' && f.me) obj = f.me;
          else obj = arg === 1 ? this.globals.get(ref.name.toLowerCase()) : this.lookupVar(f, ref.name);
          if (obj === undefined) {
            const fac = this.p.factory(ref.name.toLowerCase());
            if (fac) { this.callFactory(f, fac, al.args, al.noRet); return; }
            const args = al.args.slice();
            if (args[0] instanceof Sym) {
              const v = this.lookupVar(f, args[0].name);
              if (v !== undefined) args[0] = v;
            }
            if (this.p.findMovieHandler(ref.name.toLowerCase()) || this.builtins[ref.name.toLowerCase()]) {
              this.callName(f, ref.name, args, al.noRet); return;
            }
          }
        } else if (arg === 5) obj = f.locals.get(Math.floor(toNum(ref) / 6));     // object in a local variable
        else if (arg === 4) obj = f.args[Math.floor(toNum(ref) / 6)];               // ... in a parameter
        else obj = ref;
        this.callMethod(f, obj, method instanceof Sym ? method.name : lstr(method), al.args.slice(1), al.noRet);
        return;
      }
      case 'put': this.p.put(f, arg, S, this); return;
      case 'putchunk': this.p.putChunk(f, arg, S, this); return;
      case 'deletechunk': this.p.deleteChunk(f, arg, S, this); return;
      case 'get': push(this.p.theGet(arg, S, this)); return;
      case 'set': this.p.theSet(arg, S, this); return;
      case 'getmovieprop': push(this.p.movieProp(this.name(f, arg))); return;
      case 'setmovieprop': this.p.setMovieProp(this.name(f, arg), pop()); return;
      case 'getobjprop': { const o = pop(); push(this.objProp(o, this.name(f, arg))); return; }
      case 'setobjprop': { const v = pop(), o = pop(); this.setObjProp(o, this.name(f, arg), v); return; }
      case 'peek': push(S[S.length - 1 - arg]); return;
      case 'pop': for (let i = 0; i < arg; i++) pop(); return;
      case 'pushchunkvarref': push(pop()); return;
      default: this.warn('неизвестная операция ' + op); return;
    }
  }
  popChunkSpec(S) {
    const spec = {};
    spec.lastLine = toNum(S.pop()); spec.firstLine = toNum(S.pop());
    spec.lastItem = toNum(S.pop()); spec.firstItem = toNum(S.pop());
    spec.lastWord = toNum(S.pop()); spec.firstWord = toNum(S.pop());
    spec.lastChar = toNum(S.pop()); spec.firstChar = toNum(S.pop());
    return spec;
  }
  lookupVar(f, name) {
    const k = name.toLowerCase();
    const ai = f.handler.args.findIndex((a) => a && a.toLowerCase() === k);
    if (ai >= 0) return f.args[ai];
    const li = f.handler.locals.findIndex((a) => a && a.toLowerCase() === k);
    if (li >= 0) return f.locals.get(li);
    return this.globals.get(k);
  }
  invoke(f, script, handler, args, noRet, me = null) {
    if (me && handler.args.length && handler.args[0] === undefined) args = [me, ...args];
    const nf = new Frame(script, handler, args.slice(), me);
    nf.noRet = noRet;
    this.calls.push(nf);
  }
  callName(f, name, args, noRet, isThe = false) {
    const lname = name.toLowerCase();
    if (lname === 'return' && !isThe) { this.finish(f, args[0]); return; }
    const obs = !isThe && this.p.observers && this.p.observers[lname];
    if (obs) obs(args);
    const ov = !isThe && this.p.overrides && this.p.overrides[lname];
    if (ov) { const r = ov(args, f); if (!noRet) f.stack.push(r); if (r !== undefined) this.result = r; return; }
    if (!isThe) {
      const fac = this.p.factory(lname);
      if (fac) { this.callFactory(f, fac, args, noRet); return; }
      const h = this.p.findMovieHandler(lname);
      if (h) { this.invoke(f, h.script, h.handler, args, noRet); return; }
    }
    const b = this.builtins[(isThe ? 'the ' : '') + lname] || (isThe ? this.builtins[lname] : null);
    if (b) {
      const r = b.apply(this, [args, f]);
      if (r instanceof Promise) { this.warn('async builtin ' + lname); return; }
      if (!noRet) f.stack.push(r);
      return;
    }
    this.warn('нет обработчика/функции ' + (isThe ? 'the ' : '') + name);
    if (!noRet) f.stack.push(undefined);
  }
  callFactory(f, fac, args, noRet) {
    const method = args[0] instanceof Sym ? args[0].name : lstr(args[0]);
    if (method.toLowerCase() === 'mnew') {
      const inst = new Instance(fac.script, this);
      inst.factory = fac;
      const h = fac.methods.get('mnew');
      if (h) { this.invoke(f, fac.script, h, args.slice(1), noRet, inst); this.calls[this.calls.length - 1].returnInstance = true; }
      else if (!noRet) f.stack.push(inst);
      return;
    }
    this.callMethod(f, fac, method, args.slice(1), noRet);
  }
  callMethod(f, obj, method, args, noRet) {
    const m = method.toLowerCase();
    if (obj instanceof Instance) {
      const h = obj.factory && obj.factory.methods.get(m);
      if (h) { this.invoke(f, obj.script, h, args, noRet, obj); return; }
      if (m === 'mdispose') { if (!noRet) f.stack.push(undefined); return; }
      if (m === 'mget') { if (!noRet) f.stack.push(obj.props.get('__array_' + toNum(args[0]))); return; }
      if (m === 'mput') { obj.props.set('__array_' + toNum(args[0]), args[1]); if (!noRet) f.stack.push(undefined); return; }
    }
    if (obj && obj.xobjMethod) {
      const r = obj.xobjMethod(m, args, this);
      if (!noRet) f.stack.push(r);
      return;
    }
    if (obj && obj.methods && obj.script) {   // calling a factory without an instance
      const h = obj.methods.get(m);
      if (h) { this.invoke(f, obj.script, h, args, noRet, null); return; }
    }
    this.warn('метод ' + method + ' у ' + lstr(obj) + ' (в ' + f.handler.name + ', роль ' + f.script.cast + ')');
    if (!noRet) f.stack.push(undefined);
  }
  objProp(o, name) {
    const k = name.toLowerCase();
    if (o instanceof Instance) return o.props.get(k);
    if (Array.isArray(o) && k === 'count') return o.length;
    if (o instanceof PropList && k === 'count') return o.keys.length;
    this.warn('свойство ' + name + ' у ' + lstr(o));
    return undefined;
  }
  setObjProp(o, name, v) {
    if (o instanceof Instance) { o.props.set(name.toLowerCase(), v); return; }
    this.warn('установка свойства ' + name);
  }
}
