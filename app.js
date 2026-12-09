// ===== Controle de Rebaixa =====
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let db = null, itens = [], filtro = "todos", editandoId = null, jaTocou = false;
let itensMF = [], metaMF = null, filtroMF = "todos", mfAtual = null;

if (FIREBASE_CONFIG.apiKey === "COLE_AQUI") {
  document.body.insertAdjacentHTML("afterbegin", '<div id="erro-cfg">Falta configurar o Firebase. Abra o arquivo <b>firebase-config.js</b> e cole os dados do seu projeto (veja o LEIA-ME.md, passo 1).</div>');
} else {
  try { firebase.initializeApp(FIREBASE_CONFIG); db = firebase.firestore(); }
  catch (e) { document.body.insertAdjacentHTML("afterbegin", '<div id="erro-cfg">Erro no Firebase: ' + esc(e.message) + "</div>"); }
}

// ---------- Grupos por urgência ----------
const GRUPOS = [
  { k: "hoje",    nome: "Vencidos e vencendo hoje", cor: "var(--hoje)",    curto: "Hoje",     t: (d) => d <= 0 },
  { k: "urgente", nome: "Vencem em 1 a 3 dias",     cor: "var(--urgente)", curto: "1 a 3 dias", t: (d) => d >= 1 && d <= 3 },
  { k: "atencao", nome: "Vencem em 4 a 7 dias",     cor: "var(--atencao)", curto: "4 a 7 dias", t: (d) => d >= 4 && d <= 7 },
  { k: "ok",      nome: "Mais de 7 dias",           cor: "var(--ok)",      curto: "+7 dias",  t: (d) => d > 7 }
];
const grupoDe = (d) => GRUPOS.find((g) => g.t(d));

function diasPara(iso) {
  const h = new Date(); h.setHours(0, 0, 0, 0);
  return Math.round((new Date(iso + "T00:00:00") - h) / 86400000);
}
const fmt = (iso) => iso.split("-").reverse().join("/");
const curtaData = (iso) => iso.split("-").reverse().slice(0, 2).join("/");
const brl = (n) => "R$ " + n.toFixed(2).replace(".", ",");
function textoPrecos(i) {
  const p = [];
  if (i.precoSemClube != null) p.push("Sem clube " + brl(i.precoSemClube));
  if (i.precoComClube != null) p.push("Com clube " + brl(i.precoComClube));
  return p.join(" · ");
}
function lerPreco(v) {
  v = String(v || "").replace(/[^\d.,]/g, "");
  if (!v) return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(v);
  return isNaN(n) ? null : Math.round(n * 100) / 100;
}
const precoTexto = (n) => (n == null ? "" : n.toFixed(2).replace(".", ","));
const ico = (n) => `<i data-lucide="${n}"></i>`;
function icones() { try { lucide.createIcons(); } catch (e) {} }
const ICONE = { hoje: "alert-triangle", urgente: "clock", atencao: "calendar-days", ok: "check" };
const ROTULO = { hoje: "Vencido/hoje", urgente: "1 a 3 dias", atencao: "4 a 7 dias", ok: "+7 dias" };

// ---------- Máscara e validação de data ----------
function mascara(el) {
  el.addEventListener("input", () => {
    const d = el.value.replace(/\D/g, "").slice(0, 8);
    el.value = d.length > 4 ? d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4) : d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d;
  });
}
document.querySelectorAll(".data").forEach(mascara);
// Digitou só dia e mês (1512)? Completa o ano: o atual, ou o próximo se a data já passou. Também aceita 15/12/26.
function completarData(v) {
  const d = String(v || "").replace(/\D/g, "");
  if (d.length === 8) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  if (d.length === 6) return `${d.slice(0, 2)}/${d.slice(2, 4)}/20${d.slice(4)}`;
  if (d.length !== 4) return v;
  const dia = +d.slice(0, 2), mes = +d.slice(2, 4), h = new Date(); h.setHours(0, 0, 0, 0);
  for (let a = h.getFullYear(); a <= h.getFullYear() + 4; a++) {
    const t = new Date(a, mes - 1, dia);
    if (t.getMonth() === mes - 1 && t.getDate() === dia && t >= h) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${a}`;
  }
  return v;
}
document.querySelectorAll(".data").forEach((el) => el.addEventListener("blur", () => { el.value = completarData(el.value); }));

// Textos digitados sempre em MAIÚSCULAS
document.querySelectorAll("#n-nome, #e-nome, #busca, #mf-busca").forEach((el) => {
  el.setAttribute("autocapitalize", "characters");
  el.addEventListener("input", () => {
    const p = el.selectionStart;
    el.value = el.value.toUpperCase();
    try { el.setSelectionRange(p, p); } catch (e) {}
  });
});

// Preços: a vírgula entra sozinha (digite 599 e aparece 5,99)
document.querySelectorAll("#n-p1, #n-p2, #e-p1, #e-p2").forEach((el) => el.addEventListener("input", () => {
  let d = el.value.replace(/\D/g, "").replace(/^0+/, "");
  if (!d) { el.value = ""; return; }
  d = d.padStart(3, "0").slice(-12);
  el.value = d.slice(0, -2).replace(/^0+(?=\d)/, "") + "," + d.slice(-2);
}));
function paraISO(v) {
  const p = completarData(v).split("/");
  if (p.length !== 3 || p[0].length !== 2 || p[1].length !== 2 || p[2].length !== 4) return null;
  const [d, m, a] = p.map(Number), t = new Date(a, m - 1, d);
  if (t.getFullYear() !== a || t.getMonth() !== m - 1 || t.getDate() !== d) return null;
  return `${p[2]}-${p[1]}-${p[0]}`;
}

// ---------- Abas ----------
document.querySelectorAll(".nav").forEach((b) => b.addEventListener("click", () => {
  limparSel("p"); limparSel("m");
  document.querySelectorAll(".nav").forEach((x) => x.classList.toggle("ativo", x === b));
  document.querySelectorAll(".aba").forEach((a) => a.classList.add("oculto"));
  $("#aba-" + b.dataset.aba).classList.remove("oculto");
  if (b.dataset.aba === "bipar") {
    if (!leitor && $("#form-novo").classList.contains("oculto") && $("#dup").classList.contains("oculto")) iniciarCamera();
  } else pararCamera();
}));

// ---------- Lista de produtos ----------
function render() {
  const busca = $("#busca").value.trim().toLowerCase();
  const cont = {};
  GRUPOS.forEach((g) => { cont[g.k] = itens.filter((i) => g.t(diasPara(i.validade))).length; });
  $("#resumo").innerHTML = '<div class="kpis">' + GRUPOS.map((g) => `<button class="tile ${filtro === g.k ? "sel" : ""}" style="--c:${g.cor}" data-f="${g.k}" type="button"><strong>${cont[g.k]}</strong><span>${ROTULO[g.k]}</span></button>`).join("") + "</div>";
  document.querySelectorAll("#resumo .tile").forEach((t) => t.addEventListener("click", () => {
    filtro = filtro === t.dataset.f ? "todos" : t.dataset.f; render();
  }));

  const vis = itens.filter((i) => casaBusca($("#busca").value, i.nome, [i.codigo]));
  let html = "";
  GRUPOS.filter((g) => filtro === "todos" || filtro === g.k).forEach((g) => {
    const lista = vis.filter((i) => g.t(diasPara(i.validade))).sort((a, b) => a.validade.localeCompare(b.validade));
    if (!lista.length) return;
    html += `<div class="grupo" style="--c:${g.cor}">${g.nome}<small>${lista.length}</small></div>`;
    lista.forEach((i) => {
      const d = diasPara(i.validade);
      const status = d < 0 ? `Venceu há ${-d}d` : d === 0 ? "Hoje" : d === 1 ? "Amanhã" : `Em ${d} dias`;
      const fo = i.foto || ((mfDeLanc(i) || {}).img || "");
      const thumb = fo ? `<img class="thumb" src="${esc(fo)}" alt="" loading="lazy" onerror="this.classList.add('quebrada')">` : `<div class="thumb ph">${ico("package")}</div>`;
      const chips = (i.precoSemClube != null ? `<span class="chip">Sem clube ${precoTexto(i.precoSemClube)}</span>` : "") + (i.precoComClube != null ? `<span class="chip clube">Com clube ${precoTexto(i.precoComClube)}</span>` : "") + (mfDeLanc(i)?.saiu ? '<span class="chip saiu">Saiu do Mercafacil</span>' : "") + (mfDeLanc(i)?.faltaPlaca ? '<span class="chip placa">Falta placa</span>' : "");
      const ck = baseConf(i) === hojeISO() ? "feito" : precisaConferir(i) ? "velho" : "";
      const fora = itensMF.length > 0 && !mfDeLanc(i);
      html += `<article class="card lanc${fora ? " fora" : ""}" data-id="${i.id}" style="--c:${g.cor}">
        <span class="marca">${ico("check")}</span>
        <strong class="nome">${esc(i.nome)}</strong>
        <div class="corpo">${thumb}
          <div class="col">
            <div class="l1"><span class="dt">${ico("calendar-days")}<b>${fmt(i.validade)}</b></span>
              <span class="ctl"><button class="ck ${ck}" data-a="ok" type="button" aria-label="Conferido">${ico("circle-check")}</button><span class="qtd"><button data-a="-" type="button" aria-label="Diminuir">−</button><b>${i.quantidade} un</b><button data-a="+" type="button" aria-label="Aumentar">+</button></span></span></div>
            <div class="l2"><span class="cod">${i.codigo ? `COD. BARRA: <b>${esc(i.codigo)}</b>` : ""}</span><span class="pill">${status}</span></div>
            ${chips ? `<div class="l3">${chips}</div>` : ""}
          </div>
        </div></article>`;
    });
  });
  $("#lista").innerHTML = html || `<div class="vazio">${ico(itens.length ? "search-x" : "package-open")}<b>${itens.length ? "Nenhum produto encontrado" : "Nenhum produto lançado ainda"}</b><span>${itens.length ? "Tente outro nome ou código." : "Toque em Lançar para cadastrar o primeiro."}</span></div>`;
  atualizarAlerta();
  icones();
  pintarSel("p");
}
// ---------- Conferência e quantidade rápida ----------
const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const hojeISO = () => ymd(new Date());
const baseConf = (i) => i.conferidoEm || (i.criadoEm && i.criadoEm.toDate ? ymd(i.criadoEm.toDate()) : hojeISO());
const diasDesde = (iso) => { const h = new Date(); h.setHours(0, 0, 0, 0); return Math.round((h - new Date(iso + "T00:00:00")) / 86400000); };
const precisaConferir = (i) => diasDesde(baseConf(i)) > 3;
async function ajustarQtd(id, d) {
  const i = itens.find((x) => x.id === id); if (!i) return;
  if (d < 0 && (i.quantidade || 1) <= 1) { excluir(id); return; }
  try { await db.collection("lancamentos").doc(id).update({ quantidade: firebase.firestore.FieldValue.increment(d), conferidoEm: hojeISO() }); }
  catch (e) { alert("Erro ao atualizar: " + e.message); }
}
async function conferir(id) {
  try { await db.collection("lancamentos").doc(id).update({ conferidoEm: hojeISO() }); }
  catch (e) { alert("Erro ao salvar: " + e.message); }
}
$("#lista").addEventListener("click", (ev) => {
  const card = ev.target.closest(".card[data-id]"); if (!card) return;
  if (SEL.p.ativo) { alternar("p", card.dataset.id); return; }
  const id = card.dataset.id, b = ev.target.closest("button[data-a]");
  if (!b) { abrirEdicao(id); return; }
  const k = b.dataset.a;
  if (k === "x") excluir(id); else if (k === "ok") conferir(id); else ajustarQtd(id, k === "+" ? 1 : -1);
});
$("#busca").addEventListener("input", render);

if (db) {
  db.collection("lancamentos").onSnapshot((s) => {
    itens = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    render(); renderMF(); tentarSomAoAbrir();
  }, (e) => {
    $("#lista").innerHTML = `<div class="vazio">Erro ao ler o banco: ${esc(e.message)}<br>Confira as Regras do Firestore (LEIA-ME, passo 1).</div>`;
  });
}

if (db) {
  db.collection("mercafacil").onSnapshot((s) => {
    itensMF = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderMF(); render(); agendarBusca();
  }, () => {});
  db.collection("meta").doc("mercafacil").onSnapshot((d) => { metaMF = d.exists ? d.data() : null; renderMF(); }, () => {});
}

// ---------- Editar / excluir ----------
const dlg = $("#dlg");
let editMF = null;
function abrirEdicao(id) {
  const i = itens.find((x) => x.id === id); if (!i) return;
  editandoId = id;
  editMF = mfDeLanc(i) || null;
  $("#e-marcas").classList.toggle("oculto", !editMF);
  $("#e-placa").classList.toggle("on", !!(editMF && editMF.faltaPlaca));
  $("#e-nome").value = (i.nome || "").toUpperCase(); $("#e-validade").value = fmt(i.validade);
  $("#e-qtd").value = i.quantidade; $("#e-p1").value = precoTexto(i.precoSemClube); $("#e-p2").value = precoTexto(i.precoComClube);
  fotoEdit = i.foto || ""; mostrarFoto($("#e-foto"), $("#btn-foto-e"), fotoEdit);
  dlg.showModal();
}
$("#e-cancelar").addEventListener("click", () => dlg.close());
$("#e-placa").addEventListener("click", async () => {
  const m = editMF && itensMF.find((x) => x.id === editMF.id); if (!m) return;
  const novo = !m.faltaPlaca;
  try { await db.collection("mercafacil").doc(m.id).set({ faltaPlaca: novo }, { merge: true }); editMF = { ...m, faltaPlaca: novo }; $("#e-placa").classList.toggle("on", novo); }
  catch (e) { alert("Erro: " + e.message); }
});
$("#e-acabou").addEventListener("click", async () => {
  const m = editMF && itensMF.find((x) => x.id === editMF.id); if (m && (await marcarAcabou(m))) dlg.close();
});
$("#e-excluir").addEventListener("click", async () => { if (await excluir(editandoId)) dlg.close(); });
$("#form-edit").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const v = paraISO($("#e-validade").value.trim());
  if (!v) return alert("Validade inválida. Digite dia e mês (ex.: 1512) ou a data completa.");
  try {
    const atual = itens.find((x) => x.id === editandoId), nome = $("#e-nome").value.trim().toUpperCase();
    await db.collection("lancamentos").doc(editandoId).update({
      nome, validade: v, quantidade: parseInt($("#e-qtd").value, 10) || 1, foto: fotoEdit, conferidoEm: hojeISO(),
      precoSemClube: lerPreco($("#e-p1").value), precoComClube: lerPreco($("#e-p2").value)
    });
    const mfx = atual && mfDeLanc(atual);
    if (mfx && nome !== (mfx.nome || "").toUpperCase()) await db.collection("mercafacil").doc(mfx.id).set({ nome, nomeEditado: true }, { merge: true });
    // mantém o catálogo (memória do app) igual à correção feita aqui
    if (atual && atual.codigo) await db.collection("produtos").doc(atual.codigo).set({ nome, ...(fotoEdit ? { foto: fotoEdit } : {}) }, { merge: true });
    dlg.close();
  } catch (e) { alert("Erro ao salvar: " + e.message); }
});
async function excluir(id) {
  const i = itens.find((x) => x.id === id); if (!i) return false;
  const mf = mfDeLanc(i), ultimo = !!mf && lancsDe(mf).filter((x) => x.id !== id).length === 0;
  if (!confirm(`Excluir "${i.nome}" (validade ${fmt(i.validade)})?` + (ultimo ? "\n\nEle também sai da lista do Mercafacil." : "") + "\n\nFica 24 h no histórico para restaurar.")) return false;
  try {
    const dados = { ...i }; delete dados.id;
    const b = db.batch();
    b.set(db.collection("excluidos").doc(), { em: Date.now(), origId: id, dados, mf: ultimo ? mf : null });
    b.delete(db.collection("lancamentos").doc(id));
    if (ultimo) b.delete(db.collection("mercafacil").doc(mf.id));
    await b.commit();
    return true;
  } catch (e) { alert("Erro ao excluir: " + e.message); return false; }
}

// ---------- Histórico de excluídos (24 h) ----------
const HIST_MS = 24 * 3600 * 1000;
let itensEx = [], limpandoEx = false;
const exVivos = () => itensEx.filter((x) => Date.now() - x.em < HIST_MS).sort((p, q) => q.em - p.em);
const tempoAtras = (ms) => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? "agora" : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h`; };
const dlgHist = $("#dlg-hist");
function pintarHist(l) {
  $("#hist-lista").innerHTML = l.map((x) => `<div class="dup-item"><span><b>${esc(x.dados.nome)}</b><br><small>${tempoAtras(x.em)} · ${x.dados.quantidade} un · vence ${fmt(x.dados.validade)}</small></span><button data-id="${x.id}" type="button">${ico("rotate-ccw")}Restaurar</button></div>`).join("");
  $("#hist-lista").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => restaurar(b.dataset.id)));
  icones();
}
function renderHist() {
  const l = exVivos();
  $("#btn-hist").classList.toggle("oculto", !l.length); $("#hist-n").textContent = l.length;
  if (dlgHist.open) { if (l.length) pintarHist(l); else dlgHist.close(); }
}
async function limparExpirados() {
  const velhos = itensEx.filter((x) => Date.now() - x.em >= HIST_MS);
  if (!velhos.length || limpandoEx || !db) return;
  limpandoEx = true;
  try {
    for (let k = 0; k < velhos.length; k += 400) {
      const b = db.batch(); velhos.slice(k, k + 400).forEach((x) => b.delete(db.collection("excluidos").doc(x.id))); await b.commit();
    }
  } catch (e) {}
  limpandoEx = false;
}
async function restaurar(docId) {
  const x = itensEx.find((e) => e.id === docId); if (!x) return;
  try {
    const b = db.batch();
    b.set(db.collection("lancamentos").doc(x.origId), x.dados);
    const mfx = (x.dados.mfId && itensMF.find((m) => m.id === x.dados.mfId)) || acharMF(x.dados.codigo);
    if (mfx && mfx.acabou) b.set(db.collection("mercafacil").doc(mfx.id), { acabou: false, acabouEm: null }, { merge: true });
    if (x.mf) { const { id: mid, ...md } = x.mf; if (!itensMF.some((m) => m.id === mid)) b.set(db.collection("mercafacil").doc(mid), md); }
    b.delete(db.collection("excluidos").doc(docId));
    await b.commit();
  } catch (e) { alert("Erro ao restaurar: " + e.message); }
}
$("#btn-hist").addEventListener("click", () => { pintarHist(exVivos()); dlgHist.showModal(); });
$("#hist-fechar").addEventListener("click", () => dlgHist.close());
if (db) {
  db.collection("excluidos").onSnapshot((s) => { itensEx = s.docs.map((d) => ({ id: d.id, ...d.data() })); limparExpirados(); renderHist(); }, () => {});
  setInterval(() => { limparExpirados(); renderHist(); }, 60000);
}

// ---------- Seleção em massa (Painel e Mercafacil) ----------
// Toque longo em um produto (ou botão de seleção) liga o modo; depois é só tocar nos outros e excluir.
const SEL = { p: { ativo: false, ids: new Set() }, m: { ativo: false, ids: new Set() } };
const selLista = (t) => $(t === "p" ? "#lista" : "#mf-lista");
function pintarSel(t) {
  const s = SEL[t], lista = selLista(t), barra = $("#barra-sel-" + t);
  const cards = [...lista.querySelectorAll(".card[data-id]")];
  const visiveis = new Set(cards.map((c) => c.dataset.id));
  s.ids.forEach((id) => { if (!visiveis.has(id)) s.ids.delete(id); }); // só vale o que está na tela
  lista.classList.toggle("em-sel", s.ativo);
  cards.forEach((c) => c.classList.toggle("marcado", s.ids.has(c.dataset.id)));
  barra.classList.toggle("oculto", !s.ativo);
  barra.querySelector(".sel-n").textContent = s.ids.size === 1 ? "1 selecionado" : s.ids.size + " selecionados";
  barra.querySelector(".sel-del").disabled = !s.ids.size;
  barra.querySelector(".sel-todos").textContent = visiveis.size && s.ids.size === visiveis.size ? "Nenhum" : "Todos";
  $("#btn-sel-" + t).classList.toggle("ligado", s.ativo);
  document.body.classList.toggle("com-barra", SEL.p.ativo || SEL.m.ativo);
}
function alternar(t, id) {
  const s = SEL[t]; s.ativo = true;
  if (s.ids.has(id)) s.ids.delete(id); else s.ids.add(id);
  pintarSel(t);
}
function limparSel(t) { SEL[t].ativo = false; SEL[t].ids.clear(); pintarSel(t); }
function ligarToqueLongo(el, t) {
  let timer = null, x0 = 0, y0 = 0, disparou = false;
  const cancelar = () => { clearTimeout(timer); timer = null; };
  el.addEventListener("pointerdown", (ev) => {
    disparou = false;
    const card = ev.target.closest(".card[data-id]");
    if (!card || SEL[t].ativo || ev.target.closest("button[data-a]")) return;
    x0 = ev.clientX; y0 = ev.clientY;
    timer = setTimeout(() => { timer = null; disparou = true; if (navigator.vibrate) navigator.vibrate(30); alternar(t, card.dataset.id); }, 500);
  });
  el.addEventListener("pointermove", (ev) => { if (timer && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) cancelar(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((n) => el.addEventListener(n, cancelar));
  el.addEventListener("contextmenu", (ev) => { if (ev.target.closest(".card[data-id]")) ev.preventDefault(); });
  // o toque longo não pode abrir o produto quando o dedo soltar
  el.addEventListener("click", (ev) => { if (disparou) { disparou = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
}
["p", "m"].forEach((t) => {
  const barra = $("#barra-sel-" + t);
  $("#btn-sel-" + t).addEventListener("click", () => { if (SEL[t].ativo) limparSel(t); else { SEL[t].ativo = true; pintarSel(t); } });
  barra.querySelector(".sel-x").addEventListener("click", () => limparSel(t));
  barra.querySelector(".sel-todos").addEventListener("click", () => {
    const ids = [...selLista(t).querySelectorAll(".card[data-id]")].map((c) => c.dataset.id), s = SEL[t];
    if (ids.length && ids.every((id) => s.ids.has(id))) s.ids.clear(); else ids.forEach((id) => s.ids.add(id));
    pintarSel(t);
  });
  barra.querySelector(".sel-del").addEventListener("click", async () => {
    const ids = [...SEL[t].ids]; if (!ids.length) return;
    const ok = t === "p" ? await excluirVarios(ids) : await excluirMFVarios(ids);
    if (ok) limparSel(t);
  });
  ligarToqueLongo(selLista(t), t);
});

async function commitEmLotes(ops) {
  for (let k = 0; k < ops.length; k += 400) {
    const b = db.batch(); ops.slice(k, k + 400).forEach((f) => f(b)); await b.commit();
  }
}
// Painel: exclui vários lançamentos (todos vão para o histórico de 24 h, como na exclusão individual)
async function excluirVarios(ids) {
  const sel = ids.map((id) => itens.find((x) => x.id === id)).filter(Boolean);
  if (!sel.length) return false;
  const porMF = new Map();
  sel.forEach((i) => {
    const mf = mfDeLanc(i); if (!mf) return;
    if (!porMF.has(mf.id)) porMF.set(mf.id, { mf, ids: new Set() });
    porMF.get(mf.id).ids.add(i.id);
  });
  // produto do Mercafacil que ficaria sem nenhum lançamento sai da lista (igual à exclusão individual)
  const sairaoMF = [...porMF.values()].filter((x) => lancsDe(x.mf).every((l) => x.ids.has(l.id)));
  const nome = sel.length === 1 ? `"${sel[0].nome}" (validade ${fmt(sel[0].validade)})` : `${sel.length} lançamentos`;
  if (!confirm(`Excluir ${nome}?` + (sairaoMF.length ? `\n\n${sairaoMF.length === 1 ? "1 produto também sai" : sairaoMF.length + " produtos também saem"} da lista do Mercafacil.` : "") + "\n\nFicam 24 h no histórico para restaurar.")) return false;
  try {
    const carregaMF = new Map(sairaoMF.map((x) => [[...x.ids][0], x.mf]));
    const ops = [];
    sel.forEach((i) => {
      const dados = { ...i }; delete dados.id;
      ops.push((b) => b.set(db.collection("excluidos").doc(), { em: Date.now(), origId: i.id, dados, mf: carregaMF.get(i.id) || null }));
      ops.push((b) => b.delete(db.collection("lancamentos").doc(i.id)));
    });
    sairaoMF.forEach((x) => ops.push((b) => b.delete(db.collection("mercafacil").doc(x.mf.id))));
    await commitEmLotes(ops);
    return true;
  } catch (e) { alert("Erro ao excluir: " + e.message); return false; }
}
// Mercafacil: exclui produtos da lista importada (os lançamentos do Painel não são mexidos)
async function excluirMFVarios(ids) {
  const sel = ids.map((id) => itensMF.find((m) => m.id === id)).filter(Boolean);
  if (!sel.length) return false;
  const comLanc = sel.filter((m) => lancsDe(m).length).length;
  const nome = sel.length === 1 ? `"${sel[0].nome}"` : `${sel.length} produtos`;
  if (sel.every((m) => m.acabou)) {
    if (!confirm(`Remover ${nome} da lista “Acabou”?\n\nFaça isso depois de desativar no site do Mercafacil. Se o produto ainda estiver na planilha, ele volta quando você importar de novo.`)) return false;
  } else if (!confirm(`Excluir ${nome} da lista do Mercafacil?` + (comLanc ? `\n\n${comLanc === 1 ? "1 já tem" : comLanc + " já têm"} lançamento no Painel: o lançamento continua lá.` : "") + "\n\nPara trazer de volta, é preciso importar a planilha de novo.")) return false;
  try { await commitEmLotes(sel.map((m) => (b) => b.delete(db.collection("mercafacil").doc(m.id)))); return true; }
  catch (e) { alert("Erro ao excluir: " + e.message); return false; }
}

// ---------- Câmera / lançar ----------
// faixa de leitura horizontal; a altura respeita a parte visível da câmera (mesmo limite do CSS)
const qrboxCam = (w, h) => ({ width: Math.max(50, Math.floor(w * 0.9)), height: Math.max(60, Math.floor(Math.min(h * 0.55, Math.min(window.innerHeight * 0.38, 300) * 0.8))) });
let leitor = null, codigoAtual = null;
async function pararCamera() {
  if (leitor) { try { await leitor.stop(); leitor.clear(); } catch (e) {} leitor = null; }
}
async function iniciarCamera(prefixo = "") {
  await pararCamera(); fecharDup(); codigoAtual = null;
  $("#msg").textContent = "Abrindo câmera...";
  $("#leitor").innerHTML = '<div id="qr" style="width:100%"></div>';
  const F = Html5QrcodeSupportedFormats;
  leitor = new Html5Qrcode("qr", {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF],
    experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    verbose: false
  });
  try {
    // visor pequeno (16:9) com faixa de leitura horizontal: lê o código normal ou de cabeça para baixo
    await leitor.start({ facingMode: "environment" }, {
      fps: 15, aspectRatio: 1.777778,
      qrbox: qrboxCam
    }, onLido, () => {});
    $("#msg").textContent = prefixo + "Aponte para o código de barras (pode estar de cabeça para baixo).";
  } catch (e) { $("#msg").textContent = "Não foi possível abrir a câmera: " + e; }
}
$("#busca-status").insertAdjacentHTML("afterend", '<div id="mf-sug" class="form oculto"></div>');
$("#btn-camera").addEventListener("click", () => iniciarCamera());
$("#btn-manual").addEventListener("click", async () => {
  await pararCamera(); $("#leitor").innerHTML = ""; codigoAtual = null;
  fecharDup(); limparNovo(); $("#form-novo").classList.remove("oculto"); $("#n-nome").focus();
});

let audioCtx = null;
function beep(freq = 1500, dur = 0.12, quando = 0) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + quando;
    o.type = "square"; o.frequency.value = freq; g.gain.value = 0.18;
    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + dur);
  } catch (e) {}
}

// ---------- Foto ----------
let fotoNova = "", fotoEdit = "", alvoFoto = "novo";
let ultimoBuscado = "", autoPreenchido = false;
function mostrarFoto(img, btn, src) {
  img.classList.toggle("oculto", !src);
  if (src) img.src = src; else img.removeAttribute("src");
  btn.innerHTML = ico("camera") + (src ? "Trocar foto" : "Tirar foto"); icones();
}
function reduzir(file) {
  return new Promise((ok, err) => {
    const r = new FileReader();
    r.onerror = err;
    r.onload = () => {
      const im = new Image();
      im.onerror = err;
      im.onload = () => {
        const k = Math.min(1, 400 / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/jpeg", 0.65));
      };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  });
}
$("#btn-foto").addEventListener("click", () => { alvoFoto = "novo"; $("#arq-foto").click(); });
$("#btn-foto-e").addEventListener("click", () => { alvoFoto = "edit"; $("#arq-foto").click(); });
$("#arq-foto").addEventListener("change", async (ev) => {
  const f = ev.target.files[0]; ev.target.value = "";
  if (!f) return;
  try {
    const url = await reduzir(f);
    if (alvoFoto === "novo") { fotoNova = url; mostrarFoto($("#n-foto"), $("#btn-foto"), url); }
    else { fotoEdit = url; mostrarFoto($("#e-foto"), $("#btn-foto-e"), url); }
  } catch (e) { alert("Não foi possível ler a foto."); }
});

function limparNovo() {
  $("#form-novo").reset(); mfAtual = null; mostrarMFInfo(null); fotoNova = ""; ultimoBuscado = ""; autoPreenchido = false;
  mostrarFoto($("#n-foto"), $("#btn-foto"), "");
  $("#busca-status").className = "status oculto";
  const sg = $("#mf-sug"); if (sg) { sg.innerHTML = ""; sg.classList.add("oculto"); }
}

// ---------- Busca automática: catálogo próprio e depois Cosmos ----------
async function preencher(codigo) {
  const st = $("#busca-status");
  const msg = (t, c) => { st.textContent = t; st.className = "status " + (c || ""); };
  const nome = $("#n-nome");
  msg("Buscando produto...");
  let achou = false;
  const fontes = [];
  const mf = acharMF(codigo);
  if (mf) {
    mfAtual = mf; mostrarMFInfo(mf); achou = true; fontes.push("Mercafacil");
    if (!nome.value && mf.nome) nome.value = mf.nome.toUpperCase();
    if (!$("#n-p1").value && mf.p1 != null) $("#n-p1").value = precoTexto(mf.p1);
    if (!$("#n-p2").value && mf.p2 != null) $("#n-p2").value = precoTexto(mf.p2);
  }
  try {
    const d = await db.collection("produtos").doc(codigo).get();
    if (d.exists) {
      const p = d.data();
      if (p.nome) { if (!nome.value) nome.value = p.nome.toUpperCase(); achou = true; fontes.push("seu catálogo"); }
      if (p.foto && !fotoNova) { fotoNova = p.foto; mostrarFoto($("#n-foto"), $("#btn-foto"), p.foto); }
    }
  } catch (e) {}
  let aviso = "";
  if (!COSMOS_TOKEN) aviso = "Cosmos sem token no firebase-config.js.";
  else if (!nome.value || !fotoNova) {
    const r = await consultarCosmos(codigo);
    if (r.dados) {
      const c = r.dados; fontes.push("Cosmos");
      if (c.description && !nome.value) { nome.value = c.description.toUpperCase(); achou = true; }
      if (c.thumbnail && !fotoNova) { fotoNova = c.thumbnail; mostrarFoto($("#n-foto"), $("#btn-foto"), c.thumbnail); }
    } else aviso = r.aviso + (r.detalhe ? " (" + r.detalhe.join(" | ") + ")" : "");
  }
  // Segunda fonte (gratuita, sem limite diário): Open Food Facts.
  let avisoOff = "";
  if (!nome.value || !fotoNova) {
    const o = await consultarOFF(codigo);
    if (o.nome || o.foto) {
      fontes.push(o.fonte);
      if (o.nome && !nome.value) { nome.value = o.nome.toUpperCase(); achou = true; }
      if (o.foto && !fotoNova) { fotoNova = o.foto; mostrarFoto($("#n-foto"), $("#btn-foto"), o.foto); }
    } else avisoOff = o.aviso;
  }
  const extraMF = !mfAtual && itensMF.length ? " ⚠ Este código NÃO está na lista do Mercafacil." : "";
  if (achou) { msg("Encontrado (" + fontes.join(" + ") + "). Confira e informe a validade." + extraMF, extraMF ? "aviso" : "ok"); $("#n-validade").focus(); }
  else msg([aviso || "Produto não encontrado no Cosmos.", avisoOff].filter(Boolean).join(" ") + " Digite o nome e tire a foto." + extraMF, "aviso");
  autoPreenchido = achou;
  if (!mfAtual && itensMF.length) {
    mostrarForaMF("Este código não casou com nenhum produto da rebaixa (Mercafacil).");
    if (nome.value) mostrarSugestoes(nome.value, codigo);
  }
}

// Bases gratuitas da mesma família (mesma API): alimentos, produtos em geral, higiene/beleza e pet
const BASES_OFF = [
  ["Open Food Facts", "world.openfoodfacts.org"],
  ["Open Products Facts", "world.openproductsfacts.org"],
  ["Open Beauty Facts", "world.openbeautyfacts.org"],
  ["Open Pet Food Facts", "world.openpetfoodfacts.org"]
];
async function consultarOFF(codigo) {
  const res = await Promise.all(BASES_OFF.map(async ([rotulo, host]) => {
    try {
      const r = await fetch("https://" + host + "/api/v2/product/" + codigo + ".json?fields=product_name,product_name_pt,generic_name,brands,image_front_small_url,image_front_url");
      const d = await r.json();
      if (d.status !== 1 || !d.product) return { ok: true };
      const p = d.product, base = (p.product_name_pt || p.product_name || p.generic_name || "").trim();
      const marca = (p.brands || "").split(",")[0].trim();
      const nome = base && marca && !base.toLowerCase().includes(marca.toLowerCase()) ? base + " - " + marca : base;
      return { ok: true, nome, foto: p.image_front_small_url || p.image_front_url || "", fonte: rotulo };
    } catch (e) { return { ok: false }; }
  }));
  const achado = res.find((x) => x.nome) || res.find((x) => x.foto);
  if (achado) return achado;
  return { aviso: res.every((x) => !x.ok) ? "Open Food Facts indisponível (sem conexão ou bloqueio)." : "Não encontrado no Open Food Facts nem nas bases irmãs (produtos, higiene, pet)." };
}

async function tentar(url, h) {
  try {
    const r = await fetch(url, { headers: h });
    const txt = await r.text();
    let dados = null; try { dados = JSON.parse(txt); } catch (e) {}
    return { status: r.status, dados, txt: txt.slice(0, 40).replace(/\s+/g, " ") };
  } catch (e) { return { erro: String(e.message || e) }; }
}
async function consultarCosmos(codigo) {
  const h = { "X-Cosmos-Token": COSMOS_TOKEN }, det = [];
  const rotas = [["ponte", "/cosmos?codigo=" + codigo], ["direto", "https://api.cosmos.bluesoft.com.br/gtins/" + codigo + ".json"]];
  for (const [nome, url] of rotas) {
    const r = await tentar(url, h);
    if (r.dados) {
      if (r.status === 200) return { dados: r.dados };
      if (r.status === 404) return { aviso: "Produto não encontrado no Cosmos." };
      if (r.status === 401 || r.status === 403) return { aviso: "Token do Cosmos inválido." };
      if (r.status === 429) return { aviso: "Limite diário do Cosmos atingido." };
      return { aviso: "Cosmos indisponível (erro " + r.status + ")." };
    }
    det.push(nome + ": " + (r.erro ? "falhou (" + r.erro + ")" : "HTTP " + r.status + ", não é JSON (" + r.txt + ")"));
  }
  return { aviso: "Não consegui falar com o Cosmos.", detalhe: det };
}
function nota(freq, dur, quando, tipo = "sine", vol = 0.22) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + quando;
    o.type = tipo; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch (e) {}
}
// Som de "prêmio": arpejo ascendente e acorde final
function somPremio() {
  [[523.25, 0], [659.25, 0.1], [783.99, 0.2], [1046.5, 0.3]].forEach(([f, q]) => nota(f, 0.25, q, "triangle"));
  [1046.5, 1318.5, 1568].forEach((f) => nota(f, 0.7, 0.46, "sine", 0.16));
  nota(2093, 0.5, 0.55, "sine", 0.1);
}
function fecharDup() { $("#dup").classList.add("oculto"); codigoAtual = null; }
function mostrarDup(codigo, ja) {
  $("#form-novo").classList.add("oculto");
  const mfd = acharMF(codigo);
  const faixaMF = mfd && !mfd.saiu ? `<div class="status ok">🏷️ <b>ESTÁ NA REBAIXA</b> (Mercafacil) · Sem clube <b>${brlN(mfd.p1)}</b> · Com clube <b>${brlN(mfd.p2)}</b></div>` : "";
  $("#dup-lista").innerHTML = faixaMF + ja.map((i) => `<div class="dup-item"><span><b>${esc(i.nome)}</b><br>Vence em ${fmt(i.validade)} · ${i.quantidade} un</span><button data-id="${i.id}" type="button">${ico("pencil")}Editar</button></div>`).join("");
  $("#dup-lista").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { fecharDup(); abrirEdicao(b.dataset.id); }));
  $("#dup-novo").onclick = () => { fecharDup(); $("#form-novo").classList.remove("oculto"); $("#n-codigo").value = codigo; ultimoBuscado = codigo; preencher(codigo); };
  $("#dup").classList.remove("oculto"); icones();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}

// Fluxo único para código bipado ou digitado: avisa se já existe; senão busca nome e foto
async function processarCodigo(codigo, manual) {
  if (manual) {
    if (codigo === ultimoBuscado) return;
    if (autoPreenchido) { $("#n-nome").value = ""; fotoNova = ""; mostrarFoto($("#n-foto"), $("#btn-foto"), ""); }
  }
  ultimoBuscado = codigo;
  const ja = itens.filter((i) => i.codigo === codigo).sort((a, b) => a.validade.localeCompare(b.validade));
  if (ja.length) { somPremio(); mostrarDup(codigo, ja); return; }
  if (!manual) beep();
  await preencher(codigo);
}

async function onLido(codigo) {
  if (codigoAtual === codigo) return;
  codigoAtual = codigo;
  await pararCamera(); $("#leitor").innerHTML = "";
  limparNovo(); $("#msg").textContent = "";
  $("#form-novo").classList.remove("oculto");
  $("#n-codigo").value = codigo;
  await processarCodigo(codigo, false);
}

// Digitou o código: busca sozinho ao completar 13 dígitos, ao sair do campo ou ao apertar Enter
const campoCodigo = $("#n-codigo");
const buscarManual = () => { const c = campoCodigo.value.replace(/\D/g, ""); if (c.length >= 8) processarCodigo(c, true); };
campoCodigo.addEventListener("input", () => { const n = campoCodigo.value.replace(/\D/g, "").length; if (n === 13 || n === 14) buscarManual(); });
campoCodigo.addEventListener("change", buscarManual);
campoCodigo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscarManual(); } });

$("#form-novo").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const mf = mfAtual;
  const codigo = $("#n-codigo").value.trim(), nome = $("#n-nome").value.trim().toUpperCase();
  const validade = paraISO($("#n-validade").value.trim());
  if (!validade) { $("#msg").textContent = "Validade inválida. Digite dia e mês (ex.: 1512) ou a data completa."; return; }
  try {
    if (codigo) await db.collection("produtos").doc(codigo).set({ nome, ...(fotoNova ? { foto: fotoNova } : {}) }, { merge: true });
    if (mf && nome && nome !== (mf.nome || "").toUpperCase()) await db.collection("mercafacil").doc(mf.id).set({ nome, nomeEditado: true }, { merge: true });
    await db.collection("lancamentos").add({
      codigo, nome, mfId: mf ? mf.id : null, foto: fotoNova, validade, quantidade: parseInt($("#n-qtd").value, 10) || 1,
      precoSemClube: lerPreco($("#n-p1").value), precoComClube: lerPreco($("#n-p2").value),
      criadoEm: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (mf && mf.acabou) await db.collection("mercafacil").doc(mf.id).set({ acabou: false, acabouEm: null }, { merge: true });
    limparNovo(); ev.target.classList.add("oculto"); codigoAtual = null;
    iniciarCamera("Produto salvo! ");
  } catch (e) { $("#msg").textContent = "Erro ao salvar: " + e.message; }
});

// ---------- Alerta: faixa vermelha no topo e som ao abrir ----------
const urgentes = () => itens.filter((i) => diasPara(i.validade) <= 3).sort((a, b) => a.validade.localeCompare(b.validade));

function atualizarAlerta() {
  const u = urgentes(), el = $("#alerta");
  if (!u.length) { el.classList.add("oculto"); return; }
  const hoje = u.filter((i) => diasPara(i.validade) <= 0).length;
  $("#alerta-txt").textContent = `${u.length} ${u.length > 1 ? "produtos vencem" : "produto vence"} em até 3 dias` + (hoje ? ` — ${hoje} ${hoje > 1 ? "vencem" : "vence"} HOJE ou já ${hoje > 1 ? "venceram" : "venceu"}` : "");
  el.classList.remove("oculto");
}
function tocarAlerta() { [0, 0.25, 0.5].forEach((q) => beep(1200, 0.18, q)); }
function tentarSomAoAbrir() {
  if (jaTocou || !urgentes().length) return;
  jaTocou = true; tocarAlerta();
}
// Navegadores bloqueiam som sem toque; no primeiro toque o alerta toca se houver urgentes
document.addEventListener("click", function once() {
  if (urgentes().length && !audioCtx) tocarAlerta();
  document.removeEventListener("click", once);
}, { once: true });
$("#btn-som").addEventListener("click", tocarAlerta);
// só atualiza a tela (virada do dia); não toca som nem notifica sozinho
setInterval(render, 30 * 60 * 1000);

// Limpeza: o app não usa mais alertas automáticos. Se este celular tinha o push ativado antes, desativa.
(async () => {
  try {
    if (!db || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = reg.pushManager && (await reg.pushManager.getSubscription());
    if (!sub) return;
    const id = btoa(sub.endpoint).replace(/[^A-Za-z0-9]/g, "").slice(-48);
    await sub.unsubscribe();
    await db.collection("inscricoes").doc(id).delete();
  } catch (e) {}
})();

// ---------- Mercafacil ----------
const norm = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const soNum = (c) => String(c ?? "").replace(/\D/g, "").replace(/^0+/, "");
const brlN = (v) => (v == null ? "-" : brl(v));
// EAN vazio, curto ou igual ao SKU = não é código de barras de verdade
const suspeito = (m) => { const e = soNum(m.ean); return !e || e.length < 8 || e === soNum(m.sku); };
const precisaConfirmar = (m) => suspeito(m) && !m.codigoReal;
// Variantes de um código: ele mesmo, sem o dígito verificador (12 dígitos) e sem o indicador do GTIN-14
function variantes(cod) {
  const c = soNum(cod), s = new Set(); if (!c) return s;
  s.add(c);
  if (c.length >= 9) s.add(c.slice(0, -1).replace(/^0+/, ""));
  if (c.length === 14) s.add(c.slice(1).replace(/^0+/, ""));
  return s;
}
function codigosMF(m) {
  const s = new Set();
  if (!suspeito(m)) variantes(m.ean).forEach((v) => s.add(v));
  if (m.codigoReal) variantes(m.codigoReal).forEach((v) => s.add(v));
  return s;
}
function casaCodigo(m, cod) {
  const cs = codigosMF(m);
  for (const v of variantes(cod)) if (cs.has(v)) return true;
  return false;
}
function acharMF(codigo) {
  if (!soNum(codigo)) return null;
  const l = itensMF.filter((m) => casaCodigo(m, codigo));
  return l.find((m) => !m.saiu) || l[0] || null;
}
const lancsDe = (m) => itens.filter((i) => i.mfId === m.id || casaCodigo(m, i.codigo));
const mfDeLanc = (i) => (i.mfId && itensMF.find((m) => m.id === i.mfId)) || acharMF(i.codigo);

function mostrarMFInfo(m) {
  const el = $("#mf-info");
  if (!m) { el.className = "status oculto"; return; }
  el.innerHTML = m.saiu
    ? "⚠ <b>Mercafacil:</b> este produto saiu da campanha na última planilha."
    : `🏷️ <b>ESTÁ NA REBAIXA</b> (Mercafacil)<br>SKU ${esc(m.sku || "-")} · Sem clube <b>${brlN(m.p1)}</b> · Com clube <b>${brlN(m.p2)}</b><br><small>Nome e preços vieram da planilha.</small>`;
  el.className = "status " + (m.saiu ? "aviso" : "ok");
}
function mostrarForaMF(t) {
  const el = $("#mf-info");
  el.innerHTML = t; el.className = "status aviso";
}
// Produto bipado que não casou pelo código: sugere os da rebaixa com nome parecido
const tokensNome = (t) => norm(t).replace(/[^a-z0-9 ]/g, " ").split(" ").filter((x) => x.length >= 3 && !/^\d+$/.test(x));
const tokCasa = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
function candidatosMF(nome) {
  const tn = tokensNome(nome); if (!tn.length) return [];
  return itensMF.filter((m) => !m.saiu && !m.acabou).map((m) => {
    const tm = tokensNome(m.nome); if (!tm.length) return null;
    const n = tm.filter((a) => tn.some((b) => tokCasa(a, b))).length;
    const pt = n / tm.length;
    return (n >= 2 || (tm.length === 1 && n === 1)) && pt >= 0.6 ? { m, pt, n, conf: precisaConfirmar(m) } : null;
  }).filter(Boolean).sort((a, b) => (b.conf - a.conf) || (b.pt - a.pt) || (b.n - a.n)).slice(0, 3);
}
function mostrarSugestoes(nome, codigo) {
  const box = $("#mf-sug"); box.innerHTML = ""; box.classList.add("oculto");
  const c = candidatosMF(nome); if (!c.length || mfAtual) return;
  box.innerHTML = '<p class="nota">Pode ser algum destes da rebaixa? Toque em <b>É este</b> para vincular.</p>' + c.map((x, k) =>
    `<div class="dup-item"><span><b>${esc(x.m.nome)}</b><br><small>SKU ${esc(x.m.sku || "-")} · ${brlN(x.m.p1)} → ${brlN(x.m.p2)}${x.conf ? "" : " · EAN diferente"}</small></span><button data-k="${k}" type="button">${ico("link")}É este</button></div>`).join("");
  box.classList.remove("oculto"); icones();
  box.querySelectorAll("button").forEach((b) => b.addEventListener("click", async () => {
    const m = c[+b.dataset.k].m, cod = soNum($("#n-codigo").value) ? $("#n-codigo").value.replace(/\D/g, "") : codigo;
    if (cod && !confirm(`Vincular o código ${cod} a “${m.nome}” da rebaixa?`)) return;
    try {
      if (cod) await db.collection("mercafacil").doc(m.id).set({ codigoReal: cod }, { merge: true });
      mfAtual = m; mostrarMFInfo(m);
      if (m.nome) $("#n-nome").value = m.nome.toUpperCase();
      if (m.p1 != null) $("#n-p1").value = precoTexto(m.p1);
      if (m.p2 != null) $("#n-p2").value = precoTexto(m.p2);
      box.innerHTML = ""; box.classList.add("oculto"); $("#n-validade").focus();
    } catch (e) { alert("Erro ao vincular: " + e.message); }
  }));
}

// busca: cada palavra pode estar em qualquer parte do nome; números casam com o fim do código (4 últimos dígitos)
function casaBusca(q, nome, codigos) {
  const toks = norm(q).split(" ").filter(Boolean); if (!toks.length) return true;
  const n = norm(nome), cods = codigos.map((c) => String(c ?? "").replace(/\D/g, "")).filter(Boolean);
  return toks.every((t) => n.includes(t) || (/^\d+$/.test(t) && cods.some((c) => c.endsWith(t) || (t.length >= 5 && c.includes(t)))));
}

// ----- seções: o app descobre sozinho pelo nome (e pela categoria achada na internet) -----
const SECOES = ["Padaria", "Biscoitos e doces", "Mercearia", "Matinal e cereais", "Frios e laticínios", "Congelados", "Bebidas", "Limpeza", "Perfumaria e higiene", "Bazar"];
const REGRAS = [
  ["Mercearia", ["LEITE( DE)? COCO", "LEITE COND\\w*", "LEITE EM PO", "CR(EME)?( DE)? LEITE", "CALDO", "TEMPERO", "MOLHO", "EXTRATO( DE)? TOMATE"]],
  ["Perfumaria e higiene", ["AGUA OXIGENADA", "HIDRAT\\w*", "SHAMPOO", "SH", "CONDICIONADOR", "SABONETE", "DESOD\\w*", "CREME DENTAL", "ESCOVA DENTAL", "ENXAGUANTE", "ABS", "ABSORVENTE", "FRALDA", "PAPEL HIGIENICO", "P HIG", "LOCAO", "PROTETOR SOLAR", "ALGODAO", "COTONETE", "BARBEADOR", "LAMINA", "TINTURA", "PERFUME", "COLONIA", "ESMALTE", "ACETONA", "REPELENTE"]],
  ["Limpeza", ["DETERG\\w*", "SABAO", "AMACIANTE", "DESINF\\w*", "AGUA SANITARIA", "LIMPADOR", "LIMPA \\w+", "ESPONJA", "LA DE ACO", "MULTIUSO", "ALVEJANTE", "LAVA ROUPA\\w*", "LAVA LOUCA\\w*", "SACO( DE)? LIXO", "INSETICIDA", "DESODORIZADOR", "ODORIZADOR", "CLORO", "VEJA", "OMO", "YPE", "BOMBRIL", "ALCOOL( EM GEL)?"]],
  ["Bazar", ["SAND", "HAV", "CHINELO", "PILHA", "LAMPADA", "VELA", "FOSFORO", "ISQUEIRO", "GARRAFA", "BRINQUEDO", "CADERNO", "CANETA"]],
  ["Congelados", ["SORVETE", "PICOLE", "PIZZA", "LASANHA", "CONGELAD\\w*", "CONG", "MERLUZA", "POLACA", "TILAPIA", "PEIXE", "CAMARAO", "FILE", "STEAK", "HAMBURGUER", "HAMB", "NUGGET\\w*", "EMPANAD\\w*", "COXINHA", "PAO DE ALHO", "PAO DE QUEIJO", "BATATA( FRITA| PALITO| CONG\\w*)", "POLPA", "FRANGO", "GALO", "CARNE", "ACAI", "KIBE", "ALMONDEGA"]],
  ["Frios e laticínios", ["BEB(IDA)? LAC\\w*", "LACTEA", "IOGURTE", "IOG", "PETIT SUISSE", "CHAMYTO", "NESQUIK", "YAKULT", "QUEIJO", "MUSSARELA", "REQUEIJAO", "MANTEIGA", "MARG", "MARGARINA", "COALHADA", "PRESUNTO", "MORTADELA", "SALSICHA", "SALAME", "LING", "LINGUICA", "BACON", "FEIJOADA", "KEFIR"]],
  ["Biscoitos e doces", ["WAFER", "BISC\\w*", "BOLACHA", "BONO", "PASSATEMPO", "TRAKINAS", "COOKIE\\w*", "CHOC\\w*", "BOMBOM", "BALA", "PIRULITO", "CHICLETE", "GOMA", "PACOCA", "BOLINHO", "ROSQUINHA", "SALGADINHO", "DORITOS", "RUFFLES", "CHEETOS", "PRINGLES", "BATATA PALHA", "BEIJINHO", "BRIGADEIRO", "DOCE", "TRIDENT", "HALLS", "PIPOCA", "GALAK", "LACTA", "KITKAT"]],
  ["Frios e laticínios", ["LEITE", "PATE", "DANONE", "CREAM CHEESE"]],
  ["Bebidas", ["CERV\\w*", "REFRI\\w*", "SUCO", "KAPO", "ENERG\\w*", "VINHO", "VODKA", "CACHACA", "WHISKY", "ISOTONICO", "GUARANA", "H2OH", "TANG", "REFRESCO", "COCA COLA", "FANTA", "SPRITE", "PEPSI", "GATORADE", "ESPUMANTE", "LICOR", "AGUA"]],
  ["Padaria", ["PAO", "PAES", "BOLO", "TORRADA", "FATIA", "BISNAGUINHA", "SONHO", "ROSCA"]],
  ["Matinal e cereais", ["CEREAL", "CEREAIS", "GRANOLA", "MUCILON", "AVEIA", "ACHOC\\w*", "NESCAU", "CAFE", "CAPPUCCINO", "CHA", "BARRA", "NESTUM", "SUCRILHOS", "FARINHA LACTEA"]],
  ["Mercearia", ["OLEO", "AZEITE", "MAIO", "MAIONESE", "SAL", "ACUCAR", "ARROZ", "FEIJAO", "MACARRAO", "MASSA", "FARINHA", "TAPIOCA", "GELEIA", "GELATINA", "ATUM", "SARDINHA", "MILHO", "ERVILHA", "KETCHUP", "MOSTARDA", "VINAGRE", "COLORIFICO", "AMIDO", "FUBA", "PAO RALADO", "LENTILHA", "AZEITONA", "PALMITO", "CONSERVA", "SOPA"]]
];
const mkRe = (fr) => new RegExp("(?:^| )(?:" + fr.join("|") + ")(?= |$)");
const REGRAS_RE = REGRAS.map(([s, fr]) => [s, mkRe(fr)]);
// categorias achadas na internet (inglês do Open Food Facts ou português do Cosmos)
const CATS_RE = [
  ["Perfumaria e higiene", ["cosmetic", "hygiene", "beauty", "toothpaste", "shampoo", "soap", "deodorant", "diaper", "perfume", "higiene", "perfumaria", "cabelo", "sabonete", "dental"]],
  ["Limpeza", ["cleaning", "household", "detergent", "laundry", "limpeza", "saneante", "desinfetante"]],
  ["Bebidas", ["beverage", "water", "juice", "soda", "beer", "wine", "alcohol", "bebida", "cerveja", "refrigerante", "suco"]],
  ["Congelados", ["frozen", "ice-cream", "pizza", "seafood", "fish", "meat", "poultry", "congelad", "carne", "pescado", "sorvete"]],
  ["Frios e laticínios", ["dairies", "dairy", "milk", "yogurt", "yoghurt", "cheese", "butter", "margarine", "cold-cut", "sausage", "charcuterie", "laticin", "queijo", "leite", "iogurte", "embutido", "frios"]],
  ["Biscoitos e doces", ["biscuit", "cookie", "cake", "chocolate", "candy", "candies", "confection", "snack", "cracker", "chips", "sweet", "biscoito", "bolacha", "doce", "salgadinho", "bala"]],
  ["Padaria", ["bread", "bakery", "pastr", "pao", "padaria"]],
  ["Matinal e cereais", ["breakfast", "cereal", "granola", "coffee", "teas", "tea-", "oat", "matinal", "cafe", "achocolatado"]],
  ["Mercearia", ["condiment", "sauce", "oil", "fat", "canned", "pasta", "rice", "legume", "spice", "salt", "sugar", "flour", "grocer", "meal", "mercearia", "molho", "oleo", "arroz", "feijao", "massa"]]
].map(([s, w]) => [s, new RegExp("(?:^|[ :\\-])(?:" + w.join("|") + ")")]);
const nomeSec = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const PALAVRAS = SECOES.map((s) => [s, REGRAS.filter((r) => r[0] === s).flatMap((r) => r[1]).flatMap((f) => f.replace(/\\w\*|[()?\\]/g, " ").split(" ")).filter((w) => w.length >= 4)]);
function aproximada(n) {
  const toks = n.split(" ").filter((t) => t.length >= 3);
  let melhor = "Mercearia", pontos = 0;
  PALAVRAS.forEach(([s, ws]) => {
    let p = 0;
    toks.forEach((t) => ws.forEach((w) => {
      let k = 0; while (k < t.length && k < w.length && t[k] === w[k]) k++;
      if (k >= 4 || (t.length >= 4 && w.includes(t))) p += Math.max(k, t.length >= 4 && w.includes(t) ? t.length : 0);
    }));
    if (p > pontos) { pontos = p; melhor = s; }
  });
  return melhor;
}
function secaoDe(m) {
  if (m.secaoManual && SECOES.includes(m.secaoManual)) return m.secaoManual;
  const n = nomeSec(m.nomeMF || m.nome);
  for (const [s, re] of REGRAS_RE) if (re.test(n)) return s;
  const c = String(m.cats || "").toLowerCase();
  if (c) for (const [s, re] of CATS_RE) if (re.test(c)) return s;
  return aproximada(n);
}
const fotoMF = (m, l) => m.img || ((l || lancsDe(m)).find((i) => i.foto) || {}).foto || "";

// ----- fotos e categorias achadas sozinhas pelo código de barras (bases abertas; Cosmos só como último recurso) -----
let enriquecendo = false, buscaTimer = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchT(url, ms = 8000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal }); } finally { clearTimeout(t); }
}
const codigoBusca = (m) => String(m.codigoReal || (suspeito(m) ? "" : m.ean) || "").replace(/\D/g, "");
const precisaBuscar = (m) => !m.imgMF && codigoBusca(m).length >= 8 && (!m.buscadoEm || (!m.img && Date.now() - m.buscadoEm > 7 * 864e5));
async function infoOFF(cod) {
  const res = await Promise.all(BASES_OFF.map(async ([, host]) => {
    try {
      const r = await fetchT("https://" + host + "/api/v2/product/" + cod + ".json?fields=image_front_small_url,image_front_url,categories_tags");
      const d = await r.json();
      if (d.status !== 1 || !d.product) return {};
      const p = d.product;
      return { img: p.image_front_small_url || p.image_front_url || "", cats: (p.categories_tags || []).slice(0, 12).join(" ") };
    } catch (e) { return {}; }
  }));
  return { img: (res.find((x) => x.img) || {}).img || "", cats: (res.find((x) => x.cats) || {}).cats || "" };
}
function cosmosPermitido() {
  try { const o = JSON.parse(localStorage.getItem("cosmosBg") || "{}"); return o.d !== hojeISO() || o.n < 5; } catch (e) { return true; }
}
function contarCosmos(n) {
  try { const o = JSON.parse(localStorage.getItem("cosmosBg") || "{}"); localStorage.setItem("cosmosBg", JSON.stringify({ d: hojeISO(), n: n != null ? n : (o.d === hojeISO() ? o.n : 0) + 1 })); } catch (e) {}
}
function agendarBusca() { clearTimeout(buscaTimer); buscaTimer = setTimeout(enriquecer, 1500); }
async function enriquecer() {
  if (enriquecendo || !db || !navigator.onLine) return;
  const lista = itensMF.filter((m) => !m.saiu && precisaBuscar(m)).slice(0, 30);
  if (!lista.length) return;
  enriquecendo = true; renderMF();
  try {
    for (const m of lista) {
      const cod = codigoBusca(m), out = { buscadoEm: Date.now() };
      const o = await infoOFF(cod);
      if (o.img) out.img = o.img;
      if (o.cats) out.cats = o.cats;
      if (!out.img && typeof COSMOS_TOKEN !== "undefined" && COSMOS_TOKEN && !m.cosmosEm && cosmosPermitido()) {
        contarCosmos(); out.cosmosEm = Date.now();
        const r = await consultarCosmos(cod);
        if (r.dados) {
          if (r.dados.thumbnail) out.img = r.dados.thumbnail;
          if (!out.cats) out.cats = norm([r.dados.gpc && r.dados.gpc.description, r.dados.ncm && r.dados.ncm.description, r.dados.ncm && r.dados.ncm.full_description].filter(Boolean).join(" "));
        } else if (/Limite/.test(r.aviso || "")) contarCosmos(99);
      }
      await db.collection("mercafacil").doc(m.id).set(out, { merge: true });
      await sleep(900);
    }
  } catch (e) {}
  enriquecendo = false; renderMF();
  if (lista.length === 30) agendarBusca();
}

// ----- lista -----
const TILES_MF = [
  ["falta", "Falta lançar", "package-open", "var(--urgente)"],
  ["lancado", "Lançados", "circle-check", "var(--ok)"],
  ["placa", "Falta placa", "flag", "#E08A00"],
  ["acabou", "Acabou", "ban", "#5B6B85"],
  ["conf", "A confirmar", "scan-barcode", "#7B4FD6"],
  ["saiu", "Saíram", "log-out", "var(--hoje)"]
];
let filtroSec = "todas";
function renderMF() {
  const lista = $("#mf-lista"); if (!lista) return;
  $("#mf-meta").textContent = (metaMF && metaMF.importadoEm
    ? "Última importação: " + new Date(metaMF.importadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) + " · " + itensMF.filter((m) => !m.saiu).length + " produtos na campanha"
    : "Nenhuma planilha importada ainda.") + (enriquecendo ? " · buscando fotos e seções..." : "");
  const dados = itensMF.map((m) => {
    const l = lancsDe(m);
    return { m, l, sec: secaoDe(m), cat: m.saiu ? "saiu" : m.acabou ? "acabou" : l.length ? "lancado" : "falta", conf: !m.saiu && !m.acabou && precisaConfirmar(m), placa: !!m.faltaPlaca && !m.saiu && !m.acabou };
  });
  const cont = { falta: 0, lancado: 0, saiu: 0, acabou: 0, conf: 0, placa: 0 };
  dados.forEach((x) => { cont[x.cat]++; if (x.conf) cont.conf++; if (x.placa) cont.placa++; });
  $("#mf-resumo").innerHTML = TILES_MF.map(([k, nome, ic, cor]) =>
    `<button class="tile ${filtroMF === k ? "sel" : ""}" style="--c:${cor}" data-f="${k}" type="button"><strong>${cont[k]}</strong><span>${nome}</span></button>`).join("");
  document.querySelectorAll("#mf-resumo .tile").forEach((t) => t.addEventListener("click", () => {
    filtroMF = filtroMF === t.dataset.f ? "todos" : t.dataset.f; renderMF();
  }));
  const base = dados.filter((x) => casaBusca($("#mf-busca").value, x.m.nome, [x.m.ean, x.m.sku, x.m.codigoReal])
    && (filtroMF === "todos" ? x.cat !== "lancado" && x.cat !== "acabou" : filtroMF === "conf" ? x.conf : filtroMF === "placa" ? x.placa : x.cat === filtroMF));
  // faixa de seções (para ver só a seção em que você está)
  const porSec = {}; base.forEach((x) => { porSec[x.sec] = (porSec[x.sec] || 0) + 1; });
  if (filtroSec !== "todas" && !porSec[filtroSec]) filtroSec = "todas";
  const faixa = $("#mf-secoes"), rolagem = faixa.scrollLeft;
  faixa.innerHTML = base.length ? `<button class="sec ${filtroSec === "todas" ? "sel" : ""}" data-s="todas" type="button">Todas <b>${base.length}</b></button>`
    + SECOES.filter((s) => porSec[s]).map((s) => `<button class="sec ${filtroSec === s ? "sel" : ""}" data-s="${esc(s)}" type="button">${esc(s)} <b>${porSec[s]}</b></button>`).join("") : "";
  faixa.scrollLeft = rolagem;
  faixa.querySelectorAll(".sec").forEach((b) => b.addEventListener("click", () => { filtroSec = b.dataset.s; renderMF(); }));
  const vis = base.filter((x) => filtroSec === "todas" || x.sec === filtroSec);
  const ultimo = metaMF && metaMF.ultimoLote, novaImp = metaMF && (metaMF.importacoes || 0) > 1;
  let html = "";
  SECOES.forEach((s) => {
    const l = vis.filter((x) => x.sec === s).sort((p, q) => (p.m.nome || "").localeCompare(q.m.nome || "", "pt-BR"));
    if (!l.length) return;
    html += `<div class="grupo" style="--c:#5B6B85">${esc(s)}<small>${l.length}</small></div>`;
    l.forEach((x) => { html += cartaoMF(x); });
  });
  const msgFiltro = { placa: ["flag", "Nenhum produto sem placa", "Quando marcar “Falta placa” em um produto, ele aparece aqui."], acabou: ["ban", "Nenhum produto marcado como acabou", "Marque “Acabou” nos produtos para depois desativá-los no site do Mercafacil."] }[filtroMF];
  const buscando = !!$("#mf-busca").value.trim(), tudoLancado = !html && itensMF.length && filtroMF === "todos" && !buscando && cont.lancado > 0;
  lista.innerHTML = html || (msgFiltro && !buscando
    ? `<div class="vazio">${ico(msgFiltro[0])}<b>${msgFiltro[1]}</b><span>${msgFiltro[2]}</span></div>`
    : tudoLancado
    ? `<div class="vazio">${ico("circle-check")}<b>Tudo lançado!</b><span>Nada falta lançar. Toque no ícone verde “Lançados” para ver a lista dos já lançados.</span></div>`
    : `<div class="vazio">${ico(itensMF.length ? "search-x" : "file-spreadsheet")}<b>${itensMF.length ? "Nenhum produto encontrado" : "Nenhuma planilha importada"}</b><span>${itensMF.length ? "Tente outro nome ou código." + (filtroMF === "todos" && cont.lancado ? " Os já lançados ficam no ícone verde “Lançados”." : "") : "No computador, abra “Importar planilha do Mercafacil” e escolha o arquivo."}</span></div>`);
  lista.querySelectorAll(".card").forEach((c) => c.addEventListener("click", (ev) => {
    if (SEL.m.ativo) return alternar("m", c.dataset.id);
    const b = ev.target.closest("button[data-a]");
    if (b) marcarMF(c.dataset.id, b.dataset.a); else abrirConferencia(c.dataset.id);
  }));
  icones();
  pintarSel("m");

  function cartaoMF(x) {
    const m = x.m;
    const cor = x.cat === "acabou" ? "#5B6B85" : x.conf ? "#7B4FD6" : x.cat === "falta" ? "var(--urgente)" : x.cat === "lancado" ? "var(--ok)" : "var(--hoje)";
    const qtd = x.l.reduce((s, i) => s + (i.quantidade || 0), 0);
    const pill = x.cat === "saiu" ? "Saiu da campanha" : x.cat === "acabou" ? "Acabou" : x.cat === "lancado" ? `Lançado · ${qtd} un` : x.conf ? "Confirmar código" : "Falta lançar";
    const dif = x.cat === "lancado" && x.l.some((i) => (i.precoSemClube != null && m.p1 != null && i.precoSemClube !== m.p1) || (i.precoComClube != null && m.p2 != null && i.precoComClube !== m.p2));
    const acoes = x.cat === "saiu" ? "" : `<div class="acoes">`
      + (x.cat !== "acabou" ? `<button class="ac placa ${x.placa ? "on" : ""}" data-a="placa" type="button">${ico("flag")}Falta placa</button>` : "")
      + `<button class="ac acabou ${x.cat === "acabou" ? "on" : ""}" data-a="acabou" type="button">${ico("ban")}${x.cat === "acabou" ? "Acabou · desfazer" : "Acabou"}</button></div>`;
    const foto = fotoMF(m, x.l);
    const thumb = foto ? `<img class="thumb" src="${esc(foto)}" alt="" loading="lazy" onerror="this.classList.add('quebrada')">` : `<div class="thumb ph">${ico("package")}</div>`;
    const chips = `<span class="pill">${pill}</span>`
      + (m.p1 != null && m.p2 != null ? `<span class="chip clube">${precoTexto(m.p1)} → ${precoTexto(m.p2)}</span>` : "")
      + (x.cat === "acabou" ? '<span class="chip aviso">Desativar no site</span>' : "")
      + (x.placa ? '<span class="chip placa">Falta placa</span>' : "")
      + (x.conf ? '<span class="chip conf">EAN igual ao SKU</span>' : "")
      + (novaImp && m.criadoLote === ultimo ? '<span class="chip novo">NOVO</span>' : "")
      + (dif ? '<span class="chip aviso">Preço diferente</span>' : "")
      + (x.cat === "saiu" && x.l.length ? '<span class="chip saiu">Tem lançamento: rever</span>' : "");
    return `<article class="card mf ${x.conf ? "conf" : ""}" data-id="${esc(m.id)}" style="--c:${cor}"><span class="marca">${ico("check")}</span>${thumb}
      <div class="info"><strong>${esc(m.nome)}</strong>
        <div class="meta">SKU <b>${esc(m.sku || "-")}</b>${suspeito(m) ? "" : " · EAN <b>" + esc(m.ean) + "</b>"}</div>
        <div class="chips">${chips}</div>${acoes}</div></article>`;
  }
}
$("#mf-busca").addEventListener("input", renderMF);

// ----- marcas da vistoria: "Falta placa" e "Acabou" (o app não fala com o site do Mercafacil: serve de lista para você) -----
async function marcarMF(id, tipo) {
  const m = itensMF.find((x) => x.id === id); if (!m) return;
  try {
    if (tipo === "placa") await db.collection("mercafacil").doc(id).set({ faltaPlaca: !m.faltaPlaca }, { merge: true });
    else if (m.acabou) await db.collection("mercafacil").doc(id).set({ acabou: false, acabouEm: null }, { merge: true });
    else await marcarAcabou(m);
  } catch (e) { alert("Erro: " + e.message); }
}
// Acabou: o produto vai para a lista "Acabou" e o lançamento dele sai do Painel (fica 24 h no histórico)
async function marcarAcabou(m) {
  const l = lancsDe(m);
  if (l.length && !confirm(`Marcar "${m.nome}" como ACABOU?\n\nO lançamento dele sai do Painel (fica 24 h no histórico) e o produto vai para a lista “Acabou”, para você desativar no site do Mercafacil.`)) return false;
  try {
    const b = db.batch();
    l.forEach((i) => {
      const dados = { ...i }; delete dados.id;
      b.set(db.collection("excluidos").doc(), { em: Date.now(), origId: i.id, dados, mf: null });
      b.delete(db.collection("lancamentos").doc(i.id));
    });
    b.set(db.collection("mercafacil").doc(m.id), { acabou: true, acabouEm: Date.now(), faltaPlaca: false }, { merge: true });
    await b.commit();
    return true;
  } catch (e) { alert("Erro: " + e.message); return false; }
}

// ----- conferência (toque no nome + bipar) -----
let mfConf = null, mfPendente = null, leitorMF = null, travaMF = false;
const dlgMF = $("#dlg-mf");
function avisoMF(t, c) { const el = $("#mf-aviso"); el.textContent = t || ""; el.className = "status " + (c || "") + (t ? "" : " oculto"); }
let tokenMF = 0;
async function pararLeitorMF() {
  const l = leitorMF; leitorMF = null;
  if (l) { try { await l.stop(); } catch (e) {} try { l.clear(); } catch (e) {} }
  $("#mf-leitor").innerHTML = "";
}
async function iniciarLeitorMF() {
  const meu = ++tokenMF;
  await pararLeitorMF(); await pararCamera();
  if (meu !== tokenMF || !dlgMF.open) return;
  travaMF = false; $("#mf-salvar-box").classList.add("oculto");
  // espera o diálogo terminar de aparecer para o leitor medir o tamanho certo
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 250)));
  if (meu !== tokenMF || !dlgMF.open) return;
  const F = Html5QrcodeSupportedFormats;
  const aoLer = (cod) => {
    if (!leitorMF || travaMF) return;
    travaMF = true; beep();
    pararLeitorMF().then(() => conferirCodigo(cod));
  };
  const tentativas = [
    [{ facingMode: "environment" }, { fps: 15, aspectRatio: 1.777778, qrbox: qrboxCam }],
    [{ facingMode: "environment" }, { fps: 10, qrbox: qrboxCam }],
    [null, { fps: 10, qrbox: qrboxCam }]
  ];
  let ultimoErro = null;
  for (const [cam, cfg] of tentativas) {
    if (meu !== tokenMF || !dlgMF.open) return;
    // dentro do diálogo o contêiner encolhia para 0px de largura (e a câmera não aparecia): força largura total
    $("#mf-leitor").style.width = "100%";
    $("#mf-leitor").innerHTML = '<div id="qr-mf" style="width:100%"></div>';
    const inst = new Html5Qrcode("qr-mf", {
      formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF],
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }, verbose: false
    });
    try {
      let alvo = cam;
      if (!alvo) {
        const cams = await Html5Qrcode.getCameras();
        if (!cams || !cams.length) throw new Error("Nenhuma câmera encontrada.");
        const tras = cams.find((c) => /back|traseira|rear|environment/i.test(c.label || ""));
        alvo = (tras || cams[cams.length - 1]).id;
      }
      leitorMF = inst;
      await inst.start(alvo, cfg, aoLer, () => {});
      if (meu !== tokenMF || !dlgMF.open) { await pararLeitorMF(); return; }
      return;
    } catch (e) {
      ultimoErro = e;
      if (leitorMF === inst) leitorMF = null;
      try { await inst.stop(); } catch (x) {}
      try { inst.clear(); } catch (x) {}
      $("#mf-leitor").innerHTML = "";
      await sleep(400);
    }
  }
  if (meu === tokenMF) avisoMF("Não foi possível abrir a câmera (" + ((ultimoErro && (ultimoErro.name || ultimoErro.message)) || ultimoErro) + "). Confira a permissão da câmera ou use “digitar o código”.", "aviso");
}
function abrirConferencia(id) {
  const m = itensMF.find((x) => x.id === id); if (!m) return;
  mfConf = m; mfPendente = null;
  $("#mf-nome").textContent = m.nome;
  const fo = $("#mf-foto"), fsrc = fotoMF(m);
  fo.onerror = () => fo.classList.add("oculto");
  if (fsrc) { fo.src = fsrc; fo.classList.remove("oculto"); } else { fo.removeAttribute("src"); fo.classList.add("oculto"); }
  $("#mf-sec").value = secaoDe(m);
  $("#mf-det").innerHTML = `SKU <b>${esc(m.sku || "-")}</b> · EAN <b>${esc(m.ean || "-")}</b>` + (m.codigoReal ? ` · Código salvo <b>${esc(m.codigoReal)}</b>` : "");
  $("#mf-precos").innerHTML = (m.p1 != null ? `<span class="chip">Sem clube ${brl(m.p1)}</span>` : "") + (m.p2 != null ? `<span class="chip clube">Com clube ${brl(m.p2)}</span>` : "");
  const l = lancsDe(m);
  $("#mf-lancs").innerHTML = l.length ? '<div class="dup-t"><b>Já lançado:</b></div>' + l.sort((a, b) => a.validade.localeCompare(b.validade)).map((i) =>
    `<div class="dup-item"><span>Vence em <b>${fmt(i.validade)}</b> · ${i.quantidade} un</span><button data-id="${i.id}" type="button">${ico("pencil")}Editar</button></div>`).join("") : "";
  $("#mf-lancs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { dlgMF.close(); abrirEdicao(b.dataset.id); }));
  $("#mf-salvar-box").classList.add("oculto"); $("#mf-manual").classList.add("oculto"); $("#mf-cod").value = "";
  $("#mf-limpar").classList.toggle("oculto", !m.codigoReal);
  $("#mf-acoes").classList.toggle("oculto", !!m.saiu);
  if (m.saiu) avisoMF("Este produto saiu da campanha na última planilha." + (l.length ? " Reveja o lançamento acima." : ""), "aviso");
  else if (precisaConfirmar(m)) avisoMF("No Mercafacil este produto está com EAN igual ao SKU. Bipe a embalagem: o app pergunta se quer salvar o código de barras.", "aviso");
  else avisoMF("");
  dlgMF.showModal(); icones();
  if (!m.saiu) iniciarLeitorMF();
}
function conferirCodigo(cod) {
  const m = mfConf, limpo = String(cod).replace(/\D/g, ""), c = soNum(limpo);
  if (!m || !c) return;
  if (casaCodigo(m, limpo)) { dlgMF.close(); abrirLancamentoMF(m, limpo); return; }
  const outro = acharMF(limpo);
  if (outro && outro.id !== m.id) { avisoMF(`❌ Código diferente. O código ${limpo} é do produto “${outro.nome}”, não deste.`, "aviso"); return; }
  if (precisaConfirmar(m)) {
    mfPendente = limpo;
    $("#mf-salvar-txt").textContent = `Salvar o código de barras ${limpo} para “${m.nome}” (que está com EAN e SKU iguais)?`;
    $("#mf-salvar-box").classList.remove("oculto"); avisoMF(""); return;
  }
  avisoMF(`❌ Código diferente (${limpo}). Este não é o código de barras de “${m.nome}” no Mercafacil, ou o produto não está na lista.`, "aviso");
}
$("#mf-bipar").addEventListener("click", () => { avisoMF(""); iniciarLeitorMF(); });
$("#mf-digitar").addEventListener("click", () => { pararLeitorMF(); $("#mf-manual").classList.remove("oculto"); $("#mf-cod").focus(); });
$("#mf-conferir").addEventListener("click", () => conferirCodigo($("#mf-cod").value));
$("#mf-cod").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); conferirCodigo($("#mf-cod").value); } });
$("#mf-nao").addEventListener("click", () => { mfPendente = null; $("#mf-salvar-box").classList.add("oculto"); iniciarLeitorMF(); });
$("#mf-sim").addEventListener("click", async () => {
  if (!mfConf || !mfPendente) return;
  try {
    await db.collection("mercafacil").doc(mfConf.id).set({ codigoReal: mfPendente }, { merge: true });
    mfConf.codigoReal = mfPendente;
    const m = mfConf, cod = mfPendente; dlgMF.close(); abrirLancamentoMF(m, cod);
  } catch (e) { alert("Erro ao salvar o código: " + e.message); }
});
$("#mf-limpar").addEventListener("click", async () => {
  if (!mfConf || !confirm("Apagar o código de barras salvo deste produto?")) return;
  try {
    await db.collection("mercafacil").doc(mfConf.id).update({ codigoReal: firebase.firestore.FieldValue.delete() });
    delete mfConf.codigoReal; abrirConferencia(mfConf.id);
  } catch (e) { alert("Erro: " + e.message); }
});
$("#mf-fechar").addEventListener("click", () => dlgMF.close());
$("#mf-excluir").addEventListener("click", async () => { if (mfConf && (await excluirMFVarios([mfConf.id]))) dlgMF.close(); });
$("#mf-sec").innerHTML = SECOES.map((s) => `<option>${esc(s)}</option>`).join("");
$("#mf-sec").addEventListener("change", async (e) => {
  if (!mfConf) return;
  const v = e.target.value; mfConf.secaoManual = v; renderMF();
  try { await db.collection("mercafacil").doc(mfConf.id).set({ secaoManual: v }, { merge: true }); } catch (err) {}
});
dlgMF.addEventListener("close", () => { tokenMF++; pararLeitorMF(); });

// código conferido: abre o formulário já preenchido (falta só validade e quantidade)
function abrirLancamentoMF(m, cod) {
  limparNovo(); fecharDup(); mfAtual = m;
  $("#leitor").innerHTML = ""; $("#msg").textContent = "";
  $("#form-novo").classList.remove("oculto");
  $("#n-codigo").value = cod; $("#n-nome").value = (m.nome || "").toUpperCase();
  $("#n-p1").value = precoTexto(m.p1); $("#n-p2").value = precoTexto(m.p2);
  ultimoBuscado = cod; autoPreenchido = true;
  document.querySelector('.nav[data-aba="bipar"]').click();
  mostrarMFInfo(m);
  preencher(cod);
  $("#n-validade").focus();
}

// ----- importação da planilha -----
let importacao = null, importacaoFotos = null;
const setImp = (t, c) => { const el = $("#mf-import-msg"); el.textContent = t || ""; el.className = "status " + (c || "") + (t ? "" : " oculto"); };
function carregarXLSX() {
  return new Promise((ok, err) => {
    if (window.XLSX) return ok();
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    s.onload = ok; s.onerror = () => err(new Error("Não consegui carregar o leitor de Excel (sem internet?)."));
    document.head.appendChild(s);
  });
}
const numPreco = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : lerPreco(v));
$("#mf-escolher").addEventListener("click", () => $("#mf-arq").click());
$("#mf-arq").addEventListener("change", (ev) => { const f = ev.target.files[0]; ev.target.value = ""; if (f) importarArquivo(f); });

// Um botão só: o app olha as colunas e descobre se é a planilha de produtos ou a de fotos
function tipoPlanilha(rows) {
  const topo = rows.slice(0, 10), tem = (nome) => topo.some((r) => r.some((c) => norm(c) === nome));
  if (tem("sku") && tem("ean")) return "produtos";
  if (tem("imagem") && tem("codigo")) return "fotos";
  return tem("sku") ? "produtos" : null;
}
async function importarArquivo(f) {
  importacao = null; importacaoFotos = null; $("#mf-previa").innerHTML = ""; setImp("Lendo a planilha...");
  try {
    await carregarXLSX();
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const tipo = tipoPlanilha(rows);
    if (tipo === "produtos") return lerPlanilha(f, rows);
    if (tipo === "fotos") return lerFotos(f, rows);
    throw new Error("Não reconheci esta planilha. Use a de produtos da campanha (colunas SKU, EAN, Preço 1 e Preço 2) ou a de fotos (colunas Código e Imagem).");
  } catch (e) { setImp("Erro: " + e.message, "aviso"); }
}

async function lerPlanilha(f, rows) {
  importacao = null; importacaoFotos = null; $("#mf-previa").innerHTML = ""; setImp("Lendo a planilha de produtos...");
  try {
    const h = rows.findIndex((r, i) => i < 10 && r.some((c) => norm(c) === "sku"));
    if (h < 0) throw new Error("Não achei a coluna SKU. Esta é a planilha de campanha do Mercafacil?");
    const cab = rows[h].map(norm), col = (...n) => cab.findIndex((c) => n.includes(c));
    const ix = { nome: col("nome produto", "nome do produto", "produto"), sku: col("sku"), ean: col("ean"), camp: col("nome campanha", "campanha"), p1: col("preco 1"), p2: col("preco 2") };
    const rot = { nome: "Nome produto", sku: "SKU", ean: "EAN", p1: "Preço 1", p2: "Preço 2" };
    const faltam = Object.keys(rot).filter((k) => ix[k] < 0).map((k) => rot[k]);
    if (faltam.length) throw new Error("Faltam colunas na planilha: " + faltam.join(", ") + ".");
    const mapa = new Map(); let lidas = 0, semCodigo = 0;
    rows.slice(h + 1).forEach((r) => {
      if (!r.some((c) => String(c).trim() !== "")) return;
      lidas++;
      const sku = String(r[ix.sku] ?? "").trim().replace(/\.0$/, "");
      const ean = String(r[ix.ean] ?? "").trim().replace(/\D/g, "");
      if (!sku && !ean) { semCodigo++; return; }
      const id = (sku || ean).replace(/[\/\s]/g, "_");
      mapa.set(id, { id, sku, ean, nome: String(r[ix.nome] ?? "").trim(), campanha: ix.camp >= 0 ? String(r[ix.camp] ?? "").trim() : "", p1: numPreco(r[ix.p1]), p2: numPreco(r[ix.p2]) });
    });
    if (!mapa.size) throw new Error("A planilha não tem produtos.");
    const antigos = new Map(itensMF.map((m) => [m.id, m]));
    const novos = [], iguais = [], mudou = [], voltaram = [], saiu = [];
    mapa.forEach((n) => {
      const o = antigos.get(n.id);
      if (!o) { novos.push(n); return; }
      if (o.saiu) voltaram.push(n);
      const mot = [];
      if (o.p1 !== n.p1 || o.p2 !== n.p2) mot.push(`preço ${brlN(o.p1)}/${brlN(o.p2)} → ${brlN(n.p1)}/${brlN(n.p2)}`);
      if (o.ean !== n.ean) mot.push(`EAN ${o.ean || "-"} → ${n.ean || "-"}`);
      if (mot.length) mudou.push({ n, motivo: mot.join("; ") }); else if (!o.saiu) iguais.push(n);
    });
    itensMF.filter((m) => !m.saiu && !mapa.has(m.id)).forEach((m) => saiu.push(m));
    importacao = { mapa, antigos, novos, iguais, mudou, voltaram, saiu, arquivo: f.name };
    setImp(`Planilha lida: ${lidas} linhas, ${mapa.size} produtos únicos` + (lidas - mapa.size - semCodigo > 0 ? `, ${lidas - mapa.size - semCodigo} linhas repetidas ignoradas` : "") + (semCodigo ? `, ${semCodigo} sem SKU/EAN ignoradas` : "") + ".", "ok");
    previaImport();
  } catch (e) { setImp("Erro: " + e.message, "aviso"); }
}
function previaImport() {
  const imp = importacao; if (!imp) return;
  const G = [
    ["novos", "novo(s) produto(s) adicionado(s)", "var(--ok)", (n) => n.nome],
    ["voltaram", "voltou/voltaram para a campanha", "var(--azul)", (n) => n.nome],
    ["mudou", "com mudança de preço ou código", "var(--urgente)", (x) => x.n.nome + " — " + x.motivo],
    ["saiu", "saiu/saíram da campanha", "var(--hoje)", (m) => m.nome + (lancsDe(m).length ? " (TEM LANÇAMENTO: rever)" : " (sai da lista)")]
  ];
  const mudancas = G.reduce((s, g) => s + imp[g[0]].length, 0);
  let html = G.filter((g) => imp[g[0]].length).map(([k, t, cor, f]) =>
    `<details class="pg" style="--c:${cor}" ${k === "novos" || k === "saiu" ? "open" : ""}><summary><b>${imp[k].length}</b> ${t}</summary><ul>${imp[k].map((x) => `<li>${esc(f(x))}</li>`).join("")}</ul></details>`).join("");
  html += `<p class="nota">${imp.iguais.length} produto(s) já cadastrado(s), sem mudança.</p>`;
  html += mudancas
    ? `<button id="mf-confirmar" class="btn-grande" type="button"><i data-lucide="check"></i>Confirmar importação</button><button id="mf-cancelar" class="btn-link" type="button">Cancelar</button>`
    : `<p class="status ok">Nenhuma novidade: todos os produtos já estão cadastrados.</p>`;
  $("#mf-previa").innerHTML = html; icones();
  const c = $("#mf-confirmar"); if (c) c.addEventListener("click", confirmarImportacao);
  const x = $("#mf-cancelar"); if (x) x.addEventListener("click", () => { importacao = null; $("#mf-previa").innerHTML = ""; setImp(""); });
}
async function confirmarImportacao() {
  const imp = importacao; if (!imp) return;
  if (imp.saiu.length > 5 && imp.saiu.length >= imp.antigos.size * 0.5 && !confirm(`${imp.saiu.length} produtos vão sair da campanha. Esta é mesmo a planilha da campanha certa?`)) return;
  const btn = $("#mf-confirmar"); btn.disabled = true; btn.textContent = "Importando...";
  try {
    const lote = new Date().toISOString(), ops = [], col = db.collection("mercafacil");
    const base = (n) => ({ sku: n.sku, ean: n.ean, nomeMF: n.nome, p1: n.p1, p2: n.p2, campanha: n.campanha, saiu: false, atualizadoLote: lote });
    imp.novos.forEach((n) => ops.push([col.doc(n.id), { ...base(n), nome: n.nome, criadoLote: lote }]));
    imp.mudou.concat(imp.voltaram.map((n) => ({ n }))).forEach(({ n }) => {
      const o = imp.antigos.get(n.id);
      ops.push([col.doc(n.id), { ...base(n), ...(o && o.nomeEditado ? {} : { nome: n.nome }) }]);
    });
    imp.saiu.forEach((m) => ops.push([col.doc(m.id), lancsDe(m).length ? { saiu: true, saiuLote: lote } : null]));
    const vistos = new Map(); ops.forEach(([r, d]) => { const p = vistos.get(r.path); vistos.set(r.path, [r, d === null ? null : { ...(p && p[1] ? p[1] : {}), ...d }]); });
    const final = [...vistos.values()];
    for (let i = 0; i < final.length; i += 400) {
      const b = db.batch(); final.slice(i, i + 400).forEach(([r, d]) => (d === null ? b.delete(r) : b.set(r, d, { merge: true }))); await b.commit();
    }
    await db.collection("meta").doc("mercafacil").set({ ultimoLote: lote, importadoEm: lote, importacoes: ((metaMF && metaMF.importacoes) || 0) + 1, arquivo: imp.arquivo, total: imp.mapa.size }, { merge: true });
    setImp(`✔ Importado: ${imp.novos.length} novo(s), ${imp.mudou.length} alterado(s), ${imp.voltaram.length} que voltou(aram), ${imp.saiu.length} saída(s) da campanha (${imp.saiu.filter((m) => !lancsDe(m).length).length} removida(s) da lista).` + (imp.novos.length ? " Para as fotos dos novos, importe a planilha de fotos (mesmo botão)." : ""), "ok");
    importacao = null; $("#mf-previa").innerHTML = "";
  } catch (e) { setImp("Erro ao importar: " + e.message, "aviso"); btn.disabled = false; btn.textContent = "Confirmar importação"; }
}

// ----- importação da planilha de fotos (ofertas do aplicativo): só entram os produtos que já estão na lista -----
const semZeros = (c) => String(c ?? "").trim().replace(/\.0$/, "").replace(/^0+/, "");
async function lerFotos(f, rows) {
  importacao = null; importacaoFotos = null; $("#mf-previa").innerHTML = ""; setImp("Lendo a planilha de fotos...");
  try {
    if (!itensMF.length) throw new Error("Esta é a planilha de FOTOS. Antes dela, falta importar a planilha de PRODUTOS da campanha (a que tem SKU e preços). Importe a de produtos primeiro e depois escolha esta de novo.");
    const h = rows.findIndex((r, i) => i < 10 && r.some((c) => norm(c) === "imagem") && r.some((c) => norm(c) === "codigo"));
    if (h < 0) throw new Error("Não achei as colunas Código e Imagem. Esta é a planilha de ofertas do aplicativo?");
    const cab = rows[h].map(norm), ic = cab.indexOf("codigo"), ii = cab.indexOf("imagem");
    const mapa = new Map();
    rows.slice(h + 1).forEach((r) => {
      const cod = semZeros(r[ic]), url = String(r[ii] ?? "").trim();
      if (cod && !mapa.has(cod)) mapa.set(cod, /^https?:\/\//i.test(url) ? url : "");
    });
    if (!mapa.size) throw new Error("A planilha não tem produtos.");
    const mudar = [], iguais = [], sem = [], usados = new Set();
    itensMF.filter((m) => !m.saiu).forEach((m) => {
      const k = semZeros(m.sku), url = mapa.get(k);
      if (mapa.has(k)) usados.add(k);
      if (!url) { if (!m.imgMF) sem.push(m); return; }
      if (m.img === url && m.imgMF) iguais.push(m); else mudar.push([m, url]);
    });
    importacaoFotos = { mudar, iguais, sem, ignorados: mapa.size - usados.size };
    setImp(`Planilha de fotos lida: ${mapa.size} códigos. ${mudar.length + iguais.length} produto(s) da rebaixa com foto; ${importacaoFotos.ignorados} de outras campanhas ignorados (nada deles é salvo).`, "ok");
    previaFotos();
  } catch (e) { setImp("Erro: " + e.message, "aviso"); }
}
function previaFotos() {
  const f = importacaoFotos; if (!f) return;
  let html = f.sem.length ? `<details class="pg" style="--c:var(--hoje)"><summary><b>${f.sem.length}</b> produto(s) sem foto nesta planilha</summary><ul>${f.sem.map((m) => `<li>${esc(m.nome)}</li>`).join("")}</ul></details>` : "";
  html += f.mudar.length
    ? `<button id="mf-confirmar-fotos" class="btn-grande" type="button"><i data-lucide="check"></i>Salvar ${f.mudar.length} foto(s)</button><button id="mf-cancelar-fotos" class="btn-link" type="button">Cancelar</button>`
    : `<p class="status ok">Nenhuma foto nova: tudo já está atualizado.</p>`;
  $("#mf-previa").innerHTML = html; icones();
  const c = $("#mf-confirmar-fotos"); if (c) c.addEventListener("click", confirmarFotos);
  const x = $("#mf-cancelar-fotos"); if (x) x.addEventListener("click", () => { importacaoFotos = null; $("#mf-previa").innerHTML = ""; setImp(""); });
}
async function confirmarFotos() {
  const f = importacaoFotos; if (!f) return;
  const btn = $("#mf-confirmar-fotos"); btn.disabled = true; btn.textContent = "Salvando...";
  try {
    const col = db.collection("mercafacil");
    for (let k = 0; k < f.mudar.length; k += 400) {
      const b = db.batch();
      f.mudar.slice(k, k + 400).forEach(([m, url]) => b.set(col.doc(m.id), { img: url, imgMF: true }, { merge: true }));
      await b.commit();
    }
    setImp(`✔ ${f.mudar.length} foto(s) salva(s).`, "ok");
    importacaoFotos = null; $("#mf-previa").innerHTML = "";
  } catch (e) { setImp("Erro ao salvar as fotos: " + e.message, "aviso"); btn.disabled = false; btn.textContent = "Salvar fotos"; }
}

// ---------- Botão instalar ----------
let promptInstalar = null;
const jaInstalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
if (!jaInstalado()) $("#btn-instalar").classList.remove("oculto");
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptInstalar = e; });
window.addEventListener("appinstalled", () => $("#btn-instalar").classList.add("oculto"));
$("#btn-instalar").addEventListener("click", async () => {
  if (promptInstalar) { promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; return; }
  alert(/iphone|ipad|ipod/i.test(navigator.userAgent)
    ? "No iPhone: toque em Compartilhar e depois em 'Adicionar à Tela de Início'."
    : "Toque no menu ⋮ do navegador e escolha 'Instalar app' ou 'Adicionar à tela inicial'.");
});

// ---------- PWA ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").then((r) => r.update()).catch(() => {}));
  let rec = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (rec || !navigator.serviceWorker.controller) return; rec = true; location.reload(); });
}
icones();
