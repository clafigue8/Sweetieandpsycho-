/* Panel de administración de la tienda.
 * Lee y escribe data/store.json en el repositorio de GitHub mediante la API
 * de contenidos. Las fotos se suben a assets/products/. */
(() => {
  "use strict";

  const NS = "sp-" + ((location.pathname.split("/")[1] || "site").toLowerCase().replace(/[^a-z0-9]/g, "")) + "-"; // cada tienda guarda lo suyo (comparten dominio)
  const CFG_KEY = NS + "admin-config";
  const DRAFT_KEY = NS + "admin-draft";
  const PREVIEW_KEY = NS + "preview";
  const DATA_PATH = "data/store.json";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let cfg = null;        // { owner, repo, branch, token } — null en modo sin conexión
  let data = null;       // contenido de store.json que se está editando
  let published = "";    // JSON publicado, para saber si hay cambios
  let baseSha = null;    // sha del store.json que cargamos
  const localImages = new Map(); // ruta → objectURL mientras GitHub Pages despliega

  const FONTS = ["Poppins", "Inter", "Montserrat", "Nunito", "Quicksand", "DM Sans", "Work Sans", "Lora",
    "Playfair Display", "Rubik Mono One", "Bebas Neue", "Righteous", "Pacifico", "Creepster", "Fredoka",
    "Space Grotesk", "Abril Fatface", "Permanent Marker"];

  const PRESETS = {
    "Sweetie": { primary: "#e84a8a", secondary: "#1d1a22", accent: "#8b5cf6", background: "#fff7fb", surface: "#ffffff", text: "#1d1a22" },
    "Psycho": { primary: "#ff2e63", secondary: "#f5f5f5", accent: "#08d9d6", background: "#111014", surface: "#1c1a21", text: "#f2eff5" },
    "Pastel": { primary: "#f49cbb", secondary: "#5b4b8a", accent: "#88d4c3", background: "#fdf6ff", surface: "#ffffff", text: "#3a3150" },
    "Gótico": { primary: "#9b1d3a", secondary: "#e9e2d0", accent: "#6b4fa0", background: "#0d0b0e", surface: "#18141a", text: "#e9e2d0" },
    "Minimal": { primary: "#111111", secondary: "#111111", accent: "#888888", background: "#fafafa", surface: "#ffffff", text: "#111111" },
  };

  // ---------- Utilidades ----------
  function toast(msg, err = false) {
    const t = $("#toast");
    t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), err ? 6000 : 2600);
  }
  const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
  function uniqueId(base, list) {
    let id = slug(base), n = 2;
    while (list.some((x) => x.id === id)) id = slug(base) + "-" + n++;
    return id;
  }
  const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
  function set(obj, path, val) {
    const ks = path.split("."); const last = ks.pop();
    const tgt = ks.reduce((o, k) => (o[k] ??= {}), obj); tgt[last] = val;
  }
  const imgSrc = (p) => !p ? "" : localImages.get(p) || (/^(https?:|data:|blob:)/.test(p) ? p : "../" + p);
  const money = (n) => {
    try { return new Intl.NumberFormat(data.store.locale || "es-MX", { style: "currency", currency: data.store.currency || "MXN" }).format(n || 0); }
    catch { return "$" + n; }
  };
  function b64encodeText(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64decodeText(b64) {
    const bin = atob(b64.replace(/\s/g, ""));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  const blobToB64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob);
  });

  // ---------- GitHub ----------
  async function gh(path, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/${path}`, {
      ...opts,
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${cfg.token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = res.status + "";
      try { msg = (await res.json()).message || msg; } catch { /* ignore */ }
      const e = new Error(msg); e.status = res.status; throw e;
    }
    return res.json();
  }
  const getFile = (path) => gh(`contents/${path}?ref=${encodeURIComponent(cfg.branch)}`);
  const putFile = (path, b64, message, sha) => gh(`contents/${path}`, {
    method: "PUT", body: JSON.stringify({ message, content: b64, branch: cfg.branch, ...(sha ? { sha } : {}) }),
  });

  function explain(err) {
    if (err.status === 401) return "El token no es válido o expiró.";
    if (err.status === 403) return "GitHub no deja escribir con este token. Revisa: “Only select repositories” → Sweetieandpsycho- y Contents: Read and write. (GitHub dice: " + err.message + ")";
    if (err.status === 404) return "No se encontró el repositorio, la rama o data/store.json. Revisa los datos.";
    if (err.status === 409) return "Alguien más publicó cambios al mismo tiempo. Recarga e inténtalo de nuevo.";
    return "Error de GitHub: " + err.message;
  }

  // ---------- Sesión ----------
  function readCfg() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY)) || JSON.parse(sessionStorage.getItem(CFG_KEY)); } catch { return null; }
  }
  function writeCfg(c, remember) {
    try {
      localStorage.removeItem(CFG_KEY); sessionStorage.removeItem(CFG_KEY);
      (remember ? localStorage : sessionStorage).setItem(CFG_KEY, JSON.stringify(c));
    } catch { /* sin almacenamiento */ }
  }

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    cfg = { owner: f.owner.trim(), repo: f.repo.trim(), branch: f.branch.trim() || "main", token: f.token.trim() };
    const btn = e.submitter; btn.disabled = true;
    $("#login-error").hidden = true;
    try {
      await loadRemote();
      writeCfg(cfg, !!f.remember);
      startPanel();
    } catch (err) {
      cfg = null;
      $("#login-error").textContent = explain(err);
      $("#login-error").hidden = false;
    } finally { btn.disabled = false; }
  });

  $("#offline-btn").onclick = async () => {
    cfg = null;
    const res = await fetch("../" + DATA_PATH + "?v=" + Date.now());
    data = await res.json();
    published = JSON.stringify(data);
    startPanel();
  };

  $("#logout-btn").onclick = () => {
    if (isDirty() && !confirm("Tienes cambios sin publicar. ¿Salir de todos modos?")) return;
    try { localStorage.removeItem(CFG_KEY); sessionStorage.removeItem(CFG_KEY); } catch { /* */ }
    location.reload();
  };

  async function loadRemote() {
    const file = await getFile(DATA_PATH);
    baseSha = file.sha;
    data = JSON.parse(b64decodeText(file.content));
    published = JSON.stringify(data);
  }

  function startPanel() {
    normalize();
    // ¿Hay un borrador guardado de una sesión anterior?
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (d && d.data && JSON.stringify(d.data) !== published) {
        if (d.base) {
          // Se recuperan solo los cambios que hiciste, encima de la versión publicada más nueva.
          if (confirm("Encontramos cambios que no publicaste la última vez. ¿Quieres recuperarlos?\n\n(Se combinan con la versión más reciente de la tienda, sin borrar lo nuevo.)")) {
            data = mergeChanges(JSON.parse(d.base), d.data, JSON.parse(published)); normalize();
          } else { try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ } }
        } else {
          // Borrador de una versión anterior del panel: no se puede combinar con seguridad.
          try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
          setTimeout(() => toast("Se descartaron cambios viejos sin publicar de este dispositivo para no borrar lo nuevo."), 800);
        }
      }
    } catch { /* */ }
    $("#login").hidden = true;
    $("#panel").hidden = false;
    $("#mode-pill").textContent = cfg ? `${cfg.owner}/${cfg.repo}` : "sin conexión";
    $("#publish-btn").textContent = cfg ? "Publicar" : "Descargar store.json";
    renderAll();
  }

  function normalize() {
    data.store ??= {}; data.theme ??= {}; data.hero ??= {};
    data.collections ??= []; data.products ??= [];
    for (const p of data.products) { p.images ??= []; p.collections ??= []; p.options ??= []; p.status ??= "active"; }
    if (!Array.isArray(data.hero.slides)) {
      const h = data.hero;
      data.hero = { autoplay: 5, slides: [{ image: h.image || "", title: h.title || data.store.name || "", subtitle: h.subtitle || "", cta: h.cta || "Ver catálogo", link: "#/colecciones" }] };
    }
    data.home ??= { showCollections: true, sections: [{ type: "new", title: "Lo nuevo", collection: "", visible: true }, { type: "sale", title: "Ofertas", collection: "", visible: true }] };
    data.home.sections ??= [];
    data.reviews ??= [];
    data.store.paymentOptions ??= [];
    data.store.shippingOptions ??= Number(data.store.shippingCost) ? [{ name: "Envío", note: "", price: Number(data.store.shippingCost), address: true }] : [];
  }

  // ---------- Estado ----------
  const isDirty = () => JSON.stringify(data) !== published;
  function changed() {
    $("#dirty").hidden = !isDirty();
    $("#store-name").textContent = data.store.name || "Tienda";
    if (isDirty()) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, baseSha, base: published })); } catch { /* */ } }
  }
  window.addEventListener("beforeunload", (e) => { if (data && isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  function renderAll() {
    renderProducts(); renderCollections(); renderRestock(); renderReviews(); renderHomeTab(); fillForms(); changed();
  }

  // ---------- Pestañas ----------
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    $$("#tabs button").forEach((x) => x.classList.toggle("active", x === b));
    $$(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
  });

  // ---------- Productos ----------
  const STATUS = { active: "Activo", draft: "Borrador", archived: "Archivado" };
  const isOut = (p) => p.stock !== "" && p.stock != null && Number(p.stock) <= 0;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
  /** Colecciones cuyas palabras clave aparecen en el producto. */
  function autoCollections(p) {
    const text = " " + norm([p.name, p.description, (p.tags || []).join(" ")].join(" ")).replace(/[^a-z0-9ñ]+/g, " ") + " ";
    return data.collections.filter((c) => !(c.exclude || []).includes(p.id) && (c.keywords || []).some((k) => {
      const kw = norm(k).replace(/[^a-z0-9ñ]+/g, " ").trim();
      return kw && text.includes(" " + kw);
    })).map((c) => c.id);
  }
  $("#p-search").oninput = renderProducts;
  $("#p-filter").onchange = renderProducts;

  function renderProducts() {
    const q = $("#p-search").value.trim().toLowerCase();
    const st = $("#p-filter").value;
    const match = (p) => st === "recent" ? !!p.updatedAt : st === "all" || p.status === st || (st === "soldout" && isOut(p)) || (st === "restock" && p.restock);
    let list = data.products.filter((p) => match(p) && (!q || (p.name + " " + (p.tags || []).join(" ")).toLowerCase().includes(q)));
    if (st === "recent") list = list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 60);
    const colName = (id) => data.collections.find((c) => c.id === id)?.name || id;
    $("#p-list").innerHTML = list.length ? list.map((p) => {
      const i = data.products.indexOf(p);
      const stock = p.stock === "" || p.stock == null ? "∞" : p.stock;
      return `<div class="item">
        ${p.images[0] ? `<img class="thumb" src="${esc(imgSrc(p.images[0]))}" alt="" loading="lazy">` : `<div class="thumb">${esc(p.name[0] || "?")}</div>`}
        <div>
          <h3>${esc(p.name)} ${p.featured ? "★" : ""}</h3>
          <div class="meta">
            <span class="status ${p.status}">${STATUS[p.status] || p.status}</span>
            <span>${money(p.price)}</span>
            ${p.updatedAt ? `<span class="muted" style="font-size:.78rem">Actualizado ${esc(fmtDate(p.updatedAt))}</span>` : ""}
            ${isOut(p) ? `<span class="tag out">Agotado</span>` : `<span>Inventario: ${esc(stock)}</span>`}
            ${p.restock ? `<span class="tag">🛒 Por comprar${p.trending ? " 🔥" : ""}</span>` : ""}
            ${p.preorder ? `<span class="tag">📦 Por encargo</span>` : ""}
            <span>${esc(p.collections.map(colName).join(", ") || "Sin colección")}</span>
          </div>
        </div>
        <div class="actions">
          <button class="btn ghost sm" data-act="edit" data-i="${i}">Editar</button>
          ${isOut(p) ? `<button class="btn ghost sm" data-act="instock" data-i="${i}">Hay inventario</button>`
                     : `<button class="btn ghost sm" data-act="soldout" data-i="${i}">Agotado</button>`}
          <button class="btn ghost sm" data-act="restock" data-i="${i}">${p.restock ? "Quitar de compras" : "🛒 A compras"}</button>
          <button class="btn ghost sm" data-act="dup" data-i="${i}">Duplicar</button>
          ${p.status === "archived"
            ? `<button class="btn ghost sm" data-act="restore" data-i="${i}">Restaurar</button>`
            : `<button class="btn ghost sm" data-act="archive" data-i="${i}">Archivar</button>`}
          <button class="btn ghost sm danger" data-act="delete" data-i="${i}">Borrar</button>
        </div>
      </div>`;
    }).join("") : `<p class="empty">No hay productos${st !== "all" ? " en este filtro" : ""}.</p>`;
  }

  $("#p-list").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const i = Number(b.dataset.i), p = data.products[i];
    if (b.dataset.act === "edit") return openProduct(i);
    if (b.dataset.act === "dup") {
      const copy = structuredClone(p);
      copy.name = p.name + " (copia)"; copy.id = uniqueId(copy.name, data.products);
      copy.status = "draft"; copy.createdAt = new Date().toISOString().slice(0, 10);
      data.products.splice(i + 1, 0, copy); toast("Duplicado como borrador");
    }
    if (b.dataset.act === "soldout") {
      p.stock = 0;
      if ((p.options || []).length && p.optionStock) p.optionStock = Object.fromEntries(p.options.map((o) => [o, 0]));
      toast("Marcado como agotado");
    }
    if (b.dataset.act === "instock" && (p.options || []).length && p.optionStock) {
      openProduct(i); toast("Escribe el inventario de cada variante y guarda"); return;
    }
    if (b.dataset.act === "instock") {
      const n = prompt(`¿Cuántas piezas de “${p.name}” tienes ahora? (vacío = sin control de inventario)`, "");
      if (n == null) return;
      p.stock = n.trim() === "" ? "" : Math.max(0, Math.round(Number(n)) || 0);
      toast("Inventario actualizado");
    }
    if (b.dataset.act === "restock") {
      p.restock = !p.restock;
      toast(p.restock ? "Agregado a la lista de compras" : "Quitado de la lista de compras");
    }
    if (b.dataset.act === "archive") { p.status = "archived"; toast("Producto archivado (oculto en la tienda)"); }
    if (b.dataset.act === "restore") { p.status = "active"; toast("Producto activo otra vez"); }
    if (b.dataset.act === "delete") {
      if (!confirm(`¿Borrar “${p.name}” definitivamente? Si solo quieres ocultarlo, usa Archivar.`)) return;
      data.products.splice(i, 1); toast("Producto borrado");
    }
    if (b.dataset.act !== "delete") p.updatedAt = new Date().toISOString();
    renderProducts(); renderRestock(); changed();
  });

  let editing = null; // { index, images }
  $("#p-new").onclick = () => openProduct(-1);

  function openProduct(index) {
    const p = index >= 0 ? data.products[index] : {
      name: "", description: "", price: "", comparePrice: "", stock: "", images: [], collections: [],
      optionName: "", options: [], paymentLink: "", status: "active", featured: false,
    };
    editing = { index, images: [...p.images] };
    const f = $("#p-form");
    $("#p-title").textContent = index >= 0 ? "Editar producto" : "Nuevo producto";
    f.name.value = p.name; f.description.value = p.description || "";
    f.price.value = p.price; f.comparePrice.value = p.comparePrice || "";
    f.stock.value = p.stock ?? ""; f.optionName.value = p.optionName || "";
    f.paymentLink.value = p.paymentLink || "";
    editing.variants = (p.options || []).map((o) => ({ name: o,
      price: p.optionPrices && o in p.optionPrices ? p.optionPrices[o] : "",
      stock: p.optionStock && o in p.optionStock ? p.optionStock[o] : "",
      image: (p.optionImages && p.optionImages[o]) || "" }));
    drawVariants();
    f.status.value = p.status; f.featured.checked = !!p.featured; f.preorder.checked = !!p.preorder;
    f.restock.checked = !!p.restock; f.restockQty.value = p.restockQty ?? ""; f.restockNote.value = p.restockNote || "";
    f.trending.checked = !!p.trending; f.tags.value = (p.tags || []).join(", ");
    $("#p-collections").innerHTML = data.collections.length ? data.collections.map((c) =>
      `<label><input type="checkbox" value="${esc(c.id)}" ${p.collections.includes(c.id) ? "checked" : ""}> ${esc(c.name)}</label>`).join("")
      : `<span class="muted">Aún no hay colecciones.</span>`;
    $("#p-delete").hidden = index < 0;
    $("#p-frame-row").hidden = $("#p-frame-now").hidden = !frameCfg();
    $("#p-frame").checked = !!frameCfg() && frameCfg().auto !== false;
    editing.manual = new Set(); // colecciones que tocó a mano
    autoHint();
    drawImages();
    $("#p-dialog").showModal();
  }

  // Marca solas las colecciones según palabras clave (solo en productos nuevos;
  // si tocas una casilla a mano, se respeta).
  function autoHint() {
    const f = $("#p-form");
    const ids = autoCollections({ name: f.name.value, description: f.description.value, tags: splitList(f.tags.value) });
    if (editing.index < 0) {
      for (const box of $$("#p-collections input")) {
        if (editing.manual.has(box.value)) continue;
        box.checked = ids.includes(box.value);
      }
    }
    const names = ids.map((id) => data.collections.find((c) => c.id === id)?.name).filter(Boolean);
    $("#p-auto-hint").textContent = names.length
      ? (editing.index < 0 ? "Marcadas por palabras clave: " : "Por sus palabras clave encajaría en: ") + names.join(", ")
      : "";
  }
  for (const n of ["name", "description", "tags"]) $("#p-form")[n].addEventListener("input", autoHint);
  $("#p-collections").addEventListener("change", (e) => editing?.manual.add(e.target.value));
  $("#p-soldout").onclick = () => { $("#p-form").stock.value = 0; toast("Inventario en 0: se mostrará como Agotado al guardar"); };

  // ---------- Variantes ----------
  function drawVariants() {
    const imgs = editing.images.filter((x) => !x.startsWith("uploading:"));
    for (const v of editing.variants) if (v.image && !imgs.includes(v.image)) v.image = "";
    const base = $("#p-form").price.value || "";
    $("#p-variants").innerHTML = editing.variants.length ? `<div class="var-row var-head"><span>Variante</span><span>Precio</span><span>Inventario</span><span>Foto</span><span></span></div>` +
      editing.variants.map((v, i) => `<div class="var-row" data-v="${i}">
        <input data-vk="name" value="${esc(v.name)}" placeholder="Ej. Negro">
        <input data-vk="price" type="number" min="0" step="0.01" value="${esc(v.price)}" placeholder="${esc(base) || "Precio"}">
        <input data-vk="stock" type="number" min="0" step="1" value="${esc(v.stock)}" placeholder="∞">
        <div class="vimg">${v.image ? `<img src="${esc(imgSrc(v.image))}" alt="">` : ""}
          <select data-vk="image"><option value="">Sin foto</option>${imgs.map((src, k) => `<option value="${esc(src)}" ${src === v.image ? "selected" : ""}>Foto ${k + 1}</option>`).join("")}</select></div>
        <span><button type="button" class="icon" data-vup="${i}" title="Subir" ${i ? "" : "disabled"}>↑</button><button type="button" class="icon" data-vdel="${i}" title="Quitar">✕</button></span>
      </div>`).join("") : `<span class="muted" style="font-size:.85rem">Sin variantes. Agrega una si el producto viene en varios colores, tallas o diseños.</span>`;
  }
  $("#p-var-add").onclick = () => { editing.variants.push({ name: "", price: "", stock: "", image: "" }); drawVariants(); $("#p-variants .var-row:last-child input")?.focus(); };
  $("#p-variants").addEventListener("input", (e) => {
    const k = e.target.dataset.vk; if (!k) return;
    editing.variants[Number(e.target.closest("[data-v]").dataset.v)][k] = e.target.value;
    if (k === "image") drawVariants();
  });
  $("#p-variants").addEventListener("click", (e) => {
    const up = e.target.closest("[data-vup]"), del = e.target.closest("[data-vdel]"), vs = editing.variants;
    if (up) { const i = Number(up.dataset.vup); [vs[i - 1], vs[i]] = [vs[i], vs[i - 1]]; }
    else if (del) vs.splice(Number(del.dataset.vdel), 1); else return;
    drawVariants();
  });
  $("#p-form").price.addEventListener("input", () => editing && drawVariants());

  function drawImages() {
    $("#p-images").innerHTML = editing.images.map((src, i) =>
      `<div class="img-tile ${src.startsWith("uploading:") ? "uploading" : ""}">
        ${src.startsWith("uploading:") ? "" : `<img src="${esc(imgSrc(src))}" alt="">`}
        <div class="bar">
          <button type="button" data-img="left" data-i="${i}" title="Mover a la izquierda">◀</button>
          <button type="button" data-img="del" data-i="${i}" title="Quitar">✕</button>
          <button type="button" data-img="right" data-i="${i}" title="Mover a la derecha">▶</button>
        </div>
      </div>`).join("") || `<span class="muted">Sin fotos. La primera foto es la portada.</span>`;
    if (editing.variants) drawVariants();
  }

  $("#p-images").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-img]"); if (!b) return;
    const i = Number(b.dataset.i), im = editing.images;
    if (b.dataset.img === "del") im.splice(i, 1);
    if (b.dataset.img === "left" && i > 0) [im[i - 1], im[i]] = [im[i], im[i - 1]];
    if (b.dataset.img === "right" && i < im.length - 1) [im[i + 1], im[i]] = [im[i], im[i + 1]];
    drawImages();
  });

  $("#p-add-url").onclick = () => {
    const url = prompt("Pega la URL de la imagen (https://…)");
    if (url && /^https?:\/\//.test(url.trim())) { editing.images.push(url.trim()); drawImages(); }
  };

  // ---------- Marco automático para la foto principal ----------
  const frameCfg = () => data.store.photoFrame && data.store.photoFrame.image ? data.store.photoFrame : null;
  let frameImg = null;
  async function loadFrame() {
    if (frameImg) return frameImg;
    const f = frameCfg();
    frameImg = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = imgSrc(f.image); });
    return frameImg;
  }
  /** Coloca la foto dentro del marco (recorte tipo "cover") y devuelve un archivo WebP. */
  async function framePhoto(src) {
    const f = frameCfg(), S = f.size || 1000, [x0, y0, x1, y1] = f.box;
    const frame = await loadFrame();
    const photo = src instanceof Blob ? await createImageBitmap(src)
      : await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const c = document.createElement("canvas"); c.width = S; c.height = S;
    const g = c.getContext("2d");
    const w = x1 - x0, h = y1 - y0, k = Math.max(w / photo.width, h / photo.height);
    const dw = photo.width * k, dh = photo.height * k;
    g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
    g.drawImage(photo, x0 + (w - dw) / 2, y0 + (h - dh) / 2, dw, dh); g.restore();
    g.drawImage(frame, 0, 0, S, S);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.88));
    return new File([blob], "foto-marco.webp", { type: "image/webp" });
  }
  $("#p-frame-now").onclick = async () => {
    const first = editing.images.find((x) => !x.startsWith("uploading:"));
    if (!first) { toast("Primero sube una foto"); return; }
    if (!cfg) { toast("Para subir fotos conecta el panel a GitHub.", true); return; }
    const btn = $("#p-frame-now"); btn.disabled = true; btn.textContent = "Poniendo marco…";
    try {
      const file = await framePhoto(imgSrc(first));
      const path = await uploadImage(file, "assets/products/" + slug($("#p-form").name.value || "producto"));
      editing.images[editing.images.indexOf(first)] = path; drawImages(); toast("Listo, la foto principal ya tiene marco");
    } catch (err) { toast(err.status ? explain(err) : "No se pudo poner el marco: " + (err.message || "error"), true); }
    finally { btn.disabled = false; btn.textContent = "Ponerle marco a la foto principal"; }
  };

  // ---------- Recortar foto antes de subir ----------
  // Devuelve un archivo recortado, el original ("Sin recortar") o null ("Quitar esta foto").
  let cropDefaultAr = 1;
  function cropPhoto(file, { aspect = null, title = "Recortar foto", count = "", frame = null } = {}) {
    return new Promise(async (resolve) => {
      let bmp;
      try { bmp = await createImageBitmap(file); } catch { resolve(file); return; }
      const dlg = $("#crop-dialog"), stage = $("#crop-stage"), cv = $("#crop-canvas"), zoomEl = $("#crop-zoom");
      const st = { zoom: 1, ox: 0, oy: 0, rot: 0, ar: aspect || cropDefaultAr };
      $("#crop-title").textContent = title; $("#crop-count").textContent = count;
      $("#crop-aspects").hidden = !!aspect;
      document.querySelector(".crop-grid").hidden = !!frame;
      $("#crop-hint").textContent = frame ? "Así se verá tu foto principal con el marco. Arrastra y acerca para acomodarla."
        : "Arrastra para mover la foto. Usa la barra (o pellizca con dos dedos) para acercar.";
      // Medidas en pantalla: con marco, el lienzo es el marco completo y la foto va en su hueco.
      function geom() {
        const SW = stage.clientWidth || 500;
        if (!frame) { const H = SW / ratio(); return { SW, SH: H, bx: 0, by: 0, W: SW, H }; }
        const k = SW / (frame.size || 1000), [x0, y0, x1, y1] = frame.box;
        return { SW, SH: SW, bx: x0 * k, by: y0 * k, W: (x1 - x0) * k, H: (y1 - y0) * k };
      }
      const dims = () => (st.rot % 180 ? [bmp.height, bmp.width] : [bmp.width, bmp.height]);
      const ratio = () => (st.ar === "orig" ? dims()[0] / dims()[1] : Number(st.ar));
      const scaleFor = (W, H) => { const [iw, ih] = dims(); return Math.max(W / iw, H / ih) * st.zoom; };
      function clamp(W, H) {
        const [iw, ih] = dims(), s = scaleFor(W, H);
        const mx = Math.max(0, (iw * s - W) / 2 / W), my = Math.max(0, (ih * s - H) / 2 / H);
        st.ox = Math.min(mx, Math.max(-mx, st.ox)); st.oy = Math.min(my, Math.max(-my, st.oy));
      }
      function paint(ctx, W, H) {
        clamp(W, H);
        const s = scaleFor(W, H);
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(W / 2 + st.ox * W, H / 2 + st.oy * H); ctx.rotate(st.rot * Math.PI / 180);
        ctx.drawImage(bmp, -bmp.width * s / 2, -bmp.height * s / 2, bmp.width * s, bmp.height * s); ctx.restore();
      }
      function draw() {
        stage.style.aspectRatio = frame ? "1" : String(ratio());
        const g = geom(), dpr = window.devicePixelRatio || 1;
        cv.width = Math.round(g.SW * dpr); cv.height = Math.round(g.SH * dpr);
        const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (frame) {
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, g.SW, g.SH);
          ctx.save(); ctx.translate(g.bx, g.by); ctx.beginPath(); ctx.rect(0, 0, g.W, g.H); ctx.clip(); paint(ctx, g.W, g.H); ctx.restore();
          ctx.drawImage(frame.img, 0, 0, g.SW, g.SH);
        } else paint(ctx, g.W, g.H);
        document.querySelectorAll("#crop-aspects button").forEach((b) => b.classList.toggle("active", b.dataset.ar === String(st.ar)));
      }
      const pts = new Map(); let pinch0 = 0, zoom0 = 1;
      const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { pinch0 = dist(); zoom0 = st.zoom; } };
      stage.onpointermove = (e) => {
        if (!pts.has(e.pointerId)) return;
        const prev = pts.get(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2) { st.zoom = Math.min(4, Math.max(1, zoom0 * dist() / pinch0)); zoomEl.value = st.zoom; }
        else { const g = geom(); st.ox += (e.clientX - prev.x) / g.W; st.oy += (e.clientY - prev.y) / g.H; }
        draw();
      };
      stage.onpointerup = stage.onpointercancel = (e) => pts.delete(e.pointerId);
      stage.onwheel = (e) => { e.preventDefault(); st.zoom = Math.min(4, Math.max(1, st.zoom * (e.deltaY < 0 ? 1.08 : 0.92))); zoomEl.value = st.zoom; draw(); };
      zoomEl.value = 1; zoomEl.oninput = () => { st.zoom = Number(zoomEl.value); draw(); };
      $("#crop-rotate").onclick = () => { st.rot = (st.rot + 90) % 360; st.ox = st.oy = 0; draw(); };
      $("#crop-aspects").onclick = (e) => { const b = e.target.closest("[data-ar]"); if (!b) return; st.ar = b.dataset.ar === "orig" ? "orig" : Number(b.dataset.ar); cropDefaultAr = st.ar; st.ox = st.oy = 0; draw(); };
      const finish = (v) => { dlg.close(); resolve(v); };
      $("#crop-none").onclick = () => finish(file);
      $("#crop-skip").onclick = () => finish(null);
      dlg.oncancel = (e) => { e.preventDefault(); finish(file); };
      $("#crop-ok").onclick = async () => {
        const g = geom(), Wd = g.W, Hd = g.H, s = scaleFor(Wd, Hd);
        const outW = Math.round(Math.min(1600, Wd / s)), outH = Math.round(outW / ratio());
        const c = document.createElement("canvas"); c.width = outW; c.height = outH;
        const ctx = c.getContext("2d"); ctx.scale(outW / Wd, outH / Hd); paint(ctx, Wd, Hd);
        const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.9));
        finish(new File([blob], "recorte.webp", { type: "image/webp" }));
      };
      dlg.showModal(); requestAnimationFrame(draw);
    });
  }

  $("#p-upload").onchange = async (e) => {
    const files = [...e.target.files]; e.target.value = "";
    const base = $("#p-form").name.value || "producto";
    for (const [n, file0] of files.entries()) {
      const isFirst = !editing.images.some((x) => !x.startsWith("uploading:"));
      const framed = isFirst && frameCfg() && $("#p-frame").checked;
      const [x0, y0, x1, y1] = framed ? frameCfg().box : [0, 0, 1, 1];
      let frameOpt = null;
      if (framed) { try { frameOpt = { img: await loadFrame(), box: frameCfg().box, size: frameCfg().size || 1000 }; } catch { frameOpt = null; } }
      const cropped = await cropPhoto(file0, {
        aspect: framed ? (x1 - x0) / (y1 - y0) : null, frame: frameOpt,
        title: framed ? "Foto principal (irá dentro del marco)" : "Recortar foto",
        count: files.length > 1 ? `${n + 1} de ${files.length}` : "" });
      if (!cropped) continue;
      const tmp = "uploading:" + Math.random();
      editing.images.push(tmp); drawImages();
      try {
        let file = cropped;
        if (framed) file = await framePhoto(cropped);
        const path = await uploadImage(file, "assets/products/" + slug(base));
        const i = editing.images.indexOf(tmp);
        if (i >= 0) editing.images[i] = path;
      } catch (err) {
        editing.images = editing.images.filter((x) => x !== tmp);
        toast(err.status ? explain(err) : err.message, true);
      }
      drawImages();
    }
  };

  /** Reduce la foto, la sube al repositorio y devuelve su ruta relativa. */
  async function uploadImage(file, prefix) {
    if (!cfg) throw new Error("Para subir fotos conecta el panel a GitHub. Sin conexión puedes usar “Agregar por URL”.");
    const blob = await shrink(file, 1600);
    const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
    const path = `${prefix}-${Date.now().toString(36)}.${ext}`;
    await putFile(path, await blobToB64(blob), `Subir imagen ${path.split("/").pop()}`);
    localImages.set(path, URL.createObjectURL(blob));
    return path;
  }

  async function shrink(file, max) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const out = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
      return out && out.type === "image/webp" && out.size < file.size ? out : file;
    } catch { return file; }
  }

  $("#p-form").addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save") return;
    if (editing.images.some((x) => x.startsWith("uploading:"))) {
      e.preventDefault(); toast("Espera a que terminen de subir las fotos"); return;
    }
    const f = e.target;
    const num = (v) => (v === "" ? "" : Number(v));
    const old = editing.index >= 0 ? data.products[editing.index] : null;
    const p = {
      ...(old || {}),
      id: old ? old.id : uniqueId(f.name.value, data.products),
      name: f.name.value.trim(),
      description: f.description.value.trim(),
      price: Number(f.price.value) || 0,
      comparePrice: Number(f.comparePrice.value) || 0,
      stock: num(f.stock.value),
      images: editing.images,
      collections: $$("#p-collections input:checked").map((x) => x.value),
      optionName: f.optionName.value.trim(),
      paymentLink: f.paymentLink.value.trim(),
      status: f.status.value,
      featured: f.featured.checked,
      preorder: f.preorder.checked,
      restock: f.restock.checked,
      restockQty: f.restockQty.value === "" ? "" : Number(f.restockQty.value),
      restockNote: f.restockNote.value.trim(),
      trending: f.trending.checked,
      tags: splitList(f.tags.value),
      createdAt: old?.createdAt || new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString(),
    };
    // Variantes
    const vs = editing.variants.map((v) => ({ ...v, name: String(v.name).trim() })).filter((v) => v.name);
    p.options = vs.map((v) => v.name);
    const pick = (k, conv) => { const o = {}; for (const v of vs) if (v[k] !== "" && v[k] != null) o[v.name] = conv(v[k]); return Object.keys(o).length ? o : null; };
    const op = pick("price", Number), os = pick("stock", (x) => Math.max(0, Math.round(Number(x)))), oi = pick("image", String);
    op ? (p.optionPrices = op) : delete p.optionPrices;
    os ? (p.optionStock = os) : delete p.optionStock;
    oi ? (p.optionImages = oi) : delete p.optionImages;
    if (os && vs.length && vs.every((v) => v.stock !== "" && v.stock != null)) p.stock = Object.values(os).reduce((a, b) => a + b, 0);
    if (!vs.length) p.optionName = p.optionName || "";
    if (old) data.products[editing.index] = p; else data.products.unshift(p);
    renderProducts(); renderRestock(); changed();
    toast("Guardado. Presiona “Publicar” para que se vea en la tienda.");
  });

  $("#p-delete").onclick = () => {
    const p = data.products[editing.index];
    if (!confirm(`¿Borrar “${p.name}” definitivamente?`)) return;
    data.products.splice(editing.index, 1);
    $("#p-dialog").close(); renderProducts(); changed();
  };

  // ---------- Pedidos y clientes (historial cifrado) ----------
  // data/orders.json guarda { v, salt, iv, data } cifrado con AES-GCM; la clave sale
  // de la contraseña de la dueña (PBKDF2). Sin ella, el archivo público no se puede leer.
  const ORD_PATH = "data/orders.json", ORD_SS = NS + "orders-pass";
  const ORD_ST = { nuevo: "Nuevo", confirmado: "Confirmado", pagado: "Pagado", enviado: "Enviado", entregado: "Entregado", cancelado: "Cancelado" };
  let ord = { list: null, sha: null, key: null, salt: null, view: "orders" };
  const u8 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const b64u8 = (a) => { let s = ""; a.forEach((x) => (s += String.fromCharCode(x))); return btoa(s); };
  async function deriveKey(pass, salt) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function ordSave(msg) {
    if (!cfg) { toast("Conecta el panel a GitHub para guardar pedidos", true); return false; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, ord.key, new TextEncoder().encode(JSON.stringify(ord.list))));
    const body = JSON.stringify({ v: 1, salt: b64u8(ord.salt), iv: b64u8(iv), data: b64u8(ct) }) + "\n";
    try {
      const res = await putFile(ORD_PATH, b64encodeText(body), msg || "Actualizar historial de pedidos", ord.sha || undefined);
      ord.sha = res.content.sha; return true;
    } catch (err) {
      if (err.status === 409 || err.status === 422) toast("El historial cambió en otro dispositivo. Recarga la página e inténtalo de nuevo.", true);
      else toast(explain(err), true);
      return false;
    }
  }
  async function ordOpenTab() {
    if (ord.list) return renderOrders();
    $("#ord-main").hidden = true; $("#ord-lock").hidden = false;
    if (!cfg) { $("#ord-lock-msg").textContent = "El historial de pedidos solo funciona con el panel conectado a GitHub."; $("#ord-unlock").disabled = true; return; }
    let file = null;
    try { file = await getFile(ORD_PATH); } catch (err) { if (err.status !== 404) { toast(explain(err), true); return; } }
    ord.file = file; ord.sha = file ? file.sha : null;
    const isNew = !file;
    $("#ord-lock-title").textContent = isNew ? "Crear historial de pedidos" : "Historial de pedidos";
    $("#ord-lock-msg").textContent = isNew ? "Elige una contraseña para proteger los datos de tus clientes. Guárdala bien." : "Escribe la contraseña del historial.";
    $("#ord-pass2-row").hidden = !isNew;
    $("#ord-unlock").textContent = isNew ? "Crear historial" : "Abrir historial";
    let ss = null; try { ss = sessionStorage.getItem(ORD_SS); } catch { /* */ }
    if (ss && !isNew) { $("#ord-pass").value = ss; $("#ord-unlock").click(); }
  }
  $("#ord-unlock").onclick = async () => {
    const pass = $("#ord-pass").value;
    if (pass.length < 6) { toast("La contraseña debe tener al menos 6 caracteres", true); return; }
    const btn = $("#ord-unlock"); btn.disabled = true;
    try {
      if (!ord.file) {
        if (pass !== $("#ord-pass2").value) { toast("Las contraseñas no coinciden", true); return; }
        ord.salt = crypto.getRandomValues(new Uint8Array(16)); ord.key = await deriveKey(pass, ord.salt); ord.list = [];
        if (!(await ordSave("Crear historial de pedidos (cifrado)"))) { ord.list = null; return; }
      } else {
        const j = JSON.parse(b64decodeText(ord.file.content));
        ord.salt = u8(j.salt); ord.key = await deriveKey(pass, ord.salt);
        try {
          const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8(j.iv) }, ord.key, u8(j.data));
          ord.list = JSON.parse(new TextDecoder().decode(pt));
        } catch { toast("Contraseña incorrecta", true); ord.key = null; return; }
      }
      try { if ($("#ord-remember").checked) sessionStorage.setItem(ORD_SS, pass); } catch { /* */ }
      $("#ord-pass").value = $("#ord-pass2").value = "";
      $("#ord-lock").hidden = true; $("#ord-main").hidden = false; renderOrders();
    } finally { btn.disabled = false; }
  };
  $("#tabs").addEventListener("click", (e) => { if (e.target.closest('[data-tab="orders"]')) ordOpenTab(); });

  const normPhone = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length === 8 ? "504" + d : d; };
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString("es-HN", { dateStyle: "medium", timeStyle: "short" }); } catch { return iso || ""; } };
  const productImg = (id) => { const p = data.products.find((x) => x.id === id); return p && p.images[0] ? imgSrc(p.images[0]) : ""; };
  function parseOrderCode(text) {
    const m = String(text).match(/#\/pedido\/([A-Za-z0-9_-]+)/) || String(text).trim().match(/^([A-Za-z0-9_-]{40,})$/);
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))))); } catch { return null; }
  }
  $("#ord-add").onclick = async () => {
    const t = prompt("Pega el enlace “Ver pedido con fotos” del correo del pedido:");
    if (!t) return;
    const o = parseOrderCode(t);
    if (!o || !Array.isArray(o.it)) { toast("Ese enlace no es un pedido válido. Copia el enlace completo del correo.", true); return; }
    if (ord.list.some((x) => x.n === o.n && x.d === o.d)) { toast(`El pedido ${o.n} ya está registrado`); return; }
    ord.list.unshift({ ...o, status: "nuevo", note: "", log: [{ at: new Date().toISOString(), s: "nuevo" }] });
    if (await ordSave(`Registrar pedido ${o.n}`)) { toast(`Pedido ${o.n} registrado`); renderOrders(); }
    else ord.list.shift();
  };
  // Para pedidos que solo llegaron por WhatsApp (sin enlace de correo).
  $("#ord-manual").onclick = () => {
    const plant = "Cliente: \nTeléfono: \nDirección: \nProductos: \nTotal: \nEntrega y pago: \nPedido: ";
    const w = document.createElement("div");
    w.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px";
    w.innerHTML = `<div style="background:#fff;color:#222;border-radius:12px;padding:16px;max-width:520px;width:100%"><b>Anotar pedido</b><p style="margin:6px 0;font-size:13px">Pega o escribe los datos, uno por línea (Cliente, Teléfono, Dirección, Productos, Total, Entrega y pago, Pedido). El número de pedido es opcional.</p><textarea style="width:100%;height:210px;font:inherit;padding:8px;box-sizing:border-box"></textarea><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button class="btn ghost" data-x>Cancelar</button><button class="btn" data-ok>Guardar pedido</button></div></div>`;
    const ta = w.querySelector("textarea"); ta.value = plant; document.body.appendChild(w); ta.focus();
    w.querySelector("[data-x]").onclick = () => w.remove();
    w.querySelector("[data-ok]").onclick = async () => {
      const f = {};
      ta.value.split("\n").forEach((l) => { const m = l.match(/^\s*([^:]+):\s*(.*)$/); if (m) f[m[1].trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")] = m[2].trim(); });
      const g = (...k) => { for (const x of k) if (f[x]) return f[x]; return ""; };
      const c = g("cliente", "nombre"), desc = g("productos", "producto"), tot = Number(g("total").replace(/[^\d.]/g, ""));
      if (!c || !desc || !tot) { toast("Faltan Cliente, Productos o Total.", true); return; }
      const num = g("pedido", "numero") || "M-" + new Date().toISOString().slice(2, 16).replace(/\D/g, "");
      const o = { n: num, d: new Date().toISOString(), c, p: g("telefono", "tel"), a: g("direccion"), no: "", s: g("entrega y pago", "entrega", "envio"), sp: 0, pay: "",
        it: [["", desc, "", 1, tot]], sub: tot, disc: 0, dl: "", tot };
      if (ord.list.some((x) => x.n === o.n)) { toast(`El pedido ${o.n} ya está registrado`); return; }
      ord.list.unshift({ ...o, status: "nuevo", note: "", log: [{ at: new Date().toISOString(), s: "nuevo" }] });
      if (await ordSave(`Anotar pedido ${o.n}`)) { w.remove(); toast(`Pedido ${o.n} anotado: busca ahora los productos comprados`); renderOrders(); openOrder(ord.list[0]); } else ord.list.shift();
    };
  };
  // Importar el CSV de pedidos exportado de Shopify (se lee aquí mismo; no sale de tu dispositivo).
  function parseCsv(t) {
    const rows = []; let r = [], c = "", q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { r.push(c); c = ""; }
      else if (ch === "\n") { r.push(c); rows.push(r); r = []; c = ""; }
      else if (ch !== "\r") c += ch;
    }
    if (c || r.length) { r.push(c); rows.push(r); }
    return rows;
  }
  function shopifyOrders(text) {
    const rows = parseCsv(text.replace(/^\uFEFF/, "")); if (rows.length < 2) return [];
    const H = rows[0].map((h) => h.trim()), ix = (n) => H.indexOf(n), g = (r, n) => (ix(n) >= 0 ? (r[ix(n)] || "").trim() : "");
    const map = new Map();
    for (const r of rows.slice(1)) {
      const name = g(r, "Name"); if (!name) continue;
      let o = map.get(name);
      if (!o) {
        const created = g(r, "Created at") || g(r, "Paid at");
        const addr = [g(r, "Shipping Address1") || g(r, "Shipping Street"), g(r, "Shipping Address2"), g(r, "Shipping City"), g(r, "Shipping Province")].filter(Boolean).join(", ");
        const fin = g(r, "Financial Status").toLowerCase(), ful = g(r, "Fulfillment Status").toLowerCase();
        const status = g(r, "Cancelled at") || fin === "voided" ? "cancelado" : ful === "fulfilled" ? "entregado" : fin === "paid" ? "pagado" : "nuevo";
        const num = (n) => Number(String(g(r, n)).replace(/[^\d.-]/g, "")) || 0;
        o = { n: name, d: created ? new Date(created.replace(" ", "T").replace(/ ([+-]\d\d)(\d\d)$/, "$1:$2")).toISOString() : new Date().toISOString(),
          c: g(r, "Shipping Name") || g(r, "Billing Name") || g(r, "Email") || "Cliente", p: g(r, "Shipping Phone") || g(r, "Phone") || g(r, "Billing Phone"),
          a: addr, no: g(r, "Notes"), s: g(r, "Shipping Method"), sp: num("Shipping"), pay: g(r, "Payment Method"), it: [],
          sub: num("Subtotal"), disc: num("Discount Amount"), dl: g(r, "Discount Code"), tot: num("Total"), status, shopify: true };
        if (isNaN(new Date(o.d))) o.d = new Date().toISOString();
        map.set(name, o);
      }
      const li = g(r, "Lineitem name"); if (!li) continue;
      const prod = data.products.find((p) => p.name.toLowerCase() === li.toLowerCase() || li.toLowerCase().startsWith(p.name.toLowerCase() + " - "));
      const opt = prod && li.length > prod.name.length ? li.slice(prod.name.length + 3) : "";
      o.it.push([prod ? prod.id : "", prod ? prod.name : li, opt ? `${prod.optionName || "Opción"}: ${opt}` : "", Number(g(r, "Lineitem quantity")) || 1, Number(String(g(r, "Lineitem price")).replace(/[^\d.]/g, "")) || 0]);
    }
    return [...map.values()].filter((o) => o.it.length);
  }
  $("#ord-shopify").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    let list; try { list = shopifyOrders(await f.text()); } catch { list = []; }
    if (!list.length) { toast("No encontré pedidos en ese archivo. Debe ser el CSV de Pedidos exportado de Shopify.", true); return; }
    const have = new Set(ord.list.map((x) => x.n + "|" + x.d));
    const fresh = list.filter((o) => !have.has(o.n + "|" + o.d));
    if (!fresh.length) { toast("Esos pedidos ya estaban importados."); return; }
    if (!confirm(`Encontré ${fresh.length} pedidos de Shopify (${list.length - fresh.length} ya estaban). ¿Los importo al historial?`)) return;
    const before = ord.list;
    ord.list = [...before, ...fresh.map((o) => ({ ...o, note: "", log: [{ at: o.d, s: o.status }] }))].sort((a, b) => String(b.d).localeCompare(String(a.d)));
    if (await ordSave(`Importar ${fresh.length} pedidos de Shopify`)) { toast(`${fresh.length} pedidos importados`); renderOrders(); } else ord.list = before;
  };
  $("#ord-view").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; ord.view = b.dataset.v;
    $$("#ord-view button").forEach((x) => x.classList.toggle("active", x === b)); $("#ord-filter").hidden = ord.view !== "orders"; renderOrders(); };
  $("#ord-search").oninput = () => renderOrders();
  $("#ord-filter").onchange = () => renderOrders();

  function clients() {
    const map = new Map();
    for (const o of ord.list) {
      const k = normPhone(o.p) || o.c;
      const c = map.get(k) || { key: k, name: o.c, phone: o.p, orders: [], spent: 0, addresses: new Set(), last: "" };
      c.orders.push(o); if (o.status !== "cancelado") c.spent += Number(o.tot) || 0;
      if (o.a) c.addresses.add(o.a); if (!c.last || o.d > c.last) { c.last = o.d; c.name = o.c; }
      map.set(k, c);
    }
    return [...map.values()].sort((a, b) => String(b.last).localeCompare(String(a.last)));
  }
  function renderOrders() {
    if (!ord.list) return;
    const q = norm($("#ord-search").value.trim());
    $("#orders-count").textContent = ord.list.filter((o) => o.status === "nuevo").length || "";
    if (ord.view === "clients") {
      const cs = clients().filter((c) => !q || norm(c.name + " " + c.phone).includes(q));
      $("#ord-list").innerHTML = cs.length ? cs.map((c) => `<div class="item no-thumb">
        <div><h3>${esc(c.name)}</h3>
          <div class="meta"><span>${esc(c.phone)}</span><span>${c.orders.length} pedido${c.orders.length > 1 ? "s" : ""}</span><span>Total: ${money(c.spent)}</span><span>Último: ${esc(fmtDate(c.last))}</span></div>
          ${c.addresses.size ? `<p class="muted" style="font-size:.85rem;margin-top:.3rem">${esc([...c.addresses].join(" · "))}</p>` : ""}
          <p style="font-size:.85rem;margin-top:.3rem">${c.orders.map((o) => `<a href="#" data-ord="${esc(o.n)}|${esc(o.d)}">${esc(o.n)}</a> <span class="st ${o.status}">${ORD_ST[o.status]}</span>`).join(" &nbsp; ")}</p></div>
        <div class="actions"><a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/${normPhone(c.phone)}">WhatsApp</a></div>
      </div>`).join("") : `<p class="empty">Aún no hay clientes registrados.</p>`;
      return;
    }
    if (ord.view === "stats") {
      const ok = ord.list.filter((o) => o.status !== "cancelado" && o.status !== "nuevo");
      const now = new Date(), ym = (d) => String(d).slice(0, 7), thisM = now.toISOString().slice(0, 7);
      const month = ok.filter((o) => ym(o.d) === thisM);
      const sum = (l) => l.reduce((a, o) => a + (Number(o.tot) || 0), 0);
      const top = {}; for (const o of ok) for (const [id, name, , qty] of o.it) top[name] = (top[name] || 0) + qty;
      const best = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const byShip = {}; for (const o of ok) byShip[o.s] = (byShip[o.s] || 0) + 1;
      $("#ord-list").innerHTML = `<div class="stat-grid">
        <div class="stat"><b>${money(sum(month))}</b><span>Ventas de este mes (${month.length} pedidos)</span></div>
        <div class="stat"><b>${money(sum(ok))}</b><span>Ventas totales (${ok.length} pedidos)</span></div>
        <div class="stat"><b>${money(ok.length ? sum(ok) / ok.length : 0)}</b><span>Ticket promedio</span></div>
        <div class="stat"><b>${clients().length}</b><span>Clientes</span></div>
        <div class="stat"><b>${ord.list.filter((o) => o.status === "nuevo").length}</b><span>Pedidos nuevos por confirmar</span></div>
      </div>
      <div class="card" style="margin-top:1rem"><h2>Más vendidos</h2>${best.length ? `<ol>${best.map(([n, q]) => `<li>${esc(n)} — ${q} pz</li>`).join("")}</ol>` : `<p class="muted">Aún no hay ventas confirmadas.</p>`}</div>
      <div class="card" style="margin-top:1rem"><h2>Por entrega</h2>${Object.keys(byShip).length ? `<ul>${Object.entries(byShip).map(([k, v]) => `<li>${esc(k)}: ${v}</li>`).join("")}</ul>` : `<p class="muted">—</p>`}</div>
      <p class="muted" style="font-size:.8rem;margin-top:.6rem">Cuentan los pedidos confirmados, pagados, enviados y entregados.</p>`;
      return;
    }
    const st = $("#ord-filter").value;
    const list = ord.list.filter((o) => (!st || o.status === st) && (!q || norm(`${o.n} ${o.c} ${o.p}`).includes(q)));
    $("#ord-list").innerHTML = list.length ? list.map((o) => `<div class="item no-thumb">
      <div><h3>${esc(o.n)} · ${esc(o.c)} <span class="st ${o.status}">${ORD_ST[o.status]}</span></h3>
        <div class="meta"><span>${esc(fmtDate(o.d))}</span><span><b>${money(o.tot)}</b></span><span>${esc(o.s)}</span>${o.pay ? `<span>${esc(o.pay)}</span>` : ""}<span>${o.it.reduce((a, x) => a + x[3], 0)} pz</span></div>
        <div class="ord-thumbs">${o.it.slice(0, 8).map(([id, name]) => { const s = productImg(id); return s ? `<img src="${esc(s)}" alt="${esc(name)}" title="${esc(name)}" loading="lazy">` : ""; }).join("")}</div></div>
      <div class="actions"><button class="btn ghost sm" data-ord="${esc(o.n)}|${esc(o.d)}">Ver detalle</button></div>
    </div>`).join("") : `<p class="empty">${ord.list.length ? "No hay pedidos con ese filtro." : "Aún no hay pedidos. Toca “+ Registrar pedido” y pega el enlace “Ver pedido con fotos” del correo."}</p>`;
  }
  $("#ord-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ord]"); if (!b) return; e.preventDefault();
    const [n, d] = b.dataset.ord.split("|"); openOrder(ord.list.find((o) => o.n === n && o.d === d));
  });

  let curOrder = null;
  function openOrder(o) {
    if (!o) return; curOrder = o;
    const wa = `https://wa.me/${normPhone(o.p)}?text=${encodeURIComponent(`¡Hola ${String(o.c).split(" ")[0]}! Te escribimos de ${data.store.name} por tu pedido ${o.n} 💜`)}`;
    $("#ord-detail").innerHTML = `
      <div class="dlg-head"><h2>${esc(o.n)}</h2><button class="icon" type="button" data-oclose>✕</button></div>
      <p class="muted" style="margin:0">${esc(fmtDate(o.d))}</p>
      <div class="row" style="align-items:end">
        <label style="max-width:220px">Estado<select id="od-status">${Object.entries(ORD_ST).map(([k, v]) => `<option value="${k}" ${k === o.status ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <a class="btn ghost" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp de la clienta</a>
        ${/nacional/i.test(o.s || "") ? `<button class="btn ghost" type="button" id="od-boxful">${/^https?:\/\//i.test(data.store.boxfulUrl || "") ? "Copiar y abrir Boxful" : "Copiar para Boxful"}</button>` : ""}
      </div>
      <div class="ord-items">${o.it.map(([id, name, opt, qty, price]) => { const s = productImg(id); return `<div class="it">${s ? `<img src="${esc(s)}" alt="">` : "<span></span>"}<span><b>${esc(name)}</b>${opt ? `<br><small class="muted">${esc(opt)}</small>` : ""}<br><small>${qty} × ${money(price)}</small></span><b>${money(qty * price)}</b></div>`; }).join("")}</div>
      <dl class="ord-kv">
        <dt>Subtotal</dt><dd>${money(o.sub)}</dd>
        ${o.disc ? `<dt>${esc(o.dl || "Descuento")}</dt><dd>−${money(o.disc)}</dd>` : ""}
        <dt>Envío</dt><dd>${esc(o.s)} · ${o.sp ? money(o.sp) : "Gratis"}</dd>
        <dt><b>Total</b></dt><dd><b>${money(o.tot)}</b></dd>
        <dt>Pago</dt><dd>${esc(o.pay || "—")}</dd>
        <dt>Cliente</dt><dd>${esc(o.c)}</dd>
        <dt>Teléfono</dt><dd>${esc(o.p)}</dd>
        ${o.a ? `<dt>Dirección</dt><dd>${esc(o.a)}</dd>` : ""}
        ${o.no ? `<dt>Notas de la clienta</dt><dd>${esc(o.no)}</dd>` : ""}
        <dt>Historial</dt><dd>${(o.log || []).map((l) => `${esc(ORD_ST[l.s] || l.s)} · ${esc(fmtDate(l.at))}`).join("\n")}</dd>
      </dl>
      <label>Notas internas (solo tú las ves)<textarea id="od-note" rows="2">${esc(o.note || "")}</textarea></label>
      ${o.stockDone ? "" : `<div id="od-link" class="od-link"><b>Productos comprados</b> <small class="muted">Búscalos para descontar bien el inventario${o.it.some((x) => !x[0]) ? " (ahora el pedido solo tiene texto libre)" : ""}.</small>
        <input type="search" id="od-q" placeholder="Buscar producto por nombre…" autocomplete="off"><div id="od-res"></div>
        ${o.it.some((x) => x[0]) ? `<div class="od-sum">${o.it.map(([id, name, opt, qty], i) => id ? `<span>${qty} × ${esc(name)}${opt ? ` (${esc(opt)})` : ""} <button type="button" class="btn ghost sm" data-odrm="${i}">Quitar</button></span>` : "").join("")}<small class="muted">Productos ${money(o.it.reduce((s, x) => s + (x[0] ? x[3] * x[4] : 0), 0))}${o.disc ? ` − descuento ${money(o.disc)}` : ""} + envío ${money(o.sp || 0)}</small><label class="od-tot">Total del pedido (se recalcula solo; puedes ajustarlo) <input type="number" id="od-tot" min="0" step="1" value="${Number(o.tot) || 0}"></label></div>` : ""}</div>`}
      ${o.stockDone ? `<p class="muted" style="font-size:.85rem">✓ El inventario ya se descontó por este pedido.</p>` : `<label class="check"><input type="checkbox" id="od-stock" checked> Descontar del inventario al marcarlo como Pagado</label>`}
      <div class="dlg-foot">
        <button class="btn ghost danger" type="button" id="od-del">Borrar</button><span class="grow"></span>
        <button class="btn ghost" type="button" data-oclose>Cerrar</button><button class="btn" type="button" id="od-save">Guardar</button>
      </div>`;
    $("#ord-dialog").showModal();
  }
  function discountStock(o) {
    let n = 0;
    for (const [id, , opt, qty] of o.it) {
      const p = data.products.find((x) => x.id === id); if (!p) continue;
      p.updatedAt = new Date().toISOString();
      const v = String(opt || "").split(": ").slice(1).join(": ");
      if (v && p.optionStock && v in p.optionStock) { p.optionStock[v] = Math.max(0, Number(p.optionStock[v]) - qty); n++; }
      if (p.stock !== "" && p.stock != null) { p.stock = Math.max(0, Number(p.stock) - qty); n++; }
    }
    return n;
  }
  // Buscar productos del catálogo para vincularlos a un pedido anotado a mano.
  const foldQ = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  $("#ord-detail").addEventListener("input", (e) => {
    if (e.target.id !== "od-q") return;
    const q = foldQ(e.target.value).trim(), box = $("#od-res");
    if (q.length < 2) { box.innerHTML = ""; return; }
    const ws = q.split(/\s+/), hits = data.products.filter((p) => p.status !== "archived" && ws.every((w) => foldQ(p.name + " " + (p.tags || []).join(" ")).includes(w))).slice(0, 8);
    box.innerHTML = hits.length ? hits.map((p) => `<button type="button" class="od-hit" data-odadd="${esc(p.id)}">${productImg(p.id) ? `<img src="${esc(productImg(p.id))}" alt="">` : "<span></span>"}<span>${esc(p.name)}<br><small class="muted">${money(p.price)} · inventario ${p.stock === "" || p.stock == null ? "∞" : esc(p.stock)}</small></span></button>`).join("") : `<small class="muted">Sin resultados.</small>`;
  });
  $("#ord-detail").addEventListener("change", (e) => {
    if (e.target.id !== "od-tot" || !curOrder) return;
    const v = Number(e.target.value);
    if (!(v >= 0)) { e.target.value = curOrder.tot; return; }
    curOrder.tot = v; toast(`Total del pedido: ${money(v)}`);
  });
  $("#ord-detail").addEventListener("click", async (e) => {
    if (e.target.closest("[data-oclose]")) return $("#ord-dialog").close();
    const o = curOrder; if (!o) return;
    if (e.target.closest("[data-odadd]") || e.target.closest("[data-odrm]")) {
      const rm = e.target.closest("[data-odrm]");
      if (rm) o.it.splice(Number(rm.dataset.odrm), 1);
      else {
        const pr = data.products.find((x) => x.id === e.target.closest("[data-odadd]").dataset.odadd); if (!pr) return;
        let opt = "", price = Number(pr.price) || 0;
        if ((pr.options || []).length) {
          const k = prompt("¿Cuál opción?\n" + pr.options.map((v, i) => `${i + 1}. ${v}`).join("\n"), "1"); if (k === null) return;
          const v = pr.options[Number(k) - 1]; if (!v) { toast("Opción no válida.", true); return; }
          opt = `${pr.optionName || "Opción"}: ${v}`; if (pr.optionPrices && pr.optionPrices[v]) price = Number(pr.optionPrices[v]);
        }
        if (o.it.every((x) => !x[0])) o.it = [];
        o.it = o.it.filter((x) => x[0] || false);
        const ex = o.it.find((x) => x[0] === pr.id && x[2] === opt);
        if (ex) ex[3] += 1; else o.it.push([pr.id, pr.name, opt, 1, price]);
      }
      const vacio = !o.it.length, antes = o.tot;
      if (vacio) o.it = [["", "(sin productos)", "", 1, o.tot]];
      o.sub = o.it.reduce((s, x) => s + x[3] * x[4], 0);
      if (!vacio) { o.tot = Math.max(0, o.sub - (Number(o.disc) || 0) + (Number(o.sp) || 0)); if (o.tot !== antes) toast(`Total recalculado: ${money(o.tot)} (antes ${money(antes)}). Puedes ajustarlo abajo.`); }
      openOrder(o); return;
    }
    if (e.target.id === "od-boxful") {
      const cod = /efectivo|contra|entrega|recib/i.test(o.pay || "") || !o.pay;
      const txt = [
        `Nombre: ${o.c}`,
        `Teléfono: ${String(o.p || "").replace(/\D/g, "").replace(/^504(?=\d{8}$)/, "")}`,
        `Dirección: ${o.a || ""}`,
        `Contenido: ${o.it.map(([, name, opt, qty]) => `${qty} × ${name}${opt ? ` (${opt})` : ""}`).join(", ")}`,
        `Monto a cobrar: ${cod ? "L " + Number(o.tot).toFixed(2) : "L 0.00 (ya está pagado)"}`,
        `Referencia: Pedido ${String(o.n).replace(/[^\x20-\u00FF]/g, "♥")}`,
        o.no ? `Notas: ${o.no}` : "",
      ].filter(Boolean).join("\n");
      const bx = String(data.store.boxfulUrl || "").trim(), go = /^https?:\/\//i.test(bx);
      try { const cp = navigator.clipboard.writeText(txt); if (go) window.open(bx, "_blank", "noopener"); await cp; toast(go ? "Copiado. Se abrió Boxful: pégalo ahí." : "Copiado. Pégalo en Boxful."); }
      catch { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); if (go) window.open(bx, "_blank", "noopener"); toast(go ? "Copiado. Se abrió Boxful: pégalo ahí." : "Copiado. Pégalo en Boxful."); }
      return;
    }
    if (e.target.id === "od-del") {
      if (!confirm(`¿Borrar el pedido ${o.n} del historial?`)) return;
      const i = ord.list.indexOf(o); ord.list.splice(i, 1);
      if (await ordSave(`Borrar pedido ${o.n}`)) { $("#ord-dialog").close(); renderOrders(); } else ord.list.splice(i, 0, o);
    }
    if (e.target.id === "od-save") {
      const ns = $("#od-status").value, before = JSON.stringify(o);
      if (ns !== o.status) { o.status = ns; (o.log ||= []).push({ at: new Date().toISOString(), s: ns }); }
      o.note = $("#od-note").value.trim();
      let stockMsg = "";
      if (ns === "pagado" && !o.stockDone && $("#od-stock")?.checked) {
        const n = discountStock(o); o.stockDone = true;
        if (n) { renderProducts(); renderRestock(); changed(); stockMsg = " Se descontó el inventario: presiona Publicar para actualizar la tienda."; }
      }
      if (await ordSave(`Pedido ${o.n}: ${ORD_ST[o.status]}`)) { $("#ord-dialog").close(); renderOrders(); toast("Pedido guardado." + stockMsg); }
      else Object.assign(o, JSON.parse(before));
    }
  });

  // ---------- Lista de compras ----------
  function restockSorted() {
    return data.products.filter((p) => p.restock)
      .sort((a, b) => (b.trending ? 1 : 0) - (a.trending ? 1 : 0) || a.name.localeCompare(b.name));
  }
  function restockRow(p, suggest) {
    const i = data.products.indexOf(p);
    return `<div class="item">
      ${p.images[0] ? `<img class="thumb" src="${esc(imgSrc(p.images[0]))}" alt="" loading="lazy">` : `<div class="thumb">${esc(p.name[0] || "?")}</div>`}
      <div>
        <h3>${p.trending ? "🔥 " : ""}${esc(p.name)}</h3>
        <div class="meta">
          ${isOut(p) ? `<span class="tag out">Agotado</span>` : `<span>Inventario: ${p.stock === "" || p.stock == null ? "∞" : esc(p.stock)}</span>`}
          <span>${money(p.price)}</span>
          ${!suggest && p.restockQty ? `<span>Comprar: <b>${esc(p.restockQty)}</b></span>` : ""}
          ${!suggest && p.restockNote ? `<span>${esc(p.restockNote)}</span>` : ""}
        </div>
      </div>
      <div class="actions">
        ${suggest
          ? `<button class="btn ghost sm" data-r="add" data-i="${i}">🛒 Agregar</button>`
          : `<button class="btn ghost sm" data-r="trend" data-i="${i}">${p.trending ? "Quitar 🔥" : "🔥 Tendencia"}</button>
             <button class="btn sm" data-r="arrived" data-i="${i}">Ya llegó</button>
             <button class="btn ghost sm" data-r="edit" data-i="${i}">Editar</button>
             <button class="btn ghost sm danger" data-r="remove" data-i="${i}">Quitar</button>`}
      </div>
    </div>`;
  }
  function renderRestock() {
    const list = restockSorted();
    $("#restock-count").textContent = list.length || "";
    $("#r-list").innerHTML = list.length ? list.map((p) => restockRow(p, false)).join("")
      : `<p class="empty">La lista está vacía. Usa “🛒 A compras” en un producto para agregarlo.</p>`;
    const sug = data.products.filter((p) => !p.restock && isOut(p) && p.status !== "archived");
    $("#r-suggest").innerHTML = sug.length ? sug.map((p) => restockRow(p, true)).join("") : `<p class="empty">No hay otros agotados.</p>`;
  }
  // Tocar la foto en "Por comprar" la muestra completa
  $("#tab-restock").addEventListener("click", (e) => {
    const img = e.target.closest("img"); if (!img) return;
    const d = document.createElement("dialog"); d.className = "zoom";
    const full = document.createElement("img"); full.src = img.src; full.alt = "";
    const close = document.createElement("button"); close.type = "button"; close.className = "btn"; close.textContent = "Cerrar";
    // Descargar en JPG. El archivo se prepara al abrir para que el iPhone deje compartirlo al tocar.
    const dl = document.createElement("button"); dl.type = "button"; dl.className = "btn ghost"; dl.textContent = "⬇ Descargar"; dl.disabled = true;
    const name = (img.closest(".item, li, article")?.querySelector("b, strong, h3")?.textContent || "foto")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "foto";
    let file = null;
    const pre = new Image(); pre.crossOrigin = "anonymous";
    pre.onload = () => {
      const cv = document.createElement("canvas"); cv.width = pre.naturalWidth; cv.height = pre.naturalHeight;
      const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(pre, 0, 0);
      cv.toBlob((bl) => { if (bl) { file = new File([bl], name + ".jpg", { type: "image/jpeg" }); dl.disabled = false; } }, "image/jpeg", 0.93);
    };
    pre.src = img.src;
    dl.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === "AbortError") return; }
      }
      const link = document.createElement("a"); link.href = URL.createObjectURL(file); link.download = file.name;
      d.append(link); link.addEventListener("click", (x) => x.stopPropagation()); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    });
    d.append(full, dl, close); document.body.append(d);
    d.addEventListener("click", () => d.close());
    d.addEventListener("close", () => d.remove());
    d.showModal();
  });
  $("#tab-restock").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-r]"); if (!b) return;
    const p = data.products[Number(b.dataset.i)];
    const act = b.dataset.r;
    if (act === "edit") return openProduct(Number(b.dataset.i));
    if (act === "add") p.restock = true;
    if (act === "trend") p.trending = !p.trending;
    if (act === "remove") p.restock = false;
    if (act === "arrived" && (p.options || []).length && p.optionStock) {
      p.restock = false; openProduct(Number(b.dataset.i)); toast("Escribe cuántas piezas llegaron de cada variante y guarda"); renderRestock(); return;
    }
    if (act === "arrived") {
      const n = prompt(`¿Cuántas piezas de “${p.name}” llegaron?`, p.restockQty || "");
      if (n == null) return;
      const got = Math.max(0, Math.round(Number(n)) || 0);
      if (p.stock !== "" && p.stock != null) p.stock = Math.max(0, Number(p.stock)) + got;
      else if (got) p.stock = got;
      p.restock = false; p.restockQty = ""; p.trending = false;
      if (p.status === "archived") p.status = "active";
      toast(`Listo: inventario de “${p.name}” en ${p.stock === "" ? "∞" : p.stock}`);
    }
    renderRestock(); renderProducts(); changed();
  });
  $("#r-copy").onclick = async () => {
    const text = "🛒 Lista de compras — " + (data.store.name || "") + "\n\n" + restockSorted().map((p) =>
      `${p.trending ? "🔥 " : "• "}${p.name}${p.restockQty ? ` × ${p.restockQty}` : ""}${p.restockNote ? ` — ${p.restockNote}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); toast("Lista copiada: pégala en WhatsApp o Notas"); }
    catch { prompt("Copia la lista:", text); }
  };

  // ---------- Opiniones ----------
  const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  function renderReviews() {
    $("#rv-show").checked = data.home.showReviews !== false;
    $("#rv-title").value = data.home.reviewsTitle || "";
    const list = [...data.reviews].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    $("#rv-list").innerHTML = list.length ? list.map((r) => {
      const p = data.products.find((x) => x.id === r.product);
      return `<div class="item ${r.photo ? "" : "no-thumb"}">
        ${r.photo ? `<img class="thumb" src="${esc(imgSrc(r.photo))}" alt="" loading="lazy">` : ""}
        <div>
          <h3><span style="color:#f5b301">${stars(Number(r.rating) || 5)}</span> ${esc(r.name)}</h3>
          <div class="meta">
            <span class="status ${r.visible !== false ? "active" : "draft"}">${r.visible !== false ? "Publicada" : "Oculta"}</span>
            <span>${esc(r.date || "")}</span><span>${p ? esc(p.name) : "Compra en general"}</span>
          </div>
          <p class="muted" style="margin-top:.3rem;font-size:.88rem">“${esc(r.text)}”</p>
        </div>
        <div class="actions">
          <button class="btn ghost sm" data-rv="edit" data-id="${esc(r.id)}">Editar</button>
          <button class="btn ghost sm" data-rv="toggle" data-id="${esc(r.id)}">${r.visible !== false ? "Ocultar" : "Publicar"}</button>
          <button class="btn ghost sm danger" data-rv="del" data-id="${esc(r.id)}">Borrar</button>
        </div>
      </div>`;
    }).join("") : `<p class="empty">Aún no hay opiniones. Cuando una clienta deje una, te llegará al correo.</p>`;
  }
  $("#rv-show").onchange = (e) => { data.home.showReviews = e.target.checked; changed(); };
  $("#rv-title").oninput = (e) => { data.home.reviewsTitle = e.target.value; changed(); };
  const newReviewId = () => "op-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  let editingRv = null, rvPhoto = "";
  function drawRvPhoto() {
    const row = $("#rv-photo");
    row.innerHTML = `${rvPhoto ? `<img src="${esc(imgSrc(rvPhoto))}" alt="">` : ""}
      <label class="btn ghost sm file-btn">${rvPhoto ? "Cambiar" : "Subir"}<input type="file" accept="image/*" hidden></label>
      ${rvPhoto ? `<button type="button" class="btn ghost sm danger" data-clear>Quitar</button>` : ""}`;
    row.querySelector("input").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { toast("Subiendo foto…"); rvPhoto = await uploadImage(file, "assets/reviews/opinion"); drawRvPhoto(); toast("Foto lista"); }
      catch (err) { toast(err.status ? explain(err) : err.message, true); }
    };
    const clr = row.querySelector("[data-clear]"); if (clr) clr.onclick = () => { rvPhoto = ""; drawRvPhoto(); };
  }
  function openReview(r) {
    editingRv = r;
    const f = $("#rv-form");
    $("#rv-title-h").textContent = r && data.reviews.includes(r) ? "Editar opinión" : "Nueva opinión";
    $("#rv-product").innerHTML = `<option value="">Compra en general</option>` + [...data.products].sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.status === "active" ? "" : " (" + (STATUS[p.status] || p.status) + ")"}</option>`).join("");
    f.name.value = r?.name || ""; f.rating.value = String(r?.rating || 5); f.date.value = r?.date || new Date().toISOString().slice(0, 10);
    f.product.value = r?.product || ""; f.text.value = r?.text || ""; f.visible.checked = r ? r.visible !== false : true;
    rvPhoto = r?.photo || ""; drawRvPhoto();
    $("#rv-dialog").showModal();
  }
  $("#rv-new").onclick = () => openReview(null);
  $("#r-paste").onclick = () => {
    const txt = prompt("Pega aquí el código que viene en el correo (empieza con SPR:)");
    if (!txt) return;
    const m = txt.match(/SPR:([A-Za-z0-9+/=]+)/);
    try {
      const r = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (!r.text) throw 0;
      openReview({ name: String(r.name || "").slice(0, 40), rating: Math.min(5, Math.max(1, Number(r.rating) || 5)), text: String(r.text).slice(0, 600),
        product: data.products.some((p) => p.id === r.product) ? r.product : "", date: r.date || "", visible: true });
    } catch { toast("Ese código no es válido. Copia toda la línea que empieza con SPR:", true); }
  };
  $("#rv-form").addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save") return;
    const f = e.target;
    const vals = { name: f.name.value.trim(), rating: Number(f.rating.value), date: f.date.value, product: f.product.value,
      text: f.text.value.trim(), photo: rvPhoto, visible: f.visible.checked };
    if (editingRv && data.reviews.includes(editingRv)) Object.assign(editingRv, vals);
    else data.reviews.push({ id: newReviewId(), ...vals });
    renderReviews(); changed(); toast("Guardada. Presiona Publicar para que se vea en la tienda.");
  });
  $("#rv-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rv]"); if (!b) return;
    const r = data.reviews.find((x) => x.id === b.dataset.id); if (!r) return;
    if (b.dataset.rv === "edit") return openReview(r);
    if (b.dataset.rv === "toggle") r.visible = r.visible === false;
    if (b.dataset.rv === "del") { if (!confirm(`¿Borrar la opinión de ${r.name}?`)) return; data.reviews.splice(data.reviews.indexOf(r), 1); }
    renderReviews(); changed();
  });

  // ---------- Colecciones ----------
  function renderCollections() {
    const count = (id) => data.products.filter((p) => p.collections.includes(id)).length;
    $("#c-list").innerHTML = data.collections.length ? data.collections.map((c, i) => `
      <div class="item">
        ${c.image ? `<img class="thumb" src="${esc(imgSrc(c.image))}" alt="" loading="lazy">` : `<div class="thumb">${esc(c.name[0] || "?")}</div>`}
        <div>
          <h3>${esc(c.name)}</h3>
          <div class="meta">
            <span class="status ${c.visible !== false ? "active" : "draft"}">${c.visible !== false ? "Visible" : "Oculta"}</span>
            <span>${count(c.id)} producto(s)</span>
            ${c.description ? `<span>${esc(c.description)}</span>` : ""}
            ${(c.keywords || []).length ? `<span>🔑 ${esc(c.keywords.join(", "))}</span>` : ""}
          </div>
        </div>
        <div class="actions">
          <button class="btn ghost sm" data-act="up" data-i="${i}" ${i === 0 ? "disabled" : ""}>↑</button>
          <button class="btn ghost sm" data-act="down" data-i="${i}" ${i === data.collections.length - 1 ? "disabled" : ""}>↓</button>
          <button class="btn ghost sm" data-act="edit" data-i="${i}">Editar</button>
          <button class="btn ghost sm" data-act="toggle" data-i="${i}">${c.visible !== false ? "Ocultar" : "Mostrar"}</button>
          <button class="btn ghost sm danger" data-act="delete" data-i="${i}">Borrar</button>
        </div>
      </div>`).join("") : `<p class="empty">No hay colecciones.</p>`;
  }

  $("#c-apply").onclick = () => {
    if (!data.collections.some((c) => (c.keywords || []).length)) { toast("Primero agrega palabras clave a alguna colección (Editar)"); return; }
    const changes = [];
    for (const p of data.products) {
      const add = autoCollections(p).filter((id) => !p.collections.includes(id));
      if (add.length) changes.push([p, add]);
    }
    if (!changes.length) { toast("Todos los productos ya están en sus colecciones"); return; }
    const total = changes.reduce((n, [, a]) => n + a.length, 0);
    const sample = changes.slice(0, 8).map(([p, a]) => `• ${p.name} → ${a.map((id) => data.collections.find((c) => c.id === id).name).join(", ")}`).join("\n");
    if (!confirm(`Se agregarán ${total} asignaciones en ${changes.length} productos (no se quita ninguna). Por ejemplo:\n\n${sample}${changes.length > 8 ? "\n…" : ""}\n\n¿Continuar?`)) return;
    for (const [p, add] of changes) p.collections.push(...add);
    renderCollections(); renderProducts(); changed();
    toast(`Listo: ${changes.length} productos agregados a sus colecciones`);
  };

  let editingCol = -1;
  let editingColImage = "";
  function drawColImage() {
    const v = editingColImage, row = $("#c-image");
    row.innerHTML = `${v ? `<img src="${esc(imgSrc(v))}" alt="">` : ""}
      <label class="btn ghost sm file-btn">${v ? "Cambiar" : "Subir"}<input type="file" accept="image/*" hidden></label>
      <button type="button" class="btn ghost sm" data-url>URL</button>
      ${v ? `<button type="button" class="btn ghost sm danger" data-clear>Quitar</button>` : ""}`;
    row.querySelector("input").onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        toast("Subiendo portada…");
        editingColImage = await uploadImage(file, "assets/collections/" + slug($("#c-form").name.value || "coleccion"));
        drawColImage(); toast("Portada lista");
      } catch (err) { toast(err.status ? explain(err) : err.message, true); }
    };
    row.querySelector("[data-url]").onclick = () => {
      const url = prompt("URL de la imagen (https://…)", /^https?:/.test(v) ? v : "");
      if (url != null && (url === "" || /^https?:\/\//.test(url))) { editingColImage = url.trim(); drawColImage(); }
    };
    const clr = row.querySelector("[data-clear]");
    if (clr) clr.onclick = () => { editingColImage = ""; drawColImage(); };
  }
  $("#c-new").onclick = () => openCollection(-1);
  let colPick = new Set();
  function drawColProducts() {
    const q = norm($("#c-psearch").value.trim()), mode = $("#c-pfilter").value;
    const list = data.products.filter((p) => (!q || norm(p.name).includes(q)) &&
      (mode === "all" ? true : mode === "out" ? !colPick.has(p.id) : colPick.has(p.id) &&
        (mode === "in" || (mode === "archived" ? p.status === "archived" : isOut(p) && p.status !== "archived"))));
    const mine = data.products.filter((p) => colPick.has(p.id));
    $("#c-chips").innerHTML = [["in", "Todos", mine.length],
      ["soldout", "Agotados", mine.filter((p) => isOut(p) && p.status !== "archived").length],
      ["archived", "Archivados", mine.filter((p) => p.status === "archived").length]]
      .map(([v, l, n]) => `<button type="button" class="btn sm ${mode === v ? "" : "ghost"}" data-cview="${v}">${l} (${n})</button>`).join("");
    $("#c-count").textContent = `(${colPick.size})`;
    $("#c-products").innerHTML = list.slice(0, 200).map((p) => `<label>
      <input type="checkbox" value="${esc(p.id)}" ${colPick.has(p.id) ? "checked" : ""}>
      ${p.images[0] ? `<img src="${esc(imgSrc(p.images[0]))}" alt="" loading="lazy">` : `<span class="ph"></span>`}
      <span class="pick-name">${esc(p.name)}<small>${[p.status === "active" ? "" : STATUS[p.status] || "", isOut(p) ? "Agotado" : "", p.restock ? "🛒" : ""].filter(Boolean).join(" · ")}</small></span>
      <span class="pick-acts">
        <button type="button" class="btn ghost sm" data-cact="restock" data-id="${esc(p.id)}">${p.restock ? "✓ Compras" : "🛒 Compras"}</button>
        <button type="button" class="btn ghost sm" data-cact="${isOut(p) ? "instock" : "soldout"}" data-id="${esc(p.id)}">${isOut(p) ? "Hay stock" : "Agotado"}</button>
        <button type="button" class="btn ghost sm" data-cact="${p.status === "archived" ? "restore" : "archive"}" data-id="${esc(p.id)}">${p.status === "archived" ? "Restaurar" : "Archivar"}</button>
      </span></label>`).join("")
      || `<p class="empty" style="padding:1rem">Sin resultados.</p>`;
  }
  // Acciones rápidas sobre un producto sin salir de la colección
  $("#c-products").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-cact]"); if (!b) return;
    e.preventDefault();
    const p = data.products.find((x) => x.id === b.dataset.id); if (!p) return;
    const act = b.dataset.cact, vars = (p.options || []).length && p.optionStock;
    if (act === "restock") p.restock = !p.restock;
    if (act === "archive") p.status = "archived";
    if (act === "restore") p.status = "active";
    if (act === "soldout") {
      p.stock = 0;
      if (vars) p.optionStock = Object.fromEntries(p.options.map((o) => [o, 0]));
    }
    if (act === "instock") {
      if (vars) return alert("Este producto tiene variantes: escribe el inventario de cada una desde Productos.");
      const n = prompt(`¿Cuántas piezas de “${p.name}” tienes ahora? (vacío = sin control de inventario)`, "");
      if (n == null) return;
      p.stock = n.trim() === "" ? "" : Math.max(0, Math.round(Number(n)) || 0);
    }
    p.updatedAt = new Date().toISOString();
    const box = $("#c-products"), top = box.scrollTop;
    drawColProducts(); box.scrollTop = top;
    renderProducts(); renderRestock(); changed();
  });
  $("#c-psearch").oninput = drawColProducts;
  $("#c-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-cview]"); if (!b) return;
    $("#c-pfilter").value = b.dataset.cview; drawColProducts(); $("#c-products").scrollTop = 0;
  });
  $("#c-pfilter").onchange = drawColProducts;
  $("#c-products").addEventListener("change", (e) => {
    const id = e.target.value; e.target.checked ? colPick.add(id) : colPick.delete(id);
    $("#c-count").textContent = `(${colPick.size})`;
  });

  function openCollection(i) {
    editingCol = i;
    const c = i >= 0 ? data.collections[i] : { name: "", description: "", visible: true };
    const f = $("#c-form");
    $("#c-title").textContent = i >= 0 ? "Editar colección" : "Nueva colección";
    f.name.value = c.name; f.description.value = c.description || ""; f.visible.checked = c.visible !== false;
    f.keywords.value = (c.keywords || []).join(", ");
    editingColImage = c.image || ""; drawColImage();
    colPick = new Set(i >= 0 ? data.products.filter((p) => p.collections.includes(c.id)).map((p) => p.id) : []);
    $("#c-psearch").value = ""; $("#c-pfilter").value = i >= 0 ? "in" : "all";
    drawColProducts();
    $("#c-dialog").showModal();
  }
  $("#c-form").addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save") return;
    const f = e.target;
    const vals = { name: f.name.value.trim(), description: f.description.value.trim(), visible: f.visible.checked, image: editingColImage, keywords: splitList(f.keywords.value) };
    let col;
    if (editingCol >= 0) col = Object.assign(data.collections[editingCol], vals);
    else { col = { id: uniqueId(vals.name, data.collections), ...vals }; data.collections.push(col); }
    const exclude = new Set(col.exclude || []);
    for (const p of data.products) {
      const had = p.collections.includes(col.id), want = colPick.has(p.id);
      if (want && !had) { p.collections.push(col.id); exclude.delete(p.id); }
      if (!want && had) { p.collections = p.collections.filter((x) => x !== col.id); exclude.add(p.id); }
    }
    col.exclude = [...exclude];
    renderCollections(); renderProducts(); changed();
  });
  $("#c-list").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const i = Number(b.dataset.i), cs = data.collections, c = cs[i];
    if (b.dataset.act === "edit") return openCollection(i);
    if (b.dataset.act === "up") [cs[i - 1], cs[i]] = [cs[i], cs[i - 1]];
    if (b.dataset.act === "down") [cs[i + 1], cs[i]] = [cs[i], cs[i + 1]];
    if (b.dataset.act === "toggle") c.visible = c.visible === false;
    if (b.dataset.act === "delete") {
      if (!confirm(`¿Borrar la colección “${c.name}”? Los productos no se borran, solo dejan de pertenecer a ella.`)) return;
      cs.splice(i, 1);
      for (const p of data.products) p.collections = p.collections.filter((x) => x !== c.id);
    }
    renderCollections(); renderProducts(); changed();
  });

  // ---------- Diseño / Carrito (formularios enlazados) ----------
  const fontOpts = (sel) => FONTS.map((f) => `<option ${f === sel ? "selected" : ""}>${f}</option>`).join("");
  $("#presets").innerHTML = Object.entries(PRESETS).map(([name, p]) =>
    `<button type="button" class="preset" data-preset="${name}"><i style="background:${p.primary}"></i><i style="background:${p.background};border:1px solid #0002"></i>${name}</button>`).join("");
  $("#presets").onclick = (e) => {
    const b = e.target.closest("[data-preset]"); if (!b) return;
    Object.assign(data.theme, PRESETS[b.dataset.preset]);
    fillForms(); changed();
  };

  function fillForms() {
    $("#font-select").innerHTML = fontOpts(data.theme.font);
    $("#heading-select").innerHTML = fontOpts(data.theme.headingFont);
    for (const el of $$("#design-form [name], #theme-form [name], #checkout-form [name]")) {
      const v = get(data, el.name);
      el.value = v ?? "";
    }
    $("#radius-out").textContent = data.theme.radius ?? 14;
    renderShipping();
    renderPayments();
    $("#promo-on").checked = !!data.store.promo?.enabled;
    $("#promo-first").checked = data.store.promo?.firstOrderOnly !== false;
    drawImgFields();
    drawSwatch();
  }

  function renderShipping() {
    const list = data.store.shippingOptions;
    $("#ship-list").innerHTML = list.map((o, i) => `
      <div class="sec-item" data-i="${i}">
        <label>Nombre<input data-k="name" value="${esc(o.name)}" placeholder="Envío en Tegucigalpa"></label>
        <label>Detalle (opcional)<input data-k="note" value="${esc(o.note || "")}" placeholder="Ej.: horario o zona"></label>
        <label style="max-width:120px">Costo (0 = gratis)<input data-k="price" type="number" min="0" step="0.01" value="${Number(o.price) || 0}"></label>
        <label class="check" style="flex:0 0 auto"><input type="checkbox" data-k="address" ${o.address === false ? "" : "checked"}> Pide dirección</label>
        <div class="actions"><button type="button" class="btn ghost sm danger" data-del="${i}">Borrar</button></div>
      </div>`).join("") || `<p class="empty">Sin formas de entrega: no se cobrará envío.</p>`;
  }
  $("#ship-list").addEventListener("input", (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const o = data.store.shippingOptions[Number(e.target.closest("[data-i]").dataset.i)];
    o[k] = k === "price" ? Number(e.target.value) || 0 : k === "address" ? e.target.checked : e.target.value;
    changed();
  });
  $("#ship-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]"); if (!b) return;
    data.store.shippingOptions.splice(Number(b.dataset.del), 1); renderShipping(); changed();
  });
  $("#ship-new").onclick = () => { data.store.shippingOptions.push({ name: "", note: "", price: 0, address: true }); renderShipping(); changed(); };

  function renderPayments() {
    const list = data.store.paymentOptions;
    $("#pay-list").innerHTML = list.map((o, i) => `
      <div class="sec-item" data-i="${i}">
        <label>Nombre<input data-k="name" value="${esc(o.name)}" placeholder="Tarjeta de crédito o débito"></label>
        <label>Detalle (opcional)<input data-k="note" value="${esc(o.note || "")}" placeholder="Ej.: te enviamos un link de pago"></label>
        <div class="checks" style="flex-basis:100%">
          <span class="muted" style="font-size:.8rem;align-self:center">Disponible para:</span>
          ${data.store.shippingOptions.filter((sh) => sh.name).map((sh) => `<label><input type="checkbox" data-ship="${esc(sh.name)}"
            ${!(o.ships || []).length || o.ships.includes(sh.name) ? "checked" : ""}> ${esc(sh.name)}</label>`).join("")}
        </div>
        <label class="check" style="flex-basis:100%"><input type="checkbox" data-pre ${o.preorderOk ? "checked" : ""}> Sirve para pedidos por encargo (si el carrito trae uno, solo se ofrecen estas)</label>
        <div class="actions">
          <button type="button" class="btn ghost sm" data-mv="-1" data-i2="${i}" ${i === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn ghost sm danger" data-del="${i}">Borrar</button>
        </div>
      </div>`).join("") || `<p class="empty">Sin formas de pago: no se le preguntará a la clienta.</p>`;
  }
  $("#pay-list").addEventListener("change", (e) => {
    if (!e.target.hasAttribute("data-pre")) return;
    data.store.paymentOptions[Number(e.target.closest("[data-i]").dataset.i)].preorderOk = e.target.checked; changed();
  });
  $("#pay-list").addEventListener("change", (e) => {
    if (e.target.dataset.ship == null) return;
    const row = e.target.closest("[data-i]");
    const all = data.store.shippingOptions.filter((sh) => sh.name).map((sh) => sh.name);
    const sel = [...row.querySelectorAll("[data-ship]:checked")].map((x) => x.dataset.ship);
    data.store.paymentOptions[Number(row.dataset.i)].ships = sel.length === all.length ? [] : sel;
    changed();
  });
  $("#pay-list").addEventListener("input", (e) => {
    const k = e.target.dataset.k; if (!k) return;
    data.store.paymentOptions[Number(e.target.closest("[data-i]").dataset.i)][k] = e.target.value;
    changed();
  });
  $("#pay-list").addEventListener("click", (e) => {
    const arr = data.store.paymentOptions;
    const del = e.target.closest("[data-del]");
    const mv = e.target.closest("[data-mv]");
    if (del) arr.splice(Number(del.dataset.del), 1);
    else if (mv) { const i = Number(mv.dataset.i2); [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; }
    else return;
    renderPayments(); changed();
  });
  $("#pay-new").onclick = () => { data.store.paymentOptions.push({ name: "", note: "" }); renderPayments(); changed(); };

  $("#order-test").onclick = async () => {
    const key = (data.store.orderKey || "").trim();
    if (!key) { toast("Primero pega tu Access Key", true); return; }
    const btn = $("#order-test"); btn.disabled = true;
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ access_key: key, subject: "🧪 Pedido de prueba — " + (data.store.name || "Tienda"), from_name: data.store.name || "Tienda",
          message: "Si te llegó este correo, los pedidos de la tienda ya llegan a tu correo. 💜" }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.success !== false) toast("¡Enviado! Revisa tu correo (y la carpeta de spam). Luego presiona Publicar.");
      else toast("Web3Forms rechazó la clave: " + (j.message || res.status), true);
    } catch { toast("No se pudo conectar con Web3Forms", true); }
    finally { btn.disabled = false; }
  };

  $("#promo-on").onchange = (e) => { (data.store.promo ??= { percent: 20, label: "Primera compra en línea", firstOrderOnly: true }).enabled = e.target.checked; fillForms(); changed(); };
  $("#promo-first").onchange = (e) => { (data.store.promo ??= {}).firstOrderOnly = e.target.checked; changed(); };

  function onField(e) {
    const el = e.target; if (!el.name) return;
    let v = el.name === "store.orderKey" ? el.value.trim() : el.value;
    if (el.type === "number" || el.type === "range") v = v === "" ? 0 : Number(v);
    set(data, el.name, v);
    if (el.name === "theme.radius") $("#radius-out").textContent = v;
    drawSwatch(); changed();
  }
  for (const id of ["#design-form", "#theme-form", "#checkout-form"]) {
    $(id).addEventListener("input", onField);
    $(id).addEventListener("submit", (e) => e.preventDefault());
  }

  function drawSwatch() {
    const t = data.theme, el = $("#swatch-preview");
    el.style.background = t.background; el.style.color = t.text;
    el.style.fontFamily = `"${t.font}", system-ui`;
    $(".sp-title", el).style.color = t.secondary;
    const card = $(".sp-card", el); card.style.background = t.surface; card.style.borderRadius = (t.radius ?? 14) + "px";
    $(".sp-img", el).style.background = `linear-gradient(145deg, ${t.primary}55, ${t.accent}55)`;
    $(".sp-price", el).style.color = t.primary;
    $(".sp-btn", el).style.background = t.primary;
  }

  function drawImgFields() {
    for (const box of $$(".img-field")) {
      const field = box.dataset.field, val = get(data, field);
      box.querySelector(".img-row")?.remove();
      const row = document.createElement("div"); row.className = "img-row";
      row.innerHTML = `${val ? `<img src="${esc(imgSrc(val))}" alt="">` : ""}
        <label class="btn ghost sm file-btn">${val ? "Cambiar" : "Subir"}<input type="file" accept="image/*" hidden></label>
        <button type="button" class="btn ghost sm" data-url>URL</button>
        ${val ? `<button type="button" class="btn ghost sm danger" data-clear>Quitar</button>` : ""}`;
      box.append(row);
      row.querySelector("input").onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          toast("Subiendo imagen…");
          set(data, field, await uploadImage(file, "assets/" + slug(field.split(".").pop())));
          drawImgFields(); changed(); toast("Imagen lista");
        } catch (err) { toast(err.status ? explain(err) : err.message, true); }
      };
      row.querySelector("[data-url]").onclick = () => {
        const url = prompt("URL de la imagen (https://…)", /^https?:/.test(val) ? val : "");
        if (url != null && (url === "" || /^https?:\/\//.test(url))) { set(data, field, url.trim()); drawImgFields(); changed(); }
      };
      const clr = row.querySelector("[data-clear]");
      if (clr) clr.onclick = () => { set(data, field, ""); drawImgFields(); changed(); };
    }
  }

  // ---------- Inicio: carrusel y secciones ----------
  function linkOptions(sel) {
    const opts = [["#/colecciones", "Página de colecciones"], ["#/nuevo", "Lo nuevo"], ["#/descuentos", "Ofertas"], ["#/todo", "Todos los productos"],
      ...data.collections.map((c) => [`#/coleccion/${encodeURIComponent(c.id)}`, "Colección: " + c.name])];
    if (sel && !opts.some(([v]) => v === sel)) opts.push([sel, sel]);
    return opts.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("");
  }

  function renderHomeTab() {
    const h = data.hero, home = data.home;
    $("#autoplay").value = String(h.autoplay || 5);
    $("#show-cols").checked = home.showCollections !== false;
    $("#cols-until").innerHTML = `<option value="">Todas</option>` + data.collections.map((c) =>
      `<option value="${esc(c.id)}" ${c.id === home.collectionsUntil ? "selected" : ""}>${esc(c.name)}</option>`).join("");
    $("#slides-list").innerHTML = h.slides.length ? h.slides.map((s, i) => `
      <div class="slide-item" data-i="${i}">
        <div>
          <div class="slide-img" style="${s.image ? `background-image:url('${esc(imgSrc(s.image))}')` : ""}">${s.image ? "" : "Fondo de colores del tema"}</div>
          <div class="row" style="margin-top:.4rem">
            <label class="btn ghost sm file-btn">${s.image ? "Cambiar" : "Subir"}<input type="file" accept="image/*" data-up hidden></label>
            <button type="button" class="btn ghost sm" data-s="url">URL</button>
            ${s.image ? `<button type="button" class="btn ghost sm danger" data-s="noimg">Quitar</button>` : ""}
          </div>
        </div>
        <div class="fields">
          <div class="row">
            <label>Diseño<select data-f="layout">
              <option value="" ${!s.layout ? "selected" : ""}>Portada (imagen de fondo)</option>
              <option value="promo" ${s.layout === "promo" ? "selected" : ""}>Promoción (ventanita sobre la imagen)</option>
              <option value="clean" ${s.layout === "clean" ? "selected" : ""}>Imagen clara + texto abajo</option>
            </select></label>
            <label>${s.layout === "promo" ? "Texto grande (ej. 20%)" : "Título (opcional)"}<input data-f="title" value="${esc(s.title)}"></label>
            <label>Texto del botón<input data-f="cta" value="${esc(s.cta)}"></label>
          </div>
          <label>Subtítulo (opcional)<input data-f="subtitle" value="${esc(s.subtitle)}"></label>
          ${s.layout === "promo" ? `<div class="row"><label>Texto superior (ej. nombre de la tienda)<input data-f="kicker" value="${esc(s.kicker || "")}"></label>
            <label>Título de la ventanita<input data-f="window" value="${esc(s.window || "")}" placeholder="♡ promo.exe"></label>
            <label>Letra pequeña (opcional)<input data-f="note" value="${esc(s.note || "")}"></label></div>` : ""}
          <label>Al tocar, ir a<select data-f="link">${linkOptions(s.link)}</select></label>
          <div class="actions" style="justify-content:flex-start">
            <button type="button" class="btn ghost sm" data-s="up" ${i === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="btn ghost sm" data-s="down" ${i === h.slides.length - 1 ? "disabled" : ""}>↓</button>
            <button type="button" class="btn ghost sm danger" data-s="del">Borrar</button>
          </div>
        </div>
      </div>`).join("") : `<p class="empty">Sin imágenes: se mostrará una portada con el nombre de la tienda.</p>`;

    const types = [["new", "Lo nuevo"], ["sale", "Ofertas (con precio tachado)"], ["featured", "Destacados ★"], ["collection", "Una colección"]];
    $("#sections-list").innerHTML = home.sections.length ? home.sections.map((s, i) => `
      <div class="sec-item" data-i="${i}">
        <label>Título<input data-f="title" value="${esc(s.title)}"></label>
        <label>Muestra<select data-f="type">${types.map(([v, l]) => `<option value="${v}" ${v === s.type ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        ${s.type === "collection" ? `<label>Colección<select data-f="collection">${data.collections.map((c) =>
          `<option value="${esc(c.id)}" ${c.id === s.collection ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>` : ""}
        <div class="actions">
          <button type="button" class="btn ghost sm" data-s="up" ${i === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn ghost sm" data-s="down" ${i === home.sections.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="btn ghost sm" data-s="toggle">${s.visible === false ? "Mostrar" : "Ocultar"}</button>
          <button type="button" class="btn ghost sm danger" data-s="del">Borrar</button>
        </div>
      </div>`).join("") : `<p class="empty">Sin secciones.</p>`;
  }

  function listHandlers(listSel, getArr) {
    const el = $(listSel);
    el.addEventListener("input", (e) => {
      const f = e.target.dataset.f; if (!f) return;
      const i = Number(e.target.closest("[data-i]").dataset.i);
      getArr()[i][f] = e.target.value;
      if (f === "layout") renderHomeTab();
      if (f === "type") {
        const s = getArr()[i];
        if (s.type === "collection" && !s.collection) s.collection = data.collections[0]?.id || "";
        renderHomeTab();
      }
      changed();
    });
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("button[data-s]"); if (!b) return;
      const arr = getArr(), i = Number(b.closest("[data-i]").dataset.i);
      const act = b.dataset.s;
      if (act === "up") [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      if (act === "down") [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      if (act === "del") { if (!confirm("¿Borrar este elemento?")) return; arr.splice(i, 1); }
      if (act === "toggle") arr[i].visible = arr[i].visible === false;
      if (act === "noimg") arr[i].image = "";
      if (act === "url") {
        const url = prompt("URL de la imagen (https://…)", /^https?:/.test(arr[i].image) ? arr[i].image : "");
        if (url == null || !(url === "" || /^https?:\/\//.test(url))) return;
        arr[i].image = url.trim();
      }
      renderHomeTab(); changed();
    });
    el.addEventListener("change", async (e) => {
      if (!e.target.matches("[data-up]")) return;
      const file = e.target.files[0]; if (!file) return;
      const i = Number(e.target.closest("[data-i]").dataset.i);
      try {
        toast("Subiendo imagen…");
        getArr()[i].image = await uploadImage(file, "assets/slides/slide");
        renderHomeTab(); changed(); toast("Imagen lista");
      } catch (err) { toast(err.status ? explain(err) : err.message, true); }
    });
  }
  listHandlers("#slides-list", () => data.hero.slides);
  listHandlers("#sections-list", () => data.home.sections);
  $("#slide-new").onclick = () => {
    data.hero.slides.push({ image: "", title: "", subtitle: "", cta: "Ver catálogo", link: "#/colecciones" });
    renderHomeTab(); changed();
  };
  $("#section-new").onclick = () => {
    data.home.sections.push({ type: "collection", title: "", collection: data.collections[0]?.id || "", visible: true });
    renderHomeTab(); changed();
  };
  $("#autoplay").onchange = (e) => { data.hero.autoplay = Number(e.target.value); changed(); };
  $("#show-cols").onchange = (e) => { data.home.showCollections = e.target.checked; changed(); };
  $("#cols-until").onchange = (e) => { data.home.collectionsUntil = e.target.value; changed(); };

  // ---------- Publicar / vista previa / respaldo ----------
  $("#preview-btn").onclick = () => {
    try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(withLocalImages())); } catch { toast("No se pudo crear la vista previa", true); return; }
    window.open("../?preview=1", "_blank");
  };
  // En la vista previa, las fotos recién subidas aún no están en GitHub Pages:
  // las mostramos desde la memoria del navegador.
  function withLocalImages() {
    const d = structuredClone(data);
    const fix = (s) => (localImages.has(s) ? localImages.get(s) : s);
    d.products.forEach((p) => (p.images = p.images.map(fix)));
    d.store.logo = fix(d.store.logo);
    d.hero.slides.forEach((x) => (x.image = fix(x.image)));
    d.collections.forEach((c) => (c.image = fix(c.image)));
    (d.reviews || []).forEach((r) => (r.photo = fix(r.photo)));
    return d;
  }

  /** Junta tus cambios con la versión más nueva publicada: de cada parte
   * (cada ajuste de la tienda, cada producto, cada colección…) se toma tu
   * versión solo si tú la cambiaste; si no, se respeta la publicada. */
  function mergeChanges(base, mine, remote) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const pick = (b, m, r) => (same(m, b) ? r : m);
    const byId = (bArr = [], mArr = [], rArr = []) => {
      const B = new Map(bArr.map((x) => [x.id, x])), M = new Map(mArr.map((x) => [x.id, x])), R = new Map(rArr.map((x) => [x.id, x]));
      const out = [];
      for (const x of mArr) {                 // tu orden manda
        if (!B.has(x.id)) out.push(x);        // nuevo tuyo
        else if (!same(x, B.get(x.id))) out.push(x); // lo cambiaste
        else if (R.has(x.id)) out.push(R.get(x.id)); // sin cambios tuyos: versión publicada
      }
      for (const x of rArr) if (!B.has(x.id) && !M.has(x.id)) out.push(x); // nuevo publicado
      return out;
    };
    const merged = { ...remote };
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(remote)])) {
      if (k === "products" || k === "collections" || k === "reviews") merged[k] = byId(base[k], mine[k], remote[k]);
      else if (k === "store" || k === "theme" || k === "home") {
        const o = { ...(remote[k] || {}) };
        for (const f of new Set([...Object.keys(base[k] || {}), ...Object.keys(mine[k] || {})]))
          if (!same((mine[k] || {})[f], (base[k] || {})[f])) o[f] = (mine[k] || {})[f];
        merged[k] = o;
      } else merged[k] = pick(base[k], mine[k], remote[k]);
    }
    return merged;
  }

  $("#publish-btn").onclick = async () => {
    const json = JSON.stringify(data, null, 2) + "\n";
    if (!cfg) { download(json, "store.json"); toast("Sube este archivo a data/store.json en tu repositorio"); return; }
    if (!isDirty()) { toast("No hay cambios por publicar"); return; }
    const btn = $("#publish-btn"); btn.disabled = true; btn.textContent = "Publicando…";
    try {
      const latest = await getFile(DATA_PATH);
      let out = json, mergedNote = "";
      if (baseSha && latest.sha !== baseSha) {
        // Alguien publicó después de que abriste el panel: no pisamos sus cambios.
        const remote = JSON.parse(b64decodeText(latest.content));
        data = mergeChanges(JSON.parse(published), data, remote);
        normalize();
        out = JSON.stringify(data, null, 2) + "\n";
        mergedNote = " Se combinaron tus cambios con los más recientes.";
      }
      const res = await putFile(DATA_PATH, b64encodeText(out), "Actualizar tienda desde el panel", latest.sha);
      baseSha = res.content.sha;
      published = JSON.stringify(data);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
      changed();
      if (mergedNote) renderAll();
      toast("¡Publicado! La tienda se actualiza en 1–2 minutos." + mergedNote);
    } catch (err) {
      toast(explain(err), true);
    } finally { btn.disabled = false; btn.textContent = "Publicar"; }
  };

  function download(text, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  // Prueba de conexión con la API de Boxful (solo lectura: inicia sesión, lista direcciones y ciudades).
  $("#bx-go").onclick = async () => {
    const base = $("#bx-env").value, out = $("#bx-out"), email = $("#bx-mail").value.trim(), password = $("#bx-pass").value;
    if (!email || !password) { out.textContent = "Escribe el correo y la contraseña de Boxful."; return; }
    const show = (m) => { out.textContent += m + "\n"; }; out.textContent = "";
    const call = async (path, opt = {}) => {
      const r = await fetch(base + path, { ...opt, headers: { "Content-Type": "application/json", ...(opt.headers || {}) } });
      const body = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body };
    };
    const brief = (x) => JSON.stringify(x).slice(0, 260);
    try {
      const lg = await call("/auth/v2/client", { method: "POST", body: JSON.stringify({ email, password }) });
      if (!lg.ok || !lg.body.accessToken) { show(`✗ Inicio de sesión falló (${lg.status}). Revisa correo, contraseña y el entorno.`); return; }
      show("✓ Inicio de sesión correcto (el navegador sí puede hablar con Boxful).");
      const au = { headers: { Authorization: "Bearer " + lg.body.accessToken } };
      const ad = await call("/addresses", au);
      const al = Array.isArray(ad.body) ? ad.body : (ad.body.data || ad.body.addresses || []);
      show(ad.ok ? `✓ Direcciones de recolección guardadas: ${al.length}${al[0] ? " · ejemplo: " + brief(al[0]) : ""}` : `✗ No pude leer las direcciones (${ad.status}).`);
      const st = await call("/states", au);
      const sl = Array.isArray(st.body) ? st.body : (st.body.data || st.body.states || []);
      const names = sl.map((s) => s.name || s.state || s.label).filter(Boolean);
      show(st.ok ? `✓ Departamentos/estados disponibles: ${sl.length}${names.length ? " → " + names.slice(0, 25).join(", ") : " · " + brief(st.body)}` : `✗ No pude leer los departamentos (${st.status}).`);
    } catch (err) {
      show("✗ El navegador no pudo comunicarse con Boxful: " + err.message + ". Si dice “Failed to fetch”, probablemente Boxful bloquea llamadas desde esta página.");
    }
  };
  const BK_KEY = NS + "last-backup";
  setTimeout(() => {
    try {
      const last = Number(localStorage.getItem(BK_KEY)) || 0, days = Math.floor((Date.now() - last) / 864e5);
      if (!last || days >= 30) toast(last ? `Hace ${days} días que no descargas un respaldo. Ve a Ajustes → Descargar respaldo.` : "Aún no descargas ningún respaldo. Ve a Ajustes → Descargar respaldo.");
    } catch { /* sin almacenamiento */ }
  }, 4000);
  $("#export-btn").onclick = () => { try { localStorage.setItem(BK_KEY, String(Date.now())); } catch { /* */ } download(JSON.stringify(data, null, 2), `respaldo-tienda-${new Date().toISOString().slice(0, 10)}.json`); };
  $("#import-file").onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ""; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!d.store || !Array.isArray(d.products)) throw new Error("formato");
      if (!confirm("¿Reemplazar todo el contenido del panel con este respaldo?")) return;
      data = d; normalize(); renderAll(); toast("Respaldo cargado. Revisa y presiona Publicar.");
    } catch { toast("Ese archivo no es un respaldo válido de la tienda", true); }
  };
  $("#reload-btn").onclick = async () => {
    if (!confirm("Se perderán los cambios que no hayas publicado. ¿Continuar?")) return;
    try {
      if (cfg) await loadRemote(); else data = JSON.parse(published);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
      normalize(); renderAll(); toast("Recargado");
    } catch (err) { toast(explain(err), true); }
  };

  // ---------- Arranque ----------
  (async () => {
    const saved = readCfg();
    const f = $("#login-form");
    if (saved) {
      f.owner.value = saved.owner; f.repo.value = saved.repo; f.branch.value = saved.branch;
      cfg = saved;
      try { await loadRemote(); startPanel(); return; } catch { cfg = null; }
    }
    // Sugerencia: si el panel está en usuario.github.io/repo, rellenamos los campos.
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    if (m && !f.owner.value) {
      f.owner.value = m[1];
      f.repo.value = location.pathname.split("/").filter(Boolean)[0] || "";
    }
  })();
})();
