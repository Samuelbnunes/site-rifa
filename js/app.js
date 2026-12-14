// Rifa Aurée Parfums — carga dos dados, render, seleção, WhatsApp, countdown e modo admin.
// Única fonte de verdade: data/rifas.json. Nada de nome/telefone de comprador aqui (LGPD).

const DATA_URL = 'data/rifas.json';
const TZ = 'America/Sao_Paulo';
const OFFSET_SP = '-03:00'; // Brasil sem horário de verão desde 2019
const WHATSAPP_RESERVA = '5554994726827'; // usado só se o JSON não carregar (mesmo número do rodapé)
const NUMEROS = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const RE_NUM = /^\d{2}$/;

const IMAGENS = {
  masculina: { base: 'assets/produtos-masculino', w: 585, h: 162 },
  feminina: { base: 'assets/produtos-feminino', w: 515, h: 150 },
};

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const params = new URLSearchParams(location.search);
const ADMIN = params.get('admin') === '1';
// ?agora=2026-12-21T10:00 simula outro instante (só para testes locais).
const AGORA_FAKE = params.get('agora') ? new Date(params.get('agora') + (/[zZ]|[+-]\d\d:\d\d$/.test(params.get('agora')) ? '' : OFFSET_SP)) : null;

const state = {
  dados: null,
  falhou: false,
  encerrado: false,
  ativa: null,
  selecao: new Map(), // id -> Set de números
  perfume: new Map(), // id -> nome do perfume ('' = a definir)
  adminSujo: false,
};

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const moeda = (v) => brl.format(v).replace(/\u00a0/g, ' ');
const agora = () => (AGORA_FAKE && !Number.isNaN(+AGORA_FAKE) ? new Date(AGORA_FAKE) : new Date());

/* ---------------- Dados ---------------- */

async function buscarDados() {
  const r = await fetch(`${DATA_URL}?v=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return validar(await r.json());
}

function listaNumeros(lista, rotulo) {
  const out = new Set();
  if (lista == null) return out;
  if (!Array.isArray(lista)) {
    console.warn(`[rifas.json] ${rotulo} não é lista; ignorado.`);
    return out;
  }
  for (const n of lista) {
    if (typeof n === 'string' && RE_NUM.test(n)) out.add(n);
    else console.warn(`[rifas.json] ${rotulo}: número inválido ignorado →`, n);
  }
  return out;
}

function validar(raw) {
  if (!raw || !Array.isArray(raw.rifas)) throw new Error('rifas.json sem a lista "rifas"');
  const rifas = raw.rifas
    .filter((r) => r && typeof r.id === 'string' && /^[a-z0-9-]+$/.test(r.id))
    .map((r) => {
      const vendidos = listaNumeros(r.vendidos, `${r.id}.vendidos`);
      const reservados = listaNumeros(r.reservados, `${r.id}.reservados`);
      for (const n of reservados) {
        if (vendidos.has(n)) {
          console.warn(`[rifas.json] ${r.id}: ${n} está em vendidos e reservados; ignorado em reservados.`);
          reservados.delete(n);
        }
      }
      let sorteado = r.numeroSorteado ?? null;
      if (sorteado !== null && !(typeof sorteado === 'string' && RE_NUM.test(sorteado))) {
        console.warn(`[rifas.json] ${r.id}.numeroSorteado inválido ignorado →`, sorteado);
        sorteado = null;
      }
      return {
        id: r.id,
        titulo: String(r.titulo || r.id),
        ganhadorTexto: typeof r.ganhadorTexto === 'string' ? r.ganhadorTexto : '',
        perfumes: Array.isArray(r.perfumes) ? r.perfumes.filter((p) => typeof p === 'string' && p.trim()) : [],
        vendidos,
        reservados,
        numeroSorteado: sorteado,
      };
    });

  const whatsapp = String(raw.whatsapp ?? '');
  const data = typeof raw.dataSorteio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dataSorteio) ? raw.dataSorteio : null;
  const hora = typeof raw.horaSorteio === 'string' && /^\d{2}:\d{2}$/.test(raw.horaSorteio) ? raw.horaSorteio : null;
  if (!/^\d{10,15}$/.test(whatsapp)) console.warn('[rifas.json] whatsapp inválido; usando o padrão.');
  if (!data) console.warn('[rifas.json] dataSorteio ausente/inválida; contagem oculta.'); // TODO se faltar

  return {
    raw,
    atualizadoEm: typeof raw.atualizadoEm === 'string' && !Number.isNaN(Date.parse(raw.atualizadoEm)) ? raw.atualizadoEm : null,
    whatsapp: /^\d{10,15}$/.test(whatsapp) ? whatsapp : WHATSAPP_RESERVA,
    whatsappExibicao: typeof raw.whatsappExibicao === 'string' ? raw.whatsappExibicao : whatsapp,
    precoNumero: Number(raw.precoNumero) > 0 ? Number(raw.precoNumero) : null, // TODO: sem preço → valores ocultos
    dataSorteio: data,
    horaSorteio: hora, // TODO: definir horário do sorteio (null = sem hora)
    regulamento: Array.isArray(raw.regulamento) ? raw.regulamento.filter((s) => typeof s === 'string' && s.trim()) : [],
    rifas,
  };
}

const rifaPorId = (id) => state.dados?.rifas.find((r) => r.id === id);
const selecaoDe = (id) => {
  if (!state.selecao.has(id)) state.selecao.set(id, new Set());
  return state.selecao.get(id);
};

function statusDe(rifa, n) {
  if (state.falhou) return 'indisponivel';
  if (rifa.vendidos.has(n)) return 'vendido';
  if (rifa.reservados.has(n)) return 'reservado';
  return 'disponivel';
}

/* ---------------- Datas (America/Sao_Paulo) ---------------- */

function partesSP(d) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  return Object.fromEntries(p.filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
}
const hojeSP = () => { const p = partesSP(agora()); return `${p.year}-${p.month}-${p.day}`; };
const isoAgoraSP = () => { const p = partesSP(new Date()); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${OFFSET_SP}`; };
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
function somarDias(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Instante a partir do qual a seleção fecha. Sem hora: 00:00 do dia seguinte ao sorteio. */
function prazoSorteio(d) {
  if (!d?.dataSorteio) return null;
  return d.horaSorteio
    ? new Date(`${d.dataSorteio}T${d.horaSorteio}:00${OFFSET_SP}`)
    : new Date(`${somarDias(d.dataSorteio, 1)}T00:00:00${OFFSET_SP}`);
}

function dataPorExtenso(iso) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(`${iso}T12:00:00${OFFSET_SP}`));
}

/* ---------------- Render ---------------- */

function htmlRifa(r) {
  const d = state.dados;
  const img = IMAGENS[r.id];
  const preco = d.precoNumero ? moeda(d.precoNumero) : null;
  const perfumes = r.perfumes.length
    ? `<fieldset class="perfumes">
        <legend>Escolha seu perfume <span>(opcional)</span></legend>
        <div class="perfumes__lista">
          ${r.perfumes.map((p) => `
            <label class="perfume">
              <input type="radio" name="perfume-${r.id}" value="${esc(p)}" ${state.perfume.get(r.id) === p ? 'checked' : ''}>
              <span>${esc(p)}</span>
            </label>`).join('')}
          <label class="perfume perfume--indef">
            <input type="radio" name="perfume-${r.id}" value="" ${!state.perfume.get(r.id) ? 'checked' : ''}>
            <span>Ainda não sei (a definir)</span>
          </label>
        </div>
      </fieldset>`
    : '';

  return `
  <section class="rifa rifa--${r.id}" id="${r.id}" role="tabpanel" aria-labelledby="aba-${r.id}" data-id="${r.id}">
    <div class="rifa__in">
      ${img ? `<picture class="rifa__produtos">
        <source srcset="${img.base}.webp" type="image/webp">
        <img src="${img.base}.jpg" width="${img.w}" height="${img.h}" loading="lazy" decoding="async"
             alt="Perfumes da ${esc(r.titulo)}${r.perfumes.length ? ': ' + esc(r.perfumes.join(', ')) : ''}">
      </picture>` : ''}

      <div class="brilho">
        <div class="painel rifa__cabeca">
          <h2 class="rifa__titulo ouro-texto">${esc(r.titulo)}</h2>
          <p class="rifa__chamada">Escolha seu perfume e concorra!</p>
        </div>
      </div>

      <p class="sorteado" data-sorteado hidden></p>
      <p class="encerrado-aviso" data-encerrado hidden>Sorteio encerrado — a seleção de números está fechada.</p>

      ${state.falhou ? '' : `
      <ul class="cards brilho">
        <li class="painel card">
          <svg class="icone card__icone" aria-hidden="true"><use href="#i-bilhete"/></svg>
          <p><strong>100 números</strong><span>00 a 99</span></p>
        </li>
        ${preco ? `<li class="painel card">
          <svg class="icone card__icone" aria-hidden="true"><use href="#i-moedas"/></svg>
          <p><strong>${preco}</strong><span>cada número</span></p>
        </li>` : ''}
        ${r.ganhadorTexto ? `<li class="painel card">
          <svg class="icone card__icone" aria-hidden="true"><use href="#i-pessoa"/></svg>
          <p><strong>${esc(r.ganhadorTexto)}</strong><span>nesta rifa</span></p>
        </li>` : ''}
      </ul>

      ${perfumes}

      <div class="progresso">
        <p class="progresso__texto" data-progresso-texto></p>
        <div class="progresso__barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Números vendidos na ${esc(r.titulo)}" data-progresso>
          <span class="progresso__vendido"></span><span class="progresso__reservado"></span>
        </div>
      </div>`}

      <ul class="legenda" aria-label="Legenda">
        <li><span class="num num--mini" aria-hidden="true">00</span> Disponível</li>
        <li><span class="num num--mini num--selecionado" aria-hidden="true">00</span> Selecionado</li>
        <li><span class="num num--mini num--reservado" aria-hidden="true">00<svg class="num__relogio"><use href="#i-relogio"/></svg></span> Reservado</li>
        <li><span class="num num--mini num--vendido" aria-hidden="true">00</span> Vendido</li>
      </ul>

      <div class="ferramentas">
        <button type="button" class="btn btn--linha btn--pequeno" data-sorte>
          <svg class="icone" aria-hidden="true"><use href="#i-dado"/></svg> Número da sorte
        </button>
        <label class="filtro"><input type="checkbox" data-filtro> Só disponíveis</label>
      </div>

      <div class="painel painel--grade">
        <div class="grade" role="group" aria-label="Números da ${esc(r.titulo)}" data-grade>
          ${NUMEROS.map((n) => `<button type="button" class="num" data-n="${n}" tabindex="-1"><span>${n}</span></button>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

function render() {
  const d = state.dados;
  const lista = $('#rifas-lista');
  const abas = $('#abas');

  abas.innerHTML = d.rifas.map((r) => `
    <button type="button" role="tab" id="aba-${r.id}" aria-controls="${r.id}" aria-selected="false" tabindex="-1" data-aba="${r.id}">
      ${esc(r.titulo.replace(/^Rifa\s+/i, ''))}
    </button>`).join('');
  lista.innerHTML = d.rifas.map(htmlRifa).join('');

  for (const r of d.rifas) {
    const sec = document.getElementById(r.id);
    pintarRifa(r, sec);
    const primeiro = $('.num[data-n]', sec);
    primeiro.tabIndex = 0;
  }

  renderInfos();
  const doHash = location.hash.slice(1);
  ativarAba(rifaPorId(doHash) ? doHash : d.rifas[0]?.id, false);
  if (rifaPorId(doHash)) requestAnimationFrame(() => document.getElementById(doHash)?.scrollIntoView());
}

function renderInfos() {
  const d = state.dados;

  // Data do sorteio
  const heroData = $('#hero-data');
  heroData.classList.remove('carregando');
  $('#contagem').classList.remove('carregando');
  if (d.dataSorteio && !state.falhou) {
    $('#data-sorteio').textContent = dataPorExtenso(d.dataSorteio) + (d.horaSorteio ? ` às ${d.horaSorteio.replace(':', 'h')}` : '');
    heroData.hidden = false;
  } else heroData.hidden = true;

  // Atualizado em
  const at = $('#atualizado');
  if (d.atualizadoEm && !state.falhou) {
    const p = partesSP(new Date(d.atualizadoEm));
    at.textContent = `Atualizado em ${p.day}/${p.month} às ${p.hour}:${p.minute}`;
    at.hidden = false;
  } else at.hidden = true;

  // WhatsApp do rodapé
  const link = `https://wa.me/${d.whatsapp}`;
  $('#rodape-whats').href = link;
  $('#aviso-whats').href = link;
  if (d.whatsappExibicao) $('#rodape-whats-num').textContent = d.whatsappExibicao;

  // Regulamento
  const reg = $('#regulamento');
  if (d.regulamento.length) {
    $('#regulamento-lista').innerHTML = d.regulamento.map((s) => `<li>${esc(s)}</li>`).join('');
    reg.hidden = false;
  } else reg.hidden = true;

  atualizarContagem();
}

function pintarCelula(btn, r) {
  const n = btn.dataset.n;
  const st = statusDe(r, n);
  const selecionado = st === 'disponivel' && selecaoDe(r.id).has(n);
  const bloqueado = ADMIN ? state.falhou : st !== 'disponivel' || state.encerrado;
  const sorteado = r.numeroSorteado === n;

  btn.className = `num num--${selecionado ? 'selecionado' : st}${sorteado ? ' num--sorteado' : ''}`;
  btn.setAttribute('aria-pressed', String(selecionado));
  btn.setAttribute('aria-disabled', String(bloqueado));
  const rotulo = { disponivel: 'disponível', reservado: 'reservado', vendido: 'vendido', indisponivel: 'indisponível' }[st];
  btn.setAttribute('aria-label', `Número ${n}, ${selecionado ? 'selecionado' : rotulo}${sorteado ? ', número sorteado' : ''}`);

  let extra = '';
  if (st === 'reservado') extra += '<svg class="num__relogio" aria-hidden="true"><use href="#i-relogio"/></svg>';
  if (sorteado) extra += '<svg class="num__coroa" viewBox="0 0 64 48" aria-hidden="true"><use href="#i-coroa"/></svg>';
  btn.innerHTML = `<span>${n}</span>${extra}`;
}

function pintarRifa(r, sec = document.getElementById(r.id)) {
  if (!sec) return;
  for (const btn of $$('.num[data-n]', sec)) pintarCelula(btn, r);

  // Progresso
  const vendidos = r.vendidos.size;
  const reservados = r.reservados.size;
  const livres = 100 - vendidos - reservados;
  const txt = $('[data-progresso-texto]', sec);
  if (txt) {
    txt.textContent = `${vendidos} de 100 vendidos · ${livres} disponíveis${reservados ? ` · ${reservados} ${reservados === 1 ? 'reservado' : 'reservados'}` : ''}`;
    const barra = $('[data-progresso]', sec);
    barra.setAttribute('aria-valuenow', String(vendidos));
    barra.setAttribute('aria-valuetext', txt.textContent);
    $('.progresso__vendido', barra).style.width = `${vendidos}%`;
    $('.progresso__reservado', barra).style.width = `${reservados}%`;
  }

  // Número sorteado / encerrado
  const s = $('[data-sorteado]', sec);
  if (r.numeroSorteado) {
    s.innerHTML = `<svg class="icone" viewBox="0 0 64 48" aria-hidden="true"><use href="#i-coroa"/></svg> Número sorteado: <strong>${r.numeroSorteado}</strong>`;
    s.hidden = false;
  } else s.hidden = true;
  $('[data-encerrado]', sec).hidden = !state.encerrado || Boolean(r.numeroSorteado);

  const sorte = $('[data-sorte]', sec);
  sorte.disabled = state.encerrado || state.falhou;
}

/* ---------------- Abas ---------------- */

function ativarAba(id, atualizarHash = true) {
  if (!id) return;
  state.ativa = id;
  for (const b of $$('[data-aba]')) {
    const on = b.dataset.aba === id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const s of $$('.rifa')) s.classList.toggle('ativa', s.id === id);
  if (atualizarHash) history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
}

/* ---------------- Seleção ---------------- */

function alternar(r, n, btn) {
  if (state.falhou) return;
  if (ADMIN) return cicloAdmin(r, n);
  if (state.encerrado) return toast('Sorteio encerrado — a seleção está fechada.');
  const st = statusDe(r, n);
  if (st !== 'disponivel') return toast(`O número ${n} já está ${st}.`);
  const sel = selecaoDe(r.id);
  sel.has(n) ? sel.delete(n) : sel.add(n);
  pintarCelula(btn, r);
  atualizarCarrinho();
}

function numeroDaSorte(r) {
  const sel = selecaoDe(r.id);
  const livres = NUMEROS.filter((n) => statusDe(r, n) === 'disponivel' && !sel.has(n));
  if (!livres.length) return toast('Não há mais números livres nesta rifa.');
  const n = livres[crypto.getRandomValues(new Uint32Array(1))[0] % livres.length];
  sel.add(n);
  const sec = document.getElementById(r.id);
  const btn = $(`.num[data-n="${n}"]`, sec);
  pintarCelula(btn, r);
  focarCelula(sec, btn);
  btn.classList.add('num--sorte');
  btn.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  toast(`Número da sorte: ${n}`);
  atualizarCarrinho();
}

function focarCelula(sec, btn) {
  for (const b of $$('.num[data-n]', sec)) b.tabIndex = -1;
  btn.tabIndex = 0;
  btn.focus({ preventScroll: true });
}

function navegarGrade(e) {
  const btn = e.target.closest('.num[data-n]');
  if (!btn) return;
  const grade = btn.parentElement;
  const visiveis = $$('.num[data-n]', grade).filter((b) => b.offsetParent !== null);
  const i = visiveis.indexOf(btn);
  const cols = getComputedStyle(grade).gridTemplateColumns.split(' ').length;
  const alvo = {
    ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols,
    Home: 0, End: visiveis.length - 1,
  }[e.key];
  if (alvo === undefined) return;
  e.preventDefault();
  const prox = visiveis[Math.max(0, Math.min(visiveis.length - 1, alvo))];
  if (prox) focarCelula(grade.closest('.rifa'), prox);
}

/* ---------------- Carrinho / WhatsApp ---------------- */

function itensSelecionados() {
  return state.dados.rifas
    .map((r) => ({ r, nums: [...selecaoDe(r.id)].sort() }))
    .filter((x) => x.nums.length);
}

function atualizarCarrinho() {
  const itens = ADMIN || state.encerrado ? [] : itensSelecionados();
  const total = itens.reduce((s, x) => s + x.nums.length, 0);
  const car = $('#carrinho');
  car.hidden = total === 0;
  document.body.classList.toggle('tem-carrinho', total > 0);
  if (!total) return;
  const partes = itens.map((x) => `${x.r.titulo.replace(/^Rifa\s+/i, '')} ${x.nums.length}`).join(' · ');
  const preco = state.dados.precoNumero;
  $('#carrinho-resumo').innerHTML = `${esc(partes)}${preco ? ` — <strong>${moeda(total * preco)}</strong>` : ''}`;
}

function mensagemWhatsApp() {
  const linhas = ['Olá! Quero participar da Rifa Aurée Parfums 🎁', ''];
  let total = 0;
  for (const { r, nums } of itensSelecionados()) {
    total += nums.length;
    linhas.push(`${r.titulo}: ${nums.join(', ')}`, `Perfume: ${state.perfume.get(r.id) || 'a definir'}`, '');
  }
  const qtd = `${total} ${total === 1 ? 'número' : 'números'}`;
  const preco = state.dados.precoNumero;
  linhas.push(preco ? `Total: ${qtd} — ${moeda(total * preco)}` : `Total: ${qtd}`, 'Meu nome:');
  return linhas.join('\n');
}

const linkWhatsApp = () => `https://wa.me/${state.dados.whatsapp}?text=${encodeURIComponent(mensagemWhatsApp())}`;

async function reservar() {
  if (state.encerrado || state.falhou || !itensSelecionados().length) return;
  const btn = $('#reservar');
  const rotulo = $('span', btn);
  btn.disabled = true;
  rotulo.textContent = 'Conferindo números…';
  try {
    let novos = null;
    try {
      novos = await buscarDados();
    } catch (e) {
      console.warn('Não foi possível reconferir os números; seguindo com a reserva.', e);
    }
    if (novos) {
      const conflitos = [];
      for (const r of novos.rifas) {
        const sel = selecaoDe(r.id);
        for (const n of [...sel]) {
          if (r.vendidos.has(n) || r.reservados.has(n)) {
            conflitos.push(`${r.titulo.replace(/^Rifa\s+/i, '')} ${n}`);
            sel.delete(n);
          }
        }
      }
      aplicarDados(novos);
      if (state.encerrado) return toast('Sorteio encerrado — a seleção está fechada.', 6000);
      if (conflitos.length) {
        return toast(`Ops! Estes números acabaram de ser reservados/vendidos e foram desmarcados: ${conflitos.join(', ')}. Escolha outros.`, 9000);
      }
    }
    location.href = linkWhatsApp(); // não usar window.open após await (vira pop-up bloqueado)
  } finally {
    btn.disabled = false;
    rotulo.textContent = 'Reservar no WhatsApp';
  }
}

function limpar() {
  state.selecao.clear();
  for (const r of state.dados.rifas) pintarRifa(r);
  atualizarCarrinho();
}

/** Aplica dados recarregados sem perder abas, filtros e perfumes escolhidos. */
function aplicarDados(novos) {
  const mesmos = novos.rifas.map((r) => r.id).join() === state.dados.rifas.map((r) => r.id).join();
  state.dados = novos;
  for (const r of novos.rifas) {
    const sel = selecaoDe(r.id);
    for (const n of [...sel]) if (statusDe(r, n) !== 'disponivel') sel.delete(n);
  }
  if (mesmos) {
    for (const r of novos.rifas) pintarRifa(r);
    renderInfos();
  } else render();
  atualizarCarrinho();
}

/* ---------------- Contagem regressiva ---------------- */

function atualizarContagem() {
  const d = state.dados;
  const el = $('#contagem');
  const prazo = prazoSorteio(d);
  if (!prazo || state.falhou) { el.hidden = true; return; }
  const agoraD = agora();
  const encerrado = agoraD >= prazo;
  if (encerrado !== state.encerrado) {
    state.encerrado = encerrado;
    document.body.classList.toggle('encerrado', encerrado);
    if (encerrado && !ADMIN) state.selecao.clear();
    for (const r of d.rifas) pintarRifa(r);
    atualizarCarrinho();
    $('#cta').textContent = encerrado ? 'Ver os números' : 'Escolher meus números';
  }

  el.hidden = false;
  if (encerrado) {
    el.innerHTML = '<p class="contagem__texto">Sorteio encerrado</p>';
  } else if (d.horaSorteio) {
    const min = Math.max(0, Math.floor((prazo - agoraD) / 6e4));
    const dd = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60), mm = min % 60;
    const caixa = (v, r) => `<span class="contagem__caixa"><b>${String(v).padStart(2, '0')}</b><small>${r}</small></span>`;
    el.innerHTML = `<p class="rotulo">Faltam</p><div class="contagem__caixas">${caixa(dd, dd === 1 ? 'dia' : 'dias')}${caixa(hh, 'horas')}${caixa(mm, 'min')}</div>`;
  } else {
    const n = diasEntre(hojeSP(), d.dataSorteio);
    el.innerHTML = `<p class="contagem__texto">${n <= 0 ? 'É hoje!' : n === 1 ? 'Falta 1 dia' : `Faltam ${n} dias`}</p>`;
  }
}

/* ---------------- Admin ---------------- */

function cicloAdmin(r, n) {
  if (r.vendidos.has(n)) r.vendidos.delete(n);
  else if (r.reservados.has(n)) { r.reservados.delete(n); r.vendidos.add(n); }
  else r.reservados.add(n);
  selecaoDe(r.id).delete(n);
  state.adminSujo = true;
  pintarRifa(r);
}

function gerarJSON() {
  const raw = structuredClone(state.dados.raw);
  raw.atualizadoEm = isoAgoraSP();
  raw.rifas = raw.rifas.map((orig) => {
    const r = rifaPorId(orig?.id);
    if (!r) return orig;
    return { ...orig, vendidos: [...r.vendidos].sort(), reservados: [...r.reservados].sort() };
  });
  // Listas curtas (números) numa linha só, para ficar legível no GitHub.
  return JSON.stringify(raw, null, 2).replace(
    /\[\n\s*((?:"(?:[^"\\]|\\.)*"(?:,\n\s*)?)+)\n\s*\]/g,
    (_, dentro) => `[${dentro.replace(/,\n\s*/g, ', ')}]`,
  ) + '\n';
}

async function copiarJSON() {
  const json = gerarJSON();
  const saida = $('#admin-saida');
  const area = $('#admin-json');
  area.value = json;
  $('#admin-github').hidden = false;
  try {
    await navigator.clipboard.writeText(json);
    saida.hidden = true;
    state.adminSujo = false;
    toast('JSON copiado! Cole em data/rifas.json no GitHub e faça o commit.', 6000);
  } catch {
    saida.hidden = false;
    area.focus();
    area.select();
    toast('Não deu para copiar automaticamente — copie o texto da caixa.', 6000);
  }
}

function iniciarAdmin() {
  document.body.classList.add('modo-admin');
  $('#admin').hidden = false;
  $('#admin-copiar').addEventListener('click', copiarJSON);
  addEventListener('beforeunload', (e) => {
    if (state.adminSujo) e.preventDefault();
  });
}

/* ---------------- Utilidades de UI ---------------- */

let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('visivel');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visivel'), ms);
}

async function compartilhar() {
  const url = `${location.origin}${location.pathname}`;
  const dados = { title: document.title, text: 'Rifa Aurée Parfums — escolha seus números e concorra!', url };
  if (navigator.share) {
    try { await navigator.share(dados); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copiado!');
  } catch {
    window.prompt('Copie o link da rifa:', url);
  }
}

function observarCarrinho() {
  const car = $('#carrinho');
  const ro = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--carrinho-h', `${car.offsetHeight}px`);
  });
  ro.observe(car);
}

/* ---------------- Eventos ---------------- */

function ligarEventos() {
  const lista = $('#rifas-lista');

  lista.addEventListener('click', (e) => {
    const sec = e.target.closest('.rifa');
    if (!sec) return;
    const r = rifaPorId(sec.dataset.id);
    const btn = e.target.closest('.num[data-n]');
    if (btn) {
      focarCelula(sec, btn);
      return alternar(r, btn.dataset.n, btn);
    }
    if (e.target.closest('[data-sorte]')) numeroDaSorte(r);
  });

  lista.addEventListener('change', (e) => {
    const sec = e.target.closest('.rifa');
    if (!sec) return;
    if (e.target.matches('[data-filtro]')) $('[data-grade]', sec).classList.toggle('grade--filtrada', e.target.checked);
    if (e.target.matches('input[type=radio]')) state.perfume.set(sec.dataset.id, e.target.value);
  });

  lista.addEventListener('keydown', navegarGrade);

  const abas = $('#abas');
  abas.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (b) ativarAba(b.dataset.aba);
  });
  abas.addEventListener('keydown', (e) => {
    const bs = $$('[data-aba]', abas);
    const i = bs.findIndex((b) => b.dataset.aba === state.ativa);
    const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: bs.length - 1 }[e.key];
    if (alvo === undefined) return;
    e.preventDefault();
    const b = bs[(alvo + bs.length) % bs.length];
    ativarAba(b.dataset.aba);
    b.focus();
  });

  addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (rifaPorId(id)) {
      ativarAba(id, false);
      document.getElementById(id)?.scrollIntoView();
    }
  });

  $('#reservar').addEventListener('click', reservar);
  $('#limpar').addEventListener('click', limpar);
  for (const b of $$('.js-compartilhar')) b.addEventListener('click', compartilhar);
}

/* ---------------- Início ---------------- */

async function iniciar() {
  if (ADMIN) iniciarAdmin();
  ligarEventos();
  observarCarrinho();
  try {
    state.dados = await buscarDados();
  } catch (e) {
    console.warn('Falha ao carregar data/rifas.json', e);
    state.falhou = true;
    state.dados = validar({
      whatsapp: WHATSAPP_RESERVA,
      rifas: [
        { id: 'masculina', titulo: 'Rifa Masculina' },
        { id: 'feminina', titulo: 'Rifa Feminina' },
      ],
    });
    $('#aviso-erro').hidden = false;
    document.body.classList.add('falhou');
  }
  render();
  atualizarCarrinho();
  setInterval(atualizarContagem, 30_000);
}

iniciar();
