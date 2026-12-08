'use strict';

// ---------- Supabase (nuvem) + LocalStorage (cache offline) ----------
const SUPABASE_URL = 'https://clfpzvipmqrmyizgwopj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_-YBFBXIIbx3uvYBxdZbrWA_vaSh7a9u';
const sb = (window.supabase && window.supabase.createClient)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

const CHAVE = 'campos_dados_v1';
let dados = carregarLocal();

function carregarLocal() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { /* ignora */ }
  if (!d || !Array.isArray(d.reservas)) d = { precoHora: 0, reservas: [] };
  if (d.abre == null) d.abre = 8;
  if (d.fecha == null) d.fecha = 24;
  return d;
}
function salvarLocal() { localStorage.setItem(CHAVE, JSON.stringify(dados)); }

function setSync(texto, cls = '') {
  const el = document.querySelector('#syncStatus');
  if (!el) return;
  el.textContent = texto;
  el.className = 'sync-status' + (cls ? ' ' + cls : '');
}

function rowParaReserva(row) {
  return {
    id: String(row.id),
    campo: Number(row.campo),
    data: String(row.data).slice(0, 10),
    hora: String(row.hora).slice(0, 5),
    duracao: Number(row.duracao),
    precoHora: Number(row.preco_hora),
    total: Number(row.total),
    capitao: String(row.capitao || ''),
    capitaoPago: Boolean(row.capitao_pago),
    jogadores: Array.isArray(row.jogadores) ? row.jogadores : [],
  };
}

function reservaParaRow(r) {
  return {
    id: r.id,
    campo: r.campo,
    data: r.data,
    hora: r.hora,
    duracao: r.duracao,
    preco_hora: r.precoHora,
    total: r.total,
    capitao: r.capitao,
    capitao_pago: Boolean(r.capitaoPago),
    jogadores: r.jogadores || [],
    updated_at: new Date().toISOString(),
  };
}

async function sincronizar() {
  if (!sb) { setSync('⚠️ Modo offline (salvo no aparelho)', 'erro'); return; }
  setSync('☁️ Sincronizando…');
  try {
    const [cfgRes, resRes] = await Promise.all([
      sb.from('config').select('*').eq('id', 1).maybeSingle(),
      sb.from('reservas').select('*').order('data', { ascending: true }).order('hora', { ascending: true }),
    ]);
    if (cfgRes.error) throw cfgRes.error;
    if (resRes.error) throw resRes.error;

    if (cfgRes.data) {
      dados.precoHora = Number(cfgRes.data.preco_hora) || 0;
      dados.abre = Number(cfgRes.data.abre ?? 8);
      dados.fecha = Number(cfgRes.data.fecha ?? 24);
    }
    dados.reservas = (resRes.data || []).map(rowParaReserva);
    salvarLocal();
    reRenderSeguro();
    setSync('☁️ Dados salvos na nuvem', 'ok');
  } catch (err) {
    console.error('Erro ao sincronizar Supabase:', err);
    setSync('⚠️ Sem conexão (usando dados locais)', 'erro');
  }
}

async function salvarConfig() {
  salvarLocal();
  if (!sb) return;
  setSync('☁️ Salvando…');
  try {
    const { error } = await sb.from('config').upsert({
      id: 1,
      preco_hora: dados.precoHora,
      abre: dados.abre,
      fecha: dados.fecha,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
    setSync('☁️ Salvo na nuvem', 'ok');
  } catch (err) {
    console.error('Erro ao salvar config:', err);
    setSync('⚠️ Erro ao salvar na nuvem (salvo local)', 'erro');
  }
}

async function salvarReserva(r) {
  salvarLocal();
  if (!sb) return;
  setSync('☁️ Salvando…');
  try {
    const { error } = await sb.from('reservas').upsert(reservaParaRow(r));
    if (error) throw error;
    setSync('☁️ Salvo na nuvem', 'ok');
  } catch (err) {
    console.error('Erro ao salvar reserva:', err);
    setSync('⚠️ Erro ao salvar na nuvem (salvo local)', 'erro');
  }
}

async function excluirReservaRemota(id) {
  salvarLocal();
  if (!sb) return;
  setSync('☁️ Excluindo…');
  try {
    const { error } = await sb.from('reservas').delete().eq('id', id);
    if (error) throw error;
    setSync('☁️ Salvo na nuvem', 'ok');
  } catch (err) {
    console.error('Erro ao excluir reserva:', err);
    setSync('⚠️ Erro ao excluir na nuvem', 'erro');
  }
}

function iniciarRealtime() {
  if (!sb) return;
  sb.channel('campos-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'config' }, () => sincronizar())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, () => sincronizar())
    .subscribe();
}

// ---------- Utilidades ----------
const $ = (s) => document.querySelector(s);
const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const deISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const hojeISO = () => toISO(new Date());
const dataBR = (iso) => iso.split('-').reverse().join('/');
const paraMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const deMin = (m) => {
  m = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
const durTxt = (d) => (d % 1 ? `${Math.floor(d)}h30` : `${d}h`);
const horasTxt = (h) => (h % 1 ? `${Math.floor(h)}h30` : `${h}h`);
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const addDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Divide o total e arredonda os centavos PARA CIMA até o próximo real inteiro
function valorPorJogador(total, n) {
  if (!n || n < 1) return total;
  const centavos = Math.round(total * 100);
  return Math.ceil(centavos / (n * 100));
}

function financeiro(r) {
  const n = r.jogadores.length;
  const por = valorPorJogador(r.total, n);
  const previsto = n ? por * n : r.total;
  const recebido = n ? r.jogadores.filter((j) => j.pago).length * por : (r.capitaoPago ? r.total : 0);
  return { previsto, recebido, pendente: previsto - recebido };
}

function contarPagos(r) {
  if (!r.jogadores.length) return { ok: r.capitaoPago ? 1 : 0, total: 1 };
  return { ok: r.jogadores.filter((j) => j.pago).length, total: r.jogadores.length };
}

const fimReserva = (r) => deMin(paraMin(r.hora) + r.duracao * 60);

// ---------- Navegação com histórico ----------
const TELAS = ['telaInicio', 'telaReserva', 'telaDetalhe', 'telaCalendario', 'telaRelatorio'];
let historico = [];

function mostrar(tela, titulo) {
  TELAS.forEach((id) => $('#' + id).classList.toggle('hidden', id !== tela));
  $('#btnVoltar').classList.toggle('hidden', tela === 'telaInicio');
  $('#titulo').textContent = titulo;
  window.scrollTo(0, 0);
}
function ir(fn) { historico.push(fn); fn(); }
function voltar() {
  historico.pop();
  const fn = historico[historico.length - 1];
  fn ? fn() : inicio();
}
function inicio() { historico = [telaInicio]; telaInicio(); }

function reRenderSeguro() {
  // Não interrompe digitação ativa num campo de texto
  const ativo = document.activeElement;
  if (ativo && (ativo.tagName === 'INPUT' || ativo.tagName === 'SELECT')) return;
  const fn = historico[historico.length - 1];
  if (fn) fn();
}

$('#btnVoltar').addEventListener('click', voltar);

// ---------- Tela inicial ----------
function telaInicio() {
  $('#precoInicio').textContent = dados.precoHora ? brl(dados.precoHora) : 'não definido';
  mostrar('telaInicio', 'Campos');
}

document.querySelectorAll('.campo').forEach((btn) => {
  const svg = $('#tplCampo').content.cloneNode(true);
  const n = btn.dataset.campo;
  svg.querySelector('pattern').id = 'listras' + n;
  svg.querySelector('rect').setAttribute('fill', `url(#listras${n})`);
  svg.querySelector('.num').textContent = n;
  btn.appendChild(svg);
  btn.addEventListener('click', () => ir(() => abrirReserva(Number(n))));
});
$('#btnCalendario').addEventListener('click', () => ir(abrirCalendario));
$('#btnRelatorio').addEventListener('click', () => ir(abrirRelatorio));

// ---------- Tela de reserva (filtros) ----------
let campoAtual = null;

function abrirReserva(campo, data, hora) {
  campoAtual = campo;
  if (data) $('#fData').value = data;
  if (hora) $('#fHora').value = hora;
  if (!$('#fData').value) $('#fData').value = hojeISO();
  if (!$('#fHora').value) $('#fHora').value = '19:00';
  $('#erroReserva').textContent = '';
  atualizarFiltros();
  mostrar('telaReserva', `Campo ${campo}`);
}

function atualizarFiltros() {
  const dur = Number($('#fDuracao').value);
  const total = dados.precoHora * dur;
  const n = Number($('#fJogadores').value);
  let txt = dados.precoHora
    ? `Total: <strong>${brl(total)}</strong> (${durTxt(dur)} × ${brl(dados.precoHora)})`
    : '⚠️ O Adm ainda não definiu o valor da hora (⚙).';
  if (dados.precoHora && n > 0) txt += `<br>Por jogador: <strong>${brl(valorPorJogador(total, n))}</strong>`;
  $('#totalPrev').innerHTML = txt;

  const data = $('#fData').value;
  const lista = dados.reservas
    .filter((r) => r.campo === campoAtual && r.data === data)
    .sort((a, b) => a.hora.localeCompare(b.hora));
  const ul = $('#listaDia');
  ul.innerHTML = '';
  if (!lista.length) {
    ul.innerHTML = '<li class="vazio">Nenhuma reserva nesta data.</li>';
    return;
  }
  lista.forEach((r) => ul.appendChild(itemReserva(r, false)));
}
['#fData', '#fHora', '#fDuracao', '#fJogadores'].forEach((s) => $(s).addEventListener('input', atualizarFiltros));

function itemReserva(r, comData) {
  const li = document.createElement('li');
  const p = contarPagos(r);
  const info = comData ? `<small>${dataBR(r.data)} · Campo ${r.campo} · ${brl(financeiro(r).previsto)}</small>` : '';
  li.innerHTML = `<span><strong>${r.hora}–${fimReserva(r)}</strong> · ${esc(r.capitao)}${info}</span>
    <span class="badge ${p.ok === p.total ? 'ok' : ''}">${p.ok}/${p.total} pagos</span>`;
  li.addEventListener('click', () => ir(() => abrirDetalhe(r.id)));
  return li;
}

function conflita(campo, data, hora, dur, ignorarId) {
  const ini = paraMin(hora), fim = ini + dur * 60;
  return dados.reservas.find((r) => {
    if (r.id === ignorarId || r.campo !== campo || r.data !== data) return false;
    const i2 = paraMin(r.hora), f2 = i2 + r.duracao * 60;
    return ini < f2 && i2 < fim;
  });
}

$('#btnReservar').addEventListener('click', () => {
  const erro = $('#erroReserva');
  const data = $('#fData').value, hora = $('#fHora').value;
  const dur = Number($('#fDuracao').value);
  const capitao = $('#fCapitao').value.trim();
  const n = parseInt($('#fJogadores').value, 10) || 0;

  if (!dados.precoHora) { erro.textContent = 'Defina o valor da hora nas configurações do Adm (⚙).'; return; }
  if (!data || !hora) { erro.textContent = 'Escolha a data e o horário.'; return; }
  if (!capitao) { erro.textContent = 'Informe o nome do capitão.'; return; }
  const c = conflita(campoAtual, data, hora, dur);
  if (c) { erro.textContent = `Horário ocupado (reserva de ${c.capitao} às ${c.hora}).`; return; }

  const r = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    campo: campoAtual, data, hora, duracao: dur,
    precoHora: dados.precoHora,
    total: dados.precoHora * dur,
    capitao, capitaoPago: false,
    jogadores: Array.from({ length: n }, (_, i) => ({ nome: `Jogador ${i + 1}`, pago: false })),
  };
  dados.reservas.push(r);
  salvarReserva(r);
  $('#fCapitao').value = '';
  $('#fJogadores').value = '';
  $('#fHora').value = fimReserva(r);
  ir(() => abrirDetalhe(r.id));
});

// ---------- Tela de detalhe / pagamentos ----------
let reservaAtual = null;

function abrirDetalhe(id) {
  reservaAtual = dados.reservas.find((r) => r.id === id);
  if (!reservaAtual) return voltar();
  campoAtual = reservaAtual.campo;
  renderDetalhe();
  mostrar('telaDetalhe', `Campo ${reservaAtual.campo}`);
}

function renderDetalhe() {
  const r = reservaAtual;
  const n = r.jogadores.length;
  const por = valorPorJogador(r.total, n);

  $('#resumo').innerHTML = `
    <p>📅 ${dataBR(r.data)} · 🕒 ${r.hora}–${fimReserva(r)} (${durTxt(r.duracao)})</p>
    <p>Capitão: <strong>${esc(r.capitao)}</strong></p>
    <p>Total: <strong>${brl(r.total)}</strong> · ${brl(r.precoHora)}/hora</p>
    <p class="valor">${n ? `${brl(por)} por jogador` : `${brl(r.total)} para o capitão`}</p>
    ${n ? `<p><small>${n} jogadores · arrecadação: ${brl(por * n)}</small></p>` : ''}
    <label style="margin-top:12px">Número de jogadores
      <input type="number" id="dJog" min="0" max="50" inputmode="numeric" value="${n || ''}" placeholder="Vazio = capitão paga tudo" />
    </label>`;
  $('#dJog').addEventListener('change', (e) => alterarNumJogadores(parseInt(e.target.value, 10) || 0));

  const ul = $('#listaJogadores');
  ul.innerHTML = '';
  if (!n) {
    ul.appendChild(linhaJogador(r.capitao, r.total, r.capitaoPago, true,
      (nome) => { r.capitao = nome || r.capitao; },
      () => { r.capitaoPago = !r.capitaoPago; }));
  } else {
    r.jogadores.forEach((j, i) => {
      ul.appendChild(linhaJogador(j.nome, por, j.pago, false,
        (nome) => { j.nome = nome || `Jogador ${i + 1}`; },
        () => { j.pago = !j.pago; }));
    });
  }
  const p = contarPagos(r);
  const b = $('#progresso');
  b.textContent = `${p.ok}/${p.total} pagos`;
  b.classList.toggle('ok', p.ok === p.total);
}

function linhaJogador(nome, valor, pago, ehCapitao, aoRenomear, aoPagar) {
  const li = document.createElement('li');
  if (ehCapitao) li.classList.add('capitao');
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = nome;
  inp.setAttribute('aria-label', 'Nome do jogador');
  let timer = null;
  inp.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { aoRenomear(inp.value.trim()); salvarReserva(reservaAtual); }, 500);
  });
  inp.addEventListener('change', () => {
    clearTimeout(timer);
    aoRenomear(inp.value.trim());
    salvarReserva(reservaAtual);
    renderDetalhe();
  });
  const val = document.createElement('span');
  val.className = 'val';
  val.textContent = brl(valor);
  const ok = document.createElement('button');
  ok.className = 'btn-ok' + (pago ? ' pago' : '');
  ok.textContent = pago ? '✓ Pago' : 'OK';
  ok.addEventListener('click', () => { aoPagar(); salvarReserva(reservaAtual); renderDetalhe(); });
  li.append(inp, val, ok);
  return li;
}

function alterarNumJogadores(n) {
  const r = reservaAtual;
  n = Math.max(0, Math.min(50, n));
  if (n < r.jogadores.length) r.jogadores = r.jogadores.slice(0, n);
  while (r.jogadores.length < n) r.jogadores.push({ nome: `Jogador ${r.jogadores.length + 1}`, pago: false });
  salvarReserva(r);
  renderDetalhe();
}

$('#btnExcluir').addEventListener('click', () => {
  if (!confirm('Excluir esta reserva?')) return;
  const id = reservaAtual.id;
  dados.reservas = dados.reservas.filter((r) => r.id !== id);
  excluirReservaRemota(id);
  voltar();
});

// ---------- Calendário ----------
let calMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calDia = hojeISO();

function horariosDia() {
  const hs = [];
  for (let h = dados.abre; h < dados.fecha; h++) hs.push(h);
  return hs;
}

function reservaNoHorario(campo, data, h) {
  const ini = h * 60, fim = ini + 60;
  return dados.reservas.find((r) => {
    if (r.campo !== campo || r.data !== data) return false;
    const i2 = paraMin(r.hora), f2 = i2 + r.duracao * 60;
    return ini < f2 && i2 < fim;
  });
}

function statusDia(data) {
  const hs = horariosDia();
  let ocupados = 0;
  [1, 2].forEach((c) => hs.forEach((h) => { if (reservaNoHorario(c, data, h)) ocupados++; }));
  const qtd = dados.reservas.filter((r) => r.data === data).length;
  if (!qtd) return { cls: '', qtd };
  return { cls: ocupados >= hs.length * 2 ? 'lotado' : 'parcial', qtd };
}

function abrirCalendario() {
  renderCalendario();
  mostrar('telaCalendario', 'Calendário');
}

function renderCalendario() {
  $('#calMes').textContent = `${MESES[calMes.getMonth()]} ${calMes.getFullYear()}`;
  const grid = $('#calDias');
  grid.innerHTML = '';
  const hoje = hojeISO();
  const primeiroDiaSemana = calMes.getDay();
  const diasNoMes = new Date(calMes.getFullYear(), calMes.getMonth() + 1, 0).getDate();

  for (let i = 0; i < primeiroDiaSemana; i++) {
    const v = document.createElement('div');
    v.className = 'cal-dia vazio';
    grid.appendChild(v);
  }
  for (let d = 1; d <= diasNoMes; d++) {
    const iso = toISO(new Date(calMes.getFullYear(), calMes.getMonth(), d));
    const st = statusDia(iso);
    const b = document.createElement('button');
    b.className = `cal-dia ${st.cls}`;
    if (iso < hoje) b.classList.add('passado');
    if (iso === hoje) b.classList.add('hoje');
    if (iso === calDia) b.classList.add('sel');
    b.innerHTML = `${d}${st.qtd ? `<small>${st.qtd} res.</small>` : ''}`;
    b.addEventListener('click', () => { calDia = iso; renderCalendario(); });
    grid.appendChild(b);
  }
  renderSlots();
}

function renderSlots() {
  const dt = deISO(calDia);
  $('#calDiaTitulo').textContent = `${DIAS[dt.getDay()]}, ${dataBR(calDia)}`;
  const box = $('#calSlots');
  box.innerHTML = '';
  const agora = new Date();
  const hoje = hojeISO();
  const hs = horariosDia();
  if (!hs.length) {
    box.innerHTML = '<p class="sub">Defina o horário de funcionamento no ⚙.</p>';
    return;
  }
  hs.forEach((h) => {
    const linha = document.createElement('div');
    linha.className = 'slot-linha';
    const hora = `${String(h).padStart(2, '0')}:00`;
    linha.innerHTML = `<span class="slot-hora">${hora}</span>`;
    const passado = calDia < hoje || (calDia === hoje && h < agora.getHours());
    [1, 2].forEach((c) => {
      const r = reservaNoHorario(c, calDia, h);
      const b = document.createElement('button');
      b.className = 'slot ' + (r ? 'ocupado' : 'livre') + (passado ? ' passado' : '');
      if (r) {
        b.textContent = r.capitao;
        b.title = `${r.hora}–${fimReserva(r)} · ${r.capitao}`;
        b.addEventListener('click', () => ir(() => abrirDetalhe(r.id)));
      } else {
        b.textContent = 'Livre';
        if (!passado) b.addEventListener('click', () => {
          const d = calDia;
          ir(() => abrirReserva(c, d, hora));
        });
      }
      linha.appendChild(b);
    });
    box.appendChild(linha);
  });
}

$('#calAnt').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() - 1, 1); renderCalendario(); });
$('#calProx').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() + 1, 1); renderCalendario(); });

// ---------- Relatório ----------
let relPeriodo = 'mes';
let relRef = new Date();

function intervaloRelatorio() {
  const r = new Date(relRef.getFullYear(), relRef.getMonth(), relRef.getDate());
  let ini, fim, rotulo;
  if (relPeriodo === 'dia') {
    ini = fim = r;
    rotulo = `${DIAS[r.getDay()]}, ${dataBR(toISO(r))}`;
  } else if (relPeriodo === 'semana') {
    ini = addDias(r, -r.getDay());
    fim = addDias(ini, 6);
    rotulo = `${dataBR(toISO(ini)).slice(0, 5)} a ${dataBR(toISO(fim))}`;
  } else if (relPeriodo === 'mes') {
    ini = new Date(r.getFullYear(), r.getMonth(), 1);
    fim = new Date(r.getFullYear(), r.getMonth() + 1, 0);
    rotulo = `${MESES[r.getMonth()]} ${r.getFullYear()}`;
  } else {
    ini = new Date(r.getFullYear(), 0, 1);
    fim = new Date(r.getFullYear(), 11, 31);
    rotulo = String(r.getFullYear());
  }
  const dias = Math.round((fim - ini) / 86400000) + 1;
  return { ini: toISO(ini), fim: toISO(fim), rotulo, dias };
}

function moverRelatorio(passo) {
  const r = relRef;
  if (relPeriodo === 'dia') relRef = addDias(r, passo);
  else if (relPeriodo === 'semana') relRef = addDias(r, 7 * passo);
  else if (relPeriodo === 'mes') relRef = new Date(r.getFullYear(), r.getMonth() + passo, 1);
  else relRef = new Date(r.getFullYear() + passo, 0, 1);
  renderRelatorio();
}

function abrirRelatorio() {
  renderRelatorio();
  mostrar('telaRelatorio', 'Relatório');
}

function resumir(lista) {
  return lista.reduce((a, r) => {
    const f = financeiro(r);
    a.qtd++; a.horas += r.duracao;
    a.previsto += f.previsto; a.recebido += f.recebido; a.pendente += f.pendente;
    return a;
  }, { qtd: 0, horas: 0, previsto: 0, recebido: 0, pendente: 0 });
}

function renderRelatorio() {
  document.querySelectorAll('#relPeriodo button').forEach((b) => b.classList.toggle('ativo', b.dataset.p === relPeriodo));
  const iv = intervaloRelatorio();
  $('#relRotulo').textContent = iv.rotulo;
  const campo = Number($('#relCampo').value);

  const doPeriodo = dados.reservas
    .filter((r) => r.data >= iv.ini && r.data <= iv.fim)
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  const lista = campo ? doPeriodo.filter((r) => r.campo === campo) : doPeriodo;
  const s = resumir(lista);

  const horasAbertas = Math.max(0, dados.fecha - dados.abre) * iv.dias * (campo ? 1 : 2);
  const ocupacao = horasAbertas ? Math.round((s.horas / horasAbertas) * 100) : 0;

  $('#relKpis').innerHTML = `
    <div class="kpi"><span>Reservas</span><strong>${s.qtd}</strong></div>
    <div class="kpi"><span>Horas alugadas</span><strong>${horasTxt(s.horas)}</strong></div>
    <div class="kpi"><span>Valor previsto</span><strong>${brl(s.previsto)}</strong></div>
    <div class="kpi"><span>Ocupação</span><strong>${ocupacao}%</strong></div>
    <div class="kpi verde"><span>Recebido</span><strong>${brl(s.recebido)}</strong></div>
    <div class="kpi vermelho"><span>A receber</span><strong>${brl(s.pendente)}</strong></div>`;

  const linhas = [1, 2].map((c) => {
    const x = resumir(doPeriodo.filter((r) => r.campo === c));
    return `<tr><td>Campo ${c}</td><td>${x.qtd}</td><td>${horasTxt(x.horas)}</td><td>${brl(x.recebido)}</td><td>${brl(x.pendente)}</td></tr>`;
  }).join('');
  $('#relPorCampo').innerHTML = `<table class="tabela">
    <tr><th>Campo</th><th>Res.</th><th>Horas</th><th>Recebido</th><th>A receber</th></tr>${linhas}</table>`;

  const ul = $('#relLista');
  ul.innerHTML = '';
  if (!lista.length) ul.innerHTML = '<li class="vazio">Nenhuma reserva neste período.</li>';
  else lista.forEach((r) => ul.appendChild(itemReserva(r, true)));
}

document.querySelectorAll('#relPeriodo button').forEach((b) =>
  b.addEventListener('click', () => { relPeriodo = b.dataset.p; renderRelatorio(); }));
$('#relAnt').addEventListener('click', () => moverRelatorio(-1));
$('#relProx').addEventListener('click', () => moverRelatorio(1));
$('#relCampo').addEventListener('change', renderRelatorio);

// ---------- Adm ----------
(function preencherHoras() {
  const abre = $('#admAbre'), fecha = $('#admFecha');
  for (let h = 0; h <= 23; h++) abre.add(new Option(`${String(h).padStart(2, '0')}:00`, h));
  for (let h = 1; h <= 24; h++) fecha.add(new Option(h === 24 ? '00:00 (meia-noite)' : `${String(h).padStart(2, '0')}:00`, h));
})();

$('#btnAdm').addEventListener('click', () => {
  $('#admPreco').value = dados.precoHora || '';
  $('#admAbre').value = dados.abre;
  $('#admFecha').value = dados.fecha;
  $('#dlgAdm').showModal();
});
$('#dlgAdm').addEventListener('close', () => {
  if ($('#dlgAdm').returnValue !== 'ok') return;
  const v = parseFloat(String($('#admPreco').value).replace(',', '.'));
  dados.precoHora = isNaN(v) || v < 0 ? 0 : Math.round(v * 100) / 100;
  let abre = Number($('#admAbre').value), fecha = Number($('#admFecha').value);
  if (fecha <= abre) fecha = Math.min(24, abre + 1);
  dados.abre = abre; dados.fecha = fecha;
  salvarConfig();
  const fn = historico[historico.length - 1];
  if (fn) fn();
});

// ---------- Instalação PWA ----------
let promptInstalacao = null;

function estaInstalado() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function atualizarBotaoInstalar() {
  const box = $('#boxInstalar');
  if (!box) return;
  box.classList.toggle('hidden', estaInstalado());
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  promptInstalacao = e;
  atualizarBotaoInstalar();
});

window.addEventListener('appinstalled', () => {
  promptInstalacao = null;
  atualizarBotaoInstalar();
});

const btnInstalar = $('#btnInstalar');
if (btnInstalar) {
  btnInstalar.addEventListener('click', async () => {
    if (promptInstalacao) {
      promptInstalacao.prompt();
      const { outcome } = await promptInstalacao.userChoice;
      if (outcome === 'accepted') promptInstalacao = null;
      atualizarBotaoInstalar();
    } else {
      $('#dlgInstalar').showModal();
    }
  });
}

atualizarBotaoInstalar();

// ---------- Início ----------
inicio();
sincronizar();
iniciarRealtime();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
