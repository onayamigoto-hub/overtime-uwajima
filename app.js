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
    if (btn.dataset.tab === 'check') renderAudit();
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

/* --- エンターキーで勝手に登録されないようにする ---
   時刻や備考の欄でエンターを押すと、これまではその場で登録されてしまい、
   入力した時刻が消えたように見えていた。
   エンターは「次の欄へ移る」だけにして、登録は「この内容で登録」ボタンだけにする。 */
$('#entryForm').addEventListener('keydown', ev => {
  if (ev.key !== 'Enter') return;
  if (ev.isComposing || ev.keyCode === 229) return;   // 日本語入力の変換確定は邪魔しない
  const t = ev.target;
  if (t.tagName === 'BUTTON' || t.tagName === 'TEXTAREA') return;
  ev.preventDefault();
  const fields = Array.from($('#entryForm').querySelectorAll('input, select'))
    .filter(el => !el.disabled && el.type !== 'hidden' && el.offsetParent !== null);
  const i = fields.indexOf(t);
  if (i >= 0 && i < fields.length - 1) {
    const next = fields[i + 1];
    next.focus();
    if (next.select) { try { next.select(); } catch (e) { /* time欄などは選択できない */ } }
  } else {
    t.blur();
    $('#btnSave').focus();
  }
});

$('#entryForm').addEventListener('submit', async ev => {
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
  if (!task) { msg('#formMsg', '業務内容を選んでください。', false); return; }
  if (task2 && task2 === task) {
    msg('#formMsg', '2つめの業務内容は、1つめと違うものを選んでください。', false); return;
  }

  /* --- 保存前チェック：登録でも修正でも必ず通す --- */
  const draft = { id: editingId, staffId, date, start, end, min, task, task2, note };
  const issues = issuesFor(draft);
  if (issues.length) {
    const ok = await showIssueDialog(issues, editingId ? 'このまま修正する' : 'このまま登録する');
    if (!ok) {
      msg('#formMsg', '登録をやめました。内容を直すか、先に「入力チェック」タブで重なっている記録をご確認ください。', false);
      return;
    }
  }

  if (editingId) {
    const e = db.entries.find(x => x.id === editingId);
    Object.assign(e, { staffId, date, start, end, min, task, task2, note });
    save();
    endEdit();
    msg('#formMsg', '修正しました。', true);
  } else {
    db.entries.push({ id: uid(), staffId, date, start, end, min, task, task2, note, at: Date.now() });
    save();
    $('#fStart').value = ''; $('#fEnd').value = ''; $('#fNote').value = '';
    updateCalc();
    msg('#formMsg', `${staffName(staffId)} さん／${date}　${fmtHM(min)} を登録しました。`, true);
  }
  renderRecent();
  refreshAuditBadge();
  if (!$('#tab-check').hidden) renderAudit();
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
   入力チェック（警告）
   ------------------------------------------------------------
   記録のおかしいところを見つけて知らせる。
   ・severe（赤）＝二重計上になるので必ず直す
   ・warn  （橙）＝集計に使えないので埋めてほしい
   ・info  （青）＝入力ミスではなく、運用ルールを決める話
   ============================================================ */
const AUDIT_DEFS = [
  { key: 'dup',     level: 'severe', mark: '要修正', title: '完全に同じ内容の記録',
    lead: '職員・日付・時刻・業務内容・備考がすべて同じ記録が2件以上あります。そのままだと時間が二重に計上されます。どちらか1件を削除してください。' },
  { key: 'overlap', level: 'severe', mark: '要修正', title: '時間が重なっている記録',
    lead: '同じ職員・同じ日で、勤務時刻が重なっている記録です。直す前の記録が残っている可能性があります。本人に確認して、正しい方だけ残してください。' },
  { key: 'note',    level: 'warn',   mark: '要入力', title: '「その他」なのに備考が空欄',
    lead: '業務内容が「その他」のときは、何をしたかを備考に書かないと、集計しても改善につなげられません。本人に聞いて追記してください。' },
  { key: 'unit',    level: 'info',   mark: '参考',   title: '15分単位になっていない記録',
    lead: '入力ミスではありません。20分・35分・40分などの端数があります。丸めかた（例：15分単位にそろえる）を決めて全員で統一すると、集計も給与計算もそろいます。' },
  { key: 'early',   level: 'info',   mark: '参考',   title: '17:00より前から計上している記録',
    lead: '早番など終業が16:30の勤務であれば正常です。シフト表と見くらべて、「どの勤務形態の人が何時から超過になるのか」を決めておくと、入力で迷わなくなります。' },
  { key: 'long',    level: 'info',   mark: '参考',   title: '1件で4時間を超える記録',
    lead: '行事など、まとまった時間になるものは異常ではありません。実績として正しいかどうかだけ確認してください。' }
];
const AUDIT_ACTION = ['dup', 'overlap', 'note'];   // バッジに数える区分

const spanOf = e => [toMin(e.start), toMin(e.start) + e.min];
function overlapMin(a, b) {
  const [a1, a2] = spanOf(a), [b1, b2] = spanOf(b);
  return Math.min(a2, b2) - Math.max(a1, b1);
}
const sameContent = (a, b) =>
  a.staffId === b.staffId && a.date === b.date && a.start === b.start && a.end === b.end &&
  a.task === b.task && (a.task2 || '') === (b.task2 || '') && (a.note || '').trim() === (b.note || '').trim();
const hasOther = e => e.task === 'その他' || e.task2 === 'その他';
const needsNote = e => hasOther(e) && !(e.note || '').trim();

/* --- 1件分の問題を調べる（保存前チェックにも使う） --- */
function issuesFor(entry, pool) {
  const others = (pool || db.entries).filter(x => x.id !== entry.id && x.staffId === entry.staffId && x.date === entry.date);
  const out = [];

  const same = others.find(x => sameContent(x, entry));
  if (same) {
    out.push({ level: 'severe', title: '完全に同じ内容の記録がすでにあります',
      text: `${entry.date}（${dow(entry.date)}）${staffName(entry.staffId)} さん　${entry.start}–${entry.end}　${taskText(entry)}`,
      hint: 'このまま登録すると、同じ時間が2回集計されます。', ref: same.id });
  } else {
    const dupTime = others.find(x => x.start === entry.start && x.end === entry.end);
    if (dupTime) {
      out.push({ level: 'severe', title: '同じ日・同じ時刻の記録がすでにあります',
        text: `すでにある記録：${dupTime.start}–${dupTime.end}　${taskText(dupTime)}${dupTime.note ? '／' + dupTime.note : ''}`,
        hint: '業務内容が違うだけなら、1件にまとめて「業務内容（2つめ）」に入れる方法もあります。', ref: dupTime.id });
    }
  }

  others.forEach(x => {
    if (sameContent(x, entry)) return;
    if (x.start === entry.start && x.end === entry.end) return;
    const ov = overlapMin(x, entry);
    if (ov > 0) {
      out.push({ level: 'severe', title: `すでにある記録と ${ov} 分 重なっています`,
        text: `すでにある記録：${x.start}–${x.end}　${taskText(x)}${x.note ? '／' + x.note : ''}`,
        hint: '同じ時間に2つの記録があると、時間が重複して計上されます。', ref: x.id });
    }
  });

  if (needsNote(entry)) {
    out.push({ level: 'warn', title: '業務内容が「その他」ですが、備考が空欄です',
      text: '何をしたかを備考に書いてください。',
      hint: '例：「3階の整理」「利用者対応」「実績業務」など。あとで集計するときに必要になります。' });
  }

  if (entry.min > 12 * 60) {
    out.push({ level: 'warn', title: `超過時間が ${fmtHM(entry.min)} と長めです`,
      text: '時刻の入れまちがいがないか、もう一度ご確認ください。', hint: '' });
  } else if (toMin(entry.end) <= toMin(entry.start)) {
    out.push({ level: 'warn', title: '終了時刻が開始時刻より前になっています',
      text: `日をまたいだ勤務として ${fmtHM(entry.min)} で計算します。`,
      hint: '日をまたいでいないなら、時刻を直してください。' });
  }

  /* 同じ文面が並ばないようにまとめる */
  const seen = new Set();
  return out.filter(i => {
    const k = i.level + '\u0001' + i.title + '\u0001' + i.text;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}

/* --- 全件を分類する（チェックタブ用） --- */
function auditAll() {
  const res = {};
  AUDIT_DEFS.forEach(d => res[d.key] = []);
  const rows = db.entries.slice().sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

  const bucket = new Map();
  rows.forEach(e => {
    const k = [e.staffId, e.date, e.start, e.end, e.task, e.task2 || '', (e.note || '').trim()].join('\u0001');
    (bucket.get(k) || bucket.set(k, []).get(k)).push(e);
  });
  bucket.forEach(list => {
    if (list.length > 1) list.slice(1).forEach(e =>
      res.dup.push({ e, detail: `同じ内容の記録が ${list.length} 件あります（${list.length - 1} 件が余分）` }));
  });
  const dupIds = new Set(res.dup.map(x => x.e.id));

  const byDay = new Map();
  rows.forEach(e => {
    const k = e.staffId + '\u0001' + e.date;
    (byDay.get(k) || byDay.set(k, []).get(k)).push(e);
  });
  byDay.forEach(list => {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (dupIds.has(b.id)) continue;
        const ov = overlapMin(a, b);
        if (ov > 0) res.overlap.push({ e: b, detail: `${a.start}–${a.end}（${taskText(a)}）と ${ov} 分 重なっています` });
      }
    }
  });

  rows.forEach(e => {
    if (needsNote(e)) res.note.push({ e, detail: '業務内容が「その他」なのに備考が空欄です' });
    if (e.min % 15 !== 0) res.unit.push({ e, detail: `${e.min} 分（15分で割り切れません）` });
    const sm = toMin(e.start);
    if (sm !== null && sm >= 16 * 60 && sm < 17 * 60) res.early.push({ e, detail: `${e.start} から計上しています` });
    if (e.min > 4 * 60) res.long.push({ e, detail: `${fmtHM(e.min)}（${fmtDec(e.min)}h）` });
  });

  return res;
}
function auditActionCount() {
  const a = auditAll();
  return AUDIT_ACTION.reduce((t, k) => t + a[k].length, 0);
}
function refreshAuditBadge() {
  const n = auditActionCount();
  const el = $('#auditBadge');
  el.textContent = n;
  el.hidden = (n === 0);
}

/* --- 保存前の警告ダイアログ --- */
let issueResolve = null;
function showIssueDialog(issues, goLabel) {
  $('#issueList').innerHTML = issues.map(i => `<div class="issue ${i.level}">
      <b>${esc(i.title)}</b>
      ${i.text ? esc(i.text) : ''}
      ${i.hint ? `<span class="hint">${esc(i.hint)}</span>` : ''}
    </div>`).join('');
  $('#issueGo').textContent = goLabel;
  $('#issueModal').hidden = false;
  $('#issueCancel').focus();
  return new Promise(resolve => { issueResolve = resolve; });
}
function closeIssueDialog(ok) {
  $('#issueModal').hidden = true;
  const r = issueResolve; issueResolve = null;
  if (r) r(ok);
}
$('#issueCancel').addEventListener('click', () => closeIssueDialog(false));
$('#issueGo').addEventListener('click', () => closeIssueDialog(true));
$('#issueModal').addEventListener('click', ev => { if (ev.target === $('#issueModal')) closeIssueDialog(false); });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !$('#issueModal').hidden) closeIssueDialog(false);
});

/* --- チェックタブの表示 --- */
function renderAudit() {
  const a = auditAll();
  const act = AUDIT_ACTION.reduce((t, k) => t + a[k].length, 0);
  const total = AUDIT_DEFS.reduce((t, d) => t + a[d.key].length, 0);

  $('#auditSummary').innerHTML = AUDIT_DEFS.map(d =>
    `<div class="audit-card ${d.level}"><span class="n">${a[d.key].length}</span><span class="t">${esc(d.title)}</span></div>`
  ).join('');

  if (!db.entries.length) {
    $('#auditBody').innerHTML = `<p class="empty">まだ記録がありません。</p>`;
    return;
  }
  let html = act === 0
    ? `<p class="audit-ok">直すべき記録はありません。重複・時間の重なり・備考の空欄は 0 件です。</p>`
    : `<p class="result-line">要対応 <b>${act}</b> 件（重複・時間の重なり・備考の空欄）／ 確認したい記録 合計 <b>${total}</b> 件</p>`;

  AUDIT_DEFS.forEach(d => {
    const list = a[d.key];
    if (!list.length) return;
    html += `<div class="audit-group ${d.level}">
      <h3><span class="mark">${d.mark}</span>${esc(d.title)}（${list.length}件）</h3>
      <p class="lead">${esc(d.lead)}</p>
      <div class="table-wrap"><table class="data">
        <thead><tr><th>日付</th><th>曜</th><th>氏名</th><th>開始</th><th>終了</th>
          <th class="num">時間</th><th>業務内容</th><th>備考</th><th>確認してほしいこと</th><th class="no-print">操作</th></tr></thead>
        <tbody>${list.map(({ e, detail }) => `<tr>
          <td>${esc(e.date)}</td><td>${dow(e.date)}</td>
          <td>${esc(staffName(e.staffId))}</td>
          <td>${esc(e.start)}</td><td>${esc(e.end)}</td>
          <td class="num">${fmtDec(e.min)}</td>
          <td class="wrap">${esc(taskText(e))}</td>
          <td class="wrap">${esc(e.note || '')}</td>
          <td class="wrap">${esc(detail)}</td>
          <td class="no-print">
            <button type="button" class="btn-mini" data-edit="${e.id}">直す</button>
            <button type="button" class="btn-mini del" data-del="${e.id}">削除</button>
          </td></tr>`).join('')}</tbody>
      </table></div>
    </div>`;
  });
  $('#auditBody').innerHTML = html;
}

$('#btnPrintCheck').addEventListener('click', () => window.print());
$('#btnCsvCheck').addEventListener('click', () => {
  const a = auditAll();
  const lines = [['区分', '優先度', '日付', '曜日', '氏名', '職種', '開始時刻', '終了時刻',
    '超過時間(時間)', '業務内容1', '業務内容2', '備考', '確認してほしいこと'].map(q).join(',')];
  let n = 0;
  AUDIT_DEFS.forEach(d => a[d.key].forEach(({ e, detail }) => {
    n++;
    lines.push([d.title, d.mark, e.date, dow(e.date), staffName(e.staffId), staffRole(e.staffId),
      e.start, e.end, fmtDec(e.min), e.task, e.task2 || '', e.note || '', detail].map(q).join(','));
  }));
  if (!n) { alert('書き出すものがありません。確認が必要な記録は 0 件です。'); return; }
  downloadText(`超過勤務_入力チェック_うわじま_${stamp()}.csv`, lines.join('\r\n'));
});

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
    refreshAuditBadge();
    if (!$('#tab-check').hidden) renderAudit();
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
  refreshAuditBadge();
  if (!$('#tab-sum').hidden) renderSum();
  if (!$('#tab-check').hidden) renderAudit();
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
