/* Sweetie & Psycho — tienda pública.
 * Todo el contenido (colores, colecciones, productos, ajustes del carrito)
 * vive en data/store.json y se edita desde /admin. */
(() => {
  "use strict";

  const NS = "sp-" + ((location.pathname.split("/")[1] || "site").toLowerCase().replace(/[^a-z0-9]/g, "")) + "-"; // cada tienda guarda lo suyo (comparten dominio)
  const CART_KEY = NS + "cart";
  const PREVIEW_KEY = NS + "preview";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  let DATA = null;
  let cart = load(CART_KEY) || [];
  let modalState = null;

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* sin almacenamiento */ }
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function money(n) {
    const s = DATA.store;
    try {
      return new Intl.NumberFormat(s.locale || "es-MX", { style: "currency", currency: s.currency || "MXN" }).format(n || 0);
    } catch { return "$" + Number(n || 0).toFixed(2); }
  }

  // ---------- Carga ----------
  async function init() {
    const usePreview = new URLSearchParams(location.search).has("preview");
    const preview = usePreview ? load(PREVIEW_KEY) : null;
    if (preview) {
      DATA = preview;
    } else {
      const res = await fetch("data/store.json?v=" + Date.now());
      DATA = await res.json();
    }
    // Páginas para Google (products/…, collections/…): mostrar ese producto o colección.
    if (window.INITIAL_ROUTE && !location.hash) history.replaceState(null, "", window.INITIAL_ROUTE);
    applyTheme();
    renderChrome(usePreview && preview);
    pruneCart();
    updateCartCount();
    route();
    window.addEventListener("hashchange", route);
  }

  function applyTheme() {
    const t = DATA.theme || {};
    const r = document.documentElement.style;
    const map = { primary: "--primary", secondary: "--secondary", accent: "--accent", background: "--bg", surface: "--surface", text: "--text" };
    for (const [k, v] of Object.entries(map)) if (t[k]) r.setProperty(v, t[k]);
    if (t.radius != null) r.setProperty("--radius", t.radius + "px");
    const fonts = [t.font, t.headingFont].filter(Boolean);
    if (t.font) r.setProperty("--font", `"${t.font}", system-ui, sans-serif`);
    if (t.headingFont) r.setProperty("--heading", `"${t.headingFont}", var(--font)`);
    if (fonts.length) {
      const fam = [...new Set(fonts)].map((f) => "family=" + encodeURIComponent(f).replace(/%20/g, "+") + ":wght@400;600;700").join("&");
      $("#font-link").href = `https://fonts.googleapis.com/css2?${fam}&display=swap`;
    }
  }

  function renderChrome(isPreview) {
    const s = DATA.store;
    if (!document.querySelector('link[rel="canonical"]')) document.title = s.name + (s.tagline ? " — " + s.tagline : "");
    $("#brand").innerHTML = s.logo
      ? `<img src="${esc(s.logo)}" alt="${esc(s.name)}">`
      : esc(s.name);
    const ann = $("#announcement");
    const annText = isPreview ? "Vista previa — estos cambios aún no están publicados" : s.announcement;
    ann.hidden = !annText;
    ann.textContent = annText || "";
    const links = [];
    if (s.instagram) links.push(`<a href="https://instagram.com/${esc(s.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener">Instagram</a>`);
    if (s.whatsapp) links.push(`<a href="https://wa.me/${esc(onlyDigits(s.whatsapp))}" target="_blank" rel="noopener">WhatsApp</a>`);
    if (s.email) links.push(`<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`);
    if (s.whatsapp) {
      document.body.insertAdjacentHTML("beforeend", `<a class="wa-float" href="https://wa.me/${esc(onlyDigits(s.whatsapp))}?text=${encodeURIComponent("¡Hola " + s.name + "! Tengo una pregunta 😊")}" target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">
        <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.7c-2 0-4-.5-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.7 10.7 0 1 1 16 26.7zm5.9-8c-.3-.2-1.9-1-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.8 8.8 0 0 1-4.4-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.3 1.4 3.5c.2.2 2.4 3.7 5.8 5.2 2.2.9 3 1 4.1.8.7-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5l-.6-.4z"/></svg>
      </a>`);
    }
    if (s.instagram && !document.querySelector(".ig-float")) {
      const u = "https://www.instagram.com/" + s.instagram.replace(/^@/, "") + "/";
      document.body.insertAdjacentHTML("beforeend", `<a class="ig-float" href="${esc(u)}" target="_blank" rel="noopener" aria-label="Síguenos en Instagram"><span class="ig-tag">Síguenos</span><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="#fff" stroke="none"/></svg></a>`);
    }
    $("#footer").innerHTML = `<div>${links.join("")}</div><p>© ${new Date().getFullYear()} ${esc(s.name)}</p>`;
  }

  const onlyDigits = (s) => String(s || "").replace(/\D/g, "");
  // WhatsApp (sobre todo desde el navegador de Instagram) muestra "�" con los emojis de 4 bytes: se cambian por texto simple.
  const waText = (t) => String(t).replace(/💗/gu, "♥").replace(/[\u{1F000}-\u{1FFFF}\uFE0F]/gu, "").replace(/ +\n/g, "\n");

  // ---------- Datos ----------
  const activeProducts = () => DATA.products.filter((p) => p.status === "active");
  const visibleCollections = () => DATA.collections.filter((c) => c.visible !== false &&
    activeProducts().some((p) => (p.collections || []).includes(c.id)));
  const findProduct = (id) => DATA.products.find((p) => p.id === id);
  const priceOf = (p, opt) => (p.optionPrices && opt != null && opt in p.optionPrices ? Number(p.optionPrices[opt]) : p.price);
  // Variantes: optionStock / optionImages / optionPrices por nombre de variante.
  const stockOf = (p, opt) => (p.optionStock && opt != null && opt in p.optionStock ? p.optionStock[opt] : p.stock);
  const availOf = (p, opt) => { const s = stockOf(p, opt); return s == null || s === "" || Number(s) > 0; };
  const maxOf = (p, opt) => { const s = stockOf(p, opt); return s == null || s === "" ? 99 : Math.max(0, Number(s)); };
  const inStock = (p) => (p.stock == null || p.stock === "" || Number(p.stock) > 0) &&
    (!(p.options || []).length || !p.optionStock || p.options.some((o) => availOf(p, o)));
  const minPrice = (p) => ((p.options || []).length && p.optionPrices ? Math.min(...p.options.map((o) => priceOf(p, o))) : p.price);
  const pricesVary = (p) => (p.options || []).length > 1 && p.optionPrices && new Set(p.options.map((o) => priceOf(p, o))).size > 1;

  // ---------- Rutas: #/  #/coleccion/:id  #/producto/:id ----------
  let backHash = "#/";
  function route() {
    const [, kind, id] = location.hash.replace(/^#\/?/, "/").split("/");
    if (kind === "pedido" && id) {
      closeOverlay("product"); closeOverlay("menu"); stopSlider();
      renderReceiptPage(id, location.hash.split("/")[3] === "t");
      return;
    }
    if (kind === "producto" && id) {
      if (!$("#app").dataset.rendered) { backHash = "#/"; renderHome(); }
      openProduct(decodeURIComponent(id));
      return;
    }
    closeOverlay("product");
    closeOverlay("menu");
    stopSlider();
    if (kind === "coleccion" && id) renderListing({ collection: decodeURIComponent(id) });
    else if (kind === "colecciones") renderCollectionsPage();
    else if (kind === "nuevo") renderListing({ special: "new" });
    else if (kind === "descuentos") renderListing({ special: "sale" });
    else if (kind === "todo") renderListing({});
    else renderHome();
    drawMenu();
    reveal();
    backHash = location.hash || "#/";
  }

  function firstProductImage(c) {
    const p = activeProducts().find((x) => (x.collections || []).includes(c.id) && (x.images || []).length);
    return p ? p.images[0] : "";
  }
  function collectionCover(c) {
    return c.image || firstProductImage(c);
  }
  // Si la portada de una colección no carga, se reintenta una vez y luego se usa la foto de un producto.
  document.addEventListener("error", (e) => {
    const im = e.target;
    if (!(im instanceof HTMLImageElement) || !im.closest(".col-card")) return;
    if (!im.dataset.retry) { im.dataset.retry = "1"; im.src = im.getAttribute("src").split("?")[0] + "?r=" + Date.now(); }
    else if (im.dataset.fallback && !im.dataset.fb) { im.dataset.fb = "1"; im.src = im.dataset.fallback; }
  }, true);
  const countIn = (id) => activeProducts().filter((p) => (p.collections || []).includes(id)).length;

  function colCard(c) {
    const img = collectionCover(c);
    const alt = c.image ? firstProductImage(c) : "";
    return `<a class="col-card reveal" href="#/coleccion/${encodeURIComponent(c.id)}">
      <div class="card-media">${img ? `<img src="${esc(img)}" alt="${esc(c.name)}" loading="lazy"${alt ? ` data-fallback="${esc(alt)}"` : ""}>` : `<div class="placeholder">${esc(c.name[0] || "?")}</div>`}</div>
      <div class="col-name">${esc(c.name)} <small>${countIn(c.id)}</small></div>
    </a>`;
  }

  function renderCollectionsPage() {
    $("#app").dataset.rendered = "";
    $("#app").innerHTML = `
      <h1 class="page-title">Colecciones</h1>
      <div class="col-grid">${visibleCollections().map(colCard).join("")}</div>`;
    window.scrollTo({ top: 0 });
  }

  function drawMenu() {
    const h = location.hash.replace(/^#\/?/, "");
    const link = (href, label, active, cls = "") =>
      `<a href="${href}" class="${cls} ${active ? "active" : ""}">${label}</a>`;
    $("#side-nav").innerHTML =
      link("#/", "Inicio", h === "") +
      link("#/colecciones", "Colecciones", h === "colecciones") +
      link("#/nuevo", "Lo nuevo", h === "nuevo") +
      (saleProducts().length ? link("#/descuentos", "Ofertas", h === "descuentos") : "") +
      link("#/todo", "Todos los productos", h === "todo") +
      `<div class="group">Categorías</div>` +
      visibleCollections().map((c) =>
        link(`#/coleccion/${encodeURIComponent(c.id)}`, esc(c.name), h === "coleccion/" + encodeURIComponent(c.id), "sub")).join("");
  }

  // ---------- Listas de productos ----------
  const byNew = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
  const saleProducts = () => activeProducts().filter((p) => p.comparePrice > p.price);
  const newestIds = () => new Set([...activeProducts()].filter((p) => !p.preorder).sort(byNew).slice(0, 12).map((p) => p.id));

  let listing = {};
  let sortMode = "featured";
  let query = "";
  const PAGE = 48;
  let shown = PAGE;

  function listingProducts() {
    let list = activeProducts();
    if (listing.collection) list = list.filter((p) => (p.collections || []).includes(listing.collection));
    if (listing.special === "sale") list = list.filter((p) => p.comparePrice > p.price);
    if (listing.special === "new") list = list.filter((p) => !p.preorder);
    if (query) {
      // Sin tildes ni mayúsculas, y cada palabra por separado ("collar luna" encuentra "Collar luna y sol"; "pulcera" encuentra "pulsera").
      const words = fold(query).split(/\s+/).filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
      list = list.filter((p) => {
        const hay = fold(p.name + " " + (p.description || "") + " " + (p.tags || []).join(" "));
        return words.every((w) => hay.includes(w) || (w.length > 4 && hay.includes(w.slice(0, -1))) || (w.length > 4 && [...Array(w.length)].some((_, i) => hay.includes(w.slice(0, i) + w.slice(i + 1)) || new RegExp(w.slice(0, i).replace(/\W/g, "") + "." + w.slice(i + 1).replace(/\W/g, "")).test(hay))));
      });
    }
    list = [...list];
    const mode = listing.special === "new" && sortMode === "featured" ? "new" : sortMode;
    if (mode === "featured") list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    if (mode === "new") list.sort(byNew);
    if (mode === "price-asc") list.sort((a, b) => priceOf(a) - priceOf(b));
    if (mode === "price-desc") list.sort((a, b) => priceOf(b) - priceOf(a));
    return list;
  }

  function gridBlock(title, desc) {
    return `
      <div class="section-head" id="productos">
        <div>
          <h2>${esc(title)}</h2>
          ${desc ? `<p>${esc(desc)}</p>` : ""}
        </div>
        <select id="sort" aria-label="Ordenar">
          <option value="featured">${listing.special === "new" ? "Más nuevos" : "Destacados"}</option>
          ${listing.special === "new" ? "" : `<option value="new">Más nuevos</option>`}
          <option value="price-asc">Precio: menor a mayor</option>
          <option value="price-desc">Precio: mayor a menor</option>
        </select>
      </div>
      <div class="grid" id="grid"></div>`;
  }

  function bindGrid() {
    $("#app").dataset.rendered = "1";
    $("#sort").value = sortMode;
    $("#sort").onchange = (e) => { sortMode = e.target.value; shown = PAGE; renderGrid(); };
    renderGrid();
  }

  function renderListing(opts) {
    listing = opts; shown = PAGE; sortMode = "featured";
    const col = DATA.collections.find((c) => c.id === opts.collection);
    const title = col ? col.name : opts.special === "new" ? "Lo nuevo" : opts.special === "sale" ? "Ofertas" : "Todos los productos";
    $("#app").innerHTML = `
      <div class="share-row"><a class="back-link" href="${col ? "#/colecciones" : "#/"}">← ${col ? "Colecciones" : "Inicio"}</a>${col ? `<button type="button" class="share-btn" data-share="collections/${esc(col.id)}" data-title="${esc(col.name)}">Compartir ↗</button>` : ""}</div>
      ${gridBlock(title, col && col.description)}`;
    bindGrid();
    window.scrollTo({ top: 0 });
  }

  // ---------- Inicio ----------
  let promoFontsLoaded = false;
  function loadPromoFonts() {
    if (promoFontsLoaded) return;
    promoFontsLoaded = true;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Bagel+Fat+One&family=Pacifico&family=Baloo+2:wght@600;800&display=swap";
    document.head.append(l);
  }

  function slides() {
    const h = DATA.hero || {};
    const s = (h.slides || []).filter((x) => x.image || x.title);
    return s.length ? s : [{ title: h.title || DATA.store.name, subtitle: h.subtitle, cta: h.cta || "Ver catálogo", link: "#/colecciones", image: h.image }];
  }

  function slideHtml(s, i) {
    if (s.layout === "clean") {
      // Imagen limpia (sin nada encima) y una franja con texto y botón debajo.
      loadPromoFonts();
      return `<a class="slide clean ${s.dark ? "dark" : ""}" href="${esc(s.link || "#/colecciones")}" aria-label="${esc(s.title || s.cta || "Ver")}" data-i="${i}" style="--ar:${esc(s.ratio || "16 / 9")}">
        <div class="clean-img" style="background-image:url('${esc(s.image || "")}')"></div>
        <div class="clean-band">
          ${s.title ? `<div class="clean-title">${esc(s.title)}</div>` : ""}
          ${s.subtitle ? `<div class="clean-sub">${esc(s.subtitle)}</div>` : ""}
          ${s.note ? `<div class="clean-note">${esc(s.note)}</div>` : ""}
          ${s.cta ? `<span class="btn promo-btn">${esc(s.cta)}</span>` : ""}
        </div>
      </a>`;
    }
    if (s.layout === "promo") {
      // Anuncio escrito sobre la imagen: nombre de la tienda y número grande
      // arriba; mensaje y botón abajo.
      loadPromoFonts();
      return `<a class="slide promo" href="${esc(s.link || "#/colecciones")}" style="--promo-img:url('${esc(s.image ? new URL(s.image, document.baseURI).href : "")}')" aria-label="${esc((s.kicker || "") + " " + (s.title || "") + " " + (s.subtitle || ""))}" data-i="${i}">
        <div class="promo-win">
          <div class="win-bar"><span>${esc(s.window || "♡ promo.exe")}</span><i aria-hidden="true"><b>_</b><b>□</b><b>✕</b></i></div>
          <div class="win-body">
            ${s.kicker ? `<div class="promo-kicker">${esc(s.kicker)}</div>` : ""}
            ${s.title ? `<div class="promo-big">${esc(s.title)}</div>` : ""}
            ${s.subtitle ? `<div class="promo-sub">${esc(s.subtitle).replace(/\n/g, "<br>")}</div>` : ""}
            ${s.cta ? `<span class="btn promo-btn">${esc(s.cta)}</span>` : ""}
            ${s.note ? `<small class="promo-note">${esc(s.note)}</small>` : ""}
          </div>
        </div>
      </a>`;
    }
    const textual = !!s.title;
    if (textual && s.image) {
      // Imagen con texto: nombre arriba, la imagen al centro, mensaje y botón abajo.
      return `<a class="slide framed has-image" href="${esc(s.link || "#/colecciones")}" style="background-image:url('${esc(s.image)}')" aria-label="${esc(s.title)}" data-i="${i}">
        <h1>${esc(s.title)}</h1>
        <div class="slide-bottom">${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ""}${s.cta ? `<span class="btn light">${esc(s.cta)}</span>` : ""}</div>
      </a>`;
    }
    const inner = textual
      ? `<div class="slide-text"><h1>${esc(s.title)}</h1>${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ""}
         ${s.cta ? `<span class="btn light">${esc(s.cta)}</span>` : ""}</div>`
      : `${s.cta ? `<span class="btn light slide-cta">${esc(s.cta)}</span>` : ""}`;
    return `<a class="slide ${textual ? "textual" : ""} ${s.image ? "has-image" : ""}" href="${esc(s.link || "#/colecciones")}"
      ${s.image ? `style="background-image:url('${esc(s.image)}')"` : ""} aria-label="${esc(s.title || s.cta || "Ver")}" data-i="${i}">${inner}</a>`;
  }

  function homeSections() {
    return (DATA.home && DATA.home.sections) || [
      { type: "new", title: "Lo nuevo" },
      { type: "sale", title: "Ofertas" },
    ];
  }

  function sectionHtml(sec) {
    let list = [], link = "#/todo";
    if (sec.type === "new") { list = [...activeProducts()].filter((p) => !p.preorder).sort(byNew); link = "#/nuevo"; }
    else if (sec.type === "sale") { list = saleProducts(); link = "#/descuentos"; }
    else if (sec.type === "featured") { list = activeProducts().filter((p) => p.featured); }
    else if (sec.type === "collection") {
      list = activeProducts().filter((p) => (p.collections || []).includes(sec.collection)).sort(byNew);
      link = `#/coleccion/${encodeURIComponent(sec.collection)}`;
    }
    if (!list.length || sec.visible === false) return "";
    const title = sec.title || DATA.collections.find((c) => c.id === sec.collection)?.name || "";
    // Lo nuevo va hacia abajo: 3 filas y el botón "Ver todo" al final
    if (sec.type === "new") return `<section class="home-section reveal">
      <div class="row-head"><h2>${esc(title)}</h2></div>
      <div class="grid new-grid">${list.slice(0, 12).map(card).join("")}</div>
      <a class="btn block" style="margin-top:1rem" href="${link}">Ver todo →</a>
    </section>`;
    return `<section class="home-section reveal">
      <div class="row-head"><h2>${esc(title)}</h2><a href="${link}">Ver todo →</a></div>
      <div class="scroller">${list.slice(0, 12).map(card).join("")}<a class="see-all" href="${link}">Ver todo<span>→</span></a></div>
    </section>`;
  }

  function allBanner() {
    const b = (DATA.home && DATA.home.allBanner) || {};
    if (b.visible === false) return "";
    if (!b.image) return `<a class="btn block reveal" style="margin:2rem 0" href="#/todo">${esc(b.text || "Ver todos los productos")}</a>`;
    return `<a class="all-banner reveal" href="${esc(b.link || "#/todo")}" style="background-image:url('${esc(b.image)}')">
      <span class="all-btn">${esc(b.text || "Click para ver más productos")} →</span></a>`;
  }

  function renderHome() {
    listing = {}; shown = PAGE;
    const ss = slides();
    const home = DATA.home || {};
    let cols = visibleCollections();
    const until = cols.findIndex((c) => c.id === home.collectionsUntil);
    const cut = until >= 0 && until < cols.length - 1;
    if (cut) cols = cols.slice(0, until + 1);
    $("#app").innerHTML = `
      <section class="slider" id="slider">
        <div class="slides" id="slides">${ss.map(slideHtml).join("")}</div>
        ${ss.length > 1 ? `<div class="dots">${ss.map((_, i) => `<button data-dot="${i}" aria-label="Imagen ${i + 1}"></button>`).join("")}</div>` : ""}
      </section>
      ${home.showCollections === false || !cols.length ? "" : `
      <section class="home-section reveal">
        <div class="row-head"><h2>Colecciones</h2><a href="#/colecciones">Ver todas →</a></div>
        <div class="scroller cols">${cols.map(colCard).join("")}${cut ? `
          <a class="col-card catalog-card reveal" href="#/colecciones">
            <div class="card-media"><div class="catalog-inner"><span>Catálogo</span><small>Ver todas las colecciones →</small></div></div>
            <div class="col-name">Todas las colecciones <small>${visibleCollections().length}</small></div>
          </a>` : ""}</div>
      </section>`}
      ${homeSections().map(sectionHtml).join("")}
      ${reviewsSection()}
      ${allBanner()}`;
    $("#app").dataset.rendered = "1";
    startSlider(ss.length);
  }

  // Carrusel: se desliza con el dedo (scroll-snap) y avanza solo.
  let sliderTimer = null;
  function stopSlider() { clearInterval(sliderTimer); sliderTimer = null; }
  function startSlider(n) {
    const track = $("#slides");
    if (!track || n < 2) return;
    const dots = [...document.querySelectorAll("[data-dot]")];
    const idx = () => Math.round(track.scrollLeft / track.clientWidth);
    const mark = () => dots.forEach((d, i) => d.classList.toggle("active", i === idx()));
    const go = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
    mark();
    track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
    dots.forEach((d) => (d.onclick = () => { go(Number(d.dataset.dot)); restart(); }));
    const secs = Number(DATA.hero?.autoplay) || 5;
    const restart = () => { stopSlider(); sliderTimer = setInterval(() => go((idx() + 1) % n), secs * 1000); };
    track.addEventListener("pointerdown", restart, { passive: true });
    restart();
  }

  function renderGrid() {
    const list = listingProducts();
    const grid = $("#grid");
    if (!grid) return;
    grid.innerHTML = list.length ? list.slice(0, shown).map(card).join("") : `<p class="empty">No encontramos productos.</p>`;
    $("#more")?.remove();
    if (list.length > shown) {
      grid.insertAdjacentHTML("afterend", `<div class="more" id="more"><button class="btn ghost">Ver más (${list.length - shown})</button></div>`);
      $("#more button").onclick = () => { shown += PAGE; renderGrid(); };
    }
    reveal();
  }

  // Aparición suave al bajar por la página
  const io = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -40px 0px" }) : null;
  function reveal() {
    document.querySelectorAll(".reveal:not(.in)").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));
  }

  function media(p, i = 0) {
    const src = (p.images || [])[i];
    return src
      ? `<img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy">`
      : `<div class="placeholder">${esc((p.name || "?").trim()[0] || "?")}</div>`;
  }

  // ---------- Opiniones ----------
  // Solo se muestran las que la dueña publica desde el panel (visible !== false).
  const reviewsAll = () => (DATA.reviews || []).filter((r) => r.visible !== false && r.text)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const reviewsFor = (pid) => reviewsAll().filter((r) => r.product === pid);
  const starsHtml = (n) => `<span class="stars" aria-label="${n} de 5 estrellas">${"★".repeat(Math.round(n))}<i>${"★".repeat(5 - Math.round(n))}</i></span>`;
  function ratingSummary(list) {
    if (!list.length) return null;
    const avg = list.reduce((s, r) => s + (Number(r.rating) || 5), 0) / list.length;
    return { avg, count: list.length };
  }
  function reviewCard(r, withProduct = true) {
    const p = r.product ? findProduct(r.product) : null;
    return `<figure class="review reveal">
      ${starsHtml(Number(r.rating) || 5)}
      ${r.photo ? `<img class="review-photo" src="${esc(r.photo)}" alt="" loading="lazy">` : ""}
      <blockquote>${esc(r.text)}</blockquote>
      <figcaption><b>${esc(r.name || "Clienta")}</b>${withProduct && p && p.status === "active"
        ? ` · <a href="#/producto/${encodeURIComponent(p.id)}">${esc(p.name)}</a>` : ""}</figcaption>
    </figure>`;
  }
  function reviewsSection() {
    if ((DATA.home || {}).showReviews === false) return "";
    const list = reviewsAll().slice(0, 12);
    return `<section class="home-section reveal" id="opiniones">
      <div class="row-head"><h2>${esc((DATA.home || {}).reviewsTitle || "Lo que dicen de nosotras 💬")}</h2>
        <button class="link-more" data-review="">Dejar mi opinión →</button></div>
      ${list.length ? `<div class="scroller reviews">${list.map((r) => reviewCard(r)).join("")}</div>`
        : `<div class="review-empty"><p>¿Ya compraste con nosotras? ¡Cuéntanos qué te pareció! 💜</p>
           <button class="btn" data-review="">Escribir una opinión</button></div>`}
    </section>`;
  }

  // Formulario: la opinión llega al correo de la tienda y la dueña decide si la publica.
  function openReviewForm(pid = "") {
    const opts = DATA.products.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${esc(p.id)}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    $("#review-modal").innerHTML = `
      <button class="icon-btn close" data-close="review" aria-label="Cerrar">✕</button>
      <form class="checkout-form review-form" id="review-form">
        <h2>Tu opinión 💜</h2>
        <div class="star-pick" role="radiogroup" aria-label="Calificación">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="on" aria-label="${n} estrellas">★</button>`).join("")}
        </div>
        <input type="hidden" name="rating" value="5">
        <label>Tu nombre<input name="name" required maxlength="40" autocomplete="given-name"></label>
        <label>¿Qué compraste? (opcional)<select name="product"><option value="">Compra en general</option>${opts}</select></label>
        <label>Tu opinión<textarea name="text" rows="4" required maxlength="600" placeholder="¿Qué te pareció tu pedido?"></textarea></label>
        <input type="checkbox" name="botcheck" tabindex="-1" autocomplete="off" style="display:none">
        <p class="hint">Revisamos cada opinión antes de publicarla.</p>
        <button class="btn block" type="submit">Enviar opinión</button>
      </form>`;
    openOverlay("review");
  }
  $("#review-overlay").addEventListener("click", (e) => {
    const b = e.target.closest("[data-star]"); if (!b) return;
    const n = Number(b.dataset.star);
    $("#review-form").rating.value = n;
    $$("#review-form [data-star]").forEach((x) => x.classList.toggle("on", Number(x.dataset.star) <= n));
  });
  $("#review-overlay").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)); if (f.botcheck) return;
    const s = DATA.store, p = f.product ? findProduct(f.product) : null;
    const r = { name: f.name.trim(), rating: Number(f.rating) || 5, text: f.text.trim(), product: f.product || "", date: new Date().toISOString().slice(0, 10) };
    const code = "SPR:" + btoa(unescape(encodeURIComponent(JSON.stringify(r))));
    const msg = `${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}\n${r.name}${p ? ` — ${p.name}` : ""}\n\n“${r.text}”\n\n` +
      `Para publicarla: Panel → Opiniones → “Pegar del correo” y pega este código:\n${code}`;
    const btn = e.submitter; btn.disabled = true; btn.textContent = "Enviando…";
    let ok = false;
    if (s.orderKey) {
      try {
        const res = await fetch("https://api.web3forms.com/submit", { method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ access_key: s.orderKey, subject: `⭐ Nueva opinión (${r.rating}★) — ${r.name}`, from_name: s.name, message: msg }) });
        ok = res.ok && (await res.json().catch(() => ({}))).success !== false;
      } catch { ok = false; }
    } else if (s.whatsapp) {
      window.open(`https://wa.me/${onlyDigits(s.whatsapp)}?text=${encodeURIComponent("Mi opinión para " + s.name + ":\n\n" + msg)}`, "_blank"); ok = true;
    }
    $("#review-modal").innerHTML = `<button class="icon-btn close" data-close="review" aria-label="Cerrar">✕</button>
      <div class="done"><div class="done-icon">${ok ? "💜" : "⚠️"}</div>
      <h3>${ok ? "¡Gracias por tu opinión!" : "No se pudo enviar"}</h3>
      <p>${ok ? "La publicaremos muy pronto." : "Revisa tu conexión e inténtalo otra vez."}</p>
      <button class="btn" data-close="review">Cerrar</button></div>`;
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-review]"); if (!b) return;
    e.preventDefault(); openReviewForm(b.dataset.review || "");
  });

  const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // "También te puede gustar": productos de las mismas colecciones.
  function relatedHtml(p) {
    const mine = (p.collections || []).filter((c) => c !== "por-encargo");
    const scored = activeProducts().filter((x) => x.id !== p.id && inStock(x))
      .map((x, i) => ({ x, i, n: (x.collections || []).filter((c) => mine.includes(c)).length })).filter((r) => r.n > 0)
      .sort((a, b) => b.n - a.n || ((a.i * 7 + p.id.length) % 13) - ((b.i * 7 + p.id.length) % 13)).slice(0, 4);
    return scored.length ? `<div class="related"><h3>También te puede gustar</h3><div class="grid">${scored.map((r) => card(r.x)).join("")}</div></div>` : "";
  }

  let NEWEST = null;
  function card(p) {
    NEWEST ??= newestIds();
    const sale = p.comparePrice > minPrice(p);
    const pct = sale ? Math.round((1 - minPrice(p) / p.comparePrice) * 100) : 0;
    const few = p.stock !== "" && p.stock != null && Number(p.stock) > 0 && Number(p.stock) <= 3;
    const badges = !inStock(p) ? `<span class="badge dark">Agotado</span>`
      : (sale ? `<span class="badge">−${pct}%</span>` : "") +
        (p.preorder ? `<span class="badge preorder">Por encargo</span>` : !sale && NEWEST.has(p.id) ? `<span class="badge new">Nuevo</span>` : "") +
        "";
    const alt = (p.images || [])[1];
    return `<a class="card reveal" href="#/producto/${encodeURIComponent(p.id)}">
      <div class="card-media">${media(p)}${alt ? `<img class="alt" src="${esc(alt)}" alt="" loading="lazy">` : ""}<div class="badges">${badges}</div></div>
      <div class="card-body">
        <h3>${esc(p.name)}</h3>
        ${(() => { const rs = ratingSummary(reviewsFor(p.id)); return rs ? `<div class="rating">${starsHtml(rs.avg)} <small>(${rs.count})</small></div>` : ""; })()}
        <div class="price">${pricesVary(p) ? "Desde " : ""}${money(minPrice(p))}${sale ? `<s>${money(p.comparePrice)}</s>` : ""}</div>
      </div>
    </a>`;
  }

  // ---------- Ficha de producto ----------
  function openProduct(id) {
    const p = findProduct(id);
    if (!p || p.status !== "active") { location.hash = "#/"; return; }
    closeOverlay("cart"); closeOverlay("menu");
    const first = (p.options || []).find((o) => availOf(p, o)) || (p.options || [])[0] || "";
    const fi = p.optionImages && p.optionImages[first] ? (p.images || []).indexOf(p.optionImages[first]) : -1;
    modalState = { p, img: fi > 0 ? fi : 0, opt: first, qty: 1 };
    drawProduct();
    openOverlay("product");
  }

  function drawProduct() {
    const { p, img, opt, qty } = modalState;
    const imgs = p.images || [];
    const sale = p.comparePrice > priceOf(p, opt);
    const avail = inStock(p) && availOf(p, opt);
    const prs = reviewsFor(p.id), rs = ratingSummary(prs);
    const vs = stockOf(p, opt);
    const stockTxt = vs === "" || vs == null ? "" :
      Number(vs) <= 0 ? "Agotado" : "Disponible";
    $("#product-modal").innerHTML = `
      <button class="icon-btn close" data-close="product" aria-label="Cerrar">✕</button>
      <div class="prod-top"><button data-close="product">← Volver</button><span>${esc(DATA.store.name)}</span></div>
      <div class="gallery">
        <div class="gallery-main">${media(p, img)}</div>
        ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((src, i) =>
          `<button class="${i === img ? "active" : ""}" data-img="${i}"><img src="${esc(src)}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div class="detail">
        <div class="prod-brand">${esc(DATA.store.name)}</div>
        <h2>${esc(p.name)}</h2>
        <button type="button" class="share-btn" data-share="products/${esc(p.id)}" data-title="${esc(p.name)}">Compartir ↗</button>
        ${rs ? `<a class="rating" href="#prod-reviews" data-jump>${starsHtml(rs.avg)} <small>${rs.avg.toFixed(1)} · ${rs.count} opinión${rs.count > 1 ? "es" : ""}</small></a>` : ""}
        <div class="price">${money(priceOf(p, opt))}${sale ? `<s>${money(p.comparePrice)}</s>` : ""}</div>
        ${p.preorder ? `<div><span class="badge preorder inline">Por encargo</span></div>` : ""}
        ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ""}
        ${(p.options || []).length ? `<div>
          <div class="opt-label">${esc(p.optionName || "Opción")}: ${esc(opt)}</div>
          <div class="opts">${p.options.map((o) =>
            `<button class="${o === opt ? "active" : ""} ${availOf(p, o) ? "" : "out"}" data-opt="${esc(o)}" title="${availOf(p, o) ? "" : "Agotado"}">${esc(o)}</button>`).join("")}</div>
        </div>` : ""}
        <div style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap">
          <div class="qty"><button data-qty="-1" aria-label="Menos">−</button><span>${qty}</span><button data-qty="1" aria-label="Más">+</button></div>
          ${stockTxt ? `<span class="stock">${esc(stockTxt)}</span>` : ""}
        </div>
        <button class="btn block" id="add-to-cart" ${avail ? "" : "disabled"}>${avail ? "Agregar al carrito" : "Agotado"}</button>
        ${p.paymentLink && avail ? `<a class="btn ghost block" href="${esc(p.paymentLink)}" target="_blank" rel="noopener">Comprar ahora</a>` : ""}
        ${relatedHtml(p)}
        <div class="prod-reviews" id="prod-reviews">
          <h3>Opiniones</h3>
          ${prs.length ? prs.slice(0, 6).map((r) => reviewCard(r, false)).join("") : `<p class="hint">Aún no hay opiniones de este producto.</p>`}
          <button class="btn ghost block" data-review="${esc(p.id)}">Escribir una opinión</button>
        </div>
      </div>`;
    $$("#product-modal .reveal").forEach((x) => x.classList.add("in"));
  }

  $("#product-modal").addEventListener("click", (e) => {
    const j = e.target.closest("[data-jump]");
    if (j) { e.preventDefault(); $("#prod-reviews").scrollIntoView({ behavior: "smooth" }); return; }
    const t = e.target.closest("button");
    if (!t || !modalState || t.dataset.review != null) return;
    if (t.dataset.img) modalState.img = Number(t.dataset.img);
    else if (t.dataset.opt != null) {
      const p = modalState.p, o = t.dataset.opt;
      modalState.opt = o;
      modalState.qty = Math.max(1, Math.min(modalState.qty, maxOf(p, o) || 1));
      const ii = p.optionImages && p.optionImages[o] ? (p.images || []).indexOf(p.optionImages[o]) : -1;
      if (ii >= 0) modalState.img = ii;
    } else if (t.dataset.qty) {
      const max = maxOf(modalState.p, modalState.opt);
      modalState.qty = Math.min(max, Math.max(1, modalState.qty + Number(t.dataset.qty)));
    } else if (t.id === "add-to-cart") {
      addToCart(modalState.p, modalState.opt, modalState.qty);
      closeProduct();
      openOverlay("cart");
      $("#toast").hidden = true;
      return;
    } else return;
    drawProduct();
  });

  function closeProduct() {
    closeOverlay("product");
    if (location.hash.startsWith("#/producto/")) {
      history.replaceState(null, "", backHash);
    }
  }

  // ---------- Carrito ----------
  function pruneCart() {
    cart = cart.filter((l) => { const p = findProduct(l.id); return p && p.status === "active"; });
    save(CART_KEY, cart);
  }

  function addToCart(p, opt, qty) {
    const ex = cart.find((l) => l.id === p.id && l.opt === opt);
    const max = maxOf(p, opt);
    if (ex) ex.qty = Math.min(max, ex.qty + qty);
    else cart.push({ id: p.id, opt, qty });
    save(CART_KEY, cart);
    updateCartCount();
    toast("Agregado al carrito");
  }

  function updateCartCount() {
    $("#cart-count").textContent = cart.reduce((n, l) => n + l.qty, 0);
  }

  // Formas de entrega (si no hay, se usa un costo de envío único)
  const SHIP_KEY = NS + "ship";
  function shipOptions() {
    const o = (DATA.store.shippingOptions || []).filter((x) => x.name);
    return o.length ? o : [{ name: "Envío", price: Number(DATA.store.shippingCost) || 0, address: true }];
  }
  function currentShip() {
    const o = shipOptions();
    let i = Number(load(SHIP_KEY));
    if (!(i >= 0 && i < o.length)) i = 0;
    return { ...o[i], index: i };
  }

  // Promoción (ej. 20% en la primera compra en línea). "Primera compra" se
  // reconoce por dispositivo: después de agendar un pedido ya no se aplica.
  const ORDERED_KEY = NS + "ordered";
  function promo() {
    const p = DATA.store.promo || {};
    if (!p.enabled || !(Number(p.percent) > 0)) return null;
    if (p.firstOrderOnly !== false && load(ORDERED_KEY)) return null;
    return { percent: Number(p.percent), label: p.label || "Descuento" };
  }

  function totals() {
    const s = DATA.store;
    const sub = cart.reduce((n, l) => { const p = findProduct(l.id); return n + (p ? priceOf(p, l.opt) : 0) * l.qty; }, 0);
    const opt = currentShip();
    const free = Number(opt.price) === 0 || (Number(s.freeShippingOver) > 0 && sub >= Number(s.freeShippingOver));
    const ship = cart.length && !free ? Number(opt.price) || 0 : 0;
    const pr = promo();
    // El descuento no aplica a productos por encargo.
    const subDisc = cart.reduce((n, l) => { const p = findProduct(l.id); return n + (p && !p.preorder ? priceOf(p, l.opt) * l.qty : 0); }, 0);
    const disc = pr ? Math.round(subDisc * pr.percent) / 100 : 0;
    return { sub, ship, disc, promo: pr, total: sub - disc + ship, free, opt };
  }

  // Formas de pago según la entrega elegida (campo "ships": nombres de entregas; vacío = todas)
  const hasPreorder = () => cart.some((l) => findProduct(l.id)?.preorder);
  const orderHasPreorder = (o) => (o.it || []).some(([id]) => findProduct(id)?.preorder);
  const preorderText = () => DATA.store.preorderNote || "Tu pedido incluye productos por encargo: tardan de 20 a 25 días en llegar y se encargan depositando la mitad del precio.";
  const preorderNotice = () => (hasPreorder() ? `<div class="preorder-box">📦 ${esc(preorderText())}</div>` : "");
  const payOptions = () => {
    const ship = currentShip().name, all = (DATA.store.paymentOptions || []).filter((x) => x.name);
    // Con productos por encargo solo se ofrecen las formas de pago marcadas para eso (depósito o transferencia).
    if (hasPreorder()) { const ok = all.filter((x) => x.preorderOk); if (ok.length) return ok; }
    return all.filter((x) => !(x.ships || []).length || x.ships.includes(ship));
  };
  function payPicker() {
    const o = payOptions();
    if (!o.length) return "";
    const only = o.length === 1;
    return `<fieldset class="ship pay"><legend>${only ? "Forma de pago" : "¿Cómo quieres pagar?"}</legend>${o.map((x, i) => `
      <label class="${only ? "active" : ""}"><input type="radio" name="pay" value="${i}" required ${only ? "checked" : ""}>
        <span><b>${esc(x.name)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ""}</span><em></em></label>`).join("")}</fieldset>`;
  }

  function shipPicker() {
    const o = shipOptions();
    if (o.length < 2) return "";
    const cur = currentShip().index;
    return `<fieldset class="ship"><legend>Entrega</legend>${o.map((x, i) => `
      <label class="${i === cur ? "active" : ""}"><input type="radio" name="ship" value="${i}" ${i === cur ? "checked" : ""}>
        <span><b>${esc(x.name)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ""}</span>
        <em>${Number(x.price) ? money(x.price) : "Gratis"}</em></label>`).join("")}</fieldset>`;
  }

  let checkoutStep = false;

  function drawCart() {
    const body = $("#cart-body"), foot = $("#cart-foot");
    if (!cart.length) {
      checkoutStep = false;
      body.innerHTML = `<p class="empty">Tu carrito está vacío.</p>`;
      foot.innerHTML = `<button class="btn block" data-close="cart">Seguir comprando</button>`;
      return;
    }
    const s = DATA.store;
    const t = totals();
    const missing = Number(s.freeShippingOver) - t.sub;

    if (checkoutStep) {
      body.innerHTML = `
        <form class="checkout-form" id="checkout-form">
          <label>Nombre<input name="name" required autocomplete="name"></label>
          <label>Teléfono<input name="phone" type="tel" required autocomplete="tel"></label>
          ${t.opt.address === false ? "" : `<label>Dirección de envío<textarea name="address" rows="3" required autocomplete="street-address"></textarea></label>`}
          ${preorderNotice()}
          ${payPicker()}
          <label>Notas (opcional)<textarea name="notes" rows="2"></textarea></label>
          <input type="checkbox" name="botcheck" tabindex="-1" autocomplete="off" style="display:none">
          ${s.checkoutNote ? `<p class="hint">${esc(s.checkoutNote)}</p>` : ""}
        </form>`;
      const channels = [];
      if (s.orderKey) channels.push(`<button class="btn block" form="checkout-form" type="submit" data-via="form">${esc(s.orderButton || "Agendar pedido")}</button>`);
      else if (s.whatsapp) channels.push(`<button class="btn block" form="checkout-form" type="submit" data-via="wa">Enviar pedido por WhatsApp</button>`);
      if (s.email && !s.orderKey) channels.push(`<button class="btn ${s.whatsapp ? "ghost" : ""} block" form="checkout-form" type="submit" data-via="mail">Enviar pedido por correo</button>`);
      if (!channels.length) channels.push(`<p class="hint">La tienda aún no tiene configurado un WhatsApp o correo para recibir pedidos.</p>`);
      foot.innerHTML = totalsHtml(t) + channels.join("") + `<button class="link-btn" id="back-cart">← Volver al carrito</button>`;
      return;
    }

    body.innerHTML = preorderNotice() + cart.map((l, i) => {
      const p = findProduct(l.id);
      return `<div class="line">
        <div class="line-img">${(() => { const vi = p.optionImages && p.optionImages[l.opt] ? (p.images || []).indexOf(p.optionImages[l.opt]) : -1; return media(p, vi > 0 ? vi : 0); })()}</div>
        <div>
          <h4>${esc(p.name)}</h4>
          ${l.opt ? `<small>${esc(p.optionName || "Opción")}: ${esc(l.opt)}</small>` : ""}
          <small>${money(priceOf(p, l.opt))}</small>
          <div class="qty" style="margin-top:.3rem"><button data-line="${i}" data-d="-1">−</button><span>${l.qty}</span><button data-line="${i}" data-d="1">+</button></div>
          <button class="remove" data-remove="${i}">Quitar</button>
        </div>
        <strong>${money(priceOf(p, l.opt) * l.qty)}</strong>
      </div>`;
    }).join("");
    foot.innerHTML = shipPicker() + totalsHtml(t) +
      (missing > 0 && Number(s.freeShippingOver) > 0 ? `<p class="hint">Te faltan ${money(missing)} para envío gratis.</p>` : "") +
      `<button class="btn block" id="go-checkout">Finalizar pedido</button>`;
  }

  function totalsHtml(t) {
    return `<div class="totals">
      <div><span>Subtotal</span><span>${money(t.sub)}</span></div>
      ${t.disc ? `<div class="disc"><span>${esc(t.promo.label)} (−${t.promo.percent}%)</span><span>−${money(t.disc)}</span></div>` : ""}
      <div><span>${shipOptions().length > 1 ? esc(t.opt.name) : "Envío"}</span><span>${t.free ? "Gratis" : money(t.ship)}</span></div>
      <div class="grand"><span>Total</span><span>${money(t.total)}</span></div>
    </div>`;
  }

  $("#cart-overlay").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.line) {
      const l = cart[b.dataset.line];
      const p = findProduct(l.id);
      const max = maxOf(p, l.opt);
      l.qty = Math.min(max, l.qty + Number(b.dataset.d));
      if (l.qty <= 0) cart.splice(b.dataset.line, 1);
    } else if (b.dataset.remove) cart.splice(b.dataset.remove, 1);
    else if (b.id === "go-checkout") checkoutStep = true;
    else if (b.id === "back-cart") checkoutStep = false;
    else return;
    save(CART_KEY, cart);
    updateCartCount();
    drawCart();
  });

  $("#cart-overlay").addEventListener("change", (e) => {
    if (e.target.name === "pay") {
      e.target.closest("fieldset").querySelectorAll("label").forEach((l) => l.classList.toggle("active", l.contains(e.target)));
      return;
    }
    if (e.target.name !== "ship") return;
    save(SHIP_KEY, Number(e.target.value));
    drawCart();
  });

  // Número de pedido consecutivo (S&P💗20001, 20002…) con un contador gratuito
  // (abacus.jasoncameron.dev). Si el contador no responde, se usa un código
  // de respaldo para no perder el pedido.
  async function orderNumber() {
    const s = DATA.store;
    const prefix = s.orderPrefix ?? "S&P💗";
    const start = Number(s.orderStart) || 20000;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(`https://abacus.jasoncameron.dev/hit/${encodeURIComponent(s.orderCounter || "sweetieandpsycho-tienda")}/pedidos`, { signal: ctrl.signal, cache: "no-store" });
      clearTimeout(timer);
      const j = await res.json();
      if (res.ok && Number.isFinite(Number(j.value))) return prefix + (start + Number(j.value));
    } catch { /* contador sin respuesta */ }
    return prefix + "W" + Date.now().toString(36).slice(-5).toUpperCase();
  }

  // ---------- Factura del pedido ----------
  // Los datos del pedido viajan en el enlace (después de #), así no se guardan
  // en ningún servidor: solo los ven la clienta y la tienda.
  const encodeOrder = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  function decodeOrder(code) {
    try { return JSON.parse(decodeURIComponent(escape(atob(code.replace(/-/g, "+").replace(/_/g, "/"))))); } catch { return null; }
  }
  const receiptUrl = (o, shop) => location.origin + location.pathname + "#/pedido/" + encodeOrder(o) + (shop ? "/t" : "");
  const waLink = (n) => { const d = onlyDigits(n); return "https://wa.me/" + (d.length === 8 ? "504" + d : d); };

  function receiptHtml(o, compact = false) {
    const items = o.it.map(([id, name, opt, qty, price]) => {
      const p = findProduct(id), img = p && (p.images || [])[0];
      return `<div class="rc-item">
        <div class="rc-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<div class="placeholder">${esc((name || "?")[0])}</div>`}<span class="rc-qty">${qty}</span></div>
        <div class="rc-name">${esc(name)}${opt ? `<small>${esc(opt)}</small>` : ""}</div>
        <div class="rc-price">${money(price * qty)}</div>
      </div>`;
    }).join("");
    return `<div class="receipt ${compact ? "compact" : ""}">
      <div class="rc-items">${items}</div>
      <div class="totals">
        <div><span>Subtotal</span><span>${money(o.sub)}</span></div>
        ${o.disc ? `<div class="disc"><span>${esc(o.dl || "Descuento")}</span><span>−${money(o.disc)}</span></div>` : ""}
        <div><span>${esc(o.s)}</span><span>${o.sp ? money(o.sp) : "Gratis"}</span></div>
        <div class="grand"><span>Total</span><span>${money(o.tot)}</span></div>
      </div>
      <div class="rc-info">
        <h4>Detalles del pedido</h4>
        <dl>
          <dt>Cliente</dt><dd>${esc(o.c)}<br>${esc(o.p)}</dd>
          ${o.a ? `<dt>Dirección de envío</dt><dd>${esc(o.a)}</dd>` : ""}
          <dt>Método de envío</dt><dd>${esc(o.s)}</dd>
          ${o.pay ? `<dt>Método de pago</dt><dd>${esc(o.pay)} · ${money(o.tot)}</dd>` : ""}
          ${o.no ? `<dt>Notas</dt><dd>${esc(o.no)}</dd>` : ""}
        </dl>
      </div>
    </div>`;
  }

  function renderReceiptPage(code, shop) {
    const o = decodeOrder(code);
    $("#app").dataset.rendered = "";
    if (!o || !Array.isArray(o.it)) { $("#app").innerHTML = `<p class="empty">No se pudo abrir este pedido.</p>`; return; }
    const s = DATA.store;
    const date = o.d ? new Date(o.d).toLocaleString(s.locale || "es-HN", { dateStyle: "long", timeStyle: "short" }) : "";
    const msg = `¡Hola ${s.name}! Te escribo por mi pedido ${o.n} (${money(o.tot)}).`;
    $("#app").innerHTML = `<section class="receipt-page">
      <div class="rc-head">
        <div class="rc-check">${shop ? "🛍️" : "💜"}</div>
        <div><small>${shop ? "Pedido recibido" : "Pedido agendado"}</small><h1>${esc(o.n)}</h1>${date ? `<p>${esc(date)}</p>` : ""}</div>
      </div>
      ${shop ? "" : `<p class="rc-thanks">¡Gracias por tu pedido, ${esc(o.c.split(" ")[0])}! Escríbenos por WhatsApp al <b>${esc(prettyPhone(s.whatsapp))}</b> para confirmar disponibilidad y recibir tu link de pago o los datos para pagar.</p>`}
      ${receiptHtml(o)}
      <div class="rc-actions">
        ${shop ? `<a class="btn block wa-btn" href="${esc(waLink(o.p))}?text=${encodeURIComponent(`¡Hola ${o.c.split(" ")[0]}! Te escribimos de ${s.name} por tu pedido ${o.n} 💜`)}" target="_blank" rel="noopener">Escribir a la clienta por WhatsApp</a>`
               : (s.whatsapp ? `<a class="btn block wa-btn" href="${esc(waLink(s.whatsapp))}?text=${encodeURIComponent(waText(msg))}" target="_blank" rel="noopener">Confirmar por WhatsApp</a>` : "")}
        <button class="btn ghost block" onclick="window.print()">Imprimir o guardar PDF</button>
        <a class="btn ghost block" href="#/">Seguir comprando</a>
      </div>
    </section>`;
    window.scrollTo({ top: 0 });
  }

  function prettyPhone(n) {
    const d = onlyDigits(n);
    if (d.length === 11 && d.startsWith("504")) return `+504 ${d.slice(3, 7)}-${d.slice(7)}`;
    return d ? "+" + d : "";
  }

  function doneScreen(num, ok, msg, order) {
    const s = DATA.store;
    if (ok && order) {
      const wa = s.whatsapp ? `${waLink(s.whatsapp)}?text=${encodeURIComponent(waText(msg))}` : "";
      $("#cart-body").innerHTML = `<div class="done rc-done"><div class="done-icon">💜</div><h3>¡Pedido agendado!</h3>
          <p>Tu número de pedido es</p><div class="rc-num">${esc(num)}</div>
          ${wa ? `<p>Escríbenos por WhatsApp al <a href="${esc(wa)}" target="_blank" rel="noopener"><b>${esc(prettyPhone(s.whatsapp))}</b></a> para confirmar y recibir tu link de pago o los datos para pagar.</p>` : ""}
          ${orderHasPreorder(order) ? `<div class="preorder-box">📦 ${esc(preorderText())}</div>` : ""}
        </div>${receiptHtml(order, true)}`;
      $("#cart-foot").innerHTML = (wa ? `<a class="btn block wa-btn" href="${esc(wa)}" target="_blank" rel="noopener">Confirmar por WhatsApp</a>` : "") +
        `<a class="btn ghost block" href="${esc(receiptUrl(order))}" data-close="cart">Ver mi factura</a>
         <button class="btn ghost block" data-close="cart">Seguir comprando</button>`;
      $("#cart-body").scrollTop = 0;
      return;
    }
    const wa = s.whatsapp ? `https://wa.me/${onlyDigits(s.whatsapp)}?text=${encodeURIComponent(waText(msg))}` : "";
    const phone = prettyPhone(s.whatsapp);
    $("#cart-body").innerHTML = ok
      ? `<div class="done"><div class="done-icon">💜</div><h3>¡Pedido agendado!</h3>
           <p>Tu número de pedido es <b>${esc(num)}</b>.</p>
           ${wa ? `<p>Para confirmar tu pedido y recibir el link de pago o los datos para pagar, <b>escríbenos por WhatsApp</b>:</p>
           <a class="wa-number" href="${esc(wa)}" target="_blank" rel="noopener">
             <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.7c-2 0-4-.5-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.7 10.7 0 1 1 16 26.7zm5.9-8c-.3-.2-1.9-1-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.8 8.8 0 0 1-4.4-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.3 1.4 3.5c.2.2 2.4 3.7 5.8 5.2 2.2.9 3 1 4.1.8.7-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5l-.6-.4z"/></svg>
             ${esc(phone)}</a>
           <p class="hint">Al tocar el botón se abre WhatsApp con tu pedido ya escrito, solo dale enviar.</p>` : ""}</div>`
      : `<div class="done"><div class="done-icon">⚠️</div><h3>No pudimos agendar tu pedido</h3>
           <p>Revisa tu conexión e inténtalo otra vez${wa ? `, o envíanos el pedido por WhatsApp al <b>${esc(phone)}</b>` : ""}.</p></div>`;
    $("#cart-foot").innerHTML = ok
      ? (wa ? `<a class="btn block wa-btn" href="${esc(wa)}" target="_blank" rel="noopener">Confirmar por WhatsApp</a>` : "") +
        `<button class="btn ghost block" data-close="cart">Seguir comprando</button>`
      : `<button class="btn block" id="back-cart">Intentar de nuevo</button>` +
        (wa ? `<a class="btn ghost block" href="${esc(wa)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>` : "");
  }

  $("#cart-overlay").addEventListener("submit", async (e) => {
    e.preventDefault();
    const via = e.submitter?.dataset.via || (DATA.store.orderKey ? "form" : DATA.store.whatsapp ? "wa" : "mail");
    const f = Object.fromEntries(new FormData(e.target));
    const s = DATA.store, t = totals();
    const lines = cart.map((l) => {
      const p = findProduct(l.id);
      return `• ${l.qty} × ${p.name}${l.opt ? ` (${p.optionName || "Opción"}: ${l.opt})` : ""} — ${money(priceOf(p, l.opt) * l.qty)}${p.preorder ? " [POR ENCARGO]" : ""}`;
    });
    const msg = [
      `¡Hola ${s.name}! Quiero hacer este pedido:`, "", ...lines, "",
      `Subtotal: ${money(t.sub)}`, ...(t.disc ? [`${t.promo.label} (−${t.promo.percent}%): −${money(t.disc)}`] : []), `Entrega: ${t.opt.name}${t.opt.note ? ` (${t.opt.note})` : ""} — ${t.free ? "Gratis" : money(t.ship)}`, `Total: ${money(t.total)}`, "",
      f.pay != null && payOptions()[f.pay] ? `Pago: ${payOptions()[f.pay].name}` : "",
      hasPreorder() ? "📦 Incluye productos POR ENCARGO: pedir el depósito del 50%." : "",
      `Nombre: ${f.name}`, `Teléfono: ${f.phone}`, f.address ? `Dirección: ${f.address}` : "",
      f.notes ? `Notas: ${f.notes}` : "",
    ].filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
    if (via === "form") {
      if (f.botcheck) return;
      const btn = e.submitter; if (btn) { btn.disabled = true; btn.textContent = "Agendando…"; }
      const num = await orderNumber();
      const order = msg.replace(/^¡Hola[^\n]*\n/, `Pedido ${num}\n`);
      const o = { n: num, d: new Date().toISOString(), c: f.name.trim(), p: f.phone.trim(), a: (f.address || "").trim(), no: (f.notes || "").trim(),
        s: t.opt.name + (t.opt.note ? ` (${t.opt.note})` : ""), sp: t.free ? 0 : t.ship, pay: f.pay != null && payOptions()[f.pay] ? payOptions()[f.pay].name : "",
        it: cart.map((l) => { const p = findProduct(l.id); return [p.id, p.name, l.opt ? `${p.optionName || "Opción"}: ${l.opt}` : "", l.qty, priceOf(p, l.opt)]; }),
        sub: t.sub, disc: t.disc, dl: t.disc ? `${t.promo.label} (−${t.promo.percent}%)` : "", tot: t.total };
      let ok = false;
      try {
        const res = await fetch("https://api.web3forms.com/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            access_key: s.orderKey,
            subject: `🛍️ Nuevo pedido ${num} — ${f.name} — ${money(t.total)}`,
            from_name: s.name,
            "Número de pedido": `💜 ${num}`,
            "Ver pedido con fotos": receiptUrl(o, true),
            Total: money(t.total),
            Cliente: f.name, Teléfono: f.phone,
            "WhatsApp del cliente": waLink(f.phone),
            Entrega: o.s, Pago: o.pay || "—",
            message: order,
          }),
        });
        ok = res.ok && (await res.json().catch(() => ({}))).success !== false;
      } catch { ok = false; }
      if (ok) { cart = []; save(CART_KEY, cart); save(ORDERED_KEY, true); updateCartCount(); checkoutStep = false; }
      doneScreen(num, ok, `¡Hola ${s.name}! ${ok ? `Acabo de agendar el pedido ${num}.` : "Quiero hacer este pedido:"}\n\n${order}`, ok ? o : null);
      return;
    }
    const url = via === "wa"
      ? `https://wa.me/${onlyDigits(s.whatsapp)}?text=${encodeURIComponent(waText(msg))}`
      : `mailto:${s.email}?subject=${encodeURIComponent("Pedido — " + f.name)}&body=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    cart = []; save(CART_KEY, cart); save(ORDERED_KEY, true); updateCartCount();
    checkoutStep = false;
    closeOverlay("cart");
    toast("¡Gracias! Tu pedido se abrió para enviarlo.");
  });

  // ---------- Overlays ----------
  function openOverlay(name) {
    if (name === "cart") drawCart();
    $(`#${name}-overlay`).hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeOverlay(name) {
    $(`#${name}-overlay`).hidden = true;
    if ($("#product-overlay").hidden && $("#cart-overlay").hidden && $("#menu-overlay").hidden && $("#review-overlay").hidden) document.body.style.overflow = "";
  }
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-close]");
    if (c) { c.dataset.close === "product" ? closeProduct() : closeOverlay(c.dataset.close); return; }
    if (e.target.id === "product-overlay") closeProduct();
    if (e.target.id === "cart-overlay") closeOverlay("cart");
    if (e.target.id === "menu-overlay") closeOverlay("menu");
    if (e.target.id === "review-overlay") closeOverlay("review");
    if (e.target.closest("#side-nav a")) closeOverlay("menu");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#review-overlay").hidden) closeOverlay("review");
    else if (!$("#menu-overlay").hidden) closeOverlay("menu");
    else if (!$("#cart-overlay").hidden) closeOverlay("cart");
    else if (!$("#product-overlay").hidden) closeProduct();
  });
  $("#cart-open").onclick = () => openOverlay("cart");
  $("#menu-open").onclick = () => { drawMenu(); openOverlay("menu"); };
  $("#brand").onclick = (e) => {
    e.preventDefault();
    query = ""; $("#search").value = ""; $("#search-bar").hidden = true;
    closeOverlay("menu");
    if (location.hash && location.hash !== "#/") location.hash = "#/";
    else renderHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  $("#search-toggle").onclick = () => {
    const bar = $("#search-bar");
    bar.hidden = !bar.hidden;
    if (!bar.hidden) $("#search").focus();
  };
  $("#search").addEventListener("input", (e) => {
    query = e.target.value.trim();
    shown = PAGE;
    if (!$("#grid")) location.hash = "#/todo";
    renderGrid();
  });

  let toastTimer;
  // Compartir un producto o una colección (sirve también en la app instalada, donde no hay barra de direcciones).
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-share]"); if (!b) return;
    const base = String(DATA.store.siteUrl || (location.origin + "/")).replace(/\/?$/, "/");
    const url = base + b.dataset.share + "/", title = b.dataset.title + " · " + DATA.store.name;
    try {
      if (navigator.share) { await navigator.share({ title, text: title, url }); return; }
    } catch (err) { if (err && err.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); toast("Enlace copiado"); }
    catch { const x = document.createElement("textarea"); x.value = url; document.body.appendChild(x); x.select(); document.execCommand("copy"); x.remove(); toast("Enlace copiado"); }
  });

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2200);
  }

  init().catch((err) => {
    console.error(err);
    $("#app").innerHTML = `<p class="empty">No se pudo cargar la tienda.</p>`;
  });
})();
