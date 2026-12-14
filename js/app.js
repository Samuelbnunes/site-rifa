// Controle interno da rifa Aurée: marca números vendidos e grava data/rifas.json pela API do GitHub.
// Nunca guardar nome/telefone de comprador (repo público — LGPD). O token nunca vai para código ou URL.

const REPO = 'Samuelbnunes/site-rifa';
const BRANCH = 'main';
const ARQUIVO = 'data/rifas.json';
const API = `https://api.github.com/repos/${REPO}`;
const CHAVE_TOKEN = 'auree-rifa-token';
const TZ = 'America/Sao_Paulo';
const NUMEROS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));

const IMAGENS = {
  masculina: { base: 'assets/produtos-masculino', w: 585, h: 162 },
  feminina: { base: 'assets/produtos-feminino', w: 515, h: 150 },
};

const state = {
  raw: null, // JSON como veio do repositório
  sha: null, // só existe quando lido pela API
  vendidos: new Map(), // id -> Set (estado salvo)
  pendentes: new Map(), // id -> Map(numero -> vendido desejado)
  ocupado: false,
  ativa: null,
};

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------------- Token ---------------- */

let tokenMemoria = ''; // usado quando o navegador bloqueia o localStorage

function lerToken() {
  try {
    return localStorage.getItem(CHAVE_TOKEN) || tokenMemoria;
  } catch {
    return tokenMemoria;
  }
}

/** Retorna false se o token só ficou em memória. */
function gravarToken(token) {
  tokenMemoria = token;
  try {
    if (token) localStorage.setItem(CHAVE_TOKEN, token);
    else localStorage.removeItem(CHAVE_TOKEN);
    return true;
  } catch {
    return false;
  }
}

/* ---------------- GitHub ---------------- */

class ErroAPI extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

async function api(caminho, token, opcoes = {}) {
  const r = await fetch(API + caminho, {
    ...opcoes,
    cache: 'no-store', // a API manda max-age=60; sem isso o sha pode vir velho
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroAPI(r.status, corpo.message || `HTTP ${r.status}`);
  return corpo;
}

const deBase64 = (b64) => new TextDecoder('utf-8').decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
const paraBase64 = (texto) => btoa(Array.from(new TextEncoder().encode(texto), (b) => String.fromCharCode(b)).join(''));

const limiteDeUso = (e) => e.status === 429 || (e.status === 403 && /rate limit/i.test(e.message));
const erroDeToken = (e) => e instanceof ErroAPI && !limiteDeUso(e) && [401, 403].includes(e.status);
const erroDeSha = (e) => e instanceof ErroAPI && (e.status === 409 || (e.status === 422 && /sha/i.test(e.message)));

function descreverErro(e) {
  if (e instanceof ErroAPI) {
    if (limiteDeUso(e)) return 'Limite de uso do GitHub atingido. Tente de novo em alguns minutos.';
    if (erroDeToken(e)) return 'Token inválido ou sem permissão.';
    return `Erro do GitHub (${e.status}): ${e.message}`;
  }
  if (e instanceof TypeError) return 'Sem conexão. Verifique a internet e tente de novo.';
  return e.message;
}

/* ---------------- Dados ---------------- */

function interpretar(texto) {
  const raw = JSON.parse(texto.replace(/^﻿/, ''));
  if (!Array.isArray(raw?.rifas) || !raw.rifas.every((r) => /^[a-z0-9-]+$/.test(r?.id) && Array.isArray(r.vendidos))) {
    throw new Error('data/rifas.json está em formato inesperado.');
  }
  return raw;
}

async function buscarRemoto(token) {
  if (token) {
    const arq = await api(`/contents/${ARQUIVO}?ref=${BRANCH}`, token);
    return { raw: interpretar(deBase64(arq.content)), sha: arq.sha };
  }
  const r = await fetch(`${ARQUIVO}?v=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Não foi possível carregar os números (HTTP ${r.status}).`);
  return { raw: interpretar(await r.text()), sha: null };
}

/** Troca o estado salvo e mantém por cima só as pendências que ainda mudam algo. */
function aplicar({ raw, sha }) {
  const chave = (d) => JSON.stringify(d.rifas.map((r) => [r.id, r.titulo]));
  const mesmasRifas = state.raw && chave(state.raw) === chave(raw);
  state.raw = raw;
  state.sha = sha;
  state.vendidos = new Map(raw.rifas.map((r) => [r.id, new Set(r.vendidos.filter((n) => NUMEROS.includes(n)))]));
  for (const [id, mapa] of state.pendentes) {
    for (const [n, vendido] of mapa) {
      if (!state.vendidos.has(id) || state.vendidos.get(id).has(n) === vendido) mapa.delete(n);
    }
  }
  if (!mesmasRifas) montar();
}

/** Carrega a versão mais recente. Se o token falhar, mostra o arquivo publicado em só leitura. */
async function carregar() {
  const token = lerToken();
  try {
    aplicar(await buscarRemoto(token));
    avisar('');
    return true;
  } catch (e) {
    avisar(descreverErro(e));
    if (token) {
      // Não usar o arquivo do Pages por cima de um estado mais novo já carregado pela API.
      if (!state.raw) await buscarRemoto('').then(aplicar).catch(() => {});
      if (erroDeToken(e)) {
        state.sha = null;
        abrirModal(descreverErro(e));
      }
    }
    return false;
  } finally {
    pintar();
  }
}

/* ---------------- Edição ---------------- */

const podeEditar = () => Boolean(lerToken() && state.sha) && !state.ocupado;
const vendidoSalvo = (id, n) => state.vendidos.get(id).has(n);
const vendidoAtual = (id, n) => state.pendentes.get(id)?.get(n) ?? vendidoSalvo(id, n);
const totalPendentes = () => [...state.pendentes.values()].reduce((s, m) => s + m.size, 0);

function alternar(id, n) {
  if (!podeEditar()) return;
  if (!state.pendentes.has(id)) state.pendentes.set(id, new Map());
  const mapa = state.pendentes.get(id);
  const novo = !vendidoAtual(id, n);
  if (novo === vendidoSalvo(id, n)) mapa.delete(n);
  else mapa.set(n, novo);
  pintar();
}

/* ---------------- Salvar ---------------- */

function isoAgoraSP() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}-03:00`;
}

function montarCommit() {
  const raw = structuredClone(state.raw);
  raw.atualizadoEm = isoAgoraSP();
  const partes = [];
  for (const r of raw.rifas) {
    r.vendidos = NUMEROS.filter((n) => vendidoAtual(r.id, n));
    const mudancas = [...(state.pendentes.get(r.id) ?? [])].sort(([a], [b]) => a.localeCompare(b));
    if (!mudancas.length) continue;
    const sinais = [
      ...mudancas.filter(([, v]) => v).map(([n]) => `+${n}`),
      ...mudancas.filter(([, v]) => !v).map(([n]) => `−${n}`),
    ];
    const curto = { masculina: 'masc', feminina: 'fem' }[r.id] ?? r.id;
    partes.push(`${sinais.join(' ')} (${curto})`);
  }
  // 2 espaços; listas de números numa linha só para o diff ficar legível.
  const json = JSON.stringify(raw, null, 2).replace(
    /\[\n\s*((?:"\d{2}"(?:,\n\s*)?)+)\n\s*\]/g,
    (_, dentro) => `[${dentro.replace(/,\n\s*/g, ', ')}]`,
  ) + '\n';
  return { raw, json, mensagem: `Atualiza vendidos: ${partes.join('; ')}` };
}

async function salvar() {
  if (!podeEditar() || !totalPendentes()) return;
  const token = lerToken();
  const { raw, json, mensagem } = montarCommit();
  ocupar(true);
  avisar('');
  try {
    const resposta = await api(`/contents/${ARQUIVO}`, token, {
      method: 'PUT',
      body: JSON.stringify({ message: mensagem, content: paraBase64(json), sha: state.sha, branch: BRANCH }),
    });
    state.pendentes.clear();
    aplicar({ raw, sha: resposta.content.sha });
    toast('Salvo!');
  } catch (e) {
    if (erroDeSha(e)) {
      if (await carregar()) {
        avisar(totalPendentes()
          ? 'Alguém salvou antes; suas alterações foram reaplicadas — confira e salve de novo.'
          : 'Alguém salvou antes e suas alterações já estão lá. Nada a salvar.');
      }
    } else if (erroDeToken(e) || (e instanceof ErroAPI && e.status === 404)) {
      avisar('Token inválido ou sem permissão. Suas alterações continuam pendentes.');
      abrirModal('Token inválido ou sem permissão.');
    } else {
      avisar(`${descreverErro(e)} Suas alterações continuam pendentes.`);
    }
  } finally {
    ocupar(false);
  }
}

function descartar() {
  state.pendentes.clear();
  avisar('');
  pintar();
}

async function recarregar() {
  ocupar(true);
  const ok = await carregar();
  ocupar(false);
  if (ok) toast('Versão mais recente carregada.');
}

function ocupar(sim) {
  state.ocupado = sim;
  $('#salvar').textContent = sim ? 'Aguarde…' : 'Salvar';
  for (const id of ['salvar', 'descartar', 'recarregar', 'config', 'ativar']) $(`#${id}`).disabled = sim;
  pintar();
}

/* ---------------- Render ---------------- */

function htmlRifa(r) {
  const img = IMAGENS[r.id];
  const titulo = esc(r.titulo || r.id);
  return `
  <section class="rifa rifa--${r.id}" id="${r.id}" role="tabpanel" aria-labelledby="aba-${r.id}" data-id="${r.id}">
    <div class="rifa__in">
      ${img ? `<picture class="rifa__produtos">
        <source srcset="${img.base}.webp" type="image/webp">
        <img src="${img.base}.jpg" width="${img.w}" height="${img.h}" decoding="async" alt="Perfumes da ${titulo}">
      </picture>` : ''}
      <div class="brilho"><div class="painel rifa__cabeca"><h2 class="rifa__titulo ouro-texto">${titulo}</h2></div></div>
      <div class="progresso">
        <p class="progresso__texto" data-texto></p>
        <div class="progresso__barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Vendidos na ${titulo}"><span class="progresso__vendido"></span></div>
      </div>
      <div class="painel painel--grade">
        <div class="grade" role="group" aria-label="Números da ${titulo}">
          ${NUMEROS.map((n, i) => `<button type="button" class="num" data-n="${n}" tabindex="${i ? -1 : 0}">${n}</button>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

function montar() {
  const { rifas } = state.raw;
  $('#abas').innerHTML = rifas.map((r) => `
    <button type="button" role="tab" id="aba-${r.id}" aria-controls="${r.id}" data-aba="${r.id}">${esc(String(r.titulo || r.id).replace(/^Rifa\s+/i, ''))}</button>`).join('');
  $('#rifas-lista').innerHTML = rifas.map(htmlRifa).join('');
  const hash = location.hash.slice(1);
  ativarAba(rifas.some((r) => r.id === hash) ? hash : rifas[0]?.id, false);
}

function pintar() {
  const temToken = Boolean(lerToken());
  const editavel = podeEditar();
  document.body.classList.toggle('somente-leitura', !editavel);
  $('#modo').textContent = editavel || state.ocupado ? 'Edição ativada' : 'Somente leitura';
  $('#ativar').hidden = Boolean(temToken && state.sha) || (temToken && state.ocupado);

  const qtd = totalPendentes();
  $('#pendentes').hidden = !qtd;
  $('#pendentes-texto').textContent = `${qtd} ${qtd === 1 ? 'alteração não salva' : 'alterações não salvas'}`;
  $('#salvar').disabled = !editavel;
  if (!state.raw) return;

  for (const r of state.raw.rifas) {
    const sec = document.getElementById(r.id);
    let vendidos = 0;
    for (const btn of $$('.num', sec)) {
      const n = btn.dataset.n;
      const vendido = vendidoAtual(r.id, n);
      const alterado = Boolean(state.pendentes.get(r.id)?.has(n));
      if (vendido) vendidos++;
      btn.classList.toggle('num--vendido', vendido);
      btn.classList.toggle('num--alterado', alterado);
      btn.setAttribute('aria-pressed', String(vendido));
      btn.setAttribute('aria-disabled', String(!editavel));
      btn.setAttribute('aria-label', `Número ${n}, ${vendido ? 'vendido' : 'livre'}${alterado ? ', alteração não salva' : ''}`);
    }
    const texto = `${vendidos} ${vendidos === 1 ? 'vendido' : 'vendidos'} · ${100 - vendidos} ${vendidos === 99 ? 'livre' : 'livres'}`;
    $('[data-texto]', sec).textContent = texto;
    const barra = $('.progresso__barra', sec);
    barra.setAttribute('aria-valuenow', vendidos);
    barra.setAttribute('aria-valuetext', texto);
    barra.firstElementChild.style.width = `${vendidos}%`;
  }

  const at = $('#atualizado');
  const quando = new Date(state.raw.atualizadoEm);
  at.hidden = Number.isNaN(quando.getTime());
  if (!at.hidden) {
    const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
    const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
    at.textContent = `Atualizado em ${fmt.format(quando)} às ${hora.format(quando)}`;
  }
}

/* ---------------- Abas e teclado ---------------- */

function ativarAba(id, atualizarHash = true) {
  if (!id) return;
  state.ativa = id;
  for (const b of $$('[data-aba]')) {
    const on = b.dataset.aba === id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const s of $$('.rifa')) s.classList.toggle('ativa', s.id === id);
  if (atualizarHash) history.replaceState(null, '', `#${id}`);
}

function focarCelula(btn) {
  for (const b of $$('.num', btn.parentElement)) b.tabIndex = -1;
  btn.tabIndex = 0;
  btn.focus({ preventScroll: false });
}

function navegarGrade(e) {
  const btn = e.target.closest('.num');
  if (!btn) return;
  const celulas = $$('.num', btn.parentElement);
  const i = celulas.indexOf(btn);
  const cols = getComputedStyle(btn.parentElement).gridTemplateColumns.split(' ').length;
  const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: 99 }[e.key];
  if (alvo === undefined) return;
  e.preventDefault();
  focarCelula(celulas[Math.max(0, Math.min(99, alvo))]);
}

/* ---------------- Avisos e modal ---------------- */

function avisar(msg) {
  const el = $('#aviso');
  el.textContent = msg;
  el.hidden = !msg;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('visivel');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visivel'), 3500);
}

const statusModal = (msg) => { $('#modal-status').textContent = msg; };

function abrirModal(msg = '') {
  const modal = $('#modal');
  $('#token').value = '';
  $('#token').placeholder = lerToken() ? 'Token salvo (cole outro para trocar)' : 'github_pat_…';
  statusModal(msg);
  if (!modal.open) modal.showModal();
}

const tokenDigitado = () => $('#token').value.trim();

async function testarToken() {
  const token = tokenDigitado() || lerToken();
  if (!token) return statusModal('Cole um token primeiro.');
  statusModal('Testando…');
  try {
    // Criar o blob vazio exige permissão de escrita e não muda nada no repositório.
    await api('/git/blobs', token, { method: 'POST', body: JSON.stringify({ content: '', encoding: 'utf-8' }) });
    statusModal('Token válido, com permissão de escrita.');
  } catch (e) {
    statusModal(erroDeToken(e) || e.status === 404 ? 'Token inválido ou sem permissão.' : descreverErro(e));
  }
}

async function salvarToken() {
  const token = tokenDigitado();
  if (!token) return statusModal('Cole um token primeiro.');
  const persistiu = gravarToken(token);
  $('#modal').close();
  ocupar(true);
  const ok = await carregar();
  ocupar(false);
  if (ok) toast(persistiu ? 'Edição ativada.' : 'Edição ativada só até fechar a página (o navegador bloqueou o armazenamento).');
}

function esquecerToken() {
  if (totalPendentes() && !confirm('Descartar as alterações não salvas e esquecer o token?')) return;
  gravarToken('');
  state.sha = null;
  state.pendentes.clear();
  avisar('');
  $('#token').value = '';
  $('#token').placeholder = 'github_pat_…';
  statusModal('Token apagado deste navegador.');
  pintar();
}

/* ---------------- Início ---------------- */

$('#rifas-lista').addEventListener('click', (e) => {
  const btn = e.target.closest('.num');
  if (!btn) return;
  focarCelula(btn);
  alternar(btn.closest('.rifa').dataset.id, btn.dataset.n);
});
$('#rifas-lista').addEventListener('keydown', navegarGrade);
$('#abas').addEventListener('click', (e) => {
  const b = e.target.closest('[data-aba]');
  if (b) ativarAba(b.dataset.aba);
});
$('#abas').addEventListener('keydown', (e) => {
  const bs = $$('[data-aba]');
  const i = bs.findIndex((b) => b.dataset.aba === state.ativa);
  const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: bs.length - 1 }[e.key];
  if (alvo === undefined) return;
  e.preventDefault();
  const b = bs[(alvo + bs.length) % bs.length];
  ativarAba(b.dataset.aba);
  b.focus();
});

$('#salvar').addEventListener('click', salvar);
$('#descartar').addEventListener('click', descartar);
$('#recarregar').addEventListener('click', recarregar);
$('#config').addEventListener('click', () => abrirModal());
$('#ativar').addEventListener('click', () => abrirModal());
$('#token-salvar').addEventListener('click', salvarToken);
$('#token-testar').addEventListener('click', testarToken);
$('#token-esquecer').addEventListener('click', esquecerToken);
$('#modal-fechar').addEventListener('click', () => $('#modal').close());
$('#token').addEventListener('keydown', (e) => { if (e.key === 'Enter') salvarToken(); });

addEventListener('beforeunload', (e) => {
  if (totalPendentes()) e.preventDefault();
});
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--barra-h', `${$('#pendentes').offsetHeight}px`);
}).observe($('#pendentes'));

ocupar(true);
carregar().finally(() => ocupar(false));
