'use strict';

// ---------- Supabase (nuvem) + LocalStorage (cache offline) ----------
const SUPABASE_URL = 'https://clfpzvipmqrmyizgwopj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_-YBFBXIIbx3uvYBxdZbrWA_vaSh7a9u';
const sb = (window.supabase && window.supabase.createClient)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

const CHAVE = 'campos_dados_v1';
let dados = carregarLocal();

function horariosPadrao(abre = 8, fecha = 24, abreSab = 9, fechaSab = 20) {
  return {
    0: { aberto: false, abre: 9, fecha: 20 },
    1: { aberto: true, abre, fecha },
    2: { aberto: true, abre, fecha },
    3: { aberto: true, abre, fecha },
    4: { aberto: true, abre, fecha },
    5: { aberto: true, abre, fecha },
    6: { aberto: true, abre: abreSab, fecha: fechaSab },
  };
}

function clonarHorarios(src) {
  const out = {};
  for (let i = 0; i <= 6; i++) {
    const h = src[i] || src[String(i)];
    out[i] = { aberto: Boolean(h.aberto), abre: Number(h.abre), fecha: Number(h.fecha) };
  }
  return out;
}

function normalizarMapaDias(mapa, base) {
  const out = {};
  for (let i = 0; i <= 6; i++) {
    const h = mapa && (mapa[i] || mapa[String(i)]);
    if (!h || typeof h !== 'object') {
      out[i] = { ...base[i] };
    } else {
      const abre = Number(h.abre ?? base[i].abre);
      let fecha = Number(h.fecha ?? base[i].fecha);
      if (fecha <= abre) fecha = Math.min(24, abre + 1);
      out[i] = { aberto: Boolean(h.aberto), abre, fecha };
    }
  }
  return out;
}

function normalizarHorarios(d) {
  const base = horariosPadrao(d.abre ?? 8, d.fecha ?? 24, d.abreSab ?? 9, d.fechaSab ?? 20);
  const legado = (d.horarios && typeof d.horarios === 'object') ? normalizarMapaDias(d.horarios, base) : base;
  if (!d.horariosCampos || typeof d.horariosCampos !== 'object') {
    d.horariosCampos = { 1: clonarHorarios(legado), 2: clonarHorarios(legado) };
  } else {
    d.horariosCampos[1] = normalizarMapaDias(d.horariosCampos[1] || d.horariosCampos['1'], legado);
    d.horariosCampos[2] = normalizarMapaDias(d.horariosCampos[2] || d.horariosCampos['2'], legado);
  }
  d.horarios = clonarHorarios(d.horariosCampos[1]);
}

function carregarLocal() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { /* ignora */ }
  if (!d || !Array.isArray(d.reservas)) d = { precoHora: 0, reservas: [] };
  if (d.abre == null) d.abre = 8;
  if (d.fecha == null) d.fecha = 24;
  if (d.abreSab == null) d.abreSab = 9;
  if (d.fechaSab == null) d.fechaSab = 20;
  if (d.fecharFeriados == null) d.fecharFeriados = true;
  normalizarHorarios(d);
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
  const rawJog = Array.isArray(row.jogadores) ? row.jogadores : [];
  const temMetaCap = rawJog.length === 1 && rawJog[0] && rawJog[0]._capitaoMeta;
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
    capitaoForma: temMetaCap ? (rawJog[0].forma || null) : (row.capitao_forma || null),
    jogadores: temMetaCap ? [] : rawJog,
  };
}

function reservaParaRow(r) {
  const jogDb = (r.jogadores && r.jogadores.length)
    ? r.jogadores
    : (r.capitaoForma ? [{ _capitaoMeta: true, forma: r.capitaoForma }] : []);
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
    jogadores: jogDb,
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
      if (!dados.horariosPersonalizados) {
        [1, 2].forEach((c) => {
          for (let i = 1; i <= 5; i++) {
            dados.horariosCampos[c][i] = { aberto: true, abre: dados.abre, fecha: dados.fecha };
          }
        });
        dados.horarios = clonarHorarios(dados.horariosCampos[1]);
      }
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
const durTxt = (d) => (d < 1 ? '30min' : (d % 1 ? `${Math.floor(d)}h30` : `${d}h`));
const horasTxt = (h) => (h > 0 && h < 1 ? '30min' : (h % 1 ? `${Math.floor(h)}h30` : `${h}h`));
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const addDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const FORMAS = [
  { id: 'dinheiro', nome: 'Dinheiro', curto: 'Dinheiro' },
  { id: 'pix', nome: 'Pix', curto: 'Pix' },
  { id: 'pix_maquininha', nome: 'Pix maquininha', curto: 'Pix maq.' },
  { id: 'credito', nome: 'Crédito', curto: 'Crédito' },
  { id: 'debito', nome: 'Débito', curto: 'Débito' },
];
const formaInfo = (id) => FORMAS.find((f) => f.id === id) || null;

// Divide o total e arredonda os centavos PARA CIMA até o próximo real inteiro
function valorPorJogador(total, n) {
  if (!n || n < 1) return total;
  const centavos = Math.round(total * 100);
  return Math.ceil(centavos / (n * 100));
}

function valorJogador(r, j) {
  if (typeof j.valor === 'number' && !isNaN(j.valor) && j.valor >= 0) return j.valor;
  return valorPorJogador(r.total, r.jogadores.length);
}

function financeiro(r) {
  const n = r.jogadores.length;
  if (!n) {
    const recebido = r.capitaoPago ? r.total : 0;
    return { previsto: r.total, recebido, pendente: r.total - recebido };
  }
  let previsto = 0, recebido = 0;
  r.jogadores.forEach((j) => {
    const v = valorJogador(r, j);
    previsto += v;
    if (j.pago) recebido += v;
  });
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
  recalcularValorPadrao();
  atualizarFiltros();
  mostrar('telaReserva', `Campo ${campo}`);
}

function recalcularValorPadrao() {
  const dur = Number($('#fDuracao').value);
  const padrao = Math.round(dados.precoHora * dur * 100) / 100;
  $('#fValor').value = padrao > 0 ? padrao : '';
}

function lerValorReserva() {
  const v = parseFloat(String($('#fValor').value).replace(',', '.'));
  return isNaN(v) || v < 0 ? 0 : Math.round(v * 100) / 100;
}

function atualizarFiltros() {
  const dur = Number($('#fDuracao').value);
  const total = lerValorReserva();
  const n = Number($('#fJogadores').value);
  let txt = total > 0
    ? `Total: <strong>${brl(total)}</strong> (${durTxt(dur)})`
    : '⚠️ Informe o valor da reserva ou defina o valor da hora no ⚙.';
  if (total > 0 && n > 0) txt += `<br>Por jogador: <strong>${brl(valorPorJogador(total, n))}</strong>`;
  const data = $('#fData').value;
  if (data) {
    const exp = expedienteDia(data, campoAtual);
    if (exp.fechado) {
      txt = exp.feriado
        ? `⚠️ Feriado (${exp.feriado}) — sem jogos nos campos.`
        : `⚠️ Campo ${campoAtual} fechado neste dia.`;
    }
  }
  $('#totalPrev').innerHTML = txt;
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
$('#fDuracao').addEventListener('change', () => { recalcularValorPadrao(); atualizarFiltros(); });
['#fData', '#fHora', '#fValor', '#fJogadores'].forEach((s) => $(s).addEventListener('input', atualizarFiltros));

function itemReserva(r, comData) {
  const li = document.createElement('li');
  const p = contarPagos(r);
  const pagoTudo = p.ok === p.total;
  li.className = pagoTudo ? 'pago' : 'pendente';
  const info = comData ? `<small>${dataBR(r.data)} · Campo ${r.campo} · ${brl(financeiro(r).previsto)}</small>` : '';
  li.innerHTML = `<span><strong>${r.hora}–${fimReserva(r)}</strong> · ${esc(r.capitao)}${info}</span>
    <span class="badge ${pagoTudo ? 'ok' : ''}">${p.ok}/${p.total} pagos</span>`;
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

  const total = lerValorReserva();
  if (total <= 0) { erro.textContent = 'Informe o valor da reserva (ou defina o valor da hora no ⚙).'; return; }
  if (!data || !hora) { erro.textContent = 'Escolha a data e o horário.'; return; }
  const expRes = expedienteDia(data, campoAtual);
  if (expRes.fechado) {
    erro.textContent = expRes.feriado
      ? `Feriado (${expRes.feriado}) — sem jogos nos campos.`
      : `Campo ${campoAtual} fechado neste dia.`;
    return;
  }
  if (!capitao) { erro.textContent = 'Informe o nome do capitão.'; return; }
  const c = conflita(campoAtual, data, hora, dur);
  if (c) { erro.textContent = `Horário ocupado (reserva de ${c.capitao} às ${c.hora}).`; return; }

  const por = valorPorJogador(total, n);
  const precoHoraEfetivo = Math.round((total / dur) * 100) / 100;
  const r = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    campo: campoAtual, data, hora, duracao: dur,
    precoHora: precoHoraEfetivo,
    total,
    capitao, capitaoPago: false, capitaoForma: null,
    jogadores: Array.from({ length: n }, (_, i) => ({ nome: `Jogador ${i + 1}`, valor: por, pago: false, forma: null })),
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

const OPCOES_DUR = [
  { v: 0.5, t: '30 min' },
  { v: 1, t: '1 hora' },
  { v: 1.5, t: '1h30' },
  { v: 2, t: '2 horas' },
  { v: 2.5, t: '2h30' },
  { v: 3, t: '3 horas' },
  { v: 3.5, t: '3h30' },
  { v: 4, t: '4 horas' },
];

function renderDetalhe() {
  const r = reservaAtual;
  const n = r.jogadores.length;
  const por = valorPorJogador(r.total, n);
  const f = financeiro(r);
  const optsDur = OPCOES_DUR.map((o) =>
    `<option value="${o.v}" ${Number(r.duracao) === o.v ? 'selected' : ''}>${o.t}</option>`
  ).join('');

  $('#resumo').innerHTML = `
    <p>📅 ${dataBR(r.data)} · 🕒 ${r.hora}–${fimReserva(r)} (${durTxt(r.duracao)})</p>
    <p>Capitão: <strong>${esc(r.capitao)}</strong></p>
    <p>Total: <strong>${brl(r.total)}</strong> · ${brl(r.precoHora)}/hora</p>
    <p class="valor">${n ? `${brl(por)} base por jogador` : `${brl(r.total)} para o capitão`}</p>
    ${n ? `<p><small id="resumoArrecadacao">${n} jogadores · arrecadação: ${brl(f.previsto)} · recebido: ${brl(f.recebido)}</small></p>` : ''}
    <div class="grid2" style="margin-top:12px">
      <label>Horário
        <input type="time" id="dHora" step="1800" value="${r.hora}" />
      </label>
      <label>Duração
        <select id="dDuracao">${optsDur}</select>
      </label>
    </div>
    <div class="grid2">
      <label>Valor total (R$)
        <input type="number" id="dTotal" min="0" step="0.01" inputmode="decimal" value="${Number(r.total.toFixed(2))}" />
      </label>
      <label>Jogadores
        <input type="number" id="dJog" min="0" max="50" inputmode="numeric" value="${n || ''}" placeholder="Vazio = capitão" />
      </label>
    </div>
    <p id="erroDetalhe" class="erro"></p>`;

  const atualizarHorarioDuracao = () => {
    const novaHora = $('#dHora').value;
    const novaDur = Number($('#dDuracao').value);
    const erro = $('#erroDetalhe');
    if (!novaHora || !novaDur) return;
    const c = conflita(r.campo, r.data, novaHora, novaDur, r.id);
    if (c) {
      erro.textContent = `Horário ocupado (reserva de ${c.capitao} das ${c.hora} às ${fimReserva(c)}).`;
      $('#dHora').value = r.hora;
      $('#dDuracao').value = String(r.duracao);
      return;
    }
    erro.textContent = '';
    const mudouDur = novaDur !== r.duracao;
    r.hora = novaHora;
    if (mudouDur) {
      const baseHora = r.precoHora > 0 ? r.precoHora : dados.precoHora;
      r.duracao = novaDur;
      if (baseHora > 0) {
        r.total = Math.round(baseHora * novaDur * 100) / 100;
        if (r.jogadores.length) {
          const novoPor = valorPorJogador(r.total, r.jogadores.length);
          r.jogadores.forEach((j) => { j.valor = novoPor; });
        }
      }
    }
    salvarReserva(r);
    renderDetalhe();
  };

  $('#dHora').addEventListener('change', atualizarHorarioDuracao);
  $('#dDuracao').addEventListener('change', atualizarHorarioDuracao);
  $('#dTotal').addEventListener('change', (e) => {
    const num = parseFloat(String(e.target.value).replace(',', '.'));
    const novoTotal = isNaN(num) || num < 0 ? 0 : Math.round(num * 100) / 100;
    r.total = novoTotal;
    r.precoHora = r.duracao > 0 ? Math.round((novoTotal / r.duracao) * 100) / 100 : novoTotal;
    if (r.jogadores.length) {
      const novoPor = valorPorJogador(r.total, r.jogadores.length);
      r.jogadores.forEach((j) => { j.valor = novoPor; });
    }
    salvarReserva(r);
    renderDetalhe();
  });
  $('#dJog').addEventListener('change', (e) => alterarNumJogadores(parseInt(e.target.value, 10) || 0));

  const ul = $('#listaJogadores');
  ul.innerHTML = '';
  if (!n) {
    ul.appendChild(linhaJogador({
      nome: r.capitao,
      valor: r.total,
      editavel: false,
      pago: r.capitaoPago,
      forma: r.capitaoForma,
      ehCapitao: true,
      aoRenomear: (nome) => { r.capitao = nome || r.capitao; },
      aoAlterarValor: null,
      aoClicarPagar: () => abrirModalPagamento({
        titulo: r.capitao,
        valor: r.total,
        pago: r.capitaoPago,
        forma: r.capitaoForma,
        aoEscolher: (forma) => { r.capitaoPago = true; r.capitaoForma = forma; salvarReserva(r); renderDetalhe(); },
        aoDesmarcar: () => { r.capitaoPago = false; r.capitaoForma = null; salvarReserva(r); renderDetalhe(); },
      }),
    }));
  } else {
    r.jogadores.forEach((j, i) => {
      const valAtual = valorJogador(r, j);
      ul.appendChild(linhaJogador({
        nome: j.nome,
        valor: valAtual,
        editavel: true,
        pago: j.pago,
        forma: j.forma,
        ehCapitao: false,
        aoRenomear: (nome) => { j.nome = nome || `Jogador ${i + 1}`; },
        aoAlterarValor: (v) => {
          j.valor = v;
          const el = $('#resumoArrecadacao');
          if (el) {
            const fn = financeiro(r);
            el.textContent = `${n} jogadores · arrecadação: ${brl(fn.previsto)} · recebido: ${brl(fn.recebido)}`;
          }
        },
        aoClicarPagar: () => abrirModalPagamento({
          titulo: j.nome,
          valor: valorJogador(r, j),
          pago: j.pago,
          forma: j.forma,
          aoEscolher: (forma) => { j.pago = true; j.forma = forma; salvarReserva(r); renderDetalhe(); },
          aoDesmarcar: () => { j.pago = false; j.forma = null; salvarReserva(r); renderDetalhe(); },
        }),
      }));
    });
  }
  const p = contarPagos(r);
  const b = $('#progresso');
  b.textContent = `${p.ok}/${p.total} pagos`;
  b.classList.toggle('ok', p.ok === p.total);
}

function linhaJogador({ nome, valor, editavel, pago, forma, ehCapitao, aoRenomear, aoAlterarValor, aoClicarPagar }) {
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

  let valEl;
  if (editavel) {
    valEl = document.createElement('div');
    valEl.className = 'val-edit';
    const cifrao = document.createElement('span');
    cifrao.textContent = 'R$';
    const inpVal = document.createElement('input');
    inpVal.type = 'number';
    inpVal.min = '0';
    inpVal.step = '0.01';
    inpVal.inputMode = 'decimal';
    inpVal.value = Number(valor.toFixed(2));
    inpVal.setAttribute('aria-label', 'Valor do jogador');
    let timerVal = null;
    const lerValor = () => {
      const num = parseFloat(String(inpVal.value).replace(',', '.'));
      return isNaN(num) || num < 0 ? 0 : Math.round(num * 100) / 100;
    };
    inpVal.addEventListener('input', () => {
      aoAlterarValor(lerValor());
      clearTimeout(timerVal);
      timerVal = setTimeout(() => salvarReserva(reservaAtual), 500);
    });
    inpVal.addEventListener('change', () => {
      clearTimeout(timerVal);
      aoAlterarValor(lerValor());
      salvarReserva(reservaAtual);
      renderDetalhe();
    });
    valEl.append(cifrao, inpVal);
  } else {
    valEl = document.createElement('span');
    valEl.className = 'val';
    valEl.textContent = brl(valor);
  }

  const ok = document.createElement('button');
  ok.className = 'btn-ok' + (pago ? ' pago' : '');
  const fi = formaInfo(forma);
  ok.textContent = pago ? `✓ ${fi ? fi.curto : 'Pago'}` : 'OK';
  ok.title = pago && fi ? `Pago em ${fi.nome} (clique para alterar)` : 'Marcar como pago';
  ok.addEventListener('click', aoClicarPagar);
  li.append(inp, valEl, ok);
  return li;
}

// ---------- Modal forma de pagamento ----------
let pagCtx = null;

function abrirModalPagamento(ctx) {
  pagCtx = ctx;
  $('#pagInfo').textContent = `${ctx.titulo} · ${brl(ctx.valor)}`;
  document.querySelectorAll('#pagOpcoes .btn-forma').forEach((b) => {
    b.classList.toggle('ativa', ctx.pago && ctx.forma === b.dataset.forma);
  });
  $('#btnPagDesmarcar').classList.toggle('hidden', !ctx.pago);
  $('#dlgPagamento').showModal();
}

document.querySelectorAll('#pagOpcoes .btn-forma').forEach((b) => {
  b.addEventListener('click', () => {
    if (!pagCtx) return;
    const fn = pagCtx.aoEscolher;
    pagCtx = null;
    $('#dlgPagamento').close();
    fn(b.dataset.forma);
  });
});
$('#btnPagDesmarcar').addEventListener('click', () => {
  if (!pagCtx) return;
  const fn = pagCtx.aoDesmarcar;
  pagCtx = null;
  $('#dlgPagamento').close();
  fn();
});
$('#btnPagCancelar').addEventListener('click', () => { pagCtx = null; $('#dlgPagamento').close(); });

function alterarNumJogadores(n) {
  const r = reservaAtual;
  n = Math.max(0, Math.min(50, n));
  if (n < r.jogadores.length) r.jogadores = r.jogadores.slice(0, n);
  while (r.jogadores.length < n) r.jogadores.push({ nome: `Jogador ${r.jogadores.length + 1}`, pago: false, forma: null });
  const por = valorPorJogador(r.total, n);
  r.jogadores.forEach((j) => { j.valor = por; });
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
let calFiltroIni = null; // minutos desde 00:00 (ou null = sem limite inicial)
let calFiltroFim = null; // minutos desde 00:00 (ou null = sem limite final)

// ---------- Feriados de Goiânia (Nacionais + Municipais + Móveis) ----------
const _cacheFeriados = {};

function dataPascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

function feriadosAnoGoiania(ano) {
  if (_cacheFeriados[ano]) return _cacheFeriados[ano];
  const pascoa = dataPascoa(ano);
  const mapa = {
    [`${ano}-01-01`]: 'Confraternização Universal',
    [`${ano}-04-21`]: 'Tiradentes',
    [`${ano}-05-01`]: 'Dia do Trabalhador',
    [`${ano}-05-24`]: 'Nossa Sra. Auxiliadora (Padroeira de Goiânia)',
    [`${ano}-09-07`]: 'Independência do Brasil',
    [`${ano}-10-12`]: 'Nossa Sra. Aparecida',
    [`${ano}-10-24`]: 'Aniversário de Goiânia',
    [`${ano}-11-02`]: 'Finados',
    [`${ano}-11-15`]: 'Proclamação da República',
    [`${ano}-11-20`]: 'Consciência Negra',
    [`${ano}-12-25`]: 'Natal',
    [toISO(addDias(pascoa, -47))]: 'Carnaval',
    [toISO(addDias(pascoa, -2))]: 'Sexta-feira Santa',
    [toISO(addDias(pascoa, 60))]: 'Corpus Christi',
  };
  _cacheFeriados[ano] = mapa;
  return mapa;
}

function feriadoGoiania(dataISO) {
  if (!dataISO) return null;
  const ano = Number(dataISO.slice(0, 4));
  return feriadosAnoGoiania(ano)[dataISO] || null;
}

function expedienteDia(dataISO, campo) {
  const fer = dados.fecharFeriados ? feriadoGoiania(dataISO) : null;
  if (fer) return { abre: 0, fecha: 0, fechado: true, feriado: fer };
  const dia = deISO(dataISO).getDay();
  const c = campo === 1 || campo === 2 ? campo : 1;
  const mapa = dados.horariosCampos && dados.horariosCampos[c];
  const h = (mapa && mapa[dia]) || { aberto: dia !== 0, abre: dados.abre, fecha: dados.fecha };
  if (!h.aberto) return { abre: 0, fecha: 0, fechado: true, feriado: null };
  return { abre: h.abre, fecha: h.fecha, fechado: false, feriado: null };
}

function diaFechadoAmbos(dataISO) {
  return expedienteDia(dataISO, 1).fechado && expedienteDia(dataISO, 2).fechado;
}

function campoAbertoNoMin(campo, dataISO, min) {
  const exp = expedienteDia(dataISO, campo);
  return !exp.fechado && min >= exp.abre * 60 && min < exp.fecha * 60;
}

function horariosDia(dataISO) {
  const e1 = expedienteDia(dataISO, 1);
  const e2 = expedienteDia(dataISO, 2);
  if (e1.fechado && e2.fechado) return [];
  const abertos = [e1, e2].filter((e) => !e.fechado);
  const minAbre = Math.min(...abertos.map((e) => e.abre));
  const maxFecha = Math.max(...abertos.map((e) => e.fecha));
  const mins = [];
  for (let m = minAbre * 60; m < maxFecha * 60; m += 30) {
    if (campoAbertoNoMin(1, dataISO, m) || campoAbertoNoMin(2, dataISO, m)) mins.push(m);
  }
  return mins;
}

function filtrarSlots(mins) {
  return mins.filter((m) => {
    if (calFiltroIni != null && m < calFiltroIni) return false;
    if (calFiltroFim != null && m >= calFiltroFim) return false;
    return true;
  });
}

function preencherFiltroHoraCal() {
  const selIni = $('#calFiltroIni');
  const selFim = $('#calFiltroFim');
  if (!selIni || !selFim) return;
  const todos = [1, 2].flatMap((c) => Object.values((dados.horariosCampos && dados.horariosCampos[c]) || {}));
  const abertos = todos.filter((h) => h && h.aberto);
  const minAbre = abertos.length ? Math.min(...abertos.map((h) => h.abre)) : dados.abre;
  const maxFecha = abertos.length ? Math.max(...abertos.map((h) => h.fecha)) : dados.fecha;

  selIni.innerHTML = '<option value="">Início</option>';
  for (let m = minAbre * 60; m < maxFecha * 60; m += 30) {
    selIni.add(new Option(deMin(m), String(m)));
  }
  selFim.innerHTML = '<option value="">Fim</option>';
  for (let m = minAbre * 60 + 30; m <= maxFecha * 60; m += 30) {
    selFim.add(new Option(m === 1440 ? '00:00' : deMin(m), String(m)));
  }

  selIni.value = calFiltroIni != null ? String(calFiltroIni) : '';
  if (selIni.value === '') calFiltroIni = null;
  selFim.value = calFiltroFim != null ? String(calFiltroFim) : '';
  if (selFim.value === '') calFiltroFim = null;
}

function reservaNoHorario(campo, data, min) {
  const ini = min, fim = min + 30;
  return dados.reservas.find((r) => {
    if (r.campo !== campo || r.data !== data) return false;
    const i2 = paraMin(r.hora), f2 = i2 + r.duracao * 60;
    return ini < f2 && i2 < fim;
  });
}

function statusDia(data) {
  if (diaFechadoAmbos(data)) {
    const fer = dados.fecharFeriados ? feriadoGoiania(data) : null;
    const doDia = dados.reservas.filter((r) => r.data === data);
    if (!doDia.length) return { cls: 'fechado', qtd: 0, fechado: true, feriado: fer };
    const tudoPago = doDia.every((r) => { const p = contarPagos(r); return p.ok === p.total; });
    return { cls: tudoPago ? 'pago' : 'pendente', qtd: doDia.length, fechado: true, feriado: fer };
  }
  if (calFiltroIni != null || calFiltroFim != null) {
    const hs = filtrarSlots(horariosDia(data));
    if (!hs.length) return { cls: 'passado', qtd: 0 };
    const mapa = new Map();
    hs.forEach((m) => {
      [2, 1].forEach((c) => {
        const r = reservaNoHorario(c, data, m);
        if (r) mapa.set(r.id, r);
      });
    });
    const rs = [...mapa.values()];
    if (!rs.length) return { cls: '', qtd: 0 };
    const tudoPago = rs.every((r) => { const p = contarPagos(r); return p.ok === p.total; });
    return { cls: tudoPago ? 'pago' : 'pendente', qtd: rs.length };
  }
  const doDia = dados.reservas.filter((r) => r.data === data);
  const qtd = doDia.length;
  if (!qtd) return { cls: '', qtd };
  const tudoPago = doDia.every((r) => {
    const p = contarPagos(r);
    return p.ok === p.total;
  });
  return { cls: tudoPago ? 'pago' : 'pendente', qtd };
}

function abrirCalendario() {
  preencherFiltroHoraCal();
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
    const subTxt = st.qtd ? `${st.qtd} res.` : (st.feriado ? 'Feriado' : (st.fechado ? 'Fechado' : ''));
    if (st.feriado) b.title = `Feriado: ${st.feriado}`;
    b.innerHTML = `${d}${subTxt ? `<small>${subTxt}</small>` : ''}`;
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
  const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const hoje = hojeISO();
  if (diaFechadoAmbos(calDia)) {
    const fer = dados.fecharFeriados ? feriadoGoiania(calDia) : null;
    box.innerHTML = fer
      ? `<p class="sub">Feriado em Goiânia: <strong>${esc(fer)}</strong> — sem jogos nos campos.</p>`
      : '<p class="sub">Fechado neste dia.</p>';
    return;
  }
  let hs = horariosDia(calDia);
  if (!hs.length) {
    box.innerHTML = '<p class="sub">Defina o horário de funcionamento no ⚙.</p>';
    return;
  }
  if (calFiltroIni != null || calFiltroFim != null) {
    hs = filtrarSlots(hs);
    if (!hs.length) {
      box.innerHTML = '<p class="sub">Nenhum horário dentro deste intervalo neste dia.</p>';
      return;
    }
  }
  const renderizados = { 1: new Set(), 2: new Set() };
  hs.forEach((m, idx) => {
    const rowNum = idx + 1;
    const hora = deMin(m);
    const horaFim = deMin(m + 30);
    const spHora = document.createElement('span');
    spHora.className = 'slot-hora';
    spHora.style.gridColumn = '1';
    spHora.style.gridRow = String(rowNum);
    spHora.textContent = `${hora}–${horaFim}`;
    box.appendChild(spHora);

    const passado = calDia < hoje || (calDia === hoje && (m + 30) <= agoraMin);
    [2, 1].forEach((c, colIdx) => {
      const gridCol = String(colIdx + 2);
      const r = reservaNoHorario(c, calDia, m);
      if (r) {
        if (renderizados[c].has(r.id)) return;
        renderizados[c].add(r.id);
        let span = 1;
        while (idx + span < hs.length) {
          const prox = reservaNoHorario(c, calDia, hs[idx + span]);
          if (prox && prox.id === r.id) span++;
          else break;
        }
        const b = document.createElement('button');
        const p = contarPagos(r);
        const pagoTudo = p.ok === p.total;
        const fim = fimReserva(r);
        const fimPassado = calDia < hoje || (calDia === hoje && (paraMin(r.hora) + r.duracao * 60) <= agoraMin);
        b.className = 'slot ' + (pagoTudo ? 'pago' : 'pendente') + (fimPassado ? ' passado' : '');
        b.style.gridColumn = gridCol;
        b.style.gridRow = `${rowNum} / span ${span}`;
        b.innerHTML = `<strong>${esc(r.capitao)}</strong><small>${r.hora}–${fim}</small>`;
        b.title = `${r.hora}–${fim} · ${r.capitao} (${p.ok}/${p.total} pagos)`;
        b.addEventListener('click', () => ir(() => abrirDetalhe(r.id)));
        box.appendChild(b);
      } else if (!campoAbertoNoMin(c, calDia, m)) {
        const b = document.createElement('button');
        b.className = 'slot fechado';
        b.style.gridColumn = gridCol;
        b.style.gridRow = String(rowNum);
        b.textContent = 'Fechado';
        b.disabled = true;
        box.appendChild(b);
      } else {
        const b = document.createElement('button');
        b.className = 'slot livre' + (passado ? ' passado' : '');
        b.style.gridColumn = gridCol;
        b.style.gridRow = String(rowNum);
        b.textContent = 'Livre';
        b.addEventListener('click', () => {
          const d = calDia;
          ir(() => abrirReserva(c, d, hora));
        });
        box.appendChild(b);
      }
    });
  });
}

$('#calAnt').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() - 1, 1); renderCalendario(); });
$('#calProx').addEventListener('click', () => { calMes = new Date(calMes.getFullYear(), calMes.getMonth() + 1, 1); renderCalendario(); });
function aoMudarFiltroHora() {
  const vIni = $('#calFiltroIni').value;
  const vFim = $('#calFiltroFim').value;
  calFiltroIni = vIni === '' ? null : Number(vIni);
  calFiltroFim = vFim === '' ? null : Number(vFim);
  if (calFiltroIni != null && calFiltroFim != null && calFiltroFim <= calFiltroIni) {
    calFiltroFim = Math.min(1440, calFiltroIni + 30);
    $('#calFiltroFim').value = String(calFiltroFim);
  }
  renderCalendario();
}
$('#calFiltroIni').addEventListener('change', aoMudarFiltroHora);
$('#calFiltroFim').addEventListener('change', aoMudarFiltroHora);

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

function dadosRelatorio() {
  const iv = intervaloRelatorio();
  const campo = Number($('#relCampo').value);
  const doPeriodo = dados.reservas
    .filter((r) => r.data >= iv.ini && r.data <= iv.fim)
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  const lista = campo ? doPeriodo.filter((r) => r.campo === campo) : doPeriodo;
  const s = resumir(lista);
  let horasAbertas = 0;
  const camposAtivos = campo ? [campo] : [1, 2];
  let cur = deISO(iv.ini);
  for (let i = 0; i < iv.dias; i++) {
    const iso = toISO(cur);
    camposAtivos.forEach((c) => {
      const exp = expedienteDia(iso, c);
      if (!exp.fechado) horasAbertas += Math.max(0, exp.fecha - exp.abre);
    });
    cur = addDias(cur, 1);
  }
  const ocupacao = horasAbertas ? Math.round((s.horas / horasAbertas) * 100) : 0;

  const porCampo = [1, 2].map((c) => ({ campo: c, ...resumir(doPeriodo.filter((r) => r.campo === c)) }));

  const mapaF = {};
  FORMAS.forEach((f) => { mapaF[f.id] = { nome: f.nome, qtd: 0, total: 0 }; });
  const semForma = { nome: 'Não informado', qtd: 0, total: 0 };
  lista.forEach((r) => {
    if (!r.jogadores.length) {
      if (r.capitaoPago) {
        const dst = mapaF[r.capitaoForma] || semForma;
        dst.qtd++; dst.total += r.total;
      }
    } else {
      r.jogadores.forEach((j) => {
        if (!j.pago) return;
        const dst = mapaF[j.forma] || semForma;
        dst.qtd++; dst.total += valorJogador(r, j);
      });
    }
  });
  const porForma = [...FORMAS.map((f) => mapaF[f.id]), ...(semForma.qtd ? [semForma] : [])];
  const totalQtdF = porForma.reduce((a, x) => a + x.qtd, 0);
  const totalValF = porForma.reduce((a, x) => a + x.total, 0);

  return { iv, campo, doPeriodo, lista, s, ocupacao, porCampo, porForma, totalQtdF, totalValF };
}

function renderRelatorio() {
  document.querySelectorAll('#relPeriodo button').forEach((b) => b.classList.toggle('ativo', b.dataset.p === relPeriodo));
  const d = dadosRelatorio();
  $('#relRotulo').textContent = d.iv.rotulo;

  $('#relKpis').innerHTML = `
    <div class="kpi"><span>Reservas</span><strong>${d.s.qtd}</strong></div>
    <div class="kpi"><span>Horas alugadas</span><strong>${horasTxt(d.s.horas)}</strong></div>
    <div class="kpi"><span>Valor previsto</span><strong>${brl(d.s.previsto)}</strong></div>
    <div class="kpi"><span>Ocupação</span><strong>${d.ocupacao}%</strong></div>
    <div class="kpi verde"><span>Recebido</span><strong>${brl(d.s.recebido)}</strong></div>
    <div class="kpi vermelho"><span>A receber</span><strong>${brl(d.s.pendente)}</strong></div>`;

  const linhas = d.porCampo.map((x) =>
    `<tr><td>Campo ${x.campo}</td><td>${x.qtd}</td><td>${horasTxt(x.horas)}</td><td>${brl(x.recebido)}</td><td>${brl(x.pendente)}</td></tr>`
  ).join('');
  $('#relPorCampo').innerHTML = `<table class="tabela">
    <tr><th>Campo</th><th>Res.</th><th>Horas</th><th>Recebido</th><th>A receber</th></tr>${linhas}</table>`;

  const linhasF = d.porForma.map((x) =>
    `<tr><td>${x.nome}</td><td>${x.qtd}</td><td>${brl(x.total)}</td></tr>`
  ).join('');
  $('#relPorForma').innerHTML = `<table class="tabela">
    <tr><th>Forma</th><th>Pagos</th><th>Total</th></tr>
    ${linhasF}
    <tr class="total-row"><td>Total recebido</td><td>${d.totalQtdF}</td><td>${brl(d.totalValF)}</td></tr>
  </table>`;

  const ul = $('#relLista');
  ul.innerHTML = '';
  if (!d.lista.length) ul.innerHTML = '<li class="vazio">Nenhuma reserva neste período.</li>';
  else d.lista.forEach((r) => ul.appendChild(itemReserva(r, true)));
}

function exportarRelatorioPDF() {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    window.print();
    return;
  }
  const d = dadosRelatorio();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const verde = [15, 81, 50];
  const campoTxt = d.campo ? `Campo ${d.campo}` : 'Todos os campos';
  const periodoNome = { dia: 'Dia', semana: 'Semana', mes: 'Mês', ano: 'Ano' }[relPeriodo] || '';
  const agora = new Date().toLocaleString('pt-BR');

  // Cabeçalho
  doc.setFillColor(...verde);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont(undefined, 'bold');
  doc.text('Campos — Relatório de Reservas', 14, 12);
  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  doc.text(`${periodoNome}: ${d.iv.rotulo}  |  ${campoTxt}`, 14, 19);
  doc.text(`Gerado em ${agora}`, 196, 19, { align: 'right' });

  let y = 34;
  doc.setTextColor(29, 43, 36);
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text('Resumo geral', 14, y);
  doc.autoTable({
    startY: y + 3,
    head: [['Reservas', 'Horas alugadas', 'Valor previsto', 'Ocupação', 'Recebido', 'A receber']],
    body: [[String(d.s.qtd), horasTxt(d.s.horas), brl(d.s.previsto), `${d.ocupacao}%`, brl(d.s.recebido), brl(d.s.pendente)]],
    theme: 'grid',
    headStyles: { fillColor: verde, fontSize: 9 },
    styles: { fontSize: 9.5, halign: 'center' },
    margin: { left: 14, right: 14 },
  });

  y = doc.lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text('Por campo', 14, y);
  doc.autoTable({
    startY: y + 3,
    head: [['Campo', 'Reservas', 'Horas', 'Recebido', 'A receber']],
    body: d.porCampo.map((x) => [`Campo ${x.campo}`, String(x.qtd), horasTxt(x.horas), brl(x.recebido), brl(x.pendente)]),
    theme: 'striped',
    headStyles: { fillColor: verde, fontSize: 9 },
    styles: { fontSize: 9 },
    margin: { left: 14, right: 14 },
  });

  y = doc.lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text('Por forma de pagamento', 14, y);
  doc.autoTable({
    startY: y + 3,
    head: [['Forma de pagamento', 'Pagamentos', 'Total']],
    body: [
      ...d.porForma.map((x) => [x.nome, String(x.qtd), brl(x.total)]),
      [{ content: 'Total recebido', styles: { fontStyle: 'bold' } }, { content: String(d.totalQtdF), styles: { fontStyle: 'bold' } }, { content: brl(d.totalValF), styles: { fontStyle: 'bold' } }],
    ],
    theme: 'striped',
    headStyles: { fillColor: verde, fontSize: 9 },
    styles: { fontSize: 9 },
    margin: { left: 14, right: 14 },
  });

  y = doc.lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text('Reservas do período', 14, y);
  const bodyRes = d.lista.length
    ? d.lista.map((r) => {
        const f = financeiro(r);
        const p = contarPagos(r);
        return [dataBR(r.data), `${r.hora}–${fimReserva(r)}`, `Campo ${r.campo}`, r.capitao, `${p.ok}/${p.total}`, brl(f.previsto), brl(f.recebido), brl(f.pendente)];
      })
    : [['Nenhuma reserva neste período.', '', '', '', '', '', '', '']];
  doc.autoTable({
    startY: y + 3,
    head: [['Data', 'Horário', 'Campo', 'Capitão', 'Pagos', 'Previsto', 'Recebido', 'A receber']],
    body: bodyRes,
    theme: 'striped',
    headStyles: { fillColor: verde, fontSize: 8.5 },
    styles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  const slug = d.iv.ini + (d.iv.ini !== d.iv.fim ? `_a_${d.iv.fim}` : '');
  doc.save(`relatorio-campos-${slug}.pdf`);
}

document.querySelectorAll('#relPeriodo button').forEach((b) =>
  b.addEventListener('click', () => { relPeriodo = b.dataset.p; renderRelatorio(); }));
$('#relAnt').addEventListener('click', () => moverRelatorio(-1));
$('#relProx').addEventListener('click', () => moverRelatorio(1));
$('#relCampo').addEventListener('change', renderRelatorio);
$('#btnExportarPdf').addEventListener('click', exportarRelatorioPDF);

// ---------- Adm ----------
const ORDEM_DIAS = [
  { d: 1, nome: 'Seg' },
  { d: 2, nome: 'Ter' },
  { d: 3, nome: 'Qua' },
  { d: 4, nome: 'Qui' },
  { d: 5, nome: 'Sex' },
  { d: 6, nome: 'Sáb' },
  { d: 0, nome: 'Dom' },
];

(function construirAdmDias() {
  const box = $('#admDias');
  if (!box) return;
  box.innerHTML = '';
  ORDEM_DIAS.forEach(({ d, nome }) => {
    const row = document.createElement('div');
    row.className = 'adm-dia';
    row.dataset.dia = d;

    const lbl = document.createElement('label');
    lbl.className = 'dia-check';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.id = `admAberto_${d}`;
    lbl.append(chk, document.createTextNode(nome));

    const selAbre = document.createElement('select');
    selAbre.id = `admAbre_${d}`;
    selAbre.setAttribute('aria-label', `${nome} abre às`);
    for (let h = 0; h <= 23; h++) selAbre.add(new Option(`${String(h).padStart(2, '0')}:00`, h));

    const ate = document.createElement('span');
    ate.className = 'ate';
    ate.textContent = 'às';

    const selFecha = document.createElement('select');
    selFecha.id = `admFecha_${d}`;
    selFecha.setAttribute('aria-label', `${nome} fecha às`);
    for (let h = 1; h <= 24; h++) selFecha.add(new Option(h === 24 ? '00:00' : `${String(h).padStart(2, '0')}:00`, h));

    chk.addEventListener('change', () => {
      const aberto = chk.checked;
      selAbre.disabled = !aberto;
      selFecha.disabled = !aberto;
      row.classList.toggle('fechado', !aberto);
    });

    row.append(lbl, selAbre, ate, selFecha);
    box.appendChild(row);
  });
})();

let admCampoAtivo = 2;
let admRascunho = null;

function salvarRascunhoAdmAtual() {
  if (!admRascunho) return;
  ORDEM_DIAS.forEach(({ d }) => {
    const aberto = $(`#admAberto_${d}`).checked;
    const abre = Number($(`#admAbre_${d}`).value);
    let fecha = Number($(`#admFecha_${d}`).value);
    if (fecha <= abre) fecha = Math.min(24, abre + 1);
    admRascunho[admCampoAtivo][d] = { aberto, abre, fecha };
  });
}

function carregarRascunhoAdmNaTela() {
  document.querySelectorAll('#admCampoTabs button').forEach((b) => {
    b.classList.toggle('ativo', Number(b.dataset.campo) === admCampoAtivo);
  });
  const outro = admCampoAtivo === 2 ? 1 : 2;
  $('#btnCopiarHorarios').textContent = `Copiar horários do Campo ${admCampoAtivo} para o Campo ${outro}`;
  ORDEM_DIAS.forEach(({ d }) => {
    const h = admRascunho[admCampoAtivo][d];
    const chk = $(`#admAberto_${d}`);
    const selA = $(`#admAbre_${d}`);
    const selF = $(`#admFecha_${d}`);
    const row = chk.closest('.adm-dia');
    chk.checked = Boolean(h.aberto);
    selA.value = h.abre;
    selF.value = h.fecha;
    selA.disabled = !h.aberto;
    selF.disabled = !h.aberto;
    row.classList.toggle('fechado', !h.aberto);
  });
}

document.querySelectorAll('#admCampoTabs button').forEach((b) => {
  b.addEventListener('click', () => {
    salvarRascunhoAdmAtual();
    admCampoAtivo = Number(b.dataset.campo);
    carregarRascunhoAdmNaTela();
  });
});

$('#btnCopiarHorarios').addEventListener('click', () => {
  salvarRascunhoAdmAtual();
  const outro = admCampoAtivo === 2 ? 1 : 2;
  admRascunho[outro] = clonarHorarios(admRascunho[admCampoAtivo]);
  const btn = $('#btnCopiarHorarios');
  btn.textContent = `✓ Copiado para o Campo ${outro}!`;
  setTimeout(() => {
    if ($('#dlgAdm').open) btn.textContent = `Copiar horários do Campo ${admCampoAtivo} para o Campo ${outro}`;
  }, 1500);
});

$('#btnAdm').addEventListener('click', () => {
  normalizarHorarios(dados);
  $('#admPreco').value = dados.precoHora || '';
  $('#admFeriados').checked = dados.fecharFeriados !== false;
  admRascunho = {
    1: clonarHorarios(dados.horariosCampos[1]),
    2: clonarHorarios(dados.horariosCampos[2]),
  };
  admCampoAtivo = 2;
  carregarRascunhoAdmNaTela();
  $('#dlgAdm').showModal();
});
$('#dlgAdm').addEventListener('close', () => {
  if ($('#dlgAdm').returnValue !== 'ok') { admRascunho = null; return; }
  salvarRascunhoAdmAtual();
  const v = parseFloat(String($('#admPreco').value).replace(',', '.'));
  dados.precoHora = isNaN(v) || v < 0 ? 0 : Math.round(v * 100) / 100;
  dados.fecharFeriados = $('#admFeriados').checked;
  dados.horariosCampos = admRascunho;
  dados.horarios = clonarHorarios(dados.horariosCampos[1]);
  admRascunho = null;
  const primeiroUtil = [1, 2, 3, 4, 5].map((i) => dados.horariosCampos[1][i]).find((h) => h.aberto);
  if (primeiroUtil) { dados.abre = primeiroUtil.abre; dados.fecha = primeiroUtil.fecha; }
  if (dados.horariosCampos[1][6]) { dados.abreSab = dados.horariosCampos[1][6].abre; dados.fechaSab = dados.horariosCampos[1][6].fecha; }
  dados.horariosPersonalizados = true;
  salvarConfig();
  preencherFiltroHoraCal();
  const fn = historico[historico.length - 1];
  if (fn) fn();
});

// ---------- Instalação PWA ----------
let promptInstalacao = null;

function estaInstalado() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: minimal-ui)').matches
    || window.matchMedia('(display-mode: window-controls-overlay)').matches
    || window.navigator.standalone === true;
}

function ehIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

function atualizarBotaoInstalar() {
  const box = $('#boxInstalar');
  if (!box) return;
  // Só mostra se NÃO estiver instalado E (navegador ofereceu instalação OU for iOS Safari)
  const podeMostrar = !estaInstalado() && (Boolean(promptInstalacao) || ehIOS());
  box.classList.toggle('hidden', !podeMostrar);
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

['standalone', 'minimal-ui', 'window-controls-overlay'].forEach((m) => {
  const mq = window.matchMedia(`(display-mode: ${m})`);
  if (mq.addEventListener) mq.addEventListener('change', atualizarBotaoInstalar);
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
