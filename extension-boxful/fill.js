// Llena campos del formulario de Boxful buscando por etiqueta, placeholder, name o aria-label.
const CAMPOS = [
  ["Nombre", /nombre|name|destinatario|recipient|cliente/i],
  ["Teléfono", /tel[eé]fono|phone|celular|m[oó]vil|whats/i],
  ["Dirección", /direcci[oó]n|address|domicilio|calle/i],
  ["Contenido", /contenido|content|descripci[oó]n|description|producto/i],
  ["Monto a cobrar", /cobrar|contra ?entrega|\bcod\b|collect|monto|amount|valor/i],
  ["Referencia", /referencia|reference|orden|order/i],
  ["Notas", /nota|comentario|comment|observaci/i],
];
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
function parse(txt) {
  const d = {};
  txt.split("\n").forEach((l) => { const m = l.match(/^\s*([^:]+):\s*(.*)$/); if (m) d[norm(m[1]).trim().toLowerCase()] = m[2].trim(); });
  return {
    "Nombre": d["nombre"], "Teléfono": d["telefono"], "Dirección": d["direccion"], "Contenido": d["contenido"],
    "Monto a cobrar": (d["monto a cobrar"] || "").replace(/^L\s*/i, "").replace(/\s*\(.*$/, ""),
    "Referencia": d["referencia"], "Notas": d["notas"],
  };
}
function etiqueta(el) {
  const p = [el.getAttribute("aria-label"), el.placeholder, el.name, el.id];
  if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) p.push(l.textContent); }
  const w = el.closest("label"); if (w) p.push(w.textContent);
  let n = el.parentElement; for (let i = 0; i < 3 && n; i++, n = n.parentElement) { const l = n.querySelector("label, legend, .label, [class*=label]"); if (l && !l.contains(el)) { p.push(l.textContent); break; } }
  return norm(p.filter(Boolean).join(" "));
}
function poner(el, v) {
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.dispatchEvent(new Event("blur", { bubbles: true }));
}
function llenar(txt) {
  const datos = parse(txt), ok = [], miss = [], usados = new Set();
  const campos = [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]), textarea")].filter((e) => !e.disabled && !e.readOnly && e.offsetParent !== null);
  // El más específico primero: monto y teléfono antes que nombre/orden, que son palabras muy comunes.
  const orden = ["Monto a cobrar", "Teléfono", "Dirección", "Referencia", "Notas", "Contenido", "Nombre"];
  for (const k of orden) {
    const v = datos[k]; if (!v) continue;
    const re = CAMPOS.find((c) => c[0] === k)[1];
    const el = campos.find((e) => !usados.has(e) && re.test(etiqueta(e)));
    if (el) { poner(el, v); usados.add(el); ok.push(k); } else miss.push(k);
  }
  panel(datos, miss);
  return { ok, miss };
}
function panel(datos, miss) {
  document.getElementById("sp-bx-panel")?.remove();
  const p = document.createElement("div"); p.id = "sp-bx-panel";
  p.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#fff0f6;border:2px solid #e84a8a;border-radius:12px;padding:10px;font:13px system-ui;max-width:300px;box-shadow:0 6px 20px rgba(0,0,0,.25);color:#222";
  p.innerHTML = `<b>Pedido para Boxful</b> <button data-x style="float:right;border:0;background:none;font-size:16px;cursor:pointer">×</button><div style="margin-top:6px"></div>`;
  const box = p.lastChild;
  Object.entries(datos).filter(([, v]) => v).forEach(([k, v]) => {
    const b = document.createElement("button");
    b.textContent = `${miss.includes(k) ? "⚠ " : ""}${k}: ${v.length > 28 ? v.slice(0, 28) + "…" : v}`;
    b.style.cssText = "display:block;width:100%;text-align:left;margin:3px 0;padding:6px;border:1px solid #e84a8a;border-radius:6px;background:#fff;cursor:pointer";
    b.onclick = () => { navigator.clipboard.writeText(v); b.style.background = "#d7f7dc"; };
    box.appendChild(b);
  });
  p.querySelector("[data-x]").onclick = () => p.remove();
  document.body.appendChild(p);
}
chrome.runtime.onMessage.addListener((m, _s, send) => { if (m && m.type === "fill") send(llenar(m.txt)); });
