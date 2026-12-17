/* Offline Chinese answer helper. Each entry supplies an engine value and accepted spellings. */
(function (root) {
  function normalize(s) {
    return s.normalize("NFKC").toLowerCase().replace(/u:/g,"v")
      .normalize("NFD").replace(/u\u0308/g,"v").replace(/\p{M}/gu,"")
      .replace(/[\s'’。！？.!?]+/gu,"");
  }
  function answers(entries) {
    const map = new Map();
    for (const [value, ...aliases] of entries) {
      for (const alias of aliases) {
        const key = normalize(alias);
        if (!key || (map.has(key) && map.get(key) !== value))
          throw new Error("空答案或同音冲突 " + alias);
        map.set(key,value);
      }
    }
    return text => map.get(normalize(text));
  }
  function bind(input, submit) {
    let composing = false;
    const start = () => { composing = true; };
    const end = () => { composing = false; };
    function key(e) {
      if (composing || e.isComposing || e.keyCode === 229) {
        e.stopPropagation();
        return;
      }
      if (e.key === "Enter") {
        e.stopPropagation();
        e.preventDefault();
        if (!e.repeat) submit(input.value);
      }
    }
    const events = {compositionstart:start, compositionend:end, keydown:key};
    for (const [name,fn] of Object.entries(events)) input.addEventListener(name,fn);
    return () => {
      for (const [name,fn] of Object.entries(events)) input.removeEventListener(name,fn);
    };
  }
  root.KyotoZh = {answers,bind,normalize,font:'"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif'};
})(globalThis);
