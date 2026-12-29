/* Ochiq sahifa: konveyer, mutaxassislar, agent sahifasi, bog'lanish grafi, jonli holat, umumiy qoidalar. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const HOLAT = {tugadi: "bajarildi", ishlayapti: "ishlayapti", kutmoqda: "kutilmoqda", kerak_emas: "kerak emas", fayl_yoq: "hisobot fayli yo'q", xato: "xatolik"};
const HRANG = {tugadi: "var(--t)", ishlayapti: "var(--i)", kutmoqda: "var(--k)", kerak_emas: "var(--o)", xato: "var(--x,#c62828)"};
let D = null, J = null, G = null, jJoriy = null, ASL = null, JKALIT = "";
// jonli.json qayta o'qish oralig'i (soniya); sinovda ?jonli_s=2 bilan qisqartiriladi
const JSEK = Math.max(1, +(new URLSearchParams(location.search).get("jonli_s")) || 30);
const JH = window.JonliHujjat ? window.JonliHujjat($("j-hujjat"), {ochiq: true}) : null;
window.__jonliHujjat = JH;
const T = window.Tahrir;
const belgi = (x, title) => x ? `<span class="tbelgi"${title ? ` title="${esc(title)}"` : ""}>tahrirlangan</span>` : "";

const agent = n => D.agentlar.find(a => a.nom === n);
const yorliq = n => { const a = agent(n); return a ? a.korinish : ((D.qoshimcha[n] || {}).ism || n); };

function raqamlar() {
  const bog = D.manbalar.reduce((s, m) => s + m.agentlar.length, 0);
  $("raqamlar").innerHTML = [[D.agentlar.length, "AI mutaxassis"], [D.konveyer.length, "bosqich"], [D.manbalar.length, "bilim manbasi guruhi"], [bog, "agent va manba bog'lanishi"]]
    .map(([b, s]) => `<div><b>${b}</b><span>${esc(s)}</span></div>`).join("");
}

function konveyer() {
  $("konveyer").innerHTML = D.konveyer.map((k, i) => {
    const kop = k.agentlar.length > 1;
    const sinf = kop ? (k.agentlar.length > 6 ? "tolqin" : "tolqinB") : "yakka";
    const span = {"0": 6, "1": 6, "9a": 3, "10": 3, "10.5": 4, "11": 4, "mahsulot": 4}[k.kalit];
    const yordam = !kop && !agent(k.agentlar[0]);
    const chips = kop ? `<div class="chips">${k.agentlar.map(n => { const a = agent(n); return `<button type="button" class="ag" data-agent="${esc(n)}"><b>${esc(a ? a.bosqich : "")}</b>${esc(a ? (a.ism || a.korinish) : yorliq(n))}</button>`; }).join("")}</div>` : "";
    const bitta = !kop && agent(k.agentlar[0]);
    return `<div class="kb ${sinf}${yordam ? " yordam" : ""}"${span ? ` style="--s:${span}"` : ""} ${bitta ? `data-agent="${esc(k.agentlar[0])}" role="button" tabindex="0"` : `data-kalit="${esc(k.kalit)}"`}>
      <span class="r">${esc(k.kalit === "mahsulot" ? "Yakun" : /^\d/.test(k.kalit) ? k.kalit + "-bosqich" : `Parallel, ${k.agentlar.length} mutaxassis`)}</span>
      <h3 data-tk="konveyer.${esc(k.kalit)}.sarlavha">${esc(k.sarlavha)}</h3><p data-tk="konveyer.${esc(k.kalit)}.tavsif">${esc(k.tavsif)}</p>${belgi(k._tahrir)}
      ${bitta ? `<p><strong>${esc(bitta.ism)}</strong> · <code>${esc(bitta.korinish)}</code></p>` : ""}${chips}</div>`;
  }).join("");
  $("konveyer").onclick = e => {
    if (T.rejim() && e.target.closest("[contenteditable]")) return;
    const b = e.target.closest("[data-agent]");
    if (b) { location.hash = "m-" + b.dataset.agent; return; }
    const k = e.target.closest("[data-kalit]");
    if (k) {
      const x = D.konveyer.find(y => y.kalit === k.dataset.kalit);
      const q = x && !agent(x.agentlar[0]) ? D.qoshimcha[x.agentlar[0]] : null;
      $("k-izoh").textContent = q ? `${q.ism}: ${q.vazifa}. Bu bosqichni alohida AI mutaxassis emas, orkestrator va skriptlar bajaradi.` : "Mutaxassis nomini bosing.";
    }
  };
  $("konveyer").onkeydown = e => { if (T.rejim() && e.target.closest("[contenteditable]")) return; if ((e.key === "Enter" || e.key === " ") && e.target.dataset.agent) { e.preventDefault(); location.hash = "m-" + e.target.dataset.agent; } };
}

function mutaxassislar(q) {
  q = (q || "").trim().toLowerCase();
  const guruhlar = [];
  D.agentlar.forEach(a => { if (!guruhlar.includes(a.guruh)) guruhlar.push(a.guruh); });
  const mosmi = a => !q || [a.korinish, a.ism, a.vazifa, a.tavsif, a.soha, a.manbalar.map(m => m.yol).join(" ")].join(" ").toLowerCase().includes(q);
  const turi = {}; D.manbalar.forEach(m => turi[m.id] = m.tur);
  const html = guruhlar.map(g => {
    const ag = D.agentlar.filter(a => a.guruh === g && mosmi(a));
    if (!ag.length) return "";
    return `<h3 class="guruh">${esc(g)}</h3><div class="kartalar">` + ag.map(a => {
      const t = [...new Set(a.manbalar.map(m => turi[m.tugun]).filter(Boolean))];
      return `<a class="mk" href="#m-${esc(a.nom)}"><span class="b">${esc(a.bosqich)}-bosqich ${belgi(a._tahrir)}</span><h3>${esc(a.ism)}</h3><code>${esc(a.korinish)}</code><p>${esc(a.vazifa || a.tavsif)}</p>
        <div class="s">${t.map(x => `<i title="${esc(D.turlar[x].nom)}" style="background:${D.turlar[x].rang}"></i>`).join("")}<span>${a.manbalar.length} manba · ${esc(a.model)}</span></div></a>`;
    }).join("") + `</div>`;
  }).join("");
  $("mutlar").innerHTML = html || `<p class="lead">Hech narsa topilmadi.</p>`;
}

function agentOch(nom) {
  Mutaxassis.sahifa($("agent"), D, nom, {
    ochish: n => location.hash = "m-" + n,
    manbaOch: id => { location.hash = "boglanish"; setTimeout(() => G && G.tanla(id), 60); },
  });
  T.agentKorinish($("agent"), nom);
  document.title = `${yorliq(nom)} — AI mutaxassislar`;
}

/* ---------------- jonli ---------------- */
function jonli() {
  if (!J || !J.ishlar.length) { $("j-konveyer").innerHTML = `<p>Hozircha ma'lumot yo'q.</p>`; return; }
  $("j-vaqt").textContent = `Holat: ${J.yaratilgan} (har ${JSEK} soniyada yangilanadi). Bosqichlar holati, hujjat matni va topilmalar; bank nomi, kishi ismlari va ichki hujjat raqamlari olib tashlangan, fayllar bu sahifada yo'q.`;
  $("j-legenda").innerHTML = Object.keys(HRANG).map(k => `<span><i style="background:${HRANG[k]}"></i>${HOLAT[k]}</span>`).join("");
  if (!jJoriy) jJoriy = J.ishlar[0].id;
  $("j-ishlar").innerHTML = J.ishlar.map(i => `<button type="button" class="j-ish" role="tab" aria-selected="${i.id === jJoriy}" data-id="${esc(i.id)}">
    ${i.ishlayapti ? '<span class="faol" title="ishlayapti"></span>' : ""}<b>${esc(i.nom)}</b>
    <div class="bar"><i style="width:${i.jami ? Math.round(i.tugadi / i.jami * 100) : 0}%"></i></div>
    <div class="q"><span>${i.tugadi} / ${i.jami} bosqich</span><span>${esc(i.sana)}</span></div></button>`).join("");
  const ish = J.ishlar.find(i => i.id === jJoriy) || J.ishlar[0];
  jJoriy = ish.id;
  if (JH) JH.yukla(ish);
  $("j-konveyer").innerHTML = `<h3 style="margin-top:0">${esc(ish.nom)}</h3>${ish.hujjatlar.length ? `<p class="mx-m">Hujjatlar: ${esc(ish.hujjatlar.join(", "))}</p>` : ""}` +
    ish.bosqichlar.filter(b => b.kartalar.length).map(b => `<div class="j-qator"><div class="n">${esc(b.sarlavha)}<small>${esc(/^\d/.test(b.kalit) ? b.kalit + "-bosqich" : b.kalit === "zip" ? "" : b.kalit)}</small></div>
      <div class="j-kartalar">${b.kartalar.map(k => { const a = agent(k.agent); return `<button type="button" class="jk ${esc(k.holat)}${a ? "" : " q"}" ${a ? `data-agent="${esc(k.agent)}"` : ""} title="${esc(HOLAT[k.holat] || k.holat)}"><b>${esc(k.raqam)}</b>${esc(a ? a.ism : yorliq(k.agent))}</button>`; }).join("")}</div></div>`).join("");
}
$("j-ishlar").addEventListener("click", e => { const b = e.target.closest(".j-ish"); if (b) { jJoriy = b.dataset.id; jonli(); } });
$("j-konveyer").addEventListener("click", e => { const b = e.target.closest("[data-agent]"); if (b) location.hash = "m-" + b.dataset.agent; });

/* ---------------- marshrut ---------------- */
const BOLIMLAR = ["ofis", "qanday", "mutaxassislar", "agent", "boglanish", "jonli", "qoidalar", "tarix", "fayllar"];
function korsat(v) {
  BOLIMLAR.forEach(k => $("v-" + k).hidden = k !== v);
  if (window.Ishxona) { if (v === "ofis") Ishxona.och($("ofis")); else Ishxona.yop(); }
  document.querySelectorAll("nav a").forEach(a => a.setAttribute("aria-current", a.dataset.v === v || (v === "agent" && a.dataset.v === "mutaxassislar") ? "page" : "false"));
}
function marshrut(jim) {
  if (!D) return;
  const h = location.hash.slice(1);
  document.title = "Islomiy moliya hujjatlarini tekshirish — AI mutaxassislar";
  if (h.startsWith("m-") && agent(h.slice(2))) { korsat("agent"); agentOch(h.slice(2)); if (!jim) window.scrollTo({top: 0}); return; }
  const v = BOLIMLAR.includes(h) && h !== "agent" && (h !== "tarix" || T.egasimi()) ? h : "ofis";
  korsat(v);
  if (v === "boglanish") { if (!G) G = Mutaxassis.graf($("graf"), D, {ochish: n => location.hash = "m-" + n}); else G.chiz(); }
  if (v === "jonli") jonli();
  if (v === "tarix") T.tarixChiz();
  if (v === "fayllar") window.Fayllar.och();
}
addEventListener("hashchange", () => marshrut());
$("mq").addEventListener("input", e => mutaxassislar(e.target.value));

/* asl ma'lumot + saqlangan tahrirlar -> D; tahrir saqlanganda yoki rejim almashganda qayta chiziladi */
function qayta(birinchi) {
  D = T.qolla(ASL); window.__D = D;
  if (G) { G = null; $("graf").innerHTML = ""; }
  raqamlar(); konveyer(); mutaxassislar($("mq").value);
  $("qoidalar").innerHTML = Mutaxassis.md(D.qoidalar.replace(/^## .*\n/, ""));
  T.matnlar(); T.qoidalarKorinish();
  marshrut(!birinchi);
}

const jKalit = d => JSON.stringify(d && d.ishlar);
function jonliQayta() {  // o'zgarmagan bo'lsa qayta chizilmaydi; tanlangan ish saqlanadi
  fetch("jonli.json", {cache: "no-store"}).then(r => r.json()).then(d => {
    const k = jKalit(d);
    if (k === JKALIT) { if (J) J.yaratilgan = d.yaratilgan; return; }
    J = d; JKALIT = k;
    if (!$("v-jonli").hidden) { const sc = $("j-ishlar").scrollLeft; jonli(); $("j-ishlar").scrollLeft = sc; }
  }).catch(() => {});
}
setInterval(jonliQayta, JSEK * 1000);

Promise.all([fetch("agentlar.json").then(r => r.json()), fetch("jonli.json", {cache: "no-store"}).then(r => r.json()).catch(() => null),
  fetch("tahrirlar.json").then(r => r.ok ? r.json() : {}).catch(() => ({}))]).then(([d, j, t]) => {
  ASL = d; J = j; JKALIT = jKalit(j);
  $("yangilangan").textContent = `Ma'lumot: ${ASL.yaratilgan}.`;
  T.boshla({asl: ASL, fayl: t, qayta: () => qayta(false)});
  qayta(true);
}).catch(e => { $("konveyer").textContent = "Ma'lumot yuklanmadi: " + e.message; });
}
