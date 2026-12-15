'use strict';

/* ============================================================
   超過勤務記録アプリ
   愛ほっとリハビリステーションうわじま / 2026年4月～11月
   ============================================================ */

const OFFICE = '愛ほっとリハビリステーションうわじま';
const PERIOD = { from: '2026-04-01', to: '2026-11-30' };
const ROLES = ['介護員', '生活指導員', '管理者', 'ドライバー', '看護師', '機能訓練指導員', '事務員他'];
const TASKS = [
  '記録・書類作成',
  '利用者対応',
  '送迎',
  '申し送り・引き継ぎ',
  '翌日準備',
  '会議・ミーティング',
  '職員会',
  '研修・勉強会',
  '委員会活動',
  '行事・レクリエーション準備',
  '清掃・環境整備',
  '電話・来客対応',
  '緊急対応',
  '人員不足の応援',
  'その他'
];
const STORE_KEY = 'ihot_uwajima_overtime_v1';
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/* ---------- データ ---------- */
let db = { staff: [], entries: [] };
let editingId = null;

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      db.staff = Array.isArray(d.staff) ? d.staff : [];
      db.entries = Array.isArray(d.entries) ? d.entries : [];
    }
  } catch (e) {
    console.error(e);
  }
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (e) {
    alert('保存できませんでした。ブラウザの設定（プライベートモードなど）をご確認ください。');
  }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- 時間計算 ---------- */
function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}
function diffMin(start, end) {
  const a = toMin(start), b = toMin(end);
  if (a === null || b === null) return null;
  let d = b - a;
  if (d <= 0) d += 24 * 60;   // 日をまたぐ場合
  return d;
}
function fmtHM(min) {
  if (min === null || min === undefined) return '—';
  min = Math.round(min);
  const h = Math.floor(min / 60), m = min % 60;
  return (h ? h + '時間' : '') + (m ? m + '分' : (h ? '' : '0分'));
}
function fmtDec(min) { return (min / 60).toFixed(2); }

/* ---------- 月のリスト ---------- */
function monthList() {
  const out = [];
  let [y, m] = [2026, 4];
  while (y < 2026 || m <= 11) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
    if (y > 2026) break;
  }
  return out;
}
const monthLabel = ym => `${ym.slice(0, 4)}年${+ym.slice(5, 7)}月`;

/* ---------- 便利 ---------- */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const staffById = id => db.staff.find(s => s.id === id);
function staffName(id) { const s = staffById(id); return s ? s.name : '(削除済み)'; }
function staffRole(id) { const s = staffById(id); return s ? s.role : ''; }
function taskList(e) { return e.task2 ? [e.task, e.task2] : [e.task]; }
function taskText(e) { return taskList(e).join('　＋　'); }
function dow(date) { const d = new Date(date + 'T00:00:00'); return isNaN(d) ? '' : WEEK[d.getDay()]; }
function fillSelect(el, items, placeholder) {
  el.innerHTML = (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') +
    items.map(v => typeof v === 'string'
      ? `<option value="${esc(v)}">${esc(v)}</option>`
      : `<option value="${esc(v.value)}">${esc(v.label)}</option>`).join('');
}

/* ============================================================
   タブ
   ============================================================ */
$$('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.tab').forEach(b => b.classList.toggle('is-active', b === btn));
    $$('main .panel').forEach(p => { p.hidden = (p.id !== 'tab-' + btn.dataset.tab); });
    if (btn.dataset.tab === 'list') renderList();
    if (btn.dataset.tab === 'sum') renderSum();
    if (btn.dataset.tab === 'staff') renderStaff();
    window.scrollTo(0, 0);
  });
});

/* ============================================================
   職員登録
   ============================================================ */
function renderStaffSelects() {
  const sorted = db.staff.slice().sort((a, b) =>
    (ROLES.indexOf(a.role) - ROLES.indexOf(b.role)) || a.name.localeCompare(b.name, 'ja'));
  const opts = sorted.map(s => ({ value: s.id, label: `${s.name}（${s.role}）` }));

  const keep = $('#fStaff').value;
  fillSelect($('#fStaff'), opts, db.staff.length ? '選んでください' : '※先に「職員登録」から登録してください');
  if (keep) $('#fStaff').value = keep;

  const keep2 = $('#flStaff').value;
  fillSelect($('#flStaff'), opts, 'すべて');
  if (keep2) $('#flStaff').value = keep2;
}

function renderStaff() {
  const tb = $('#staffTable tbody');
  if (!db.staff.length) {
    tb.innerHTML = `<tr><td colspan="5" class="empty">まだ職員が登録されていません。上の欄から追加してください。</td></tr>`;
    return;
  }
  const sorted = db.staff.slice().sort((a, b) =>
    (ROLES.indexOf(a.role) - ROLES.indexOf(b.role)) || a.name.localeCompare(b.name, 'ja'));
  tb.innerHTML = sorted.map(s => {
    const rows = db.entries.filter(e => e.staffId === s.id);
    const min = rows.reduce((t, e) => t + e.min, 0);
    return `<tr>
      <td>${esc(s.name)}</td>
      <td>${esc(s.role)}</td>
      <td class="num">${rows.length}</td>
      <td class="num">${fmtHM(min)}</td>
      <td>
        <button type="button" class="btn-mini" data-srename="${s.id}">名前・職種を直す</button>
        <button type="button" class="btn-mini del" data-sdel="${s.id}">削除</button>
      </td></tr>`;
  }).join('');
}

$('#staffForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const name = $('#sName').value.trim();
  const role = $('#sRole').value;
  if (!name || !role) return;
  if (db.staff.some(s => s.name === name && s.role === role)) {
    msg('#staffMsg', '同じ氏名・職種の職員がすでに登録されています。', false);
    return;
  }
  db.staff.push({ id: uid(), name, role });
  save();
  $('#sName').value = '';
  renderStaffSelects(); renderStaff();
  msg('#staffMsg', `${name} さんを追加しました。`, true);
});

$('#staffTable').addEventListener('click', ev => {
  const rn = ev.target.closest('[data-srename]');
  const dl = ev.target.closest('[data-sdel]');
  if (rn) {
    const s = staffById(rn.dataset.srename);
    const name = prompt('氏名', s.name);
    if (name === null) return;
    const role = prompt('職種（' + ROLES.join(' / ') + '）', s.role);
    if (role === null) return;
    if (!ROLES.includes(role.trim())) { alert('職種は ' + ROLES.join(' / ') + ' のいずれかを入力してください。'); return; }
    s.name = name.trim() || s.name;
    s.role = role.trim();
    save(); renderStaffSelects(); renderStaff(); renderRecent();
  }
  if (dl) {
    const s = staffById(dl.dataset.sdel);
    const n = db.entries.filter(e => e.staffId === s.id).length;
    if (n) { alert(`${s.name} さんには記録が ${n} 件あります。先に「一覧」から記録を削除してください。`); return; }
    if (!confirm(`${s.name} さんを削除します。よろしいですか？`)) return;
    db.staff = db.staff.filter(x => x.id !== s.id);
    save(); renderStaffSelects(); renderStaff();
  }
});

/* ============================================================
   入力
   ============================================================ */
function msg(sel, text, ok) {
  const el = $(sel);
  el.textContent = text;
  el.className = 'form-msg ' + (ok ? 'ok' : 'ng');
  if (ok) setTimeout(() => { if (el.textContent === text) { el.textContent = ''; el.className = 'form-msg'; } }, 4000);
}

function updateCalc() {
  const d = diffMin($('#fStart').value, $('#fEnd').value);
  $('#fCalc').textContent = d === null ? '—' : `${fmtHM(d)}（${fmtDec(d)}h）`;
  const two = !!$('#fTask2').value;
  $('#fSplit').textContent = !two ? '—'
    : (d === null ? '2つに折半します' : `各 ${fmtHM(d / 2)}（${fmtDec(d / 2)}h）ずつ`);
}
$('#fStart').addEventListener('input', updateCalc);
$('#fEnd').addEventListener('input', updateCalc);
$('#fTask2').addEventListener('change', updateCalc);

$('#entryForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const staffId = $('#fStaff').value;
  const date = $('#fDate').value;
  const start = $('#fStart').value;
  const end = $('#fEnd').value;
  const task = $('#fTask').value;
  const task2 = $('#fTask2').value;
  const note = $('#fNote').value.trim();

  if (!staffId) { msg('#formMsg', '職員を選んでください。', false); return; }
  if (!date) { msg('#formMsg', '日付を入れてください。', false); return; }
  if (date < PERIOD.from || date > PERIOD.to) {
    msg('#formMsg', '日付は2026年4月1日～2026年11月30日の間で入れてください。', false); return;
  }
  const min = diffMin(start, end);
  if (min === null) { msg('#formMsg', '開始時刻と終了時刻を入れてください。', false); return; }
  if (min > 12 * 60) { if (!confirm(`超過時間が ${fmtHM(min)} になります。このまま登録しますか？`)) return; }
  if (!task) { msg('#formMsg', '業務内容を選んでください。', false); return; }
  if (task2 && task2 === task) {
    msg('#formMsg', '2つめの業務内容は、1つめと違うものを選んでください。', false); return;
  }

  if (editingId) {
    const e = db.entries.find(x => x.id === editingId);
    Object.assign(e, { staffId, date, start, end, min, task, task2, note });
    save();
    endEdit();
    msg('#formMsg', '修正しました。', true);
  } else {
    const dup = db.entries.find(e => e.staffId === staffId && e.date === date && e.start === start && e.end === end);
    if (dup && !confirm('同じ職員・同じ日・同じ時刻の記録がすでにあります。重ねて登録しますか？')) return;
    db.entries.push({ id: uid(), staffId, date, start, end, min, task, task2, note, at: Date.now() });
    save();
    $('#fStart').value = ''; $('#fEnd').value = ''; $('#fNote').value = '';
    updateCalc();
    msg('#formMsg', `${staffName(staffId)} さん／${date}　${fmtHM(min)} を登録しました。`, true);
  }
  renderRecent();
});

function startEdit(id) {
  const e = db.entries.find(x => x.id === id);
  if (!e) return;
  editingId = id;
  $('#fStaff').value = e.staffId;
  $('#fDate').value = e.date;
  $('#fStart').value = e.start;
  $('#fEnd').value = e.end;
  $('#fTask').value = e.task;
  $('#fTask2').value = e.task2 || '';
  $('#fNote').value = e.note || '';
  updateCalc();
  $('#btnSave').textContent = 'この内容に修正する';
  $('#btnCancelEdit').hidden = false;
  $$('.tab').find(b => b.dataset.tab === 'input').click();
  msg('#formMsg', '修正モードです。内容を直して「この内容に修正する」を押してください。', false);
}
function endEdit() {
  editingId = null;
  $('#btnSave').textContent = 'この内容で登録';
  $('#btnCancelEdit').hidden = true;
  $('#entryForm').reset();
  updateCalc();
}
$('#btnCancelEdit').addEventListener('click', () => { endEdit(); msg('#formMsg', '', true); });

function renderRecent() {
  const rows = db.entries.slice().sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 10);
  const el = $('#recentList');
  if (!rows.length) { el.innerHTML = `<p class="empty">まだ記録がありません。</p>`; return; }
  el.innerHTML = rows.map(e => `<div class="rec">
      <span class="rec-date">${esc(e.date)}（${dow(e.date)}）</span>
      <span>${esc(staffName(e.staffId))}</span>
      <span>${esc(e.start)}–${esc(e.end)}</span>
      <span>${esc(taskText(e))}${e.note ? '／' + esc(e.note) : ''}</span>
      <span class="rec-h">${fmtHM(e.min)}</span>
      <span class="rec-actions">
        <button type="button" class="btn-mini" data-edit="${e.id}">直す</button>
        <button type="button" class="btn-mini del" data-del="${e.id}">削除</button>
      </span>
    </div>`).join('');
}

/* ============================================================
   一覧
   ============================================================ */
function filtered() {
  const m = $('#flMonth').value, r = $('#flRole').value, s = $('#flStaff').value;
  const w = $('#flWord').value.trim();
  return db.entries.filter(e => {
    if (m && e.date.slice(0, 7) !== m) return false;
    if (r && staffRole(e.staffId) !== r) return false;
    if (s && e.staffId !== s) return false;
    if (w && !((e.task + ' ' + (e.task2 || '') + ' ' + (e.note || '')).includes(w))) return false;
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

function renderList() {
  const rows = filtered();
  const total = rows.reduce((t, e) => t + e.min, 0);
  $('#listSummary').innerHTML = `該当 <b>${rows.length}</b> 件　合計 <b>${fmtHM(total)}</b>（${fmtDec(total)} 時間）`;
  const tb = $('#listTable tbody');
  if (!rows.length) {
    tb.innerHTML = `<tr><td colspan="10" class="empty">該当する記録がありません。</td></tr>`;
    return;
  }
  tb.innerHTML = rows.map(e => `<tr>
      <td>${esc(e.date)}</td>
      <td>${dow(e.date)}</td>
      <td>${esc(staffName(e.staffId))}</td>
      <td>${esc(staffRole(e.staffId))}</td>
      <td>${esc(e.start)}</td>
      <td>${esc(e.end)}</td>
      <td class="num">${fmtDec(e.min)}</td>
      <td class="wrap">${esc(taskText(e))}</td>
      <td class="wrap">${esc(e.note || '')}</td>
      <td class="no-print">
        <button type="button" class="btn-mini" data-edit="${e.id}">直す</button>
        <button type="button" class="btn-mini del" data-del="${e.id}">削除</button>
      </td></tr>`).join('')
    + `<tr class="total"><td colspan="6">合計（${rows.length}件）</td><td class="num">${fmtDec(total)}</td><td colspan="3"></td></tr>`;
}

['#flMonth', '#flRole', '#flStaff', '#flWord'].forEach(s =>
  $(s).addEventListener('input', renderList));

/* 編集・削除（一覧と最近の登録の両方） */
document.addEventListener('click', ev => {
  const ed = ev.target.closest('[data-edit]');
  const dl = ev.target.closest('[data-del]');
  if (ed) startEdit(ed.dataset.edit);
  if (dl) {
    const e = db.entries.find(x => x.id === dl.dataset.del);
    if (!e) return;
    if (!confirm(`${e.date}　${staffName(e.staffId)}　${e.start}–${e.end}　の記録を削除します。元に戻せません。よろしいですか？`)) return;
    db.entries = db.entries.filter(x => x.id !== e.id);
    if (editingId === e.id) endEdit();
    save(); renderRecent(); renderList(); renderStaff();
  }
});

/* ============================================================
   集計
   ============================================================ */
function sumBy(rows, keyFn) {
  const map = new Map();
  rows.forEach(e => {
    const k = keyFn(e);
    const v = map.get(k) || { count: 0, min: 0 };
    v.count++; v.min += e.min;
    map.set(k, v);
  });
  return map;
}
function taskTotals(rows) {
  const map = new Map();
  rows.forEach(e => {
    const list = taskList(e);
    const share = e.min / list.length;
    list.forEach(k => {
      const v = map.get(k) || { count: 0, min: 0 };
      v.count++; v.min += share;
      map.set(k, v);
    });
  });
  return map;
}
function tableHTML(head, body, foot) {
  return `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>` + (foot ? `<tfoot><tr class="total">${foot}</tr></tfoot>` : '');
}

function renderSum() {
  const rows = db.entries;
  const total = rows.reduce((t, e) => t + e.min, 0);
  $('#sumHead').innerHTML = `${OFFICE}　2026年4月～11月　記録 <b>${rows.length}</b> 件　総合計 <b>${fmtHM(total)}</b>（${fmtDec(total)} 時間）`;

  const months = monthList();

  /* 1. 月別 */
  const mm = sumBy(rows, e => e.date.slice(0, 7));
  $('#sumMonth').innerHTML = tableHTML(
    `<th>月</th><th class="num">件数</th><th class="num">合計時間</th><th class="num">時間(小数)</th>`,
    months.map(ym => {
      const v = mm.get(ym) || { count: 0, min: 0 };
      return `<tr><td>${monthLabel(ym)}</td><td class="num">${v.count}</td><td class="num">${fmtHM(v.min)}</td><td class="num">${fmtDec(v.min)}</td></tr>`;
    }).join(''),
    `<td>合計</td><td class="num">${rows.length}</td><td class="num">${fmtHM(total)}</td><td class="num">${fmtDec(total)}</td>`
  );

  /* 2. 職種別 */
  const rr = sumBy(rows, e => staffRole(e.staffId) || '(不明)');
  const roleKeys = ROLES.concat(Array.from(rr.keys()).filter(k => !ROLES.includes(k)));
  $('#sumRole').innerHTML = tableHTML(
    `<th>職種</th><th class="num">人数</th><th class="num">件数</th><th class="num">合計時間</th><th class="num">時間(小数)</th><th class="num">1人あたり</th>`,
    roleKeys.map(r => {
      const v = rr.get(r) || { count: 0, min: 0 };
      const n = db.staff.filter(s => s.role === r).length;
      return `<tr><td>${esc(r)}</td><td class="num">${n}</td><td class="num">${v.count}</td><td class="num">${fmtHM(v.min)}</td><td class="num">${fmtDec(v.min)}</td><td class="num">${n ? fmtDec(v.min / n) : '—'}</td></tr>`;
    }).join(''),
    `<td>合計</td><td class="num">${db.staff.length}</td><td class="num">${rows.length}</td><td class="num">${fmtHM(total)}</td><td class="num">${fmtDec(total)}</td><td class="num">${db.staff.length ? fmtDec(total / db.staff.length) : '—'}</td>`
  );

  /* 3. 職員別 × 月 */
  const sorted = db.staff.slice().sort((a, b) =>
    (ROLES.indexOf(a.role) - ROLES.indexOf(b.role)) || a.name.localeCompare(b.name, 'ja'));
  const head = `<th>氏名</th><th>職種</th>` + months.map(ym => `<th class="num">${+ym.slice(5, 7)}月</th>`).join('') + `<th class="num">合計</th>`;
  const colTot = {}; months.forEach(ym => colTot[ym] = 0);
  const body = sorted.map(s => {
    const mine = rows.filter(e => e.staffId === s.id);
    let t = 0;
    const cells = months.map(ym => {
      const v = mine.filter(e => e.date.slice(0, 7) === ym).reduce((x, e) => x + e.min, 0);
      t += v; colTot[ym] += v;
      return `<td class="num">${v ? fmtDec(v) : ''}</td>`;
    }).join('');
    return `<tr><td>${esc(s.name)}</td><td>${esc(s.role)}</td>${cells}<td class="num">${fmtDec(t)}</td></tr>`;
  }).join('');
  const foot = `<td colspan="2">合計</td>` + months.map(ym => `<td class="num">${fmtDec(colTot[ym])}</td>`).join('') + `<td class="num">${fmtDec(total)}</td>`;
  $('#sumStaff').innerHTML = db.staff.length
    ? tableHTML(head, body, foot)
    : tableHTML(`<th>氏名</th>`, `<tr><td class="empty">職員が登録されていません。</td></tr>`, '');

  /* 4. 業務内容別 */
  const tt = taskTotals(rows);
  const taskKeys = TASKS.filter(t => tt.has(t)).concat(Array.from(tt.keys()).filter(k => !TASKS.includes(k)));
  const taskCount = Array.from(tt.values()).reduce((t, v) => t + v.count, 0);
  $('#sumTask').innerHTML = tableHTML(
    `<th>業務内容</th><th class="num">のべ件数</th><th class="num">合計時間</th><th class="num">時間(小数)</th><th class="num">割合</th>`,
    (taskKeys.length ? taskKeys : []).map(k => {
      const v = tt.get(k);
      return `<tr><td>${esc(k)}</td><td class="num">${v.count}</td><td class="num">${fmtHM(v.min)}</td><td class="num">${fmtDec(v.min)}</td><td class="num">${total ? (v.min / total * 100).toFixed(1) + '%' : '—'}</td></tr>`;
    }).join('') || `<tr><td colspan="5" class="empty">まだ記録がありません。</td></tr>`,
    taskKeys.length ? `<td>合計</td><td class="num">${taskCount}</td><td class="num">${fmtHM(total)}</td><td class="num">${fmtDec(total)}</td><td class="num">100.0%</td>` : ''
  );
}

/* ============================================================
   書き出し・印刷・バックアップ
   ============================================================ */
function downloadText(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
const stamp = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
};

$('#btnCsv').addEventListener('click', () => {
  const rows = filtered();
  if (!rows.length) { alert('書き出す記録がありません。'); return; }
  const lines = [['日付', '曜日', '氏名', '職種', '開始時刻', '終了時刻', '超過時間(時間)', '超過時間(分)',
    '業務内容1', '業務内容1の時間', '業務内容2', '業務内容2の時間', '備考'].map(q).join(',')];
  rows.forEach(e => {
    const list = taskList(e);
    const share = e.min / list.length;
    lines.push([
      e.date, dow(e.date), staffName(e.staffId), staffRole(e.staffId),
      e.start, e.end, fmtDec(e.min), e.min,
      e.task, fmtDec(share),
      e.task2 || '', e.task2 ? fmtDec(share) : '',
      e.note || ''
    ].map(q).join(','));
  });
  const total = rows.reduce((t, e) => t + e.min, 0);
  lines.push(['合計', '', '', '', '', '', fmtDec(total), total, `${rows.length}件`, '', '', '', ''].map(q).join(','));
  downloadText(`超過勤務_うわじま_${stamp()}.csv`, lines.join('\r\n'));
});

$('#btnCsvSum').addEventListener('click', () => {
  const rows = db.entries;
  const months = monthList();
  const lines = [];
  lines.push([`${OFFICE}　超過勤務集計（2026年4月～11月）`].map(q).join(','));
  lines.push('');
  lines.push(['【職員別・月別】単位：時間'].map(q).join(','));
  lines.push(['氏名', '職種', ...months.map(m => `${+m.slice(5, 7)}月`), '合計'].map(q).join(','));
  const sorted = db.staff.slice().sort((a, b) =>
    (ROLES.indexOf(a.role) - ROLES.indexOf(b.role)) || a.name.localeCompare(b.name, 'ja'));
  sorted.forEach(s => {
    const mine = rows.filter(e => e.staffId === s.id);
    let t = 0;
    const cells = months.map(ym => {
      const v = mine.filter(e => e.date.slice(0, 7) === ym).reduce((x, e) => x + e.min, 0);
      t += v; return fmtDec(v);
    });
    lines.push([s.name, s.role, ...cells, fmtDec(t)].map(q).join(','));
  });
  lines.push('');
  lines.push(['【業務内容別】'].map(q).join(','));
  lines.push(['業務内容', 'のべ件数', '時間'].map(q).join(','));
  taskTotals(rows).forEach((v, k) => lines.push([k, v.count, fmtDec(v.min)].map(q).join(',')));
  downloadText(`超過勤務_集計_うわじま_${stamp()}.csv`, lines.join('\r\n'));
});

$('#btnPrint').addEventListener('click', () => window.print());
$('#btnPrintSum').addEventListener('click', () => window.print());

$('#btnBackup').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `超過勤務バックアップ_うわじま_${stamp()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#btnRestore').addEventListener('click', () => $('#fileRestore').click());
$('#fileRestore').addEventListener('change', ev => {
  const f = ev.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.staff) || !Array.isArray(d.entries)) throw new Error('形式が違います');
      if (!confirm(`職員 ${d.staff.length} 名、記録 ${d.entries.length} 件を読み込みます。\n今このブラウザにある内容は置き換わります。よろしいですか？`)) return;
      db = { staff: d.staff, entries: d.entries };
      save(); renderAll();
      alert('読み込みました。');
    } catch (e) {
      alert('ファイルを読み込めませんでした。このアプリで保存したバックアップファイルを選んでください。');
    }
  };
  r.readAsText(f);
  ev.target.value = '';
});

/* ============================================================
   起動
   ============================================================ */
function renderAll() {
  renderStaffSelects(); renderRecent(); renderList(); renderStaff();
  if (!$('#tab-sum').hidden) renderSum();
}

function init() {
  fillSelect($('#sRole'), ROLES, '選んでください');
  fillSelect($('#fTask'), TASKS, '選んでください');
  fillSelect($('#fTask2'), TASKS, 'なし（1つだけ）');
  fillSelect($('#flRole'), ROLES, 'すべて');
  fillSelect($('#flMonth'), monthList().map(m => ({ value: m, label: monthLabel(m) })), 'すべて');

  $('#fStart').step = 60;
  $('#fEnd').step = 60;

  load();
  renderAll();

  const today = new Date().toISOString().slice(0, 10);
  $('#fDate').value = (today >= PERIOD.from && today <= PERIOD.to) ? today : PERIOD.from;
  updateCalc();

  if (!db.staff.length) {
    $$('.tab').find(b => b.dataset.tab === 'staff').click();
  }
}
init();
