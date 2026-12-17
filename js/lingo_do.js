'use strict';
const DO_CACHE = new Map();
function compileDoString(code) {
  const key = String(code);
  if (DO_CACHE.has(key)) return DO_CACHE.get(key);
  const names = [], literals = [], ops = [];
  const nameId = (s) => { let i = names.indexOf(s); if (i < 0) { i = names.length; names.push(s); } return i; };
  const lit = (v) => { literals.push(v); return (literals.length - 1) * 6; };
  const emit = (op, arg = null) => ops.push({ pos: ops.length, op, arg, size: 1 });
  const src = key.replace(/[¬ﾂ]\s*(\r\n|\r|\n)/g, ' ');
  const lines = src.split(/\r\n|\r|\n/);
  const tokenize = (line) => {
    const t = [];
    let i = 0;
    while (i < line.length) {
      const c = line[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (c === '-' && line[i + 1] === '-') break;                     // comment
      if (c === '"' || c === '“' || c === '”') {
        let j = i + 1, s = '';
        while (j < line.length && line[j] !== '"' && line[j] !== '”' && line[j] !== '“') s += line[j++];
        t.push({ k: 'str', v: s }); i = j + 1; continue;
      }
      const num = /^\d+(\.\d+)?/.exec(line.slice(i));
      if (num) { t.push({ k: 'num', v: parseFloat(num[0]) }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i));
      if (id) { t.push({ k: 'id', v: id[0], l: id[0].toLowerCase() }); i += id[0].length; continue; }
      const two = line.substr(i, 2);
      if (['<>', '<=', '>=', '&&'].includes(two)) { t.push({ k: 'op', v: two }); i += 2; continue; }
      if ('+-*/&=<>(),[]:#'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
      i++;                                                             // unknown character: skip it
    }
    return t;
  };
  let T = [], p = 0;
  const peek = (o = 0) => T[p + o];
  const isOp = (v, o = 0) => T[p + o] && T[p + o].k === 'op' && T[p + o].v === v;
  const isId = (v, o = 0) => T[p + o] && T[p + o].k === 'id' && T[p + o].l === v;
  const expect = (v) => { if (isOp(v)) p++; };
  const BIN = [
    [['or'], { or: 'or' }],
    [['and'], { and: 'and' }],
    [['=', '<>', '<', '>', '<=', '>=', 'contains'], { '=': 'eq', '<>': 'nteq', '<': 'lt', '>': 'gt', '<=': 'lteq', '>=': 'gteq', contains: 'containsstr' }],
    [['&', '&&'], { '&': 'joinstr', '&&': 'joinpadstr' }],
    [['+', '-'], { '+': 'add', '-': 'sub' }],
    [['*', '/', 'mod'], { '*': 'mul', '/': 'div', mod: 'mod' }],
  ];
  const binAt = (level) => {
    const t = peek();
    if (!t) return null;
    const key = t.k === 'op' ? t.v : t.k === 'id' ? t.l : null;
    return BIN[level][0].includes(key) ? BIN[level][1][key] : null;
  };
  const expr = (level = 0) => {
    if (level >= BIN.length) return unary();
    expr(level + 1);
    for (let o; (o = binAt(level)); ) { p++; expr(level + 1); emit(o); }
  };
  const args = (close) => {
    let n = 0;
    if (isOp(close)) { p++; return 0; }
    for (;;) { expr(); n++; if (isOp(',')) { p++; continue; } expect(close); return n; }
  };
  const unary = () => {
    if (isOp('-')) { p++; unary(); emit('inv'); return; }
    if (isId('not')) { p++; unary(); emit('not'); return; }
    primary();
  };
  const primary = () => {
    const t = peek();
    if (!t) { emit('pushzero'); return; }
    if (t.k === 'num') { p++; if (Number.isInteger(t.v)) emit('pushint32', t.v); else emit('pushcons', lit(t.v)); return; }
    if (t.k === 'str') { p++; emit('pushcons', lit(t.v)); return; }
    if (isOp('(')) { p++; expr(); expect(')'); return; }
    if (isOp('#')) { p++; const s = peek(); p++; emit('pushsymb', nameId(s ? s.v : '')); return; }
    if (isOp('[')) { p++; const n = args(']'); emit('pusharglist', n); emit('pushlist'); return; }
    if (t.k === 'id') {
      p++;
      if (t.l === 'true') { emit('pushint32', 1); return; }
      if (t.l === 'false') { emit('pushzero'); return; }
      if (t.l === 'empty') { emit('pushcons', lit('')); return; }
      if (t.l === 'quote') { emit('pushcons', lit('"')); return; }
      if (t.l === 'return') { emit('pushcons', lit('\r')); return; }
      if (t.l === 'the') {                                           // the result, the mouseH, the frame ...
        const w = peek(); p++;
        emit('pusharglist', 0); emit('thebuiltin', nameId(w ? w.v : ''));
        return;
      }
      if (isOp('(')) { p++; const n = args(')'); emit('pusharglist', n); emit('extcall', nameId(t.v)); return; }
      emit('getglobal', nameId(t.v));
      return;
    }
    p++; emit('pushzero');
  };
  const statement = () => {
    const t = peek();
    if (!t || t.k !== 'id') return;
    const w = t.l;
    if (w === 'nothing') return;
    if (w === 'go') {
      p++;
      if (isId('to')) p++;
      if (isId('loop')) { emit('pushint32', 0); emit('pusharglist', 1); emit('extcall', nameId('marker')); p++; }
      else if (isId('next')) { emit('pushint32', 1); emit('pusharglist', 1); emit('extcall', nameId('marker')); p++; }
      else if (isId('previous')) { emit('pushint32', -1); emit('pusharglist', 1); emit('extcall', nameId('marker')); p++; }
      else if (isId('movie')) { p++; emit('pushint32', 1); expr(); emit('pusharglistnoret', 2); emit('extcall', nameId('go')); return; }
      else { if (isId('frame')) p++; expr(); }
      if (isId('of') && isId('movie', 1)) { p += 2; expr(); emit('pusharglistnoret', 2); }
      else emit('pusharglistnoret', 1);
      emit('extcall', nameId('go'));
      return;
    }
    if (w === 'set' || (peek(1) && isOp('=', 1) && w !== 'the')) {   // set x = e / set x to e / set the p to e
      if (w === 'set') p++;
      if (isId('the')) {
        p++; const prop = peek(); p++;
        if (isId('to') || isOp('=')) p++;
        expr(); emit('setmovieprop', nameId(prop ? prop.v : ''));
        return;
      }
      const v = peek(); p++;
      if (isId('to') || isOp('=')) p++;
      expr(); emit('setglobal', nameId(v ? v.v : ''));
      return;
    }
    if (w === 'put') {                                                // put e into x / put e (message window)
      p++; expr();
      if (isId('into')) { p++; const v = peek(); p++; emit('setglobal', nameId(v ? v.v : '')); }
      else emit('pop', 1);
      return;
    }
    p++;
    let n = 0;
    if (isOp('(') && (() => { let d = 0, q = p; for (; q < T.length; q++) { if (T[q].k === 'op' && T[q].v === '(') d++; if (T[q].k === 'op' && T[q].v === ')' && --d === 0) break; } return q >= T.length - 1; })()) {
      p++; n = args(')');
    } else if (peek()) {
      for (;;) {
        if (n === 0 && peek() && peek().k === 'id' && (w === 'sound') && !isOp('(', 1)) { emit('pushsymb', nameId(peek().v)); p++; n++; if (!peek()) break; if (isOp(',')) { p++; continue; } continue; }
        expr(); n++;
        if (isOp(',')) { p++; continue; }
        if (!peek()) break;
        break;
      }
    }
    emit('pusharglistnoret', n);
    emit('extcall', nameId(t.v));
  };
  for (const line of lines) {
    T = tokenize(line); p = 0;
    if (!T.length) continue;
    statement();
  }
  emit('ret');
  const handler = { name: 'do', lname: 'do', args: [], locals: [], globals: [], ops, byPos: new Map(ops.map((o, i) => [o.pos, i])) };
  const script = { cast: 'do', flags: 0, names, literals, handlers: [handler], properties: [], globals: [] };
  const out = { script, handler };
  DO_CACHE.set(key, out);
  return out;
}
