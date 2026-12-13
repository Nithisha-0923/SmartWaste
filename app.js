"use strict";
/* SmartWaste front-end: a small hash-routed single-page app. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const view = $("#view");
const STATUS_LABEL = { submitted: "Submitted", approved: "Verified", in_progress: "In progress", resolved: "Resolved",
  rejected: "Rejected", duplicate: "Duplicate", invalid: "Invalid", pending: "Awaiting payment", paid: "Paid",
  completed: "Picked up", failed: "Failed", expired: "Expired", cancelled: "Cancelled", available: "Available", held: "On hold", used: "Used" };
const pill = (s) => `<span class="pill ${esc(s)}">${esc(STATUS_LABEL[s] || s)}</span>`;

function timeAgo(iso) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24); if (d < 30) return `${d} day${d > 1 ? "s" : ""} ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
const fmtDate = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function api(url, opts = {}) {
  const init = { credentials: "same-origin", method: opts.method || "GET", headers: {} };
  if (opts.json !== undefined) { init.method = opts.method || "POST"; init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.json); }
  if (opts.form) { init.method = "POST"; init.body = opts.form; }
  let res;
  try { res = await fetch(url, init); } catch (e) { throw new Error("Can't reach the server. Is it running?"); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (res.status === 401 && ME && !url.includes("/login")) { ME = null; showAuth(); }
  if (!res.ok) { const err = new Error(data.error || "Something went wrong."); err.status = res.status; throw err; }
  return data;
}

let toastTimer;
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3800);
}
const fail = (e) => toast(e.message || String(e), true);

/* ------------------------------------------------------------------ state */
let ME = null, DASH = null, TOKEN = 0, PRODUCTS = {};
const CART_KEY = "sw_cart_v1";
let cart = loadCart();
function loadCart() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || { store_id: null, items: {} }; } catch (e) { return { store_id: null, items: {} }; } }
function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* private mode */ } updateCartBadge(); }
const cartCount = () => Object.values(cart.items).reduce((n, i) => n + i.qty, 0);
function updateCartBadge() { const b = $("#cart-count"); const n = cartCount(); b.textContent = n; b.hidden = !n; }

/* ------------------------------------------------------------- auth + boot */
function setIcons() {
  $("#auth-brand").innerHTML = brandHtml(); $("#side-brand").innerHTML = brandHtml();
  $("#side-art").innerHTML = PROMO_SIDE.replace('class="side-art"', 'class="side-art" style="width:130px"');
  $("#ic-arrow-side").innerHTML = icon("arrow", 16);
  $("#ic-search").innerHTML = icon("search", 20); $("#ic-cart").innerHTML = icon("cart", 22);
  $("#ic-bell").innerHTML = icon("bell", 22); $("#ic-down").innerHTML = icon("down", 16);
  $("#menu-btn").innerHTML = icon("menu", 22);
}
const brandHtml = () => `${LOGO}<span class="name">SmartWaste</span><small>Clean City. Green Tomorrow</small>`;

function showAuth() { $("#auth").hidden = false; $("#app").hidden = true; closeAll(); }
function showApp() {
  $("#auth").hidden = true; $("#app").hidden = false;
  $("#user-name").textContent = ME.name.split(" ")[0];
  $("#avatar").textContent = ME.name.trim()[0].toUpperCase();
  buildNav(); updateCartBadge();
  if (!location.hash || location.hash === "#/") location.hash = "#/home";
  route();
}
const NAV = {
  home: ["home", "Home"], report: ["recycle", "Report Waste"], complaints: ["clipboard", "My Complaints"],
  rewards: ["gift", "Green Rewards"], shop: ["cart", "Shop & Redeem"], stores: ["store", "Partner Stores"],
  analytics: ["chart", "Analytics"], profile: ["user", "My Profile"], admin: ["shield", "Admin Review"], partner: ["store", "Partner Panel"],
};
function buildNav() {
  const by = {
    citizen: ["home", "report", "complaints", "rewards", "shop", "stores", "analytics", "profile"],
    partner: ["home", "partner", "shop", "stores", "analytics", "profile"],
    admin: ["home", "admin", "report", "analytics", "stores", "profile"],
  };
  $("#nav").innerHTML = by[ME.role].map((k) => `<a href="#/${k}" data-r="${k}">${icon(NAV[k][0], 22)}<span>${NAV[k][1]}</span></a>`).join("");
}
async function boot() {
  setIcons();
  try { const r = await api("/api/me"); ME = r.user; } catch (e) { ME = null; }
  ME ? showApp() : showAuth();
}

$$(".tab").forEach((t) => t.addEventListener("click", () => {
  $$(".tab").forEach((x) => x.classList.toggle("on", x === t));
  $("#login-form").hidden = t.dataset.tab !== "login"; $("#register-form").hidden = t.dataset.tab !== "register";
}));
async function doAuth(form, url) {
  const err = $(".form-error", form); err.textContent = "";
  const btn = $("button[type=submit]", form); btn.disabled = true;
  try {
    const body = Object.fromEntries(new FormData(form));
    const r = await api(url, { json: body });
    ME = r.user; DASH = null; location.hash = "#/home"; showApp();
  } catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
}
$("#login-form").addEventListener("submit", (e) => { e.preventDefault(); doAuth(e.target, "/api/login"); });
$("#register-form").addEventListener("submit", (e) => { e.preventDefault(); doAuth(e.target, "/api/register"); });
const DEMO = { citizen: ["citizen@smartwaste.local", "citizen123"], partner: ["partner@smartwaste.local", "partner123"], admin: ["admin@smartwaste.local", "admin123"] };
$$("[data-demo]").forEach((b) => b.addEventListener("click", () => {
  const f = $("#login-form"); [f.email.value, f.password.value] = DEMO[b.dataset.demo]; doAuth(f, "/api/login");
}));
$("#logout-btn").addEventListener("click", async () => {
  try { await api("/api/logout", { method: "POST" }); } catch (e) { /* ignore */ }
  ME = null; DASH = null; cart = { store_id: null, items: {} }; saveCart(); location.hash = ""; showAuth();
});

/* ------------------------------------------------------------ chrome events */
const closeAll = () => { $("#bell-pop").hidden = true; $("#user-pop").hidden = true; $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show"); };
$("#menu-btn").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#scrim").classList.add("show"); });
$("#scrim").addEventListener("click", closeAll);
$("#user-btn").addEventListener("click", (e) => { e.stopPropagation(); const p = $("#user-pop"); const o = p.hidden; closeAll(); p.hidden = !o; });
$("#bell-btn").addEventListener("click", async (e) => {
  e.stopPropagation(); const p = $("#bell-pop"); const o = p.hidden; closeAll(); if (!o) return;
  p.hidden = false; p.innerHTML = '<div class="skeleton" style="min-height:90px"></div>';
  try { if (!DASH) DASH = await api("/api/dashboard"); p.innerHTML = `<h4>Notifications</h4>${activityList(DASH.activity.slice(0, 6))}`; } catch (err) { p.innerHTML = `<p class="empty">${esc(err.message)}</p>`; }
});
document.addEventListener("click", (e) => { if (!e.target.closest(".pop-wrap")) { $("#bell-pop").hidden = true; $("#user-pop").hidden = true; } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeCart(); closeAll(); } });
$("#user-pop").addEventListener("click", (e) => { if (e.target.closest("a")) closeAll(); });
$("#nav").addEventListener("click", closeAll);
$("#search-form").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#search-input").value.trim(); location.hash = q ? `#/shop?q=${encodeURIComponent(q)}` : "#/shop"; });
$("#cart-btn").addEventListener("click", openCart);

function setBell(n) { const b = $("#bell-count"); b.textContent = n; b.hidden = !n; }

/* ------------------------------------------------------------------ router */
const PAGES = { home: pageHome, report: pageReport, complaints: pageComplaints, rewards: pageRewards, shop: pageShop, stores: pageStores, analytics: pageAnalytics, profile: pageProfile, admin: pageAdmin, partner: pagePartner };
let reportMap = null, analyticsMap = null;
function route() {
  if (!ME) return;
  const [path, qs] = location.hash.replace(/^#\//, "").split("?");
  const name = PAGES[path] ? path : "home";
  const tok = ++TOKEN;
  $$("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.r === name));
  if (reportMap) { reportMap.remove(); reportMap = null; } if (analyticsMap) { analyticsMap.remove(); analyticsMap = null; }
  view.innerHTML = '<div class="skeleton" style="min-height:300px"></div>';
  window.scrollTo(0, 0);
  Promise.resolve(PAGES[name](tok, new URLSearchParams(qs || ""))).catch((e) => { if (tok === TOKEN) view.innerHTML = `<div class="card empty"><span class="big">⚠️</span>${esc(e.message)}</div>`; });
}
window.addEventListener("hashchange", route);

/* ------------------------------------------------------------------ charts */
let chartSeq = 0;
function lineChart(el, data, onPick) {
  const id = ++chartSeq, W = 560, H = 250, pl = 42, pr = 18, pt = 20, pb = 34;
  const vals = data.map((d) => d.count), max0 = Math.max(...vals, 1);
  const raw = max0 / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) || 10) * mag, top = step * 4;
  const X = (i) => pl + (data.length === 1 ? 0.5 : i / (data.length - 1)) * (W - pl - pr);
  const Y = (v) => pt + (1 - v / top) * (H - pt - pb);
  const pts = data.map((d, i) => [X(i), Y(d.count)]);
  let line = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, t = 0.18;
    const y1 = Math.min(Math.max(p1[1] + (p2[1] - p0[1]) * t, pt), H - pb), y2 = Math.min(Math.max(p2[1] - (p3[1] - p1[1]) * t, pt), H - pb);
    line += ` C${p1[0] + (p2[0] - p0[0]) * t},${y1} ${p2[0] - (p3[0] - p1[0]) * t},${y2} ${p2[0]},${p2[1]}`;
  }
  const area = `${line} L${pts[pts.length - 1][0]},${H - pb} L${pts[0][0]},${H - pb}Z`;
  const grid = [0, 1, 2, 3, 4].map((k) => { const v = step * k, y = Y(v); return `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="#e6eee8"/><text x="${pl - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#7a8c80">${v}</text>`; }).join("");
  const xl = data.map((d, i) => `<text x="${X(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#5c6f63">${esc(d.label)}</text>`).join("");
  const hit = data.map((d, i) => `<rect class="hit" data-i="${i}" x="${X(i) - (W - pl - pr) / data.length / 2}" y="0" width="${(W - pl - pr) / data.length}" height="${H}" fill="transparent" tabindex="0" role="img" aria-label="${esc(d.label)}: ${d.count} reports"/>`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><defs><linearGradient id="ar${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2fae52" stop-opacity=".28"/><stop offset="1" stop-color="#2fae52" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#ar${id})"/><path d="${line}" fill="none" stroke="#1d9547" stroke-width="3" stroke-linecap="round"/>
    <line class="cur" y1="${pt}" y2="${H - pb}" stroke="#9fc9a9" stroke-dasharray="3 4" opacity="0"/>
    ${pts.map((p, i) => `<circle class="pt" data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="5" fill="#fff" stroke="#1d9547" stroke-width="3"/>`).join("")}
    ${xl}${hit}</svg><div class="tip" hidden></div>`;
  const tip = $(".tip", el), svg = $("svg", el), cur = $(".cur", el);
  const pick = (i) => {
    const r = svg.getBoundingClientRect(), sc = r.width / W;
    tip.hidden = false; tip.textContent = `${data[i].count} Reports`;
    tip.style.left = pts[i][0] * sc + "px"; tip.style.top = pts[i][1] * sc + "px";
    cur.setAttribute("x1", pts[i][0]); cur.setAttribute("x2", pts[i][0]); cur.setAttribute("opacity", 1);
    $$(".pt", el).forEach((c, k) => c.setAttribute("r", k === i ? 7 : 5));
    if (onPick) onPick(i);
  };
  $$(".hit", el).forEach((h) => { const i = +h.dataset.i; h.addEventListener("mouseenter", () => pick(i)); h.addEventListener("focus", () => pick(i)); h.addEventListener("click", () => pick(i)); });
  requestAnimationFrame(() => pick(data.length - 1));
}

/* ------------------------------------------------------------- shared bits */
const activityIcon = { report: "clipboard", coupon: "ticket", resolved: "check", order: "cart", rejected: "x" };
function activityList(items) {
  if (!items.length) return '<p class="empty">No activity yet. Report your first complaint!</p>';
  return `<ul class="tl">${items.map((a) => `<li><span class="dot k-${a.kind}">${icon(activityIcon[a.kind] || "check", 16)}</span><span class="txt">${esc(a.text)}</span><time>${timeAgo(a.at)}</time></li>`).join("")}</ul>`;
}
function productCard(p) {
  PRODUCTS[p.id] = p;
  return `<article class="prod"><div class="pic" aria-hidden="true">${esc(p.emoji)}</div><div class="nm">${esc(p.name)}</div>
    <div class="muted" style="font-size:11.5px">${esc(p.store_name)}</div>
    <div class="row"><span class="price">${rupee(p.price)}</span><button class="add" data-add="${p.id}" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Sold out" : `Add ${icon("plus", 14)}`}</button></div></article>`;
}
function bindAdd(root) { $$("[data-add]", root).forEach((b) => b.addEventListener("click", () => addToCart(PRODUCTS[b.dataset.add]))); }
const tint = (c) => `background:${c}22;color:${c}`;
function pageHead(title, sub, right = "") { return `<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div>${right}</div>`; }

/* -------------------------------------------------------------------- HOME */
async function pageHome(tok) {
  const d = await api("/api/dashboard"); if (tok !== TOKEN) return;
  DASH = d; setBell(d.unread);
  const s = d.stats, p = d.points;
  const up = (v, u = "") => (v > 0 ? `<span class="delta">↑ +${v}${u}</span>` : "");
  view.innerHTML = `<div class="home">
    <section class="hero">${HERO_ART}<h1>A Cleaner City Starts With You!</h1><p>Report. Reduce. Reward.</p>
      <a class="btn" href="#/report">Report Waste ${icon("arrow", 18)}</a></section>
    <section class="points-card">${ORB_ART}
      <div class="lbl"><i>${icon("leaf", 20)}</i> Your Green Points</div>
      <div class="big">${p.value} <small>pts</small></div>
      <a class="link" href="#/rewards">View Details ${icon("arrow", 14)}</a>
      <div class="bar" role="progressbar" aria-valuenow="${p.progress}" aria-valuemin="0" aria-valuemax="100"><i style="width:0" data-w="${p.progress}"></i></div>
      <div class="hint">${p.value >= p.next ? "You're an Eco Champion! 🎉" : `Reach ${p.next} pts to become an Eco Champion!`}</div></section>
    <a class="card stat click" href="#/complaints"><span class="ico" style="background:#e3f4dd;color:#1d9547">${icon("recycle", 30)}</span><div><div class="num">${s.complaints}</div><div class="lab">Complaints Filed</div></div>${up(s.complaints_delta)}</a>
    <a class="card stat click" href="#/rewards"><span class="ico" style="background:#e3f4dd;color:#1d9547">${icon("leaf", 30)}</span><div><div class="num">${s.kg} kg</div><div class="lab">Waste Reduced <span title="Estimated from verified complaints">ⓘ</span></div></div>${up(s.kg_delta, "kg")}</a>
    <a class="card stat click" href="#/rewards"><span class="ico" style="background:#fff1c9;color:#c58a00">${icon("ticket", 30)}</span><div><div class="num">${s.coupons}</div><div class="lab">Available Coupons</div></div><span class="delta">${icon("arrow", 16)}</span></a>
    <a class="card stat click" href="#/stores"><span class="ico" style="background:#e3f4dd;color:#1d9547">${icon("store", 30)}</span><div><div class="num">${s.stores}</div><div class="lab">Partner Stores</div></div><span class="delta">${icon("arrow", 16)}</span></a>
    <section class="card chart-card"><div class="card-head"><h3>Waste Management Overview</h3>
      <select class="sel" id="wk" aria-label="Range"><option value="4">This Month</option><option value="8">Last 8 weeks</option></select></div><div class="chart" id="chart"></div></section>
    <section class="card promo">${GIFT_ART}<div class="promo-top">${GIFT_BOX}<div><h3>1 Complaint = 1 Coupon</h3><div class="rupee">₹${d.coupon_value}</div></div></div>
      <p>Get ₹${d.coupon_value} discount for every verified complaint!</p><a class="btn dark" href="#/rewards">Learn More ${icon("arrow", 16)}</a></section>
    <section class="card stores-card"><div class="card-head"><h3>Top Partner Stores</h3><a class="link" href="#/stores">View All ${icon("arrow", 14)}</a></div>
      <div class="logos">${d.top_stores.map((t) => `<a class="logo" href="#/shop?store=${t.id}"><span class="mark" style="${tint(t.color)}">${esc(t.emoji)}</span><span class="nm">${esc(t.name)}</span><small class="muted">${t.n} order${t.n === 1 ? "" : "s"}</small></a>`).join("")}</div>
      <div class="strip">${icon("cart", 24)} Use your coupons for discounts on groceries &amp; more!</div></section>
    <section class="card shop-card"><div class="card-head"><h3>Shop &amp; Redeem</h3><a class="link" href="#/shop">View All ${icon("arrow", 14)}</a></div>
      <div class="rail">${d.featured.map(productCard).join("")}</div></section>
    <section class="card activity-card"><div class="card-head"><h3>Your Recent Activity</h3><a class="link" href="#/complaints">View All ${icon("arrow", 14)}</a></div>${activityList(d.activity.slice(0, 4))}</section>
    <section class="card impact"><h3>Your Impact</h3><div class="big">${s.kg} kg</div><div class="sub">Waste Diverted</div><p>Every verified report keeps your city cleaner.</p>${GLOBE_ART}<a class="btn small" href="#/report">Keep Going 🌱</a></section>
  </div>`;
  requestAnimationFrame(() => $$("[data-w]").forEach((b) => (b.style.width = b.dataset.w + "%")));
  const chart = $("#chart"); lineChart(chart, d.weekly);
  $("#wk").addEventListener("change", async (e) => {
    try { const r = await api(`/api/weekly?weeks=${e.target.value}`); lineChart(chart, r.weekly); } catch (err) { fail(err); }
  });
  bindAdd(view);
}

/* ------------------------------------------------------------ REPORT PAGE */
function loadScript(src) {
  return new Promise((res, rej) => { if ($(`script[src="${src}"]`)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Couldn't load the AI model. Check your internet.")); document.head.appendChild(s); });
}
let netPromise = null;
function loadNet() {
  if (!netPromise) netPromise = loadScript("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js")
    .then(() => loadScript("https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js"))
    .then(() => mobilenet.load({ version: 2, alpha: 1.0 })).catch((e) => { netPromise = null; throw e; });
  return netPromise;
}
function binResult(key, extra = "") {
  const b = BINS[key]; if (!b) return "";
  return `<div class="bin-result" style="background:linear-gradient(135deg,${b.color},${b.color}cc)"><div style="font-size:13px;opacity:.9">${extra}</div>
    <h4>${b.emoji} ${esc(b.name)} → ${esc(b.bin)}</h4><ul>${b.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`;
}

async function pageReport(tok) {
  const types = SW.types;
  view.innerHTML = pageHead("Report Waste", "Identify what you're holding, or report a garbage problem with a photo and location.") + `
  <div class="grid2">
    <div class="stack">
      <section class="card"><div class="card-head"><h3>🧠 Identify Waste</h3></div>
        <label class="drop" id="drop" for="id-file"><span>${icon("camera", 30)}</span><strong>Take or upload a photo</strong><span class="muted">AI tells you which bin it belongs in</span>
          <img id="id-img" alt="" hidden></label>
        <input id="id-file" type="file" accept="image/*" capture="environment" hidden>
        <div id="id-out" style="margin-top:12px"></div>
        <form id="kw-form" class="track-box" style="margin-top:14px"><input id="kw" placeholder="Or type an item, e.g. banana peel, battery" aria-label="Item name"><button class="btn" type="submit">Check</button></form>
        <div id="kw-out" style="margin-top:12px"></div></section>
      <section class="card"><div class="card-head"><h3>Which bin?</h3></div><div class="guide">${Object.values(BINS).map((b) => `<div class="g" style="border-left-color:${b.color}"><b>${b.emoji} ${esc(b.name)}</b>${esc(b.bin)}</div>`).join("")}</div></section>
    </div>
    <section class="card"><div class="card-head"><h3>📍 Report a Problem</h3><span class="pill">+10 pts</span></div>
      <form id="rep-form" class="form" novalidate>
        <label>Issue type<select name="type" required>${types.map((t) => `<option>${esc(t)}</option>`).join("")}</select></label>
        <label>Description<textarea name="description" maxlength="500" placeholder="What's happening? How long has it been like this?"></textarea></label>
        <label>Photo<input name="photo" id="rep-photo" type="file" accept="image/*"></label>
        <div><div style="font-weight:500;font-size:13px;margin-bottom:6px">Location <span class="muted">(tap the map to drop a pin)</span></div>
          <div id="pick-map"></div>
          <div class="row2" style="margin-top:10px"><button type="button" class="btn small" id="gps">${icon("gps", 16)} Use my location</button><span class="muted" id="pin-info" style="align-self:center;font-size:12.5px">No pin yet</span></div></div>
        <label>Address / landmark<input name="address" id="address" maxlength="200" placeholder="Filled from the pin; you can edit it"></label>
        <p class="form-error" role="alert"></p>
        <button class="btn primary block" type="submit">Submit complaint</button>
      </form></section>
  </div>`;
  initReportMap(); bindIdentify();
  $("#rep-form").addEventListener("submit", submitReport);
}

function initReportMap() {
  const c = SW.center; let marker = null;
  reportMap = L.map("pick-map").setView(c, 12);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(reportMap);
  const set = (lat, lng, pan) => {
    window.__pin = { lat, lng };
    if (marker) marker.setLatLng([lat, lng]); else marker = L.marker([lat, lng]).addTo(reportMap);
    $("#pin-info").textContent = `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    if (pan) reportMap.setView([lat, lng], 16);
    fillAddress(lat, lng);
  };
  window.__pin = null;
  reportMap.on("click", (e) => set(e.latlng.lat, e.latlng.lng));
  $("#address").addEventListener("input", (e) => (e.target.dataset.edited = "1"));
  $("#gps").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location isn't available on this device.", true);
    navigator.geolocation.getCurrentPosition((p) => set(p.coords.latitude, p.coords.longitude, true), () => toast("Couldn't get your location. Tap the map instead.", true), { enableHighAccuracy: true, timeout: 10000 });
  });
  setTimeout(() => reportMap && reportMap.invalidateSize(), 150);
}
async function fillAddress(lat, lng) {
  const box = $("#address"); if (!box || box.dataset.edited) return;
  try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`); const d = await r.json(); if (d.display_name && !box.dataset.edited) box.value = d.display_name.slice(0, 200); } catch (e) { /* offline is fine */ }
}
function bindIdentify() {
  const file = $("#id-file"), out = $("#id-out"), img = $("#id-img");
  const run = async (f) => {
    if (!f) return;
    img.src = URL.createObjectURL(f); img.hidden = false;
    out.innerHTML = '<p class="muted">🧠 Loading AI model and analysing… (first time takes a few seconds)</p>';
    try {
      const net = await loadNet(); await img.decode().catch(() => {});
      const preds = await net.classify(img, 5);
      const m = classifyLabels(preds);
      out.innerHTML = m ? binResult(m.bin, `Looks like <b>${esc(m.label)}</b> (${Math.round(m.confidence * 100)}% sure)`) +
        `<p class="muted" style="font-size:12px;margin-top:8px">The AI can be wrong on unusual items. If unsure, use the item search below.</p>`
        : `<p class="muted">I saw “${esc(preds[0].className.split(",")[0])}” but can't match it to a bin. Try typing the item name below.</p>`;
      out.insertAdjacentHTML("beforeend", `<button class="btn small" id="use-photo" style="margin-top:10px">Use this photo in my report</button>`);
      $("#use-photo").addEventListener("click", () => { const dt = new DataTransfer(); dt.items.add(f); $("#rep-photo").files = dt.files; toast("Photo attached to the report form."); });
    } catch (e) { out.innerHTML = `<p class="form-error">${esc(e.message)} You can still search by name below.</p>`; }
  };
  file.addEventListener("change", () => run(file.files[0]));
  const drop = $("#drop");
  ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => run(e.dataTransfer.files[0]));
  $("#kw-form").addEventListener("submit", (e) => {
    e.preventDefault(); const q = $("#kw").value.trim(); if (!q) return;
    const m = matchBin(q);
    $("#kw-out").innerHTML = m ? binResult(m.bin, `Matched “${esc(m.word)}”`) : `<p class="muted">No match for “${esc(q)}”. When unsure, treat it as <b>dry waste</b> if clean and <b>other</b> if soiled.</p>`;
  });
}
async function submitReport(e) {
  e.preventDefault(); const form = e.target, err = $(".form-error", form); err.textContent = "";
  if (!window.__pin) { err.textContent = "Please drop a pin on the map or use your location."; return; }
  const fd = new FormData(form); fd.set("lat", window.__pin.lat); fd.set("lng", window.__pin.lng);
  if (!fd.get("photo") || !fd.get("photo").size) fd.delete("photo");
  const btn = $("button[type=submit]", form); btn.disabled = true; btn.textContent = "Submitting…";
  try {
    const r = await api("/api/reports", { form: fd }); DASH = null;
    showModal(`<h3>✅ Complaint submitted</h3><p>Your complaint ID is</p><div class="code" style="letter-spacing:2px;font-size:28px">${esc(r.id)}</div>
      <p class="muted">You earned <b>+${r.points} Green Points</b>. Once the municipal team verifies it, you'll get a ₹5 coupon.</p>
      <div class="row2"><a class="btn primary" href="#/complaints" data-close>Track it</a><button class="btn" data-close>Report another</button></div>`);
    form.reset(); delete $("#address").dataset.edited; $("#pin-info").textContent = "No pin yet"; window.__pin = null;
    if (reportMap) reportMap.eachLayer((l) => { if (l instanceof L.Marker) reportMap.removeLayer(l); });
  } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; btn.textContent = "Submit complaint"; }
}

/* ------------------------------------------------------------- COMPLAINTS */
function stepsHtml(status) {
  const bad = ["rejected", "duplicate", "invalid"].includes(status);
  if (bad) return `<div class="steps bad" style="grid-template-columns:repeat(2,1fr)"><div class="done">Submitted</div><div class="done">${esc(STATUS_LABEL[status])}</div></div>`;
  const idx = { submitted: 0, approved: 1, in_progress: 2, resolved: 3 }[status] ?? 0;
  return `<div class="steps">${["Submitted", "Verified", "In progress", "Resolved"].map((l, i) => `<div class="${i <= idx ? "done" : ""}">${l}</div>`).join("")}</div>`;
}
function reportCard(r, extra = "") {
  return `<article class="card"><div class="report"><div class="thumb">${r.photo ? `<img src="${esc(r.photo)}" alt="Complaint photo" loading="lazy">` : "🗑️"}</div>
    <div><h4>${esc(r.type)} ${pill(r.status)}</h4>
    <div class="muted" style="font-size:12.5px">${esc(r.id)} · ${fmtDate(r.created_at)}${r.address ? " · " + esc(r.address) : ""}</div>
    ${r.description ? `<p style="margin-top:6px">${esc(r.description)}</p>` : ""}${r.note ? `<p class="muted" style="margin-top:4px">Note: ${esc(r.note)}</p>` : ""}</div></div>${stepsHtml(r.status)}${extra}</article>`;
}
async function pageComplaints(tok) {
  const { reports } = await api("/api/my/reports"); if (tok !== TOKEN) return;
  view.innerHTML = pageHead("My Complaints", "Track every complaint from submission to resolution.", `<a class="btn primary" href="#/report">${icon("plus", 18)} New report</a>`) + `
    <section class="card" style="margin-bottom:18px"><h3 style="margin-bottom:10px">Track by complaint ID</h3>
      <form id="trk" class="track-box"><input id="trk-id" placeholder="e.g. SW-4F2A1C" aria-label="Complaint ID" maxlength="12"><button class="btn primary" type="submit">Track</button></form><div id="trk-out" style="margin-top:14px"></div></section>
    <div class="stack">${reports.length ? reports.map((r) => reportCard(r)).join("") : '<div class="card empty"><span class="big">📭</span>No complaints yet. Your first report earns 10 Green Points.</div>'}</div>`;
  $("#trk").addEventListener("submit", async (e) => {
    e.preventDefault(); const id = $("#trk-id").value.trim(); if (!id) return;
    try { const r = await api(`/api/track/${encodeURIComponent(id)}`); $("#trk-out").innerHTML = reportCard(r.report); } catch (ex) { $("#trk-out").innerHTML = `<p class="form-error">${esc(ex.message)}</p>`; }
  });
}

/* ---------------------------------------------------------------- REWARDS */
async function pageRewards(tok) {
  const [d, c, o] = await Promise.all([api("/api/dashboard"), api("/api/coupons"), api("/api/orders")]); if (tok !== TOKEN) return;
  DASH = d; const n = c.counts, pts = d.points;
  const toTwenty = Math.min(100, Math.round((n.available / 20) * 100));
  view.innerHTML = pageHead("Green Rewards", "Every verified complaint earns a ₹5 coupon you can spend at partner stores.", `<a class="btn primary" href="#/shop">${icon("cart", 18)} Shop &amp; Redeem</a>`) + `
  <div class="grid3" style="margin-bottom:18px">
    <section class="points-card" style="grid-column:auto">${ORB_ART}<div class="lbl"><i>${icon("leaf", 20)}</i> Green Points</div><div class="big">${pts.value} <small>pts</small></div>
      <div class="bar"><i style="width:${pts.progress}%"></i></div><div class="hint">${pts.value >= pts.next ? "Eco Champion! 🎉" : `${pts.next - pts.value} pts to Eco Champion`}</div></section>
    <section class="card"><h3>Coupons</h3><div class="kpis three" style="margin-top:12px"><div class="kpi"><b>${n.available}</b><span>Available</span></div><div class="kpi"><b>${n.held}</b><span>On hold</span></div><div class="kpi"><b>${n.used}</b><span>Used</span></div></div>
      <p class="muted" style="margin-top:12px;font-size:12.5px">Collect 20 coupons to take ₹100 off a big shop.</p><div class="bar" style="background:#e3ece5;margin-top:6px"><i style="width:${toTwenty}%"></i></div></section>
    <section class="card"><h3>How it works</h3><ol style="padding-left:18px;margin:10px 0 0;display:grid;gap:6px"><li>Report a problem with photo and pin.</li><li>The municipal team verifies it.</li><li>You get exactly one ₹${c.value} coupon.</li><li>Spend coupons at checkout (up to 50% off an order).</li></ol></section>
  </div>
  <section class="card" style="margin-bottom:18px"><div class="card-head"><h3>Coupon wallet</h3></div>
    ${c.coupons.length ? `<div class="wallet">${c.coupons.map((k) => `<div class="coupon ${k.status}"><div class="v">₹${k.value}</div><div class="d"><b>${esc(k.type)}</b><span class="muted">From ${esc(k.report_id)}</span>${pill(k.status)}</div></div>`).join("")}</div>` : '<p class="empty">No coupons yet. Get a complaint verified to earn one.</p>'}</section>
  <section class="card"><div class="card-head"><h3>My orders</h3></div>
    ${o.orders.length ? `<div class="stack">${o.orders.map((x) => `<div class="report" style="grid-template-columns:52px 1fr auto"><div class="thumb" style="width:52px;height:52px;font-size:26px">${esc(x.store_emoji)}</div>
      <div><b>${esc(x.store_name)}</b> ${pill(x.status)}<div class="muted" style="font-size:12.5px">${x.items.map((i) => `${esc(i.name)} ×${i.qty}`).join(", ")}<br>${fmtDate(x.created_at)} · ${rupee(x.total)}${x.coupons_used ? ` (${x.coupons_used} coupons saved ${rupee(x.discount)})` : ""}</div>
      ${x.code && x.status === "paid" ? `<div style="margin-top:4px">Pickup code: <b style="letter-spacing:3px">${esc(x.code)}</b></div>` : ""}${x.status === "failed" || x.status === "expired" ? `<div class="muted" style="font-size:12.5px">${esc(x.note || "")}</div>` : ""}</div>
      <div>${x.status === "pending" ? `<button class="btn small primary" data-pay="${x.id}">Pay now</button>` : ""}</div></div>`).join("")}</div>` : '<p class="empty">No orders yet.</p>'}</section>`;
  const orders = Object.fromEntries(o.orders.map((x) => [x.id, x]));
  $$("[data-pay]").forEach((b) => b.addEventListener("click", () => payModal(orders[b.dataset.pay])));
}

/* ------------------------------------------------------------------- SHOP */
async function pageShop(tok, qs) {
  const q = qs.get("q") || "", cat = qs.get("cat") || "", store = qs.get("store") || "";
  const params = new URLSearchParams(); if (q) params.set("q", q); if (cat) params.set("category", cat); if (store) params.set("store_id", store);
  const [pr, st] = await Promise.all([api(`/api/products?${params}`), api("/api/stores")]); if (tok !== TOKEN) return;
  const cur = st.stores.find((s) => String(s.id) === store);
  const link = (o) => { const p = new URLSearchParams({ q, cat, store, ...o }); for (const [k, v] of [...p]) if (!v) p.delete(k); return `#/shop${p.toString() ? "?" + p : ""}`; };
  view.innerHTML = pageHead("Shop & Redeem", cur ? `Showing ${esc(cur.name)}` : "Use your coupons at partner stores. Each coupon is worth ₹5.", `<button class="btn" id="open-cart">${icon("cart", 18)} Cart (${cartCount()})</button>`) + `
    <div class="filters"><a class="chip ${!cat ? "on" : ""}" href="${link({ cat: "" })}">All</a>${st.categories.map((c) => `<a class="chip ${cat === c ? "on" : ""}" href="${link({ cat: c })}">${esc(c)}</a>`).join("")}
      ${store || q ? `<a class="chip" href="#/shop">✕ Clear ${q ? "“" + esc(q) + "”" : "store filter"}</a>` : ""}</div>
    ${pr.products.length ? `<div class="products">${pr.products.map(productCard).join("")}</div>` : '<div class="card empty"><span class="big">🔍</span>No products found.</div>'}`;
  bindAdd(view); $("#open-cart").addEventListener("click", openCart);
}
async function pageStores(tok) {
  const { stores } = await api("/api/stores"); if (tok !== TOKEN) return;
  view.innerHTML = pageHead("Partner Stores", "Local stores that accept your Green Coupons.") +
    `<div class="store-grid">${stores.map((s) => `<article class="card store"><span class="mark" style="${tint(s.color)}">${esc(s.emoji)}</span><div><h3>${esc(s.name)}</h3><div class="muted">${esc(s.tagline)}</div></div>
      <div><span class="pill">${esc(s.category)}</span> <span class="pill">${s.products} products</span></div><a class="btn primary" href="#/shop?store=${s.id}">Shop now ${icon("arrow", 16)}</a></article>`).join("")}</div>`;
}

/* ------------------------------------------------------------------- CART */
function addToCart(p) {
  if (!p) return;
  if (cart.store_id && cart.store_id !== p.store_id && cartCount()) {
    if (!confirm("Your cart has items from another store. Start a new cart with this item?")) return;
    cart = { store_id: null, items: {} };
  }
  cart.store_id = p.store_id;
  const it = cart.items[p.id] || { qty: 0, name: p.name, price: p.price, emoji: p.emoji, store_name: p.store_name };
  if (it.qty >= Math.min(20, p.stock)) return toast("That's the maximum available.", true);
  it.qty++; cart.items[p.id] = it; saveCart(); toast(`Added ${p.name} to cart`);
  if (!$("#cart").hidden) renderCart();
}
let cartCoupons = 0;
function openCart() { $("#cart").hidden = false; renderCart(); }
function closeCart() { $("#cart").hidden = true; }
const cartPayload = () => Object.entries(cart.items).map(([id, i]) => ({ product_id: +id, qty: i.qty }));
async function renderCart() {
  const box = $("#cart"), ids = Object.keys(cart.items);
  const head = `<header><h3>Your cart</h3><button class="icon-btn" id="cart-x" aria-label="Close cart">${icon("x", 18)}</button></header>`;
  if (!ids.length) { box.innerHTML = head + `<div class="body"><div class="empty"><span class="big">🛒</span>Your cart is empty.<br><a class="link" href="#/shop" id="cart-shop">Browse products</a></div></div>`; $("#cart-x").onclick = closeCart; $("#cart-shop").onclick = closeCart; return; }
  let q, cv = 5;
  try { const r = await api("/api/checkout/quote", { json: { items: cartPayload(), coupons: cartCoupons } }); q = r.quote; cv = r.coupon_value; }
  catch (e) { fail(e); if (e.status === 409 || e.status === 400) { /* stale cart */ } box.innerHTML = head + `<div class="body"><p class="empty">${esc(e.message)}</p><button class="btn" id="cart-clear">Clear cart</button></div>`; $("#cart-x").onclick = closeCart; $("#cart-clear").onclick = () => { cart = { store_id: null, items: {} }; saveCart(); renderCart(); }; return; }
  cartCoupons = q.coupons;
  const maxUse = Math.min(q.available, q.max_coupons);
  box.innerHTML = head + `<div class="body">${q.lines.map((l) => `<div class="line"><span class="pic">${esc(l.emoji)}</span><div><div style="font-weight:500">${esc(l.name)}</div><div class="muted" style="font-size:12.5px">${rupee(l.price)} · ${esc(l.store_name)}</div></div>
      <div class="qty"><button data-q="${l.product_id}" data-d="-1" aria-label="Less">${icon("minus", 14)}</button><b>${l.qty}</b><button data-q="${l.product_id}" data-d="1" aria-label="More">${icon("plus", 14)}</button></div></div>`).join("")}
    <div class="card" style="box-shadow:none;border:1px solid var(--line);padding:14px"><b>🎟️ Use coupons</b>
      ${q.available === 0 ? '<p class="muted" style="font-size:13px;margin-top:6px">You have no coupons yet. Report waste to earn ₹5 each.</p>'
        : maxUse === 0 ? '<p class="muted" style="font-size:13px;margin-top:6px">This order is too small to use coupons.</p>'
        : `<div style="display:flex;align-items:center;gap:12px;margin-top:8px"><input type="range" id="cp" min="0" max="${maxUse}" value="${q.coupons}" aria-label="Coupons to use"><b id="cp-n" style="min-width:64px;text-align:right">${q.coupons}</b></div>
           <p class="muted" style="font-size:12px;margin-top:4px">You have ${q.available}. Coupons can cover up to ${q.max_coupons ? "50%" : "0%"} of an order.</p>`}</div></div>
    <footer><div class="sum"><div><span>Subtotal</span><span>${rupee(q.subtotal)}</span></div><div class="save"><span>Coupon discount</span><span id="s-disc">− ${rupee(q.discount)}</span></div><div class="tot"><span>You pay</span><span id="s-tot">${rupee(q.total)}</span></div></div>
    <button class="btn primary block" id="place">Place order</button><p class="muted" style="font-size:11.5px;text-align:center">Coupons are held for 15 minutes and only used after payment succeeds.</p></footer>`;
  $("#cart-x").onclick = closeCart;
  $$("[data-q]", box).forEach((b) => b.addEventListener("click", () => {
    const it = cart.items[b.dataset.q], n = it.qty + +b.dataset.d;
    if (n < 1) delete cart.items[b.dataset.q]; else it.qty = Math.min(20, n);
    if (!Object.keys(cart.items).length) cart.store_id = null; saveCart(); renderCart();
  }));
  const cp = $("#cp");
  if (cp) {
    cp.addEventListener("input", () => { const n = +cp.value; $("#cp-n").textContent = n; $("#s-disc").textContent = "− " + rupee(n * cv); $("#s-tot").textContent = rupee(q.subtotal - n * cv); });
    cp.addEventListener("change", () => { cartCoupons = +cp.value; renderCart(); });
  }
  $("#place").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      const r = await api("/api/checkout", { json: { items: cartPayload(), coupons: cp ? +cp.value : 0 } });
      cart = { store_id: null, items: {} }; cartCoupons = 0; saveCart(); closeCart(); DASH = null; payModal(r.order);
    } catch (ex) { fail(ex); e.target.disabled = false; renderCart(); }
  });
}

/* ---------------------------------------------------------- payment modal */
function showModal(html) { const m = $("#modal"); m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false; $$("[data-close]", m).forEach((b) => b.addEventListener("click", closeModal)); const f = $("button, a", m); if (f) f.focus(); }
function closeModal() { const m = $("#modal"); if (!m.hidden) { m.hidden = true; m.innerHTML = ""; } }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
function payModal(o) {
  showModal(`<h3>Complete your payment</h3><div class="muted">${esc(o.store_emoji)} ${esc(o.store_name)}</div>
    <div class="sum">${o.items.map((i) => `<div><span>${esc(i.name)} × ${i.qty}</span><span>${rupee(i.price * i.qty)}</span></div>`).join("")}
    <div><span>Subtotal</span><span>${rupee(o.subtotal)}</span></div><div class="save"><span>${o.coupons_used} coupons</span><span>− ${rupee(o.discount)}</span></div><div class="tot"><span>Total</span><span>${rupee(o.total)}</span></div></div>
    <p class="muted" style="font-size:12.5px">Demo payment gateway. No real money is charged. Your coupons are held for 15 minutes.</p>
    <button class="btn primary block" id="pay-ok">Pay ${rupee(o.total)}</button><div class="row2"><button class="btn danger" id="pay-fail">Simulate failure</button><button class="btn ghost" id="pay-cancel">Cancel order</button></div>`);
  const go = async (outcome, btn) => {
    $$("#modal button").forEach((b) => (b.disabled = true));
    try {
      const r = await api(`/api/orders/${o.id}/pay`, { json: { outcome } }); DASH = null;
      if (r.ok) showModal(`<h3>🎉 Payment successful</h3><p>Show this code at <b>${esc(r.order.store_name)}</b> to pick up your order.</p><div class="code">${esc(r.order.code)}</div>
        <p class="muted">${r.order.coupons_used ? `You saved ${rupee(r.order.discount)} with ${r.order.coupons_used} coupons. ` : ""}Find it anytime under Green Rewards.</p><div class="row2"><a class="btn primary" href="#/rewards" data-close>My orders</a><button class="btn" data-close>Keep shopping</button></div>`);
      else showModal(`<h3>Payment not completed</h3><p>${esc(r.message)}</p><button class="btn primary block" data-close>OK</button>`);
      if (location.hash.startsWith("#/rewards") || location.hash.startsWith("#/home")) route();
    } catch (ex) { fail(ex); closeModal(); }
  };
  $("#pay-ok").addEventListener("click", () => go("success"));
  $("#pay-fail").addEventListener("click", () => go("fail"));
  $("#pay-cancel").addEventListener("click", async () => { try { await api(`/api/orders/${o.id}/cancel`, { method: "POST" }); toast("Order cancelled. Coupons returned."); } catch (ex) { fail(ex); } closeModal(); DASH = null; });
}

/* -------------------------------------------------------------- ANALYTICS */
async function pageAnalytics(tok) {
  const a = await api("/api/analytics"); if (tok !== TOKEN) return;
  const bars = (obj, labelFn = (k) => k) => { const m = Math.max(...Object.values(obj), 1); return Object.entries(obj).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="hbar"><span>${esc(labelFn(k))}</span><div class="t"><i style="width:${(v / m) * 100}%"></i></div><b>${v}</b></div>`).join(""); };
  const pending = a.by_status.submitted || 0;
  view.innerHTML = pageHead("Analytics", "City-wide view of reported waste problems.") + `
    <div class="kpis" style="margin-bottom:18px">${[["Total reports", a.total], ["Resolved rate", a.resolved_rate + "%"], ["Awaiting review", pending], ["In progress", (a.by_status.in_progress || 0) + (a.by_status.approved || 0)]].map(([l, v]) => `<div class="card kpi" style="background:#fff"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
    <div class="grid2" style="margin-bottom:18px"><section class="card"><div class="card-head"><h3>Reports per week</h3></div><div class="chart" id="an-chart"></div></section>
      <section class="card"><div class="card-head"><h3>By issue type</h3></div>${bars(a.by_type)}<div class="card-head" style="margin-top:18px"><h3>By status</h3></div>${bars(a.by_status, (k) => STATUS_LABEL[k] || k)}</section></div>
    <section class="card"><div class="card-head"><h3>Hotspot map</h3><span class="muted" style="font-size:12.5px">Locations are approximate and anonymous</span></div><div id="an-map"></div></section>`;
  lineChart($("#an-chart"), a.weekly);
  analyticsMap = L.map("an-map").setView(a.center, 11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(analyticsMap);
  const col = { submitted: "#f59e0b", approved: "#1e88e5", in_progress: "#1e88e5", resolved: "#2fae52" };
  a.points.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 7, color: "#fff", weight: 1.5, fillColor: col[p.status] || "#9aa6a0", fillOpacity: .85 }).bindTooltip(`${p.type} · ${STATUS_LABEL[p.status] || p.status}`).addTo(analyticsMap));
  setTimeout(() => analyticsMap && analyticsMap.invalidateSize(), 150);
}

/* ---------------------------------------------------------------- PROFILE */
async function pageProfile(tok) {
  const roleName = { citizen: "Citizen", partner: "Partner store owner", admin: "Municipal admin" }[ME.role];
  let stats = "";
  if (ME.role === "citizen") { const d = await api("/api/dashboard"); if (tok !== TOKEN) return; DASH = d; stats = `<div class="kpis" style="margin-top:18px"><div class="kpi"><b>${d.stats.complaints}</b><span>Complaints</span></div><div class="kpi"><b>${d.points.value}</b><span>Green points</span></div><div class="kpi"><b>${d.stats.coupons}</b><span>Coupons</span></div><div class="kpi"><b>${d.stats.kg} kg</b><span>Waste diverted (est.)</span></div></div>`; }
  view.innerHTML = pageHead("My Profile", "Your account") + `<section class="card" style="max-width:640px"><div style="display:flex;gap:16px;align-items:center"><span class="avatar" style="width:72px;height:72px;font-size:30px">${esc(ME.name[0].toUpperCase())}</span>
    <div><h2 style="font-size:22px">${esc(ME.name)}</h2><div class="muted">${esc(ME.email)}</div><span class="pill" style="margin-top:6px">${roleName}</span></div></div>${stats}
    <button class="btn danger" id="pf-out" style="margin-top:20px">${icon("logout", 18)} Log out</button></section>`;
  $("#pf-out").addEventListener("click", () => $("#logout-btn").click());
}

/* ------------------------------------------------------------------ ADMIN */
async function pageAdmin(tok, qs) {
  const status = qs.get("status") ?? "submitted";
  const [list, sum] = await Promise.all([api(`/api/admin/reports${status ? "?status=" + status : ""}`), api("/api/admin/summary")]); if (tok !== TOKEN) return;
  const tabs = [["submitted", "Needs review"], ["approved", "Verified"], ["in_progress", "In progress"], ["resolved", "Resolved"], ["rejected", "Rejected"], ["", "All"]];
  const actions = (r) => ({
    submitted: `<button class="btn small primary" data-a="approve">Approve + ₹5 coupon</button><button class="btn small danger" data-a="reject">Reject</button><button class="btn small ghost" data-a="duplicate">Duplicate</button><button class="btn small ghost" data-a="invalid">Invalid</button>`,
    approved: `<button class="btn small" data-a="start">Start work</button><button class="btn small primary" data-a="resolve">Mark resolved</button>`,
    in_progress: `<button class="btn small primary" data-a="resolve">Mark resolved</button>`,
  }[r.status] || "");
  view.innerHTML = pageHead("Admin Review", "Verify complaints. Approving one creates exactly one ₹5 coupon for the reporter.") + `
    <div class="kpis" style="margin-bottom:18px">${[["Needs review", sum.by_status.submitted || 0], ["Coupons issued", sum.coupons_issued], ["Coupons redeemed", sum.coupons_used], ["Value redeemed", rupee(sum.redeemed_value)], ["Paid orders", sum.orders]].map(([l, v]) => `<div class="card kpi" style="background:#fff"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
    <div class="filters">${tabs.map(([k, l]) => `<a class="chip ${status === k ? "on" : ""}" href="#/admin?status=${k}">${l}</a>`).join("")}</div>
    <div class="stack">${list.reports.length ? list.reports.map((r) => `<div data-id="${esc(r.id)}">${reportCard(r, `<div class="muted" style="font-size:12.5px;margin-top:10px">Reported by ${esc(r.reporter)}</div><div class="chips" style="margin-top:10px">${actions(r)}</div>`)}</div>`).join("") : '<div class="card empty"><span class="big">🎉</span>Nothing here.</div>'}</div>`;
  $$("[data-a]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.closest("[data-id]").dataset.id, act = b.dataset.a;
    let note = null; if (act === "reject" || act === "invalid") { note = prompt("Reason (shown to the citizen):", "") ; if (note === null) return; }
    b.disabled = true;
    try { await api(`/api/admin/reports/${id}/review`, { json: { action: act, note } }); toast(act === "approve" ? "Approved. A ₹5 coupon was issued." : "Updated."); route(); } catch (e) { fail(e); b.disabled = false; }
  }));
}

/* ---------------------------------------------------------------- PARTNER */
async function pagePartner(tok) {
  const o = await api("/api/partner/overview"); if (tok !== TOKEN) return;
  view.innerHTML = pageHead("Partner Panel", "Manage your stores, stock and customer pickups.") + `
    <div class="kpis" style="margin-bottom:18px">${[["Stores", o.stores.length], ["Sales", rupee(o.sales)], ["Coupon value redeemed", rupee(o.redeemed)], ["Orders", o.orders.length]].map(([l, v]) => `<div class="card kpi" style="background:#fff"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
    <section class="card" style="margin-bottom:18px"><div class="card-head"><h3>Orders</h3></div>
      ${o.orders.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Pickup</th></tr></thead><tbody>${o.orders.map((x) => `<tr><td>${x.id}</td><td>${esc(x.buyer)}</td><td>${x.items.map((i) => `${esc(i.name)} ×${i.qty}`).join(", ")}</td><td>${rupee(x.total)}</td><td>${pill(x.status)}</td>
        <td>${x.status === "paid" ? `<form class="track-box" data-done="${x.id}"><input placeholder="Customer code" inputmode="numeric" maxlength="6" style="width:130px;padding:6px 10px" aria-label="Pickup code"><button class="btn small primary">Hand over</button></form>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<p class="empty">No paid orders yet.</p>'}</section>
    <div class="grid2"><section class="card"><div class="card-head"><h3>Products &amp; stock</h3></div><div class="tbl-wrap"><table><thead><tr><th>Product</th><th>Price</th><th>Stock</th></tr></thead><tbody>${o.products.map((p) => `<tr><td>${esc(p.emoji)} ${esc(p.name)}<div class="muted" style="font-size:11.5px">${esc(p.store_name)}</div></td><td>${rupee(p.price)}</td>
      <td><form class="track-box" data-stock="${p.id}"><input type="number" min="0" value="${p.stock}" style="width:84px;padding:6px 10px" aria-label="Stock"><button class="btn small">Save</button></form></td></tr>`).join("")}</tbody></table></div></section>
      <section class="card"><div class="card-head"><h3>Add a product</h3></div><form id="add-prod" class="form">
        <label>Store<select name="store_id">${o.stores.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
        <label>Name<input name="name" required maxlength="80"></label>
        <div class="row2"><label>Category<select name="category">${o.categories.map((c) => `<option>${esc(c)}</option>`).join("")}</select></label><label>Emoji<input name="emoji" maxlength="2" placeholder="📦"></label></div>
        <div class="row2"><label>Price (₹)<input name="price" type="number" min="1" required></label><label>Stock<input name="stock" type="number" min="0" required></label></div>
        <p class="form-error"></p><button class="btn primary" type="submit">Add product</button></form></section></div>`;
  $$("[data-done]").forEach((f) => f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/partner/orders/${f.dataset.done}/complete`, { json: { code: $("input", f).value } }); toast("Order handed over."); route(); } catch (ex) { fail(ex); } }));
  $$("[data-stock]").forEach((f) => f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/partner/products/${f.dataset.stock}/stock`, { json: { stock: $("input", f).value } }); toast("Stock updated."); } catch (ex) { fail(ex); } }));
  $("#add-prod").addEventListener("submit", async (e) => { e.preventDefault(); const f = e.target; try { await api("/api/partner/products", { json: Object.fromEntries(new FormData(f)) }); toast("Product added."); route(); } catch (ex) { $(".form-error", f).textContent = ex.message; } });
}

boot();
