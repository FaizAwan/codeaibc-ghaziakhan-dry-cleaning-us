// The ticket, booking and tracking. One state, shown wherever the page asks for it.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const API = document.body.dataset.api, money = (n) => "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const call = async (path, data) => {
  let r; try { r = await fetch(API + path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}); } catch { throw new Error("The shop could not be reached. Check your connection and try again."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Please try again."), { field: j.field }); return j;
};
const store = { get: () => { try { return JSON.parse(localStorage.getItem("ss_orders_v2")) || []; } catch { return []; } }, set: (v) => { try { localStorage.setItem("ss_orders_v2", JSON.stringify(v.slice(-20))); } catch {} } };
const STEPS = $$(".path li").map((l) => l.textContent);

let prices = $$(".list tbody tr").map((r) => { const c = $("[data-price]", r), n = (x) => Number(x.textContent.replace(/[$,]/g, "")); return { id: c.dataset.price, name: r.cells[0].firstChild.textContent, unit: $("small", r).textContent, normal: n(c), express: n($("[data-express]", r)) }; });
const items = {}; $$("#calculator [data-qty]").forEach((i) => { items[i.dataset.qty] = Number(i.value) || 0; });
const speed = () => $("[name=speed]:checked").value;

function draw() {
  const fast = speed() === "express", pick = $("#pickup").checked; let sum = 0, normal = 0, count = 0; const lines = [];
  for (const p of prices) { const q = items[p.id]; if (!q) continue; const c = Math.round((fast ? p.express : p.normal) * 100) * q; sum += c; normal += Math.round(p.normal * 100) * q; count += /lb/.test(p.unit) ? 1 : q; lines.push([`${q}${/lb/.test(p.unit) ? " lb" : " ×"} ${p.name}`, c]); }
  const fee = (on) => (on && sum && sum < 3500 ? 499 : 0), out = (k, v) => $$(`[data-out=${k}]`).forEach((e) => { e.textContent = v; });
  $$("[data-out=lines]").forEach((u) => u.replaceChildren(...(lines.length ? lines.map(([a, c]) => el("li", {}, el("span", { textContent: a }), el("span", { className: "num", textContent: money(c / 100) }))) : [el("li", { textContent: "Add an item to start." })])));
  out("subtotal", money(normal / 100)); out("express", money((sum - normal) / 100)); out("fee", pick && sum && !fee(pick) ? "Free" : money(fee(pick) / 100)); out("total", money((sum + fee(pick)) / 100));
  out("count", count === 1 ? "1 item" : `${count} items`); out("booktotal", money((sum + fee(true)) / 100));
  $$("[data-qty]").forEach((i) => { if (i !== document.activeElement || Number(i.value) !== items[i.dataset.qty]) i.value = items[i.dataset.qty]; });
  $$("[data-rate]").forEach((e) => { const p = prices.find((x) => x.id === e.dataset.rate); e.textContent = `${money(fast ? p.express : p.normal)} ${p.unit}`; });
}
const set = (id, q) => { items[id] = Math.min(500, Math.max(0, Math.floor(q) || 0)); draw(); };

const slots = () => { const d = $("[name=date]:checked"); if (!d) return; const was = $("[name=slot]:checked")?.value, list = d.dataset.slots.split("|");
  $("[data-times]").replaceChildren(...list.map((s, i) => el("span", {}, el("input", { type: "radio", name: "slot", id: "s-" + i, value: s, checked: list.includes(was) ? s === was : !i }), el("label", { htmlFor: "s-" + i, textContent: s })))); };
async function refresh() { // prices or days may have changed since this page was made
  try {
    const c = await call("/api/config"); prices = c.prices;
    prices.forEach((p) => { $(`[data-price=${p.id}]`).textContent = money(p.normal); $(`[data-express=${p.id}]`).textContent = money(p.express); });
    if (c.days.map((d) => d.date + d.slots).join() !== $$("[name=date]").map((d) => d.value + d.dataset.slots.split("|")).join()) {
      $("[data-days]").replaceChildren(...c.days.map((d, i) => { const r = el("input", { type: "radio", name: "date", id: "d-" + d.date, value: d.date, checked: i === 1 }); Object.assign(r.dataset, { slots: d.slots.join("|"), long: d.long }); return el("span", {}, r, el("label", { htmlFor: "d-" + d.date }, el("small", { textContent: d.name }), el("b", { textContent: d.day }))); })); slots();
    }
    draw();
  } catch {}
}

let tracked = "SS-1001", seenStatus = "", timer;
async function track(id, move) {
  const box = $("[data-result]"); tracked = id = id.trim().toUpperCase(); clearInterval(timer);
  if (move) { $("#trackId").value = id; $("#tracking").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  const show = async (first) => {
    try {
      if (!/^SS-\d{4,5}$/.test(id)) throw new Error("Order numbers look like SS-1001.");
      const o = await call("/api/orders/" + id); if (id !== tracked || (!first && o.status === seenStatus)) return; seenStatus = o.status;
      const at = STEPS.indexOf(o.status);
      box.replaceChildren(el("p", { className: "track__id", textContent: o.id }), el("p", { textContent: [o.items || o.service, money(o.total)].join(", ") + (o.date ? `. Pickup ${o.date}, ${o.slot}` : "") }),
        at < 0 ? el("p", { className: "track__off", textContent: "This order was cancelled." }) : el("ol", { className: "path" }, ...STEPS.map((s, i) => { const l = el("li", { textContent: s, className: i < at ? "done" : "" }); if (i === at) l.setAttribute("aria-current", "step"); return l; })));
      mine();
    } catch (e) { if (first) box.replaceChildren(el("p", { className: "msg", textContent: e.message })); if (first) clearInterval(timer); }
  };
  timer = setInterval(() => document.visibilityState === "visible" && show(false), 8000); await show(true);
}

async function mine() {
  const list = store.get(), box = $("[data-mine]"); if (!list.length) return;
  const rows = await Promise.all(list.slice(-5).reverse().map(async (m) => { try { return { ...(await call("/api/orders/" + m.id)), key: m.key }; } catch { return null; } }));
  const live = rows.filter(Boolean); if (!live.length) return box.replaceChildren(el("p", { textContent: "Orders booked in this browser appear here." }));
  box.replaceChildren(...live.map((o) => el("article", { className: "stub" }, el("p", { className: "stub__id", textContent: o.id }), el("p", { textContent: `${o.status}. ${o.date}, ${o.slot}` }), el("p", { className: "acts" },
    el("button", { type: "button", className: "link", textContent: "Track", onclick: () => track(o.id, true) }),
    ...(o.status === STEPS[0] ? [el("button", { type: "button", className: "link", textContent: "Cancel the pickup", onclick: async (e) => { e.target.disabled = true; try { await call(`/api/orders/${o.id}/cancel`, { key: o.key }); await mine(); if (tracked === o.id) track(o.id); } catch (x) { e.target.replaceWith(x.message); } } })] : [])))));
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button, a"); if (!b) return; const d = b.dataset;
  if (d.add) set(d.id, items[d.id] + Number(d.add));
  if ("clear" in d) { Object.keys(items).forEach((k) => { items[k] = 0; }); draw(); }
  if (d.track) { $("#trackId").value = d.track; track(d.track); }
  if (d.plan) { $("#bkService").value = "Monthly plan"; $("#bkNotes").value = `${d.plan} plan, $${d.cost} a month`; $("#booking").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  if (b.closest(".menu nav")) $(".menu").open = false;
});
document.addEventListener("input", (e) => { if (e.target.dataset.qty && e.target.value !== "") set(e.target.dataset.qty, Number(e.target.value.replace(/\D/g, ""))); });
document.addEventListener("focusout", (e) => { if (e.target.dataset.qty) setTimeout(draw); });
document.addEventListener("change", (e) => { if (e.target.name === "speed" || e.target.id === "pickup") draw(); if (e.target.name === "date") slots(); });
$("#trackForm").addEventListener("submit", (e) => { e.preventDefault(); track($("#trackId").value); });
$("#bookingForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const f = e.target, msg = $("[data-error]", f), btn = $("[type=submit]", f); $$("[aria-invalid]", f).forEach((x) => x.removeAttribute("aria-invalid")); msg.textContent = ""; msg.classList.remove("ok");
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  try {
    const plan = f.service.value === "Monthly plan", o = await call("/api/orders", { ...Object.fromEntries(new FormData(f)), items: plan ? {} : items, speed: speed() });
    store.set([...store.get(), { id: o.id, key: o.key }]); f.reset(); slots(); msg.classList.add("ok"); msg.textContent = `Booked. Your order number is ${o.id}. Pickup ${o.date}, ${o.slot}.`; $("#trackId").value = o.id; track(o.id); mine();
  } catch (x) { msg.textContent = x.message; const i = x.field && f.elements[x.field]; if (i?.focus) { i.setAttribute("aria-invalid", "true"); i.focus(); } }
  btn.disabled = false; btn.removeAttribute("aria-busy");
});

// Services: the links become tabs. Without this script every service simply shows in order.
const tabs = $$("[data-tab]"), list = $("[data-tabs]"); list.setAttribute("role", "tablist");
const open = (t, focus) => tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $("#" + x.dataset.tab).hidden = !on; if (on && focus) x.focus(); });
tabs.forEach((t, i) => { t.setAttribute("role", "tab"); t.setAttribute("aria-controls", t.dataset.tab); const p = $("#" + t.dataset.tab); p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", t.id);
  t.addEventListener("click", (e) => { e.preventDefault(); open(t); });
  t.addEventListener("keydown", (e) => { const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to === undefined && e.key !== " ") return; e.preventDefault(); open(tabs[e.key === " " ? i : (to + tabs.length) % tabs.length], true); }); });
open(tabs[0]);
const wide = matchMedia("(min-width: 60rem)"), menu = () => { $(".menu").open = wide.matches; }; wide.addEventListener("change", menu); menu();
draw(); refresh(); mine();
