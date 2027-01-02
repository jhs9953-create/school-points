"use strict";
/* 교내 상벌점제 시스템 */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad2 = (n) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
// 학년도는 3월에 시작한다. 1·2월은 전년도 학년도다.
// 서버와 같은 날 바뀌도록 기기 시간대와 상관없이 한국 시간으로 계산한다.
const kst = () => new Date(Date.now() + 9 * 3600 * 1000);
const schoolYear = () => { const d = kst(); return d.getUTCMonth() < 2 ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); };
function fmtDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/* ================= 알림·창 ================= */
let toastTimer = null;
function toast(msg, type) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (type === "error" ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = type === "error" ? "error" : ""; }, type === "error" ? 6000 : 3600);
}
function showNotice(html, type) {
  $("#globalNotice").innerHTML = html ? `<div class="notice ${type || "info"}">${html}</div>` : "";
}
let lastFocus = null;
function openModal(html) {
  if (!$("#modalBack").classList.contains("open")) lastFocus = document.activeElement;
  $("#modalBox").innerHTML = html; $("#modalBack").classList.add("open");
  const h = $("#modalBox h3"); if (h) { h.id = "modalTitle"; $("#modalBox").setAttribute("aria-labelledby", "modalTitle"); }
  ($("#modalBox [data-autofocus]") || $("#modalBox input:not([type=checkbox]),#modalBox select,#modalBox textarea") || $("#modalBox")).focus();
}
function closeModal() {
  if (stopVoice) stopVoice();
  $("#modalBack").classList.remove("open"); $("#modalBox").innerHTML = "";
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  lastFocus = null;
}
// 누른 곳과 뗀 곳이 모두 바깥일 때만 닫는다(글자를 끌어 선택하다 닫히는 것 방지).
let downOnBack = false;
$("#modalBack").addEventListener("pointerdown", (e) => { downOnBack = e.target === e.currentTarget; });
$("#modalBack").addEventListener("click", (e) => {
  if ((e.target === e.currentTarget && downOnBack) || e.target.closest("[data-close]")) closeModal();
});
let askDone = null;
function ask({ title, text, warn, ok, danger }) {
  if (askDone) askDone(false);
  const back = $("#askBack"), prev = document.activeElement;
  $("#askBox").innerHTML = `<h3 id="askTitle">${esc(title)}</h3><p>${esc(text || "")}</p>
    ${warn ? `<div class="warnbox">${esc(warn)}</div>` : ""}
    <div class="actions"><button type="button" id="askNo">돌아가기</button>
    <button type="button" id="askYes" class="${danger ? "danger" : "primary"}">${esc(ok || "확인")}</button></div>`;
  back.classList.add("open"); $("#askNo").focus();
  return new Promise((resolve) => {
    askDone = (v) => { askDone = null; back.classList.remove("open"); $("#askBox").innerHTML = "";
      if (prev && prev.isConnected) prev.focus(); resolve(v); };
    $("#askNo").onclick = () => askDone && askDone(false);
    $("#askYes").onclick = () => askDone && askDone(true);
  });
}
document.addEventListener("keydown", (e) => {
  const box = $("#askBack").classList.contains("open") ? $("#askBox") : $("#modalBack").classList.contains("open") ? $("#modalBox") : null;
  if (!box) return;
  if (e.key === "Escape") { if (askDone) askDone(false); else closeModal(); return; }
  if (e.key !== "Tab") return;
  const f = [...box.querySelectorAll("button,input,select,textarea")].filter((x) => !x.disabled);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
// 서버의 영어 오류를 그대로 노출하지 않고, 무엇을 하면 되는지 한국어로 알린다.
function errKo(e) {
  const m = String((e && e.message) || e || ""), code = String((e && e.code) || "");
  console.error(e);
  if (/Invalid login credentials/i.test(m)) return "이메일 또는 비밀번호가 올바르지 않습니다.";
  if (/Email not confirmed/i.test(m)) return "가입 확인 메일의 링크를 먼저 눌러 주세요.";
  if (/already registered/i.test(m)) return "이미 가입된 이메일입니다. 로그인해 주세요.";
  if (/rate limit|security purposes|too many/i.test(m)) return "요청이 너무 많습니다. 잠시 후 다시 시도하세요.";
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return "서버 응답을 받지 못했습니다. 인터넷 연결을 확인하세요.";
  if (/JWT|session|refresh token/i.test(m)) return "로그인이 만료됐습니다. 다시 로그인하세요.";
  if (/duplicate key/i.test(m) || code === "23505") return "같은 항목이 이미 있습니다. 학년도·학년·반·번호나 항목명을 확인하세요.";
  if (/permission denied|row-level security/i.test(m) || code === "42501") return "권한이 없습니다. 관리자에게 문의하세요.";
  if (/[가-힣]/.test(m)) return m;
  return "처리하지 못했습니다. 잠시 후 다시 시도하세요." + (code ? ` (오류 ${code})` : "");
}

/* ================= 설정·상태 ================= */
const cfg = window.SCHOOL_POINTS_CONFIG || {};
const normUrl = (u) => String(u || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const SUPABASE_URL = normUrl(cfg.SUPABASE_URL);
const SUPABASE_ANON_KEY = String(cfg.SUPABASE_ANON_KEY || "").trim();
const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
const fromEmailLink = /access_token=|[?&]code=/.test(location.hash + location.search);
let sb = null;
if (!DEMO && window.supabase) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
  tab: "grant", year: null, profile: null, students: [], rules: [], records: [], teachers: [],
  settings: { caution_penalty: 10, counsel_penalty: 20, exemplary_total: 20 },
  selected: new Set(), grantKind: "reward",
  draft: { reward: "", penalty: "", date: "", memo: "" },
  filter: { grade: "", classNo: "", q: "", activeOnly: true },
  recFilter: { kind: "", from: "", to: "", q: "", sort: "" }, recLimit: 100,
  rank: { sort: "reward", grade: "", classNo: "", limit: 10 },
  importRows: [], issuedCodes: []
};
const isAdmin = () => !!(state.profile && state.profile.role === "admin");
const kindCls = (k) => k === "reward" ? "reward" : "penalty";
const kindLabel = (k) => k === "reward" ? "상점" : "벌점";
const signed = (k, n) => (k === "reward" ? "+" : "−") + Number(n);
const net = (n) => n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0";
const stamp = (k, n, off) => `<span class="stamp ${off ? "off" : kindCls(k)}" role="img" aria-label="${kindLabel(k)} ${Number(n)}점">${signed(k, n)}</span>`;
const classLabel = (s) => `${s.grade}학년 ${s.class_no}반 ${s.student_no}번`;
const studentLabel = (s) => `${classLabel(s)} ${s.name}`;
const bySeat = (a, b) => a.school_year - b.school_year || a.grade - b.grade || a.class_no - b.class_no || a.student_no - b.student_no;

/* 저장 작업 공통 처리: 두 번 눌림을 막고, '저장 실패'와 '저장 후 새로고침 실패'를 구분한다. */
let busy = false;
async function act(label, btn, work) {
  if (busy) return { ok: false };
  busy = true; if (btn) btn.disabled = true;
  try {
    let value;
    try { value = await work(); }
    catch (e) {
      const net = /fetch|network|Load failed/i.test(String(e && e.message));
      toast(`${label} 실패: ${errKo(e)}${net ? " 이미 처리됐을 수 있으니 새로고침해 확인한 뒤 다시 시도하세요." : ""}`, "error");
      return { ok: false };
    }
    if (!DEMO) {
      try { await loadData(); }
      catch (e) { errKo(e); showNotice(`${esc(label)}은(는) 완료됐지만 화면을 새로 고치지 못했습니다. 다시 누르지 말고 페이지를 새로고침하세요.`, "error"); }
    }
    return { ok: true, value };
  } finally { busy = false; if (btn) btn.disabled = false; }
}
async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; }

/* ================= 데모 데이터 (운영 모드와 섞이지 않음) ================= */
function demoData() {
  const year = schoolYear();
  const names = ["김민준","이서연","박지훈","최하은","정도윤","강수아","윤태양","한지민",
                 "오준혁","서예린","문태오","배소율","신현우","고다은","장시우","임채원",
                 "홍건우","전지아","남기현","송유나"];
  const students = [];
  let n = 0;
  for (const grade of [1, 2, 3]) for (const classNo of [1, 2]) {
    for (let no = 1; no <= 4 && n < names.length; no++, n++) {
      students.push({ id: "demo-s" + (n + 1), school_year: year, grade, class_no: classNo,
        student_no: no, name: names[n], is_active: true,
        view_code_issued_at: null, failed_attempts: 0, locked_until: null });
    }
  }
  const ruleSeed = [
    ["reward","선행","친구를 돕는 선행",2],["reward","봉사","교내 봉사활동 참여",2],
    ["reward","수업","수업 참여 우수",1],["reward","환경","교실·복도 환경 정리",1],
    ["reward","모범","학교 행사 모범 참여",3],
    ["penalty","출결","지각",1],["penalty","복장","복장 규정 위반",1],
    ["penalty","수업","수업 방해",2],["penalty","생활","무단 이탈",3],
    ["penalty","생활","전자기기 사용 규정 위반",2]
  ];
  const rules = ruleSeed.map((r, i) => ({ id: "demo-r" + (i + 1), kind: r[0], category: r[1],
    name: r[2], points: r[3], is_active: true, sort_order: (i + 1) * 10 }));
  const records = [];
  const ym = todayStr().slice(0, 8);
  const plan = [[0,4],[0,0],[0,1],[0,2],[1,2],[2,8],[2,5],[3,0],[4,1],[5,6],[5,8],
                [6,4],[7,3],[8,7],[9,2],[10,9],[11,0],[12,6],[13,1],[14,8],[15,2],[16,4]];
  plan.forEach((p, i) => {
    const s = students[p[0]], r = rules[p[1]];
    records.push({ id: "demo-rec" + (i + 1), student_id: s.id, rule_id: r.id, kind: r.kind,
      category_snapshot: r.category, rule_name_snapshot: r.name, points_snapshot: r.points,
      record_date: ym + String(Math.min(28, 2 + i)).padStart(2, "0"), memo: "",
      teacher_id: "demo-admin", teacher_email_snapshot: "demo@school.kr",
      teacher_name_snapshot: "데모 관리자", created_at: new Date().toISOString(),
      cancelled_at: null, cancelled_by: null, cancel_reason: null });
  });
  // 주의·상담 단계 예시가 보이도록 벌점 누적 학생 2명 추가 기록
  [[2,8],[2,7],[2,9],[2,8],[5,8],[5,9],[5,7]].forEach((p, i) => {
    const s = students[p[0]], r = rules[p[1]];
    records.push({ id: "demo-recx" + i, student_id: s.id, rule_id: r.id, kind: r.kind,
      category_snapshot: r.category, rule_name_snapshot: r.name, points_snapshot: r.points,
      record_date: ym + String(3 + i).padStart(2, "0"), memo: "데모 누적 예시",
      teacher_id: "demo-admin", teacher_email_snapshot: "demo@school.kr",
      teacher_name_snapshot: "데모 관리자", created_at: new Date().toISOString(),
      cancelled_at: null, cancelled_by: null, cancel_reason: null });
  });
  // 모범 단계 예시
  for (let i = 0; i < 5; i++) {
    const s = students[0], r = rules[4];
    records.push({ id: "demo-recy" + i, student_id: s.id, rule_id: r.id, kind: r.kind,
      category_snapshot: r.category, rule_name_snapshot: r.name, points_snapshot: r.points,
      record_date: ym + String(4 + i).padStart(2, "0"), memo: "데모 누적 예시",
      teacher_id: "demo-admin", teacher_email_snapshot: "demo@school.kr",
      teacher_name_snapshot: "데모 관리자", created_at: new Date().toISOString(),
      cancelled_at: null, cancelled_by: null, cancel_reason: null });
  }
  records.sort((a, b) => b.record_date.localeCompare(a.record_date));
  return { students, rules, records,
    teachers: [
      { id: "demo-admin", email: "demo@school.kr", display_name: "데모 관리자", role: "admin", status: "approved" },
      { id: "demo-t1", email: "teacher1@school.kr", display_name: "김교사", role: "teacher", status: "pending" },
      { id: "demo-t2", email: "teacher2@school.kr", display_name: "이교사", role: "teacher", status: "approved" }
    ] };
}

/* ================= 계산 ================= */
let byId = new Map();
const reindex = () => { byId = new Map(state.students.map((s) => [s.id, s])); };
const studentById = (id) => byId.get(id);
const inYear = (s) => !state.year || s.school_year === Number(state.year);
function totalsMap() {
  const m = new Map(state.students.map((s) => [s.id, { reward: 0, penalty: 0 }]));
  for (const r of state.records) {
    if (r.cancelled_at) continue;
    const t = m.get(r.student_id); if (t) t[kindCls(r.kind)] += r.points_snapshot;
  }
  return m;
}
function stageOf(t) {
  const st = state.settings;
  if (t.penalty >= st.counsel_penalty) return { label: "상담 필요", cls: "penalty" };
  if (t.penalty >= st.caution_penalty) return { label: "주의", cls: "warn" };
  if (t.reward - t.penalty >= st.exemplary_total) return { label: "모범", cls: "reward" };
  return { label: "일반", cls: "" };
}
/* 학년도 전환: 3월 1일부터 새 학년도 명단이 들어올 때까지 멈춘다(activeYear = null).
   점수는 학년도별 학생에게 붙으므로 새 명단은 0점에서 시작하고, 지난 학년도는 관리자만 읽을 수 있다. */
function activeYear() {
  const cur = schoolYear(), years = state.students.filter((s) => s.is_active && s.school_year >= cur).map((s) => s.school_year);
  return years.length ? Math.min(...years) : null;
}
const paused = () => activeYear() === null;
const canWrite = (s) => !!s && s.school_year === activeYear();
let seenYear;
function syncYear() {
  const active = activeYear(), home = active || schoolYear();
  if (seenYear !== active) { seenYear = active; state.year = null; state.selected.clear(); }
  const years = [...new Set([home, ...(isAdmin() ? state.students.map((s) => s.school_year) : [])])].sort((a, b) => b - a);
  if (!years.includes(Number(state.year))) state.year = home;
  $("#globalYear").innerHTML = years.map((y) => `<option value="${y}" ${Number(state.year) === y ? "selected" : ""}>${y}${y < home ? " (지난 기록)" : y > home ? " (준비 중)" : ""}</option>`).join("");
}
$("#globalYear").addEventListener("change", (e) => {
  state.year = Number(e.target.value);
  state.selected.clear(); state.filter.grade = ""; state.filter.classNo = ""; Object.assign(state.rank, { grade: "", classNo: "", limit: 10 }); renderAll();
});
function pauseCard() {
  return `<div class="card narrow center"><h2>${schoolYear()}학년도를 준비하고 있습니다</h2>
    <p class="muted" style="margin-top:8px">새 학생 명단이 등록될 때까지 상벌점 부여와 조회를 멈춥니다. 명단이 등록되면 모든 학생이 0점에서 시작합니다.</p>
    ${isAdmin() ? '<button type="button" id="goRoster" class="primary">새 학생 명단 등록하기</button><p class="hint">지난 기록은 위의 학년도 칸에서 골라 볼 수 있습니다.</p>' : '<button type="button" id="pauseRetry" class="primary">다시 확인</button>'}</div>`;
}

/* ================= 화면 전환 ================= */
const VIEWS = ["authView", "pendingView", "lookupView", "appView"];
let view = "";
function showView(name) {
  if (view === "lookupView" && name !== "lookupView") clearLookup();
  view = name;
  if (name === "lookupView") refreshLookupYear().catch((e) => console.error(e));
  for (const v of VIEWS) $("#" + v).classList.toggle("hidden", v !== name);
  $("#btnLogout").classList.toggle("hidden", DEMO || !state.profile);
  $("#btnGoLookup").classList.toggle("hidden", name === "lookupView");
  $("#btnGoTeacher").classList.toggle("hidden", name !== "lookupView");
  $("#btnGoTeacher").textContent = state.profile ? "교사 화면" : "교사 로그인";
  window.scrollTo(0, 0);
}
const TABS = { dashboard: renderDashboard, grant: renderGrant, records: renderRecords, rules: renderRules, admin: renderAdmin };
function switchTab(tab) { state.tab = tab; renderAll(); window.scrollTo(0, 0); }
$$("#mainTabs .tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
function renderAll() {
  reindex(); syncYear();
  if (state.tab === "admin" && !isAdmin()) state.tab = "grant";
  for (const t of Object.keys(TABS)) {
    $("#tab-" + t).classList.toggle("hidden", t !== state.tab);
    if (t !== state.tab) $("#tab-" + t).innerHTML = "";
  }
  $$("#mainTabs .tab").forEach((b) => { const on = b.dataset.tab === state.tab;
    b.classList.toggle("active", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
  renderHeader();
  if (paused() && state.year === schoolYear() && ["dashboard", "grant", "records"].includes(state.tab)) {
    $("#tab-" + state.tab).innerHTML = pauseCard();
    if ($("#goRoster")) $("#goRoster").onclick = () => { switchTab("admin"); $("#rosterCard").scrollIntoView(); };
    if ($("#pauseRetry")) $("#pauseRetry").onclick = afterLogin;
  } else TABS[state.tab]();
}
function renderHeader() {
  const badge = $("#modeBadge");
  badge.textContent = DEMO ? "데모 · 가짜 데이터" : "운영 중"; badge.classList.toggle("live", !DEMO);
  $("#profileInfo").textContent = state.profile ? `${state.profile.display_name || state.profile.email}${isAdmin() ? " (관리자)" : ""}` : "";
  $("#adminTabBtn").classList.toggle("hidden", !isAdmin());
  const n = state.teachers.filter((t) => t.status === "pending").length;
  $("#pendingCount").textContent = n; $("#pendingCount").classList.toggle("hidden", !n);
}
// 검색칸을 다시 만들면 안드로이드 키패드가 숫자에서 한글로 돌아가므로, 입력칸은 두고 목록만 다시 그린다.
// 조합 중인 낱자(예: '김ㅁ'의 ㅁ)는 빼고 찾는다.
function bindSearchInput(selector, apply, renderList) {
  const el = $(selector); let timer = null;
  el.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!el.isConnected) return; apply(el.value.trim().replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, "")); renderList(); }, 200);
  });
}

/* ================= 현황 ================= */
function renderDashboard() {
  const totals = totalsMap(), st = state.settings, ym = todayStr().slice(0, 7);
  const active = state.students.filter((s) => s.is_active && inYear(s)).sort(bySeat);
  const recs = state.records.filter((r) => { const s = studentById(r.student_id); return state.year ? s && inYear(s) : true; });
  const month = recs.filter((r) => !r.cancelled_at && r.record_date.startsWith(ym));
  const mr = month.filter((r) => r.kind === "reward").length, mp = month.length - mr;
  const pen = (s) => totals.get(s.id).penalty;
  const caution = active.filter((s) => pen(s) >= st.caution_penalty && pen(s) < st.counsel_penalty);
  const counsel = active.filter((s) => pen(s) >= st.counsel_penalty);
  const exemplary = active.filter((s) => stageOf(totals.get(s.id)).label === "모범");

  const cls = new Map();
  for (const s of active) {
    const key = `${s.grade}-${s.class_no}`;
    if (!cls.has(key)) cls.set(key, { g: s.grade, c: s.class_no, reward: 0, penalty: 0 });
    const c = cls.get(key), t = totals.get(s.id); c.reward += t.reward; c.penalty += t.penalty;
  }
  const rows = [...cls.values()].sort((a, b) => a.g - b.g || a.c - b.c);
  const max = Math.max(1, ...rows.flatMap((c) => [c.reward, c.penalty]));
  const w = (n) => `width:calc((100% - 44px) * ${n / max})`;
  const bars = rows.map((c) => `<div class="div-row"><span>${c.g}학년 ${c.c}반</span>
    <div class="half l">${c.penalty}<i style="${w(c.penalty)}"></i></div>
    <div class="half rr"><i style="${w(c.reward)}"></i>${c.reward}</div></div>`).join("");
  const list = (arr) => arr.length ? `<ul class="watch">${arr.map((s) => { const t = totals.get(s.id);
    return `<li><div><button type="button" class="link" data-student-history="${esc(s.id)}">${esc(s.name)}</button><small>${esc(classLabel(s))}</small></div>
      <span class="num">상점 ${t.reward}, 벌점 ${t.penalty}</span></li>`; }).join("")}</ul>` : `<p class="muted">해당 학생이 없습니다.</p>`;
  const recent = recs.slice(0, 8).map((r) => { const s = studentById(r.student_id);
    return `<li>${stamp(r.kind, r.points_snapshot, r.cancelled_at)}
      <div><strong class="${r.cancelled_at ? "cut" : ""}">${s ? esc(s.name) : "(명단에 없는 학생)"}</strong><small>${s ? esc(classLabel(s)) + ", " : ""}${esc(r.rule_name_snapshot)}</small></div>
      <small class="num">${esc(r.record_date.slice(5))}${r.cancelled_at ? " 취소됨" : ""}</small></li>`; }).join("");

  $("#tab-dashboard").innerHTML = `
    <div class="card"><div class="summary">
      <div><div class="sum-label">이번 달 부여</div><div class="sum-val">${month.length}<small>건</small></div>
        ${month.length ? `<div class="ratio" aria-hidden="true"><i class="a" style="flex:${mr}"></i><i class="b" style="flex:${mp}"></i></div>` : ""}
        <p class="hint"><span class="r">상점 ${mr}건</span>, <span class="p">벌점 ${mp}건</span></p></div>
      <div><div class="sum-label">상담 필요</div><div class="sum-val p">${counsel.length}<small>명</small></div></div>
      <div><div class="sum-label">주의</div><div class="sum-val" style="color:var(--amber)">${caution.length}<small>명</small></div></div>
      <div><div class="sum-label">모범</div><div class="sum-val r">${exemplary.length}<small>명</small></div></div>
    </div></div>
    <div class="two">
      <div><div class="card" id="rankCard"></div><div class="card"><div class="card-head"><h2>반별 누계</h2><span class="muted">재학생 ${active.length}명</span></div>
        ${bars ? `<div class="div-head"><span></span><span>벌점</span><span>상점</span></div>${bars}` : `<p class="empty">학생 명단이 없습니다.${isAdmin() ? " 관리 탭에서 명단을 등록하세요." : ""}</p>`}</div>
        <div class="card"><div class="card-head"><h2>최근 부여</h2><button type="button" class="small" id="goRecords">전체 내역 보기</button></div>
        ${recent ? `<ul class="log lite">${recent}</ul>` : '<p class="empty">아직 기록이 없습니다. 부여 탭에서 첫 상벌점을 기록하세요.</p>'}</div></div>
      <div class="card"><div class="watch-group"><h3>상담 필요 <span class="pill penalty">벌점 ${st.counsel_penalty}점 이상</span></h3>${list(counsel)}</div>
        <div class="watch-group"><h3>주의 <span class="pill warn">벌점 ${st.caution_penalty}점 이상</span></h3>${list(caution)}</div>
        <div class="watch-group"><h3>모범 <span class="pill reward">합계 ${st.exemplary_total}점 이상</span></h3>${list(exemplary)}</div></div>
    </div>`;
  $("#goRecords").addEventListener("click", () => switchTab("records"));
  bindHistory("#tab-dashboard");
  drawRank(active, totals);
}
const SORTS = { reward: "상점", penalty: "벌점", net: "합계" };
function drawRank(active, totals) {
  const k = state.rank, val = (s) => { const t = totals.get(s.id); return k.sort === "net" ? t.reward - t.penalty : t[k.sort]; };
  const grades = [...new Set(active.map((s) => s.grade))].sort((a, b) => a - b);
  const classes = [...new Set(active.filter((s) => s.grade === Number(k.grade)).map((s) => s.class_no))].sort((a, b) => a - b);
  // 점수가 같으면 학년·반·번호순으로 놓고 같은 순위를 준다. 상점순·벌점순에서는 0점 학생을 뺀다.
  const list = active.filter((s) => (!k.grade || s.grade === Number(k.grade)) && (!k.classNo || s.class_no === Number(k.classNo)) && (k.sort === "net" || val(s) > 0))
    .sort((a, b) => val(b) - val(a) || bySeat(a, b));
  let rank = 0;
  const rows = list.slice(0, k.limit).map((s, i) => { const t = totals.get(s.id); if (!i || val(s) !== val(list[i - 1])) rank = i + 1;
    const c = (key, cls, v) => `<td class="n ${cls} ${k.sort === key ? "on" : ""}">${v}</td>`;
    return `<tr><td class="n">${rank}</td><td><button type="button" class="link" data-rank-student="${esc(s.id)}">${esc(s.name)}</button><div class="muted">${esc(classLabel(s))}</div></td>
      ${c("reward", "r", t.reward)}${c("penalty", "p", t.penalty)}${c("net", "", net(t.reward - t.penalty))}</tr>`; }).join("");
  $("#rankCard").innerHTML = `<div class="card-head"><h2>학생별 점수 <span class="muted num">${list.length}명</span></h2>
      <div class="sorts" role="group" aria-label="정렬 기준">${Object.entries(SORTS).map(([v, l]) => `<button type="button" class="small" data-rank-sort="${v}" aria-pressed="${k.sort === v}">${l}순</button>`).join("")}</div></div>
    <div class="filters rank-filters"><div><label for="kGrade">학년</label><select id="kGrade">${optHtml("", k.grade, "전체")}${grades.map((g) => optHtml(g, k.grade, g + "학년")).join("")}</select></div>
      <div><label for="kClass">반</label><select id="kClass" ${k.grade ? "" : "disabled"}>${optHtml("", k.classNo, "전체")}${classes.map((c) => optHtml(c, k.classNo, c + "반")).join("")}</select></div></div>
    ${rows ? `<table class="rank"><thead><tr><th class="n">순위</th><th>학생</th><th class="n">상점</th><th class="n">벌점</th><th class="n">합계</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="empty">${k.sort === "net" ? "조건에 맞는 학생이 없습니다." : `${SORTS[k.sort]}을 받은 학생이 없습니다.`}</p>`}
    ${list.length > k.limit ? `<button type="button" class="more" id="moreRank">더 보기 (${k.limit}/${list.length})</button>` : ""}`;
  const redraw = (sel) => { drawRank(active, totals); const e = $(sel); if (e) e.focus({ preventScroll: true }); };
  $$("[data-rank-sort]").forEach((b) => b.onclick = () => { k.sort = b.dataset.rankSort; k.limit = 10; redraw(`[data-rank-sort=${k.sort}]`); });
  $("#kGrade").onchange = (e) => { k.grade = e.target.value; k.classNo = ""; k.limit = 10; redraw("#kGrade"); };
  $("#kClass").onchange = (e) => { k.classNo = e.target.value; k.limit = 10; redraw("#kClass"); };
  $$("[data-rank-student]").forEach((b) => b.onclick = () => studentHistoryModal(b.dataset.rankStudent));
  if ($("#moreRank")) $("#moreRank").onclick = () => { k.limit += 20; redraw("#moreRank"); };
}
const bindHistory = (root) => $$(root + " [data-student-history]").forEach((b) =>
  b.addEventListener("click", (e) => { e.stopPropagation(); studentHistoryModal(b.dataset.studentHistory); }));

/* ================= 부여 ================= */
// 학년·반·번호를 붙여 쓴 숫자로도 찾는다. 예: 1학년 5반 7번 = 1507 (10507, 157도 가능)
function studentCodeMatch(s, q) {
  if (!/^\d+$/.test(q)) return false;
  const pad = (n) => String(n).padStart(2, "0");
  const codes = [
    `${s.grade}${s.class_no}${pad(s.student_no)}`,
    `${s.grade}${pad(s.class_no)}${pad(s.student_no)}`,
    `${s.grade}${s.class_no}${s.student_no}`
  ];
  return codes.some((c) => c === q || (q.length >= 2 && c.startsWith(q)));
}
function filteredStudents() {
  const f = state.filter;
  return state.students.filter((s) => inYear(s) &&
    (!f.grade || s.grade === Number(f.grade)) && (!f.classNo || s.class_no === Number(f.classNo)) &&
    (!f.activeOnly || s.is_active) &&
    (!f.q || s.name.includes(f.q) || String(s.student_no) === f.q || studentCodeMatch(s, f.q))).sort(bySeat);
}
function recordLi(r, withBtns, hideStudent, totals) {
  const s = studentById(r.student_id), off = !!r.cancelled_at;
  const can = withBtns && !off && canWrite(s) && (isAdmin() || r.teacher_id === state.profile.id);
  return `<li>${stamp(r.kind, r.points_snapshot, off)}
    <div>${hideStudent ? `<strong class="num">${esc(r.record_date)}</strong>` : `<strong class="${off ? "cut" : ""}">${s ? esc(s.name) : "(명단에 없는 학생)"}</strong><small>${s ? esc(classLabel(s)) + (state.year ? "" : ` (${s.school_year})`) : ""}</small>${s && totals ? `<small class="num">누계 <span class="r">상점 ${totals.get(s.id).reward}</span>, <span class="p">벌점 ${totals.get(s.id).penalty}</span></small>` : ""}`}</div>
    <div><span class="${off ? "cut" : ""}">${esc(r.rule_name_snapshot)}</span><small>${esc(r.category_snapshot || kindLabel(r.kind))}</small>
      ${r.memo ? `<small>메모: ${esc(r.memo)}</small>` : ""}${off ? `<small class="p">취소됨: ${esc(r.cancel_reason || "")}</small>` : ""}</div>
    <div>${hideStudent ? "" : `<span class="num">${esc(r.record_date)}</span>`}<small>${esc(r.teacher_name_snapshot || r.teacher_email_snapshot || "")}, ${fmtDateTime(r.created_at)} 입력${r.edited_at ? `, ${fmtDateTime(r.edited_at)} 수정` : ""}</small></div>
    <div class="btns">${can ? `<button type="button" class="small" data-edit-record="${esc(r.id)}">수정</button><button type="button" class="small" data-cancel="${esc(r.id)}">취소</button>` : ""}</div></li>`;
}
function studentHistoryModal(id) {
  const s = studentById(id); if (!s) return;
  const t = totalsMap().get(s.id), stage = stageOf(t);
  const recs = state.records.filter((r) => r.student_id === s.id)
    .sort((a, b) => b.record_date.localeCompare(a.record_date) || String(b.created_at).localeCompare(String(a.created_at)));
  openModal(`<h3>${esc(s.name)} <span class="pill ${stage.cls}">${stage.label}</span></h3>
    <p class="muted">${esc(classLabel(s))}, 총 ${recs.length}건</p>
    <p class="num" style="margin-top:8px">합계 <strong>${net(t.reward - t.penalty)}</strong> (<span class="r">상점 ${t.reward}</span>, <span class="p">벌점 ${t.penalty}</span>)</p>
    <div class="scroll" tabindex="0">${recs.length ? `<ul class="log lite">${recs.map((r) => `<li>${stamp(r.kind, r.points_snapshot, r.cancelled_at)}
      <div><strong class="${r.cancelled_at ? "cut" : ""}">${esc(r.rule_name_snapshot)}</strong><small>${esc(r.category_snapshot || "")} ${esc(r.teacher_name_snapshot || r.teacher_email_snapshot || "")}</small>
      ${r.memo ? `<small>메모: ${esc(r.memo)}</small>` : ""}${r.cancelled_at ? `<small class="p">취소됨: ${esc(r.cancel_reason || "")}</small>` : ""}</div>
      <small class="num">${esc(r.record_date)}</small></li>`).join("")}</ul>` : '<p class="empty">아직 받은 상벌점이 없습니다.</p>'}</div>
    <div class="actions"><button type="button" class="primary" data-close>닫기</button></div>`);
}
const optHtml = (v, cur, label) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(label)}</option>`;
const ruleSort = (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name);

function renderGrant() {
  const f = state.filter, totals = totalsMap(), d = state.draft, k = state.grantKind;
  const ro = state.year !== activeYear();
  for (const id of [...state.selected]) { const s = studentById(id); if (!s || !s.is_active || !canWrite(s)) state.selected.delete(id); }
  const pool = state.students.filter(inYear);
  const grades = [...new Set(pool.map((s) => s.grade))].sort((a, b) => a - b);
  const classes = [...new Set(pool.filter((s) => !f.grade || s.grade === Number(f.grade)).map((s) => s.class_no))].sort((a, b) => a - b);
  let selectable = [];
  const rules = state.rules.filter((r) => r.is_active && r.kind === k).sort(ruleSort);
  if (!rules.some((r) => r.id === d[k])) d[k] = "";
  const cats = [...new Set(rules.map((r) => r.category || "기타"))];
  const roNote = `<div class="notice demo">${state.year < (activeYear() || schoolYear()) ? `${state.year}학년도는 지난 기록이라 볼 수만 있습니다.` : `${state.year}학년도는 아직 시작하지 않았습니다. 3월 1일부터 상벌점을 줄 수 있습니다.`}</div>`;
  $("#tab-grant").innerHTML = `${ro ? roNote : ""}<div class="grant ${ro ? "ro" : ""}">
    <div class="card"><div class="card-head"><h2>학생 선택</h2><div class="head-btns">${isAdmin() ? '<button type="button" id="btnAddStudent" class="small">학생 추가</button>' : ""}<button type="button" id="btnVoice" class="small soft"><svg class="ico" viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4"/></svg>말로 입력</button></div></div>
      <div class="filters">
        <div><label for="fGrade">학년</label><select id="fGrade">${optHtml("", f.grade, "전체")}${grades.map((g) => optHtml(g, f.grade, g + "학년")).join("")}</select></div>
        <div><label for="fClass">반</label><select id="fClass">${optHtml("", f.classNo, "전체")}${classes.map((c) => optHtml(c, f.classNo, c + "반")).join("")}</select></div>
        <div class="grow"><label for="fQ">이름·번호 검색</label><input id="fQ" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="${esc(f.q)}" placeholder="이름 또는 1507 (1학년 5반 7번)"></div>
      </div>
      <label class="check" style="margin:12px 0 4px"><input type="checkbox" id="fInactive" ${f.activeOnly ? "" : "checked"}> 비재학 학생도 보기</label>
      <div class="table-wrap"><table class="stu"><thead><tr><th style="width:36px"><input type="checkbox" id="checkAll" aria-label="보이는 학생 모두 선택"></th>
        <th>학년-반-번호</th><th>이름</th><th class="n hide-s">상점</th><th class="n hide-s">벌점</th><th class="n">합계</th><th>단계</th>${isAdmin() ? "<th></th>" : ""}</tr></thead>
        <tbody id="stuBody"></tbody></table></div>
    </div>
    <div class="card panel" id="grantPanel">
      <div class="seg ${k === "penalty" ? "penalty" : ""}" role="group" aria-label="상점 또는 벌점">
        <button type="button" data-kind="reward" aria-pressed="${k === "reward"}">상점</button><button type="button" data-kind="penalty" aria-pressed="${k === "penalty"}">벌점</button></div>
      <div id="pickedBox"></div>
      <div class="field"><label for="grantRule">${kindLabel(k)} 항목</label><select id="grantRule">${rules.length ? optHtml("", d[k], "항목을 고르세요") : '<option value="">사용 중인 항목이 없습니다</option>'}
        ${cats.map((c) => `<optgroup label="${esc(c)}">${rules.filter((r) => (r.category || "기타") === c).map((r) => optHtml(r.id, d[k], `${r.name} (${r.points}점)`)).join("")}</optgroup>`).join("")}</select></div>
      <div class="field"><label for="grantDate">날짜</label><input id="grantDate" type="date" max="${todayStr()}" value="${esc(d.date || todayStr())}"></div>
      <div class="field"><label for="grantMemo">메모 (선택)</label><input id="grantMemo" type="text" maxlength="200" value="${esc(d.memo)}" placeholder="예: 급식 봉사">
        <p class="hint">교사용 메모입니다. 민감한 상담 내용은 적지 마세요.</p></div>
      <button type="button" id="btnGrant" class="primary big is-${k}"></button>
      ${isAdmin() ? '<button type="button" id="btnIssueFromGrant" class="secondary">선택한 학생 조회 코드 발급</button>' : ""}
    </div></div>
    <button type="button" id="fab" class="primary fab"></button>`;

  const paint = () => {
    const sel = [...state.selected].map(studentById).sort(bySeat), n = sel.length;
    $("#pickedBox").innerHTML = `<div class="picked"><strong>선택한 학생 ${n}명</strong>${n ? '<button type="button" class="small" id="clearSel">모두 해제</button>' : ""}</div>
      ${n ? `<div class="chips">${sel.slice(0, 12).map((s) => `<button type="button" class="chip" data-unpick="${esc(s.id)}" aria-label="${esc(studentLabel(s))} 선택 해제">${s.grade}-${s.class_no} ${esc(s.name)} ×</button>`).join("")}${n > 12 ? `<span class="muted">외 ${n - 12}명</span>` : ""}</div>` : '<p class="hint" style="margin:4px 0 16px">명단에서 학생을 먼저 선택하세요.</p>'}`;
    $("#btnGrant").textContent = n ? `${n}명에게 ${kindLabel(k)} 주기` : `${kindLabel(k)} 주기`;
    $("#btnGrant").disabled = !n;
    const ib = $("#btnIssueFromGrant"); if (ib) ib.disabled = !n;
    $("#fab").textContent = `${n}명 선택함, ${kindLabel(k)} 입력하기`; $("#fab").classList.toggle("on", n > 0);
    const c = $("#clearSel"); if (c) c.onclick = () => { state.selected.clear(); renderGrant(); };
    $$("[data-unpick]").forEach((b) => b.onclick = () => { state.selected.delete(b.dataset.unpick); renderGrant(); });
  };
  paint();
  const bind = (sel, key) => $(sel).addEventListener("change", (e) => { f[key] = e.target.value; if (key === "grade") f.classNo = ""; renderGrant(); });
  bind("#fGrade", "grade"); bind("#fClass", "classNo");
  $("#fInactive").addEventListener("change", (e) => { f.activeOnly = !e.target.checked; renderGrant(); });
  bindSearchInput("#fQ", (v) => { f.q = v; }, () => drawList());
  const pick = (id, on) => {
    on ? state.selected.add(id) : state.selected.delete(id);
    const tr = $(`[data-row="${CSS.escape(id)}"]`); tr.classList.toggle("sel", on); tr.querySelector("input").checked = on;
    $("#checkAll").checked = selectable.every((s) => state.selected.has(s.id)); paint();
  };
  const drawList = () => {
    const list = filteredStudents(); selectable = ro ? [] : list.filter((s) => s.is_active);
    const rows = list.map((s) => { const t = totals.get(s.id), stage = stageOf(t), on = state.selected.has(s.id);
      return `<tr data-row="${esc(s.id)}" class="${on ? "sel" : ""} ${s.is_active ? "" : "off-row"}">
        <td><input type="checkbox" data-id="${esc(s.id)}" aria-label="${esc(studentLabel(s))} 선택" ${on ? "checked" : ""} ${s.is_active && !ro ? "" : "disabled"}></td>
        <td>${state.year ? "" : s.school_year + " "}${s.grade}-${s.class_no}-${s.student_no}</td>
        <td><button type="button" class="link" data-student-history="${esc(s.id)}" title="받은 상벌점 보기">${esc(s.name)}</button>${s.is_active ? "" : ' <span class="pill">비재학</span>'}</td>
        <td class="n r hide-s">${t.reward}</td><td class="n p hide-s">${t.penalty}</td><td class="n"><strong>${net(t.reward - t.penalty)}</strong></td>
        <td><span class="pill ${stage.cls}">${stage.label}</span></td>
        ${isAdmin() ? `<td><button type="button" class="small" data-edit-student="${esc(s.id)}">수정</button></td>` : ""}</tr>`; }).join("");
    $("#stuBody").innerHTML = rows || `<tr><td colspan="8" class="empty">${pool.length ? "조건에 맞는 학생이 없습니다. 학년·반이나 검색어를 바꿔 보세요." : "이 학년도의 학생 명단이 없습니다."}</td></tr>`;
    $("#checkAll").checked = selectable.length > 0 && selectable.every((s) => state.selected.has(s.id));
    $$("[data-row]").forEach((tr) => tr.addEventListener("click", (e) => {
      const box = tr.querySelector("input");
      if (box.disabled || e.target.closest("button")) return;
      pick(tr.dataset.row, e.target === box ? box.checked : !box.checked);
    }));
    bindHistory("#tab-grant");
    $$("[data-edit-student]").forEach((b) => b.addEventListener("click", () => studentModal(studentById(b.dataset.editStudent))));
  };
  drawList();
  $("#checkAll").addEventListener("change", (e) => {
    selectable.forEach((s) => e.target.checked ? state.selected.add(s.id) : state.selected.delete(s.id)); renderGrant(); });
  $("#grantRule").addEventListener("change", (e) => { d[k] = e.target.value; });
  $("#grantDate").addEventListener("change", (e) => { d.date = e.target.value; });
  $("#grantMemo").addEventListener("input", (e) => { d.memo = e.target.value; });
  $$("[data-kind]").forEach((b) => b.addEventListener("click", () => { if (k !== b.dataset.kind) { state.grantKind = b.dataset.kind; renderGrant(); $(`[data-kind=${state.grantKind}]`).focus(); } }));
  $("#btnGrant").addEventListener("click", doGrant);
  $("#btnVoice").addEventListener("click", voiceModal);
  $("#fab").addEventListener("click", () => $("#grantPanel").scrollIntoView({ behavior: "smooth" }));
  if (isAdmin()) {
    $("#btnIssueFromGrant").addEventListener("click", issueSelected);
    $("#btnAddStudent").addEventListener("click", () => studentModal(null));
  }
}
async function doGrant() {
  if (busy) return;
  const rule = state.rules.find((r) => r.id === $("#grantRule").value), date = $("#grantDate").value || todayStr(), memo = $("#grantMemo").value.trim();
  const ids = [...state.selected];
  if (!ids.length) return toast("학생을 먼저 선택하세요.");
  if (!rule) { toast("상벌점 항목을 고르세요."); return $("#grantRule").focus(); }
  if (!await grantTo(ids, rule, date, memo, $("#btnGrant"))) return;
  state.selected.clear(); state.draft.memo = ""; state.draft.date = ""; renderAll();
}
// 확인 창을 거쳐 실제로 기록한다. 기록했으면 true.
async function grantTo(list, rule, date, memo, btn) {
  if (busy) return false;
  const sel = list.map(studentById).filter((s) => s && s.is_active && canWrite(s)).sort(bySeat), ids = sel.map((s) => s.id);
  if (ids.length < list.length) { renderAll(); toast("학년도가 바뀌었거나 재학 중이 아닌 학생이 있습니다. 학생을 다시 선택하세요.", "error"); return false; }
  if (!ids.length) { toast("학생을 먼저 선택하세요."); return false; }
  if (date > todayStr()) { toast("오늘 이후 날짜로는 기록할 수 없습니다."); return false; }
  if (date < `${schoolYear()}-03-01`) { toast(`${schoolYear()}학년도는 3월 1일부터입니다. 날짜를 확인하세요.`, "error"); return false; }
  const dup = sel.filter((s) => state.records.some((r) => !r.cancelled_at && r.student_id === s.id && r.rule_id === rule.id && r.record_date === date));
  const names = (a) => a.slice(0, 8).map((s) => s.name).join(", ") + (a.length > 8 ? ` 외 ${a.length - 8}명` : "");
  const label = kindLabel(rule.kind);
  if (!await ask({ title: `${ids.length}명에게 ${label} ${rule.points}점을 줄까요?`, text: `${names(sel)}\n항목: ${rule.name}\n날짜: ${date}`,
    warn: dup.length ? `같은 날짜에 같은 항목을 이미 받은 학생이 있습니다: ${names(dup)}` : "", ok: `${label} 주기`, danger: rule.kind === "penalty" })) return false;
  const r = await act(`${label} 부여`, btn, async () => {
    if (!DEMO) return rpc("grant_points", { p_student_ids: ids, p_rule_id: rule.id, p_record_date: date, p_memo: memo });
    for (const sid of ids) state.records.unshift({ id: "demo-rec-" + Date.now() + "-" + sid, student_id: sid, rule_id: rule.id, kind: rule.kind,
      category_snapshot: rule.category, rule_name_snapshot: rule.name, points_snapshot: rule.points, record_date: date, memo,
      teacher_id: state.profile.id, teacher_email_snapshot: state.profile.email, teacher_name_snapshot: state.profile.display_name,
      created_at: new Date().toISOString(), cancelled_at: null, cancelled_by: null, cancel_reason: null });
    return ids.length;
  });
  if (!r.ok) return false;
  toast(`${r.value}명에게 ${label} ${rule.points}점을 줬습니다.`);
  return true;
}
const intIn = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const validSeat = (r) => intIn(r.school_year, 2000, 2100) && intIn(r.grade, 1, 6) && intIn(r.class_no, 1, 50) && intIn(r.student_no, 1, 99) && r.name;
function studentModal(s) {
  const v = (k, dft) => s ? s[k] : dft;
  openModal(`<h3>${s ? "학생 수정" : "학생 추가"}</h3><div class="cols">
      <div class="field"><label for="mYear">학년도</label><input id="mYear" type="number" value="${v("school_year", state.year || schoolYear())}"></div>
      <div class="field"><label for="mGrade">학년</label><input id="mGrade" type="number" min="1" max="6" value="${v("grade", state.filter.grade || 1)}"></div>
      <div class="field"><label for="mClass">반</label><input id="mClass" type="number" min="1" value="${v("class_no", state.filter.classNo || 1)}"></div>
      <div class="field"><label for="mNo">번호</label><input id="mNo" type="number" min="1" value="${v("student_no", "")}"></div></div>
    <div class="field"><label for="mName">이름</label><input id="mName" type="text" maxlength="30" value="${esc(v("name", ""))}"></div>
    <label class="check"><input type="checkbox" id="mActive" ${!s || s.is_active ? "checked" : ""}> 재학 중</label>
    <p class="hint">주민등록번호와 전화번호는 입력하지 마세요.</p>
    <div class="actions"><button type="button" data-close>닫기</button><button type="button" class="primary" id="mSave">저장</button></div>`);
  $("#mSave").addEventListener("click", async (e) => {
    const p = { school_year: Number($("#mYear").value), grade: Number($("#mGrade").value), class_no: Number($("#mClass").value),
      student_no: Number($("#mNo").value), name: $("#mName").value.trim(), is_active: $("#mActive").checked };
    if (!validSeat(p)) return toast("학년도·학년·반·번호는 숫자로, 이름은 빠짐없이 입력하세요.");
    if (p.school_year < schoolYear() && !(s && s.school_year === p.school_year)) return toast(`지금은 ${schoolYear()}학년도입니다. 지난 학년도에는 학생을 넣을 수 없습니다.`, "error");
    if (s && s.school_year !== p.school_year) return toast("학년도는 바꿀 수 없습니다. 새 학년도 명단에 학생을 추가하세요.", "error");
    const r = await act("학생 저장", e.target, async () => {
      if (!DEMO) return rpc("admin_upsert_student", { p_id: s ? s.id : null, p_school_year: p.school_year, p_grade: p.grade, p_class_no: p.class_no,
        p_student_no: p.student_no, p_name: p.name, p_is_active: p.is_active });
      if (s) Object.assign(s, p); else state.students.push({ ...p, id: "demo-s" + Date.now(), view_code_issued_at: null, failed_attempts: 0, locked_until: null });
    });
    if (r.ok) { closeModal(); renderAll(); toast("학생 정보를 저장했습니다."); }
  });
}

/* ================= 말로 입력 =================
   음성은 브라우저(구글·애플)의 음성인식이 글자로 바꾸고, 학생·항목 찾기는 이 화면 안에서만 한다.
   알아들은 내용은 채우기만 하며, 선생님이 버튼을 눌러 확인해야 기록된다. */
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const KO_DIGIT = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
function koNum(t) {
  if (/^\d+$/.test(t)) return Number(t);
  if (!/[십백천]/.test(t)) return Number([...t].map((c) => KO_DIGIT[c]).join(""));
  let sum = 0, cur = 0;
  for (const c of t) { const u = { 십: 10, 백: 100, 천: 1000 }[c]; if (u) { sum += (cur || 1) * u; cur = 0; } else cur = KO_DIGIT[c]; }
  return sum + cur;
}
// 발음 비교: 글자를 초성·중성·종성으로 나눠, 소리가 가까우면 차이를 작게 친다. (지갑 ≒ 지각)
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const JONG = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
const near1 = (groups, a, b) => a === b ? 0 : groups.some((g) => g.includes(a) && g.includes(b)) ? 1 : 2;
function syllableGap(a, b) { // 0(같음) ~ 1(전혀 다름)
  if (a === b) return 0;
  const x = a.charCodeAt(0) - 0xac00, y = b.charCodeAt(0) - 0xac00;
  if (x < 0 || y < 0 || x > 11171 || y > 11171) return 1;
  const cho = near1(["ㄱㄲㅋ", "ㄷㄸㅌ", "ㅂㅃㅍ", "ㅅㅆ", "ㅈㅉㅊ", "ㅅㅈ", "ㅇㅎ", "ㄴㄹ", "ㅁㅂ"], CHO[x / 588 | 0], CHO[y / 588 | 0]);
  const jung = near1(["ㅐㅔㅖㅒ", "ㅙㅚㅞ", "ㅏㅑㅘ", "ㅓㅕㅝ", "ㅗㅛ", "ㅜㅠ", "ㅡㅜ", "ㅓㅗ", "ㅢㅣㅡ", "ㅟㅣ", "ㅚㅔㅐ"], JUNG[(x % 588) / 28 | 0], JUNG[(y % 588) / 28 | 0]);
  const p = JONG[x % 28], q = JONG[y % 28];
  const jong = p === q ? 0 : !p || !q ? 1 : near1(["ㄱㄲㄳㅋㄷㅅㅆㅈㅊㅌㅎㅂㅍㅄ", "ㄴㅁㅇㄵㄶㄻ"], p, q);
  return Math.min(1, [0, .2, .55][cho] + [0, .15, .45][jung] + [0, .18, .35][jong]);
}
// term이 text 안 어딘가에 얼마나 비슷하게 들어 있는지 (1이면 그대로 들어 있음)
function soundsLike(term, text) {
  let prev = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= term.length; i++) {
    const row = [i];
    for (let j = 1; j <= text.length; j++) row[j] = Math.min(prev[j - 1] + syllableGap(term[i - 1], text[j - 1]), prev[j] + 1, row[j - 1] + 1);
    prev = row;
  }
  return 1 - Math.min(...prev) / term.length;
}
function parseVoice(raw) {
  const out = { ids: [], missing: [], choose: [], kind: "", rule: null, near: [], heard: "" };
  const pool = state.students.filter((s) => s.is_active && inYear(s)), D = "영공일이삼사오육륙칠팔구";
  const add = (found, label) => {
    if (!found.length) { if (!out.missing.includes(label)) out.missing.push(label); }
    else if (found.length > 1) out.choose.push({ label, ids: found.map((s) => s.id) });
    else if (!out.ids.includes(found[0].id)) out.ids.push(found[0].id);
  };
  let text = " " + String(raw || "").normalize("NFC") + " ";
  // 1) 3601처럼 붙여 말한 학반번호: '3,601', '3 6 0 1', '삼육공일', '삼천육백일'로 적혀도 알아듣는다.
  text = text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d)천\s*(\d{1,3})(?!\d)/g, (_, a, b) => String(a * 1000 + Number(b)))
    .replace(new RegExp(`[${D}]{4,5}(?=[\\s,번]|$)`, "g"), (t) => [...t].map((c) => KO_DIGIT[c]).join(""))
    .replace(new RegExp(`[${D}]천(?:[${D}]?백)?(?:[${D}]?십)?[${D}]?(?=[\\s,번])`, "g"), (t) => koNum(t) % 1000 ? String(koNum(t)) : t)
    .replace(/(\D)(\d(?:\s\d){3,4})(?!\s?\d)(?!\s*(?:학년|반))/g, (_, a, b) => a + b.replace(/\s/g, ""))
    .replace(/(\D)(\d{2})\s(\d{2})(?!\d)(?!\s*(?:학년|반|번))/g, "$1$2$3")
    .replace(/\d{8,}/g, (t) => t.length % 4 ? t : t.match(/\d{4}/g).join(" ")) // 이어 말해 붙어 버린 31013102
    .replace(/(\D)(\d{4,5})(?!\d|\s*년)(?:\s*번)?/g, (_, a, code) => {
      add(pool.filter((s) => [`${s.grade}${s.class_no}${pad2(s.student_no)}`, `${s.grade}${pad2(s.class_no)}${pad2(s.student_no)}`].includes(code)), code);
      return a + " ";
    });
  // 2) 3학년 6반 1번, 2번 / 1번부터 5번까지
  const re = new RegExp(`(\\d+|[${D}십]{1,3})\\s*(학년|반|번)`, "g"), link = /^(?:\s|,|그리고|하고|이랑|랑|이와|과|와|까지)*$/;
  let m, g = 0, c = 0, end = -1, lastNo = 0, rest = "", from = 0;
  while ((m = re.exec(text))) {
    const gap = end < 0 ? null : text.slice(end, m.index), n = koNum(m[1]), digit = /^\d/.test(m[1]);
    const joined = gap !== null && link.test(gap), range = gap !== null && /^\s*부터\s*$/.test(gap) && lastNo > 0;
    if (m[2] === "학년") { g = n; c = 0; lastNo = 0; }
    else if (m[2] === "반") { if (!joined && !digit) continue; c = n; lastNo = 0; if (!g) g = Number(state.filter.grade) || 0; }
    else {
      if (m[1] === "이" && /^\s*(?:주|달|에|학기|시간|일|엔|만)/.test(text.slice(re.lastIndex))) continue;
      if (!(joined || range) || !g || !c) continue; // '이번 주', '청소 2번'을 번호로 오해하지 않게
      for (let k = range && n > lastNo && n - lastNo < 50 ? lastNo + 1 : n; k <= n; k++)
        add(pool.filter((s) => s.grade === g && s.class_no === c && s.student_no === k), `${g}학년 ${c}반 ${k}번`);
      lastNo = n;
    }
    rest += text.slice(from, m.index) + " "; from = end = re.lastIndex;
  }
  rest += text.slice(from);
  if (g && c && !lastNo) out.missing.push(`${g}학년 ${c}반 학생의 번호`);
  // 3) 이름
  for (const name of new Set(pool.map((s) => s.name))) {
    if (name.length < 2 || !rest.includes(name)) continue;
    const same = pool.filter((s) => s.name === name);
    if (!same.some((s) => out.ids.includes(s.id))) add(same, name);
    rest = rest.split(name).join(" ");
  }
  // 4) 상점·벌점과 항목
  rest = rest.replace(/(^|\s)(?:벌쩜|벌전|벌정|별점|발점|볼점|벌 점)(?=\s|$|을|이|줘|주)/g, "$1벌점").replace(/(^|\s)(?:상쩜|상전|상정|쌍점|삼점|상 점)(?=\s|$|을|이|줘|주)/g, "$1상점");
  const pen = /벌\s*점/.test(rest), rew = /상\s*점/.test(rest);
  if (pen !== rew) out.kind = pen ? "penalty" : "reward";
  const clean = (t) => t.replace(/[^0-9A-Za-z가-힣]/g, "");
  const talk = rest.replace(/[상벌]\s*점/g, " ").replace(new RegExp(`(\\d+|[${D}십]+)\\s*점`, "g"), " ")
    .replace(/부터|까지|학생|에게|한테|으로|입력|부여|기록|해\s*주세요|해\s*줘|주세요|줘요?|그리고/g, " ").trim(), said = clean(talk);
  const pairs = (t) => t.length < 2 ? [t] : [...new Set([...t].slice(1).map((x, i) => t[i] + x))];
  if (said) {
    const a = pairs(said);
    const scored = state.rules.filter((r) => r.is_active && (!out.kind || r.kind === out.kind)).map((r) => {
      const name = clean(r.name), b = pairs(name), hit = (x, y) => x.filter((v) => y.includes(v)).length / x.length;
      const p = hit(a, pairs(clean(r.category || "") + name)), q = hit(b, a);
      return { r, s: name === said ? 2 : Math.max(p, q) * 0.7 + Math.min(p, q) * 0.3 };
    }).filter((x) => x.s >= 0.3).sort((x, y) => y.s - x.s);
    if (scored.length && scored[0].s >= 0.5 && (!scored[1] || scored[0].s - scored[1].s >= 0.12)) { out.rule = scored[0].r.id; out.kind = scored[0].r.kind; }
    else {
      // 글자가 맞지 않으면 발음이 비슷한 항목을 찾는다.
      const words = talk.split(/\s+/).map(clean).filter((w) => w.length >= 2), cut = (v) => v >= 0.8 ? v : 0;
      const alike = state.rules.filter((r) => r.is_active && (!out.kind || r.kind === out.kind)).map((r) => {
        const name = clean(r.name), full = clean(r.category || "") + name;
        const q = name.length >= 2 ? soundsLike(name, said) : 0;
        const p = words.length ? words.reduce((n, w) => n + cut(soundsLike(w, full)), 0) / words.length : 0;
        const hi = Math.max(p, cut(q)); return { r, s: hi ? hi * 0.7 + Math.min(p, Math.max(q, 0)) * 0.3 : 0 };
      }).filter((x) => x.s >= 0.4).sort((x, y) => y.s - x.s);
      if (alike.length && alike[0].s >= 0.56 && (!alike[1] || alike[0].s - alike[1].s >= 0.08)) { out.rule = alike[0].r.id; out.kind = alike[0].r.kind; out.heard = talk.replace(/\s+/g, " "); }
      else out.near = [...new Set([...alike, ...scored].map((x) => x.r.id))].slice(0, 5);
    }
  }
  return out;
}
let stopVoice = null;
function voiceModal() {
  const KEY = "school-points:voice-ok"; let known = false; try { known = localStorage.getItem(KEY) === "1"; } catch (_) {}
  const rules = state.rules.filter((r) => r.is_active).sort(ruleSort);
  openModal(`<h3>말로 입력</h3>
    <div class="voice"><button type="button" id="vMic" class="mic" data-autofocus aria-label="말하기 시작"><svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4"/></svg></button>
      <p id="vStatus" role="status"></p><p class="hint">예: 3학년 6반 1번 지각 벌점 / 3601, 3602 봉사 상점</p></div>
    <div class="field"><label for="vText">알아들은 말 (직접 고칠 수 있습니다)</label><input id="vText" type="text" maxlength="200" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="여기를 눌러 키보드로 입력해도 됩니다"></div>
    <div id="vStudents" aria-live="polite"></div>
    <div class="field"><label for="vRule">항목</label><select id="vRule"><option value="">항목을 고르세요</option>${["reward", "penalty"].map((k) =>
      `<optgroup label="${kindLabel(k)}">${rules.filter((r) => r.kind === k).map((r) => optHtml(r.id, "", `${r.name} (${kindLabel(k)} ${r.points}점)`)).join("")}</optgroup>`).join("")}</select><div id="vNear"></div></div>
    <p class="hint">음성은 구글이나 애플 서버에서 글자로 바뀔 수 있습니다. 학생 이름 대신 학반번호로 말하세요.</p>
    <div class="actions v-actions"><button type="button" data-close>닫기</button><button type="button" id="vFill">메모·날짜도 입력</button><button type="button" id="vGrant" class="primary">상벌점 주기</button></div>`);
  let ids = [], choose = [], missing = [], kind = "", near = [], heard = "", guess = "", rec = null;
  const status = (t, bad) => { const e = $("#vStatus"); if (e) { e.textContent = t; e.classList.toggle("p", !!bad); } };
  const draw = () => {
    const chip = (s, attr, tail) => `<button type="button" class="chip" ${attr}="${esc(s.id)}">${s.grade}-${s.class_no}-${s.student_no} ${esc(s.name)}${tail}</button>`;
    $("#vStudents").innerHTML = ($("#vText").value.trim() ? `<strong>학생 ${ids.length}명</strong><div class="chips">${ids.map((i) => chip(studentById(i), "data-v-off", " ×")).join("") || '<span class="muted">학년, 반, 번호를 말해 주세요.</span>'}</div>` : "") +
      choose.map((c) => `<div class="notice demo">'${esc(c.label)}'에 맞는 학생이 여러 명입니다. 고르세요.<div class="chips">${c.ids.map((i) => chip(studentById(i), "data-v-on", state.year ? "" : ` (${studentById(i).school_year})`)).join("")}</div></div>`).join("") +
      (missing.length ? `<div class="notice error">명단에서 찾지 못했습니다: ${esc(missing.join(", "))}</div>` : "");
    $("#vNear").innerHTML = near.length && !$("#vRule").value ? `<p class="hint">혹시 이 항목인가요?</p><div class="chips" style="margin-bottom:0">${near.map((i) => { const r = state.rules.find((x) => x.id === i); return `<button type="button" class="chip" data-v-rule="${esc(i)}">${esc(r.name)} (${kindLabel(r.kind)} ${r.points}점)</button>`; }).join("")}</div>` : heard && guess && $("#vRule").value === guess ? `<p class="guess">'${esc(heard)}'(으)로 들려 발음이 비슷한 항목으로 연결했습니다. 맞는지 확인하세요.</p>` : "";
    const rule = state.rules.find((r) => r.id === $("#vRule").value), b = $("#vGrant");
    b.disabled = !ids.length || !rule || choose.length > 0 || missing.length > 0; $("#vFill").disabled = !ids.length;
    b.className = "primary" + (rule ? " is-" + rule.kind : "");
    b.textContent = rule && ids.length ? `${ids.length}명에게 ${kindLabel(rule.kind)} ${rule.points}점 주기` : "상벌점 주기";
    $$("[data-v-off]").forEach((x) => x.onclick = () => { ids = ids.filter((i) => i !== x.dataset.vOff); draw(); });
    $$("[data-v-on]").forEach((x) => x.onclick = () => { if (!ids.includes(x.dataset.vOn)) ids.push(x.dataset.vOn); choose = choose.filter((c) => !c.ids.includes(x.dataset.vOn)); draw(); });
    $$("[data-v-rule]").forEach((x) => x.onclick = () => { $("#vRule").value = x.dataset.vRule; draw(); });
  };
  const read = () => { const v = parseVoice($("#vText").value); ({ ids, choose, missing, kind, near, heard } = v); guess = v.rule || ""; $("#vRule").value = guess; draw(); return v; };
  const listening = (on) => { const m = $("#vMic"); if (!m) return; m.classList.toggle("on", on); m.setAttribute("aria-label", on ? "듣기 멈추기" : "말하기 시작"); };
  const KEYBOARD = "아래 칸을 누르고 키보드의 마이크로 말해 보세요.";
  const start = () => {
    if (rec) { rec.stop(); return; }
    const r = new SpeechRec(); let heard = false, failed = false;
    r.lang = "ko-KR"; r.interimResults = true; r.continuous = false; r.maxAlternatives = 3;
    r.onstart = () => { if (rec === r) { listening(true); status("듣고 있습니다. 말씀하세요."); } };
    r.onresult = (e) => {
      if (rec !== r || !$("#vText")) return;
      const all = [...e.results], last = all[all.length - 1], head = all.slice(0, -1).map((x) => x[0].transcript).join(" ");
      let best = (head + " " + last[0].transcript).trim(); heard = true;
      if (last.isFinal) { // 후보 가운데 명단·기준표와 가장 잘 맞는 문장을 고른다.
        try { localStorage.setItem(KEY, "1"); } catch (_) {}
        const score = (t) => { const v = parseVoice(t); return (v.ids.length ? 2 : 0) + (v.rule ? (v.heard ? 1.5 : 2) : v.near.length ? 1 : 0) - v.missing.length * 2 - v.choose.length * 0.5; };
        let top = score(best);
        for (const alt of [...last].slice(1)) { const t = (head + " " + alt.transcript).trim(), s = score(t); if (s > top) { top = s; best = t; } }
      }
      $("#vText").value = best; if (last.isFinal) read();
    };
    r.onerror = (e) => { if (rec !== r || e.error === "aborted") return; failed = true;
      status({ "not-allowed": "마이크가 차단돼 있습니다. 브라우저 설정에서 이 사이트의 마이크를 허용하세요.", "service-not-allowed": "이 기기에서는 음성인식을 쓸 수 없습니다. " + KEYBOARD,
        "no-speech": "소리가 들리지 않았습니다. 마이크를 눌러 다시 말씀하세요.", "audio-capture": "마이크를 찾지 못했습니다.", network: "음성인식 서버에 연결하지 못했습니다. " + KEYBOARD }[e.error] || "음성을 알아듣지 못했습니다. " + KEYBOARD, true); };
    r.onend = () => { if (rec !== r) return; rec = null; listening(false); if (!$("#vText")) return;
      if (heard) { read(); if (!failed) status("내용을 확인하세요. 다시 말하려면 마이크를 누르세요."); } else if (!failed) status("마이크를 누르고 말씀하세요."); };
    rec = r; status("마이크를 켜는 중입니다.");
    try { r.start(); } catch (e) { console.error(e); rec = null; listening(false); status("음성인식을 시작하지 못했습니다. " + KEYBOARD, true); }
  };
  stopVoice = () => { const r = rec; rec = null; stopVoice = null; if (r) try { r.abort(); } catch (_) {} };
  let timer = null;
  $("#vText").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { if ($("#vText")) read(); }, 250); });
  $("#vRule").addEventListener("change", draw);
  $("#vFill").addEventListener("click", () => {
    const rule = state.rules.find((r) => r.id === $("#vRule").value), k = rule ? rule.kind : kind;
    ids.forEach((i) => state.selected.add(i)); if (k) state.grantKind = k; if (rule) state.draft[k] = rule.id;
    closeModal(); renderGrant(); $("#grantPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  $("#vGrant").addEventListener("click", async (e) => {
    if (stopVoice) { const keep = stopVoice; if (rec) keep(); }
    const rule = state.rules.find((r) => r.id === $("#vRule").value), list = ids.slice();
    if (!rule || !list.length) return;
    if (await grantTo(list, rule, state.draft.date || todayStr(), "", e.target)) { list.forEach((i) => state.selected.delete(i)); closeModal(); renderAll(); }
  });
  draw();
  if (!SpeechRec) { $("#vMic").disabled = true; status("이 브라우저는 마이크 버튼을 지원하지 않습니다. " + KEYBOARD); }
  else { $("#vMic").addEventListener("click", start); if (known) start(); else status("마이크를 누르고 말씀하세요. 처음에는 마이크 사용을 허용해 주세요."); }
}
document.addEventListener("visibilitychange", () => { if (document.hidden && stopVoice) { const open = !!$("#vText"); stopVoice(); if (open) closeModal(); } });

/* ================= 내역 ================= */
function filteredRecords() {
  const f = state.recFilter;
  const list = state.records.filter((r) => { const s = studentById(r.student_id);
    return (!state.year || (s && inYear(s))) && (!f.kind || r.kind === f.kind) && (!f.from || r.record_date >= f.from) && (!f.to || r.record_date <= f.to) &&
      (!f.q || (s && (s.name.includes(f.q) || studentCodeMatch(s, f.q))) || r.rule_name_snapshot.includes(f.q)); });
  if (!f.sort) return list;
  // 현재 누계가 많은 학생부터, 같은 학생의 기록끼리 모아 최근 순으로 보여 준다.
  const totals = totalsMap(), val = (s) => { const t = s && totals.get(s.id); return t ? (f.sort === "net" ? t.reward - t.penalty : t[f.sort]) : -Infinity; };
  const order = new Map([...new Set(list.map((r) => r.student_id))].map((id) => [id, studentById(id)])
    .sort(([, a], [, b]) => a && b ? val(b) - val(a) || bySeat(a, b) : a ? -1 : b ? 1 : 0).map(([id], i) => [id, i]));
  return list.map((r, i) => [r, i]).sort(([a, i], [b, j]) => order.get(a.student_id) - order.get(b.student_id) || i - j).map(([r]) => r);
}
function renderRecords() {
  const f = state.recFilter;
  $("#tab-records").innerHTML = `<div class="card"><div class="card-head"><h2>부여 내역 <span class="muted num" id="recCount"></span></h2>
      ${isAdmin() ? '<button type="button" id="btnExportRecords" class="small soft">CSV 내려받기</button>' : ""}</div>
    <div class="filters">
      <div><label for="rKind">구분</label><select id="rKind">${optHtml("", f.kind, "전체")}${optHtml("reward", f.kind, "상점")}${optHtml("penalty", f.kind, "벌점")}</select></div>
      <div><label for="rFrom">시작일</label><input id="rFrom" type="date" value="${esc(f.from)}"></div>
      <div><label for="rTo">종료일</label><input id="rTo" type="date" value="${esc(f.to)}"></div>
      <div><label for="rSort">정렬</label><select id="rSort">${optHtml("", f.sort, "최근 날짜순")}${Object.entries(SORTS).map(([v, l]) => optHtml(v, f.sort, `학생 ${l}순`)).join("")}</select></div>
      <div class="grow"><label for="rQ">학생·항목 검색</label><input id="rQ" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="${esc(f.q)}"></div></div>
    <p class="hint" style="margin-bottom:10px">취소한 기록도 삭제되지 않고 사유와 함께 남습니다.</p>
    <div id="recList"></div></div>`;
  const bind = (id, key) => $(id).addEventListener("change", (e) => { f[key] = e.target.value; state.recLimit = 100; renderRecords(); });
  bind("#rKind", "kind"); bind("#rFrom", "from"); bind("#rTo", "to"); bind("#rSort", "sort");
  bindSearchInput("#rQ", (v) => { f.q = v; state.recLimit = 100; }, drawRecords);
  if ($("#btnExportRecords")) $("#btnExportRecords").addEventListener("click", exportRecordsCsv);
  drawRecords();
}
function drawRecords() {
  const list = filteredRecords(), shown = list.slice(0, state.recLimit), totals = state.recFilter.sort ? totalsMap() : null;
  $("#recCount").textContent = `${list.length}건`;
  $("#recList").innerHTML = `${shown.length ? `<ul class="log">${shown.map((r) => recordLi(r, true, false, totals)).join("")}</ul>` : '<p class="empty">조건에 맞는 내역이 없습니다.</p>'}
    ${list.length > shown.length ? `<button type="button" class="more" id="moreRec">100건 더 보기 (${shown.length}/${list.length})</button>` : ""}`;
  if ($("#moreRec")) $("#moreRec").onclick = () => { const y = scrollY; state.recLimit += 100; drawRecords(); scrollTo(0, y); };
  $$("[data-cancel]").forEach((b) => b.addEventListener("click", () => cancelModal(b.dataset.cancel)));
  $$("[data-edit-record]").forEach((b) => b.addEventListener("click", () => editRecordModal(b.dataset.editRecord)));
}
function editRecordModal(id) {
  const r = state.records.find((x) => x.id === id); if (!r) return;
  const s = studentById(r.student_id), rules = state.rules.filter((x) => x.is_active).sort(ruleSort);
  const has = rules.some((x) => x.id === r.rule_id);
  openModal(`<h3>부여 내역 수정</h3><p class="muted">${s ? esc(studentLabel(s)) : ""}</p>
    <div class="field" style="margin-top:14px"><label for="eRule">항목</label><select id="eRule">
      ${has ? "" : `<option value="" selected>${esc(r.rule_name_snapshot)} (${r.points_snapshot}점), 현재 항목 유지</option>`}
      ${["reward", "penalty"].map((k) => `<optgroup label="${kindLabel(k)}">${rules.filter((x) => x.kind === k).map((x) => optHtml(x.id, r.rule_id, `${x.category ? x.category + " · " : ""}${x.name} (${x.points}점)`)).join("")}</optgroup>`).join("")}</select></div>
    <div class="field"><label for="eDate">날짜</label><input id="eDate" type="date" max="${todayStr()}" value="${esc(r.record_date)}"></div>
    <div class="field"><label for="eMemo">메모 (선택)</label><input id="eMemo" type="text" maxlength="200" value="${esc(r.memo || "")}"><p class="hint">민감한 상담 내용은 적지 마세요.</p></div>
    <div class="actions"><button type="button" data-close>닫기</button><button type="button" class="primary" id="btnDoEdit">수정 저장</button></div>`);
  $("#btnDoEdit").addEventListener("click", async (e) => {
    const ruleId = $("#eRule").value || null, date = $("#eDate").value || r.record_date, memo = $("#eMemo").value.trim();
    if (date > todayStr() && date !== r.record_date) return toast("오늘 이후 날짜로는 기록할 수 없습니다.");
    const res = await act("내역 수정", e.target, async () => {
      if (!DEMO) return rpc("update_record", { p_record_id: id, p_rule_id: ruleId, p_record_date: date, p_memo: memo });
      const x = state.rules.find((y) => y.id === ruleId);
      if (x) Object.assign(r, { rule_id: x.id, kind: x.kind, category_snapshot: x.category, rule_name_snapshot: x.name, points_snapshot: x.points });
      Object.assign(r, { record_date: date, memo, edited_at: new Date().toISOString() });
    });
    if (res.ok) { closeModal(); renderAll(); toast("내역을 수정했습니다."); }
  });
}
function cancelModal(id) {
  const r = state.records.find((x) => x.id === id); if (!r) return;
  const s = studentById(r.student_id);
  openModal(`<h3>이 기록을 취소할까요?</h3><p>${s ? esc(s.name) : ""}, ${esc(r.rule_name_snapshot)} ${signed(r.kind, r.points_snapshot)}점</p>
    <p class="hint" style="margin-bottom:14px">누계에서 빠지고, 취소한 사람과 사유는 기록으로 남습니다.</p>
    <div class="field"><label for="cancelReason">취소 사유 (필수)</label><textarea id="cancelReason" rows="3" maxlength="200" placeholder="예: 다른 학생에게 잘못 부여"></textarea></div>
    <div class="actions"><button type="button" data-close>닫기</button><button type="button" class="danger" id="btnDoCancel">기록 취소</button></div>`);
  $("#btnDoCancel").addEventListener("click", async (e) => {
    const reason = $("#cancelReason").value.trim();
    if (!reason) { toast("취소 사유를 입력하세요."); return $("#cancelReason").focus(); }
    const res = await act("기록 취소", e.target, async () => {
      if (!DEMO) return rpc("cancel_record", { p_record_id: id, p_reason: reason });
      Object.assign(r, { cancelled_at: new Date().toISOString(), cancelled_by: state.profile.id, cancel_reason: reason });
    });
    if (res.ok) { closeModal(); renderAll(); toast("기록을 취소했습니다."); }
  });
}

/* ================= 기준표 ================= */
function renderRules() {
  const block = (k) => { const arr = state.rules.filter((r) => r.kind === k).sort((a, b) => b.is_active - a.is_active || ruleSort(a, b));
    return `<div class="card"><div class="card-head"><h2>${kindLabel(k)} 항목 <span class="muted">${arr.filter((r) => r.is_active).length}개 사용 중</span></h2></div>
      ${arr.length ? `<ul class="log lite">${arr.map((r) => `<li>${stamp(k, r.points, !r.is_active)}<div><strong class="${r.is_active ? "" : "muted"}">${esc(r.name)}</strong><small>${esc(r.category || "기타")}${r.is_active ? "" : ", 사용 안 함"}</small></div>
        <div class="btns">${isAdmin() ? `<button type="button" class="small" data-edit-rule="${esc(r.id)}">수정</button>${r.is_active ? "" : `<button type="button" class="small warn" data-delete-rule="${esc(r.id)}">삭제</button>`}` : ""}</div></li>`).join("")}</ul>` : '<p class="empty">등록된 항목이 없습니다.</p>'}</div>`; };
  $("#tab-rules").innerHTML = `<div class="card-head"><p class="muted">학교 규정 제115조 상·벌점 기준표입니다. ${isAdmin() ? "항목을 지우려면 먼저 사용 안 함으로 바꾸세요." : "수정은 관리자만 할 수 있습니다."}</p>
    ${isAdmin() ? '<button type="button" id="btnAddRule" class="primary">항목 추가</button>' : ""}</div><div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">${block("reward")}${block("penalty")}</div>`;
  if ($("#btnAddRule")) $("#btnAddRule").addEventListener("click", () => ruleModal(null));
  $$("[data-edit-rule]").forEach((b) => b.addEventListener("click", () => ruleModal(state.rules.find((r) => r.id === b.dataset.editRule))));
  $$("[data-delete-rule]").forEach((b) => b.addEventListener("click", () => deleteRule(b.dataset.deleteRule, b)));
}
async function deleteRule(id, btn) {
  const r = state.rules.find((x) => x.id === id); if (!r || r.is_active) return;
  if (!await ask({ title: "항목을 삭제할까요?", text: `${r.name}\n이미 부여한 기록은 그대로 남습니다.`, ok: "삭제", danger: true })) return;
  const res = await act("항목 삭제", btn, async () => { if (!DEMO) return rpc("admin_delete_rule", { p_id: id }); state.rules = state.rules.filter((x) => x.id !== id); });
  if (res.ok) { renderAll(); toast("항목을 삭제했습니다."); }
}
function ruleModal(r) {
  openModal(`<h3>${r ? "항목 수정" : "항목 추가"}</h3>
    <div class="cols c2"><div class="field"><label for="mKind">구분</label><select id="mKind">${optHtml("reward", r && r.kind, "상점")}${optHtml("penalty", r && r.kind, "벌점")}</select></div>
      <div class="field"><label for="mCategory">분류</label><input id="mCategory" type="text" maxlength="30" value="${esc(r ? r.category : "")}" placeholder="예: 선행, 출결"></div></div>
    <div class="field"><label for="mRuleName">항목명</label><input id="mRuleName" type="text" maxlength="100" value="${esc(r ? r.name : "")}"></div>
    <div class="cols c2"><div class="field"><label for="mPoints">점수 (1~100)</label><input id="mPoints" type="number" min="1" max="100" step="1" value="${r ? r.points : 1}"></div>
      <div class="field"><label for="mSort">표시 순서</label><input id="mSort" type="number" value="${r ? r.sort_order : 0}"></div></div>
    <label class="check"><input type="checkbox" id="mRuleActive" ${!r || r.is_active ? "checked" : ""}> 사용</label>
    <div class="actions"><button type="button" data-close>닫기</button><button type="button" class="primary" id="mRuleSave">저장</button></div>`);
  $("#mRuleSave").addEventListener("click", async (e) => {
    const p = { kind: $("#mKind").value, category: $("#mCategory").value.trim(), name: $("#mRuleName").value.trim(),
      points: Number($("#mPoints").value), is_active: $("#mRuleActive").checked, sort_order: Math.trunc(Number($("#mSort").value)) || 0 };
    if (!p.name || !intIn(p.points, 1, 100)) return toast("항목명을 입력하고, 점수는 1~100 사이 정수로 정하세요.");
    const res = await act("항목 저장", e.target, async () => {
      if (!DEMO) return rpc("admin_upsert_rule", { p_id: r ? r.id : null, p_kind: p.kind, p_category: p.category, p_name: p.name, p_points: p.points, p_is_active: p.is_active, p_sort_order: p.sort_order });
      if (r) Object.assign(r, p); else state.rules.push({ ...p, id: "demo-r" + Date.now() });
    });
    if (res.ok) { closeModal(); renderAll(); toast("항목을 저장했습니다."); }
  });
}

/* ================= CSV ================= */
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}
// 엑셀이 셀을 수식으로 실행하지 않도록 = + - @ 로 시작하는 글자 앞에 작은따옴표를 붙인다.
function csvEscape(v) {
  let s = String(v ?? "");
  if (typeof v !== "number" && /^[\s]*[=+\-@]|^[\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function downloadCsv(filename, rows) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const yearTag = () => state.year ? state.year + "학년도" : "전체";
function exportTotalsCsv() {
  const totals = totalsMap();
  downloadCsv(`학생_상벌점_누계_${yearTag()}.csv`, [["학년도","학년","반","번호","이름","재학여부","상점누계","벌점누계","합계","단계"],
    ...state.students.filter(inYear).sort(bySeat).map((s) => { const t = totals.get(s.id);
      return [s.school_year, s.grade, s.class_no, s.student_no, s.name, s.is_active ? "Y" : "N", t.reward, t.penalty, t.reward - t.penalty, stageOf(t).label]; })]);
}
function exportRecordsCsv() {
  if (!isAdmin()) return;
  downloadCsv(`상벌점_내역_${yearTag()}.csv`, [["날짜","학년도","학년","반","번호","이름","구분","분류","항목","점수","사유메모","부여교사","취소여부","취소사유"],
    ...filteredRecords().map((r) => { const s = studentById(r.student_id) || {};
      return [r.record_date, s.school_year, s.grade, s.class_no, s.student_no, s.name, kindLabel(r.kind), r.category_snapshot, r.rule_name_snapshot,
        r.points_snapshot, r.memo, r.teacher_name_snapshot || r.teacher_email_snapshot, r.cancelled_at ? "취소" : "", r.cancel_reason]; })]);
}

/* ================= 관리 (관리자 전용) ================= */
function renderAdmin() {
  if (!isAdmin()) return;
  const st = state.settings, rowsIn = state.importRows, codes = state.issuedCodes;
  const order = { pending: 0, approved: 1, rejected: 2 };
  const teachers = [...state.teachers].sort((a, b) => order[a.status] - order[b.status]).map((t) => {
    const me = t.id === state.profile.id, btn = (a, l, c) => `<button type="button" class="small ${c || ""}" data-t="${esc(t.id)}" data-act="${a}">${l}</button>`;
    const b = me ? "" : t.role === "admin" ? btn("teacher", "관리자 해제") :
      t.status === "approved" ? btn("admin", "관리자 지정") + btn("rejected", "이용 중지", "warn") :
      btn("approved", "승인", "soft") + (t.status === "pending" ? btn("rejected", "반려", "warn") : "");
    const p = t.status === "approved" ? (t.role === "admin" ? '<span class="pill blue">관리자</span>' : '<span class="pill reward">승인됨</span>')
      : t.status === "pending" ? '<span class="pill warn">승인 대기</span>' : '<span class="pill penalty">이용 불가</span>';
    return `<tr><td><strong>${esc(t.display_name || "이름 없음")}</strong>${me ? " (나)" : ""}<div class="muted">${esc(t.email)}</div></td><td>${p}</td><td><div class="log" style="text-align:right"><span class="btns">${b}</span></div></td></tr>`; }).join("");
  const lockedNow = (s) => s.locked_until && new Date(s.locked_until) > new Date();
  const locked = state.students.filter((s) => inYear(s) && (lockedNow(s) || s.failed_attempts > 0)).sort(bySeat);

  const cur = schoolYear(), cnt = (y) => state.students.filter((s) => s.is_active && s.school_year === y).length, act = activeYear();
  const yearCard = `<div class="card"><h2>학년도</h2><p style="margin-top:6px">${act === null ? `<span class="pill warn">중지됨</span> ${cur}학년도 명단이 없습니다. 아래에서 명단을 등록하면 바로 다시 열립니다.`
      : act === cur ? `<span class="pill reward">운영 중</span> ${cur}학년도, 재학생 ${cnt(cur)}명`
      : `<span class="pill penalty">확인 필요</span> 지금은 ${cur}학년도인데 학생 명단이 ${act}학년도로 등록돼 있습니다. 이대로 두면 ${act}년 3월 1일에 멈추지 않고 점수도 이어집니다.`}</p>
    <p class="hint">${act === cur ? (cnt(cur + 1) ? `${cur + 1}학년도 명단 ${cnt(cur + 1)}명이 미리 등록돼 있어 ${cur + 1}년 3월 1일에 자동으로 바뀝니다.` : `${cur + 1}년 3월 1일에 자동으로 멈추고, ${cur + 1}학년도 명단을 등록하면 0점부터 다시 시작합니다. 명단은 미리 넣어 둘 수 있습니다.`) : "새 학년도에는 조회 코드도 새로 발급해야 합니다."}</p></div>`;
  $("#tab-admin").innerHTML = yearCard + `<div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))"><div>
    <div class="card"><h2>교사 승인</h2><p class="hint">학교 교직원의 이메일이 맞는지 확인하고 승인하세요. 이름은 가입자가 직접 적은 값입니다.</p>
      <div class="table-wrap"><table><tbody>${teachers || '<tr><td class="empty">가입한 교사가 없습니다.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h2>단계 기준</h2><div class="cols c3" style="margin-top:12px">
        <div class="field"><label for="setCaution">주의 (벌점)</label><input id="setCaution" type="number" min="1" value="${st.caution_penalty}"></div>
        <div class="field"><label for="setCounsel">상담 (벌점)</label><input id="setCounsel" type="number" min="1" value="${st.counsel_penalty}"></div>
        <div class="field"><label for="setExemplary">모범 (합계)</label><input id="setExemplary" type="number" min="1" value="${st.exemplary_total}"></div></div>
      <button type="button" id="btnSaveSettings" class="primary">기준 저장</button></div></div><div>
    <div class="card"><h2>학생·학부모 조회 코드</h2>
      <p class="hint" style="margin-bottom:14px">코드는 발급 직후 한 번만 볼 수 있습니다. 다시 발급하면 기존 코드는 바로 쓸 수 없게 됩니다. 나눠 준 뒤에는 CSV 파일을 지우세요.</p>
      <div class="filters"><button type="button" id="btnIssueSelected" ${state.selected.size ? "" : "disabled"}>선택한 ${state.selected.size}명 발급</button><button type="button" id="btnIssueAll" ${state.year < cur ? "disabled" : ""}>${esc(yearTag())} 재학생 전체 발급</button></div>
      ${codes.length ? `<div class="notice demo" style="margin:14px 0 0">아직 내려받지 않은 코드 ${codes.length}개가 있습니다. 화면을 닫으면 다시 볼 수 없습니다.</div><div class="actions" style="justify-content:flex-start;margin-top:10px"><button type="button" id="btnShowCodes">코드 보기</button><button type="button" id="btnDownloadCodes" class="primary">CSV 내려받기</button></div>` : ""}
      <h3 style="margin:22px 0 4px">조회 실패·잠금</h3>
      ${locked.length ? `<ul class="watch">${locked.map((s) => `<li><div>${esc(studentLabel(s))}<small>${Number(s.failed_attempts)}번 실패${lockedNow(s) ? ", 지금 잠겨 있음" : ""}</small></div><button type="button" class="small" data-unlock="${esc(s.id)}">초기화</button></li>`).join("")}</ul>` : '<p class="muted">실패 기록이 있는 학생이 없습니다. 10번 틀리면 10분 동안 잠깁니다.</p>'}</div>
    <div class="card" id="rosterCard"><h2>학생 명단 가져오기</h2><p class="hint" style="margin-bottom:12px">열 순서: 학년도, 학년, 반, 번호, 이름, 재학여부(Y/N). 같은 자리의 학생이 있으면 이름과 재학여부를 바꿉니다. 주민등록번호와 전화번호는 넣지 마세요.</p>
      <div class="field"><label for="csvFile">CSV 파일</label><input type="file" id="csvFile" accept=".csv,text/csv"></div>
      ${rowsIn.length ? `<div class="table-wrap"><table><thead><tr><th>학년도</th><th>학년-반-번호</th><th>이름</th><th>재학</th></tr></thead><tbody>${rowsIn.slice(0, 10).map((r) => `<tr><td>${r.school_year}</td><td>${r.grade}-${r.class_no}-${r.student_no}</td><td>${esc(r.name)}</td><td>${r.is_active ? "Y" : "N"}</td></tr>`).join("")}</tbody></table></div><p class="hint">${rowsIn.length}명 중 앞 ${Math.min(10, rowsIn.length)}명입니다.</p>` : ""}
      <div class="filters" style="margin-top:12px">${rowsIn.length ? `<button type="button" id="btnImport" class="primary">${rowsIn.length}명 등록</button>` : ""}<button type="button" id="btnSample">양식 내려받기</button><button type="button" id="btnExportTotals">학생 누계 내려받기</button></div></div>
    </div></div>`;
  $$("[data-act]").forEach((b) => b.addEventListener("click", () => teacherAction(b.dataset.t, b.dataset.act, b)));
  $$("[data-unlock]").forEach((b) => b.addEventListener("click", async () => {
    const r = await act("초기화", b, async () => { if (!DEMO) return rpc("admin_unlock_student_view", { p_student_id: b.dataset.unlock }); Object.assign(studentById(b.dataset.unlock), { failed_attempts: 0, locked_until: null }); });
    if (r.ok) { renderAll(); toast("실패 기록을 초기화했습니다."); } }));
  $("#csvFile").addEventListener("change", onCsvFile);
  if ($("#btnImport")) $("#btnImport").addEventListener("click", doImport);
  $("#btnSample").addEventListener("click", () => downloadCsv("학생명단_양식.csv", [["학년도","학년","반","번호","이름","재학여부"], [paused() || kst().getUTCMonth() !== 1 ? schoolYear() : schoolYear() + 1, 1, 1, 1, "홍길동", "Y"]]));
  $("#btnExportTotals").addEventListener("click", exportTotalsCsv);
  $("#btnIssueSelected").addEventListener("click", issueSelected);
  $("#btnIssueAll").addEventListener("click", () => confirmIssue(state.students.filter((s) => s.is_active && inYear(s)).map((s) => s.id), `${yearTag()} 재학생 전체`));
  if (codes.length) { $("#btnDownloadCodes").addEventListener("click", downloadIssuedCodes); $("#btnShowCodes").addEventListener("click", issuedCodesModal); }
  $("#btnSaveSettings").addEventListener("click", saveSettings);
}
async function teacherAction(id, action, btn) {
  const t = state.teachers.find((x) => x.id === id); if (!t) return;
  const who = `${t.display_name || "이름 없음"} (${t.email})`;
  const M = { approved: ["승인할까요?", "모든 학생의 이름과 상벌점 기록을 볼 수 있게 됩니다.", "승인", "승인했습니다."],
    rejected: [t.status === "approved" ? "이용을 중지할까요?" : "가입을 반려할까요?", "학생과 기록을 볼 수 없게 됩니다.", t.status === "approved" ? "이용 중지" : "반려", "처리했습니다."],
    admin: ["관리자로 지정할까요?", "교사 승인, 명단과 기준표 관리, 조회 코드 발급까지 모두 할 수 있게 됩니다.", "관리자 지정", "관리자로 지정했습니다."],
    teacher: ["관리자 권한을 해제할까요?", "일반 교사 권한으로 돌아갑니다.", "관리자 해제", "관리자 권한을 해제했습니다."] }[action];
  if (!await ask({ title: M[0], text: who + "\n" + M[1], ok: M[2], danger: action === "rejected" || action === "teacher" })) return;
  const role = action === "admin" || action === "teacher";
  const r = await act(M[2], btn, async () => {
    if (DEMO) { if (role) t.role = action; else t.status = action; return; }
    return role ? rpc("admin_set_teacher_role", { p_teacher_id: id, p_role: action }) : rpc("admin_set_teacher_status", { p_teacher_id: id, p_status: action });
  });
  if (r.ok) { renderAll(); toast(M[3]); }
}
async function saveSettings(e) {
  const c = Number($("#setCaution").value), s = Number($("#setCounsel").value), x = Number($("#setExemplary").value);
  if (![c, s, x].every((n) => intIn(n, 1, 9999)) || s < c) return toast("기준은 1 이상 정수로, 상담 기준은 주의 기준 이상으로 정하세요.");
  const r = await act("기준 저장", e.target, async () => {
    if (!DEMO) return rpc("admin_update_settings", { p_caution: c, p_counsel: s, p_exemplary: x });
    state.settings = { caution_penalty: c, counsel_penalty: s, exemplary_total: x }; });
  if (r.ok) { renderAll(); toast("단계 기준을 저장했습니다."); }
}
const issueSelected = () => confirmIssue([...state.selected], "선택한 학생");
async function confirmIssue(ids, who) {
  if (!ids.length) return toast("발급할 학생이 없습니다.");
  const again = ids.filter((id) => (studentById(id) || {}).view_code_issued_at).length;
  if (!await ask({ title: `${ids.length}명의 조회 코드를 발급할까요?`, text: `대상: ${who}`,
    warn: [again ? `이미 코드가 있는 학생 ${again}명은 기존 코드를 쓸 수 없게 됩니다.` : "", state.issuedCodes.length ? `아직 내려받지 않은 코드 ${state.issuedCodes.length}개는 화면에서 사라집니다.` : ""].filter(Boolean).join(" "), ok: "코드 발급" })) return;
  const got = []; let fail = null;
  const r = await act("코드 발급", null, async () => {
    if (DEMO) { const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      for (const id of ids) { const s = studentById(id), buf = crypto.getRandomValues(new Uint8Array(10)); s.view_code_issued_at = new Date().toISOString();
        got.push({ ...s, view_code: [...buf].map((b) => abc[b % abc.length]).join("") }); } return; }
    // 서버 응답 행 수 제한과 시간 초과로 코드가 유실되지 않게 100명씩 나눠 받는다.
    for (let i = 0; i < ids.length; i += 100) {
      try { got.push(...(await rpc("admin_issue_view_codes", { p_student_ids: ids.slice(i, i + 100) }) || [])); }
      catch (e) { if (!got.length) throw e; fail = e; break; }
    }
  });
  if (!r.ok) return;
  state.issuedCodes = got; renderAll(); issuedCodesModal();
  if (fail) toast(`${got.length}명까지만 발급됐습니다. 이 코드를 먼저 내려받고 나머지를 다시 발급하세요. ${errKo(fail)}`, "error");
}
function downloadIssuedCodes() {
  if (!state.issuedCodes.length) return;
  downloadCsv("조회코드_발급.csv", [["학년도","학년","반","번호","이름","조회코드"], ...state.issuedCodes.map((c) => [c.school_year, c.grade, c.class_no, c.student_no, c.name, c.view_code])]);
  state.issuedCodes = []; closeModal(); renderAll(); toast("CSV로 내려받고 화면에서 코드를 지웠습니다.");
}
function issuedCodesModal() {
  openModal(`<h3>조회 코드 ${state.issuedCodes.length}명 발급 완료</h3><p class="muted">학생마다 따로 전달하세요. 반 전체 코드가 보이는 명단으로 나누지 마세요.</p>
    <div class="scroll"><table><thead><tr><th>학년-반-번호</th><th>이름</th><th>조회 코드</th></tr></thead><tbody>${state.issuedCodes.map((c) => `<tr><td>${Number(c.grade)}-${Number(c.class_no)}-${Number(c.student_no)}</td><td>${esc(c.name)}</td><td><strong>${esc(c.view_code)}</strong></td></tr>`).join("")}</tbody></table></div>
    <div class="actions"><button type="button" data-close>닫기</button><button type="button" class="primary" id="btnDownloadCodesModal">CSV 내려받기</button></div>`);
  $("#btnDownloadCodesModal").addEventListener("click", downloadIssuedCodes);
}
window.addEventListener("beforeunload", (e) => { if (state.issuedCodes.length) { e.preventDefault(); e.returnValue = ""; } });
async function onCsvFile(e) {
  const file = e.target.files[0]; if (!file) return;
  const bad = (m) => { state.importRows = []; renderAdmin(); toast(m, "error"); };
  try {
    const buf = await file.arrayBuffer(); let text;
    // 한글 엑셀의 'CSV(쉼표로 분리)'는 EUC-KR로 저장된다.
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (_) { text = new TextDecoder("euc-kr").decode(buf); }
    const rows = parseCsv(text);
    if (rows.length < 2) return bad("CSV에 학생 행이 없습니다.");
    const head = rows[0].map((h) => h.trim()), idx = (...n) => head.findIndex((h) => n.includes(h));
    const ci = { y: idx("학년도", "school_year"), g: idx("학년", "grade"), c: idx("반", "class_no"), n: idx("번호", "student_no"), name: idx("이름", "name"), a: idx("재학여부", "is_active") };
    if ([ci.y, ci.g, ci.c, ci.n, ci.name].some((i) => i < 0)) return bad("첫 줄 제목이 학년도, 학년, 반, 번호, 이름인지 확인하세요.");
    const parsed = [], errors = [], seen = new Set();
    rows.slice(1).forEach((r, i) => {
      const num = (k) => Number(String(r[ci[k]] ?? "").trim() || NaN);
      const rec = { school_year: num("y"), grade: num("g"), class_no: num("c"), student_no: num("n"), name: String(r[ci.name] || "").trim(),
        is_active: ci.a < 0 ? true : !["N", "0", "FALSE", "비재학", "아니오", "전출", "졸업"].includes(String(r[ci.a] || "").trim().toUpperCase()) };
      const key = [rec.school_year, rec.grade, rec.class_no, rec.student_no].join("-");
      if (!validSeat(rec) || rec.name.length > 30 || seen.has(key)) errors.push(i + 2); else { seen.add(key); parsed.push(rec); }
    });
    const old = parsed.filter((x) => x.school_year < schoolYear()).length, far = parsed.filter((x) => x.school_year > schoolYear() + 1).length;
    if (old || far) return bad(`지금은 ${schoolYear()}학년도입니다. CSV의 학년도 칸을 ${schoolYear()} 또는 ${schoolYear() + 1}(으)로 고쳐 주세요. (맞지 않는 학생 ${old + far}명)`);
    state.importRows = parsed; renderAdmin();
    toast(errors.length ? `${parsed.length}명을 읽었습니다. 값이 잘못됐거나 중복된 ${errors.length}행은 뺐습니다: ${errors.slice(0, 10).join(", ")}행${errors.length > 10 ? " 등" : ""}` : `${parsed.length}명을 읽었습니다. 확인 후 등록하세요.`, errors.length ? "error" : "");
  } catch (err) { console.error(err); bad("파일을 읽지 못했습니다. CSV 파일인지 확인하세요."); }
}
async function doImport(e) {
  const rows = state.importRows; if (!rows.length) return;
  const changed = rows.filter((r) => state.students.some((s) => s.school_year === r.school_year && s.grade === r.grade && s.class_no === r.class_no && s.student_no === r.student_no && s.name !== r.name));
  const btn = e.target;
  if (changed.length && !await ask({ title: "기존 학생의 이름이 바뀝니다", text: `${changed.length}명의 자리에 다른 이름이 들어옵니다.\n예: ${changed.slice(0, 5).map((r) => `${r.grade}-${r.class_no}-${r.student_no} ${r.name}`).join(", ")}`,
    warn: "그 자리 학생의 상벌점 기록은 그대로 새 이름에 붙습니다. 오타 수정이 아니라면 학년도를 확인하세요.", ok: "그대로 등록", danger: true })) return;
  const r = await act("명단 등록", btn, async () => {
    if (!DEMO) return rpc("admin_import_students", { p_rows: rows });
    for (const x of rows) { const s = state.students.find((y) => y.school_year === x.school_year && y.grade === x.grade && y.class_no === x.class_no && y.student_no === x.student_no);
      if (s) Object.assign(s, x); else state.students.push({ ...x, id: "demo-s" + Date.now() + Math.random(), view_code_issued_at: null, failed_attempts: 0, locked_until: null }); }
    return rows.length; });
  if (r.ok) { state.importRows = []; renderAll(); toast(`${r.value}명을 등록했습니다.`); }
}

/* ================= 학생·학부모 조회 ================= */
const goLookup = () => { history.replaceState(null, "", "#lookup"); showView("lookupView"); $("#lkGrade").focus(); };
$("#btnGoLookup").addEventListener("click", goLookup);
$("#btnGateLookup").addEventListener("click", goLookup);
$("#btnGoTeacher").addEventListener("click", async () => {
  history.replaceState(null, "", location.pathname);
  if (state.profile && state.profile.status === "approved") { showView("appView"); renderAll(); }
  else if (state.profile) showView("pendingView");
  else await resumeSession();
});
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; $("#btnInstall").classList.remove("hidden"); });
$("#btnInstall").addEventListener("click", async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $("#btnInstall").classList.add("hidden"); });
window.addEventListener("appinstalled", () => $("#btnInstall").classList.add("hidden"));

// 조회는 지금 운영 중인 학년도만 된다. 학년도는 서버에 물어보고, 서버 설정 전이면 날짜로 정한다.
async function refreshLookupYear() {
  let y = schoolYear();
  if (DEMO) y = activeYear();
  else if (sb) { const { data, error } = await sb.rpc("active_school_year"); if (!error) y = data; }
  $("#lkYear").value = y || "";
  $("#lkYearHint").textContent = y && kst().getUTCMonth() < 2 && y === schoolYear() ? `2월까지는 ${y}학년도입니다.` : "";
  $("#lookupForm").classList.toggle("hidden", !y); $("#lkPause").classList.toggle("hidden", !!y);
  if (!y) { clearLookup(); $("#lkPause").innerHTML = `<h2>${schoolYear()}학년도를 준비하고 있습니다</h2><p class="muted" style="margin-top:8px">새 학생 명단이 등록되면 다시 조회할 수 있습니다. 새 조회 코드는 학교에서 안내합니다.</p>`; }
}
$("#btnShowCode").addEventListener("click", (e) => { const i = $("#lkCode"), on = i.type === "password"; i.type = on ? "text" : "password"; e.target.textContent = on ? "숨기기" : "보기"; e.target.setAttribute("aria-pressed", on); });
function clearLookup() {
  $("#lookupResult").innerHTML = ""; $("#lkCode").value = ""; for (const i of ["#lkGrade", "#lkClass", "#lkNo"]) $(i).value = ""; lookupAt = 0;
}
let lookupAt = 0;
const lkError = (m) => { $("#lookupResult").innerHTML = `<div class="notice error" role="alert">${esc(m)}</div>`; };
const lkArgs = () => ({ year: Number($("#lkYear").value), grade: Number($("#lkGrade").value), classNo: Number($("#lkClass").value), no: Number($("#lkNo").value) });
function renderLookupResult(data) {
  if (!data || !data.ok) return lkError((data && data.message) || "학생 정보 또는 조회 코드가 올바르지 않습니다.");
  const s = data.student, reward = Number(data.reward_total), penalty = Number(data.penalty_total), who = lkArgs();
  const rows = (data.records || []).filter((r) => !r.cancelled);
  lookupAt = Date.now();
  $("#lookupResult").innerHTML = `<div class="score"><div class="who">${esc(s.school_year)}학년도 ${esc(classLabel(s))} <strong>${esc(s.name)}</strong></div>
      <div class="total">${net(reward - penalty)}<small>점</small></div><dl><div><dt>상점</dt><dd>${reward}</dd></div><div><dt>벌점</dt><dd>${penalty}</dd></div></dl></div>
    <div class="card"><h2>받은 내역</h2>${rows.length ? `<ul class="log lite">${rows.map((r) => `<li>${stamp(r.kind, r.points)}<div><strong>${esc(r.rule_name)}</strong><small>${esc(r.category || kindLabel(r.kind))}</small></div><small class="num">${esc(r.record_date)}</small></li>`).join("")}</ul>` : '<p class="empty">아직 받은 상벌점이 없습니다.</p>'}</div>
    <details class="card"><summary>조회 코드 바꾸기</summary><p class="muted">기억하기 쉬운 코드로 바꿀 수 있습니다. 영문과 숫자를 각각 2자 이상 섞어 10~20자로 정하세요. 학년도, 연속된 글자(1234, ABCD), 같은 글자 3번 반복은 쓸 수 없습니다.</p>
      <div class="field"><label for="chCurrent">현재 조회 코드</label><input id="chCurrent" type="password" autocomplete="off"></div>
      <div class="field"><label for="chNew">새 조회 코드</label><input id="chNew" type="password" maxlength="20" autocomplete="new-password"></div>
      <div class="field"><label for="chConfirm">새 코드 한 번 더</label><input id="chConfirm" type="password" maxlength="20" autocomplete="new-password"></div>
      <div id="changeCodeMsg" role="alert"></div><button type="button" id="btnChangeCode" class="primary">코드 바꾸기</button></details>
    <button type="button" id="lkDone" class="big">조회 끝내고 화면 지우기</button>`;
  $("#btnChangeCode").addEventListener("click", (e) => doChangeCode(who, e.target));
  $("#lkDone").addEventListener("click", () => { clearLookup(); window.scrollTo(0, 0); toast("조회 내용을 지웠습니다."); });
  $(".score").scrollIntoView({ behavior: "smooth", block: "center" });
}
let demoViewCode = "DEMO1234";
function validNewCode(code) {
  const c = String(code || "").toUpperCase();
  if (!/^[A-Z0-9]{10,20}$/.test(c)) return false;
  if ((c.match(/[A-Z]/g) || []).length < 2 || (c.match(/[0-9]/g) || []).length < 2) return false;
  if (/(.)\1\1/.test(c)) return false;
  if (/(0123|1234|2345|3456|4567|5678|6789|7890|9876|8765|7654|6543|5432|4321|3210|ABCD|BCDE|CDEF|DEFG|EFGH|FGHJ|GHJK|HJKM|JKMN|KMNP|MNPQ|NPQR|PQRS|QRST|RSTU|STUV|TUVW|UVWX|VWXY|WXYZ)/.test(c)) return false;
  const year = String($("#lkYear").value || "");
  if (year && c.includes(year)) return false;
  return true;
}
async function doChangeCode(who, btn) {
  const cur = $("#chCurrent").value.trim(), next = $("#chNew").value.trim(), again = $("#chConfirm").value.trim();
  const say = (t, c) => { const m = $("#changeCodeMsg"); if (m) m.innerHTML = `<div class="notice ${c || "error"}">${esc(t)}</div>`; };
  if (!cur || !next || !again) return say("세 칸을 모두 입력하세요.");
  if (!validNewCode(next)) return say("영문과 숫자를 각각 2자 이상 섞어 10~20자로 정하세요. 학년도, 연속된 글자, 같은 글자 3번 반복은 쓸 수 없습니다.");
  if (next.toUpperCase() !== again.toUpperCase()) return say("새 코드 두 칸이 서로 다릅니다.");
  if (next.toUpperCase() === cur.toUpperCase()) return say("현재 코드와 다른 코드로 정하세요.");
  btn.disabled = true;
  try {
    if (DEMO) { if (cur.toUpperCase() !== demoViewCode) return say("현재 조회 코드가 올바르지 않습니다."); demoViewCode = next.toUpperCase(); }
    else { const d = await rpc("change_student_view_code", { p_school_year: who.year, p_grade: who.grade, p_class_no: who.classNo, p_student_no: who.no, p_current_code: cur, p_new_code: next });
      if (!d || !d.ok) return say((d && d.message) || "코드를 바꾸지 못했습니다."); }
    $("#lkCode").value = ""; for (const i of ["#chCurrent", "#chNew", "#chConfirm"]) if ($(i)) $(i).value = "";
    say("조회 코드를 바꿨습니다. 다음부터 새 코드로 조회하세요.", "info");
  } catch (e) { say("코드를 바꾸지 못했습니다. " + errKo(e)); }
  finally { btn.disabled = false; }
}
$("#lookupForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const a = lkArgs(), code = $("#lkCode").value.trim(), btn = $("#btnLookup");
  if (btn.disabled) return;
  if (!a.year || !a.grade || !a.classNo || !a.no || !code) return lkError("학년도, 학년, 반, 번호와 조회 코드를 모두 입력하세요.");
  btn.disabled = true; btn.textContent = "조회 중"; $("#lookupResult").innerHTML = "";
  try {
    let data;
    if (DEMO) {
      const s = state.students.find((x) => x.school_year === a.year && x.grade === a.grade && x.class_no === a.classNo && x.student_no === a.no);
      const recs = s ? state.records.filter((r) => r.student_id === s.id && !r.cancelled_at) : [];
      const sum = (k) => recs.filter((r) => r.kind === k).reduce((n, r) => n + r.points_snapshot, 0);
      data = !s || code.toUpperCase() !== demoViewCode ? { ok: false, message: "학생 정보 또는 조회 코드가 올바르지 않습니다. (데모 코드는 DEMO1234)" }
        : { ok: true, student: s, reward_total: sum("reward"), penalty_total: sum("penalty"),
          records: recs.map((r) => ({ record_date: r.record_date, kind: r.kind, category: r.category_snapshot, rule_name: r.rule_name_snapshot, points: r.points_snapshot })) };
    } else {
      if (!sb) throw new Error("network");
      data = await rpc("lookup_student_points", { p_school_year: a.year, p_grade: a.grade, p_class_no: a.classNo, p_student_no: a.no, p_code: code });
    }
    if (view === "lookupView") renderLookupResult(data);
  } catch (e) { lkError("조회하지 못했습니다. " + errKo(e)); }
  finally { btn.disabled = false; btn.textContent = "조회"; }
});

/* ================= 로그인 / 데이터 불러오기 ================= */
let authMode = "login";
function setAuthMode(m) {
  authMode = m; const login = m === "login";
  $("#authTitle").textContent = login ? "교사 로그인" : "교사 가입 신청";
  $("#btnAuthSubmit").textContent = login ? "로그인" : "가입 신청";
  $("#signupNameWrap").classList.toggle("hidden", login); $("#pwHint").classList.toggle("hidden", login);
  $("#authSwitchText").textContent = login ? "처음이신가요?" : "이미 가입하셨나요?";
  $("#btnAuthSwitch").textContent = login ? "교사 가입 신청" : "로그인";
  $("#authPassword").autocomplete = login ? "current-password" : "new-password"; $("#authMsg").textContent = "";
}
$("#btnAuthSwitch").addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login"));
$("#authForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = $("#btnAuthSubmit"), say = (t) => { $("#authMsg").textContent = t; };
  if (btn.disabled) return;
  const email = $("#authEmail").value.trim(), password = $("#authPassword").value, name = $("#authName").value.trim(); say("");
  if (!sb) return say("서버에 연결하지 못했습니다. 페이지를 새로고침하세요.");
  if (authMode === "signup" && !name) return say("이름을 입력하세요.");
  if (!email || !password) return say("이메일과 비밀번호를 입력하세요.");
  if (authMode === "signup" && (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password))) return say("비밀번호는 영문과 숫자를 섞어 10자 이상으로 정하세요.");
  btn.disabled = true;
  try {
    if (authMode === "signup") {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: name }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) { setAuthMode("login"); $("#authPassword").value = ""; showNotice("가입 신청을 받았습니다. 받은 메일의 확인 링크를 누르고, 관리자 승인을 기다려 주세요."); return; }
    } else { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; }
    $("#authPassword").value = ""; touch(true); await afterLogin();
  } catch (e) { say(errKo(e)); }
  finally { btn.disabled = false; }
});
// 공용 컴퓨터에 학생 정보가 남지 않도록 메모리와 화면을 모두 비운다.
function wipe() {
  Object.assign(state, { profile: null, students: [], rules: [], records: [], teachers: [], issuedCodes: [], importRows: [], year: null, tab: "grant",
    draft: { reward: "", penalty: "", date: "", memo: "" } });
  Object.assign(state.filter, { grade: "", classNo: "", q: "", activeOnly: true }); Object.assign(state.recFilter, { kind: "", from: "", to: "", q: "", sort: "" });
  Object.assign(state.rank, { sort: "reward", grade: "", classNo: "", limit: 10 });
  state.selected.clear(); reindex();
  for (const t of Object.keys(TABS)) $("#tab-" + t).innerHTML = "";
  if (askDone) askDone(false);
  closeModal(); clearLookup(); $("#authPassword").value = ""; showNotice(""); renderHeader();
}
let loggingOut = false;
async function doLogout(message) {
  if (loggingOut || DEMO) return; loggingOut = true;
  wipe(); showView("authView");
  try { const { error } = await sb.auth.signOut({ scope: "local" }); if (error) throw error; }
  catch (e) { // 인터넷이 끊겨도 이 기기에 저장된 로그인 정보는 반드시 지운다.
    console.error(e); const ref = new URL(SUPABASE_URL).hostname.split(".")[0];
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(`sb-${ref}-auth-token`)) localStorage.removeItem(k); } catch (_) {}
    location.reload();
  }
  loggingOut = false; if (message) toast(message);
}
$("#btnLogout").addEventListener("click", () => doLogout("로그아웃했습니다."));
if (sb) sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && state.profile) { wipe(); showView("authView"); toast("로그아웃됐습니다. 다시 로그인하세요."); } });

// 자동 로그아웃: 마지막 사용 시각을 저장해 창을 닫았다 열거나 절전에서 깨어나도 60분 규칙이 지켜진다.
const IDLE = 60 * 60 * 1000, LOOKUP_IDLE = 5 * 60 * 1000, LAST = "school-points:last-active";
let lastMem = 0;
function touch(force) {
  const now = Date.now(); if (view === "lookupView" && lookupAt) lookupAt = now;
  if (!force && (!state.profile || now - lastMem < 10000)) return;
  lastMem = now; try { localStorage.setItem(LAST, String(now)); } catch (_) {}
}
const lastActive = () => { let v = 0; try { v = Number(localStorage.getItem(LAST)) || 0; } catch (_) {} return Math.max(v, lastMem); };
function checkIdle() {
  if (lookupAt && Date.now() - lookupAt > LOOKUP_IDLE) { clearLookup(); toast("5분 동안 사용하지 않아 조회 내용을 지웠습니다."); }
  if (DEMO || !state.profile) return true;
  if (Date.now() - lastActive() > IDLE) { doLogout("60분 동안 사용하지 않아 로그아웃했습니다."); return false; }
  return true;
}
let dayYear = schoolYear();
function checkYear() {
  if (dayYear === schoolYear()) return;
  dayYear = schoolYear(); refreshLookupYear();
  if (view !== "appView") return;
  closeModal(); if (askDone) askDone(false);
  if (DEMO) renderAll(); else afterLogin();
}
setInterval(() => { checkIdle(); checkYear(); }, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && checkIdle()) checkYear(); });
["pointerdown", "keydown"].forEach((ev) => window.addEventListener(ev, () => { if (checkIdle()) touch(); }, { passive: true, capture: true }));
$("#btnRecheck").addEventListener("click", afterLogin);

// 서버는 한 번에 최대 1,000행만 돌려주므로(Supabase 기본값) 끝까지 나눠 받는다.
async function fetchAll(table, cols, orders) {
  const out = new Map(); let from = 0;
  for (;;) {
    let q = sb.from(table).select(cols, { count: "exact" });
    for (const [c, asc] of orders) q = q.order(c, { ascending: asc });
    const { data, error, count } = await q.range(from, from + 999);
    if (error) throw error;
    data.forEach((r) => out.set(r.id, r)); from += data.length;
    if (!data.length || from >= (count ?? 0)) return [...out.values()];
  }
}
async function loadData() {
  const [students, rules, records, settings, teachers] = await Promise.all([
    fetchAll("students", "id,school_year,grade,class_no,student_no,name,is_active,view_code_issued_at,failed_attempts,locked_until", [["id", true]]),
    fetchAll("point_rules", "*", [["id", true]]),
    fetchAll("point_records", "*", [["record_date", false], ["created_at", false], ["id", true]]),
    sb.from("app_settings").select("*").eq("id", 1).single(),
    isAdmin() ? fetchAll("teachers", "*", [["created_at", true], ["id", true]]) : []
  ]);
  if (settings.error) throw settings.error;
  Object.assign(state, { students, rules, records, teachers, settings: settings.data });
  if (!isAdmin()) { // 일반 교사 화면에는 지난 학년도 학생과 기록을 남기지 않는다.
    const y = activeYear(); state.students = students.filter((s) => s.school_year === y);
    const ids = new Set(state.students.map((s) => s.id)); state.records = records.filter((x) => ids.has(x.student_id));
  }
  reindex();
}
async function afterLogin() {
  try {
    const p = await rpc("get_my_profile");
    if (!p) throw new Error("교사 정보를 찾지 못했습니다. 관리자에게 문의하세요.");
    state.profile = p; renderHeader();
    if (p.status !== "approved") {
      const no = p.status === "rejected";
      $("#pendingTitle").textContent = no ? "이용할 수 없는 계정입니다" : "승인 대기 중";
      $("#pendingText").textContent = no ? "관리자에게 문의하세요." : "관리자가 승인하면 사용할 수 있습니다. 승인 안내를 받은 뒤 아래 버튼을 누르세요.";
      return showView("pendingView");
    }
    await loadData(); showNotice(""); showView("appView"); switchTab("grant");
  } catch (e) { wipe(); showView("authView"); showNotice("데이터를 불러오지 못했습니다. " + esc(errKo(e)) + " 페이지를 새로고침해 다시 시도하세요.", "error"); }
}
async function resumeSession() {
  if (!sb) return showView("authView");
  const { data } = await sb.auth.getSession();
  if (!data || !data.session) return showView("authView");
  if (fromEmailLink) touch(true);
  const last = lastActive();
  if (last && Date.now() - last > IDLE) return doLogout("60분 넘게 사용하지 않아 로그아웃했습니다.");
  touch(true); await afterLogin();
}
async function init() {
  $("#stampBoard").innerHTML = ["+2", "+1", "+3", "−1", "+2", "+1", "+2"].map((t, i) => `<i class="on ${t[0] === "−" ? "red" : ""} ${i === 6 ? "last" : ""}" style="transform:rotate(${[-8, 6, -4, 9, -6, 5, -9][i]}deg)">${t}</i>`).join("") + "<i></i>".repeat(8);
  const wantLookup = location.hash === "#lookup";
  if (DEMO) {
    Object.assign(state, demoData(), { profile: { id: "demo-admin", email: "demo@school.kr", display_name: "데모 관리자", role: "admin", status: "approved" } });
    showNotice("<strong>데모 모드</strong>입니다. 가짜 데이터이며 입력한 내용은 저장되지 않습니다. 학생 조회 코드는 <strong>DEMO1234</strong>입니다.", "demo");
    renderAll(); return showView(wantLookup ? "lookupView" : "appView");
  }
  renderHeader();
  if (!sb) { showNotice("서버 연결 프로그램을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침하세요.", "error"); return showView(wantLookup ? "lookupView" : "authView"); }
  if (wantLookup) return showView("lookupView");
  await resumeSession();
}
init().catch((e) => { showView("authView"); showNotice(esc(errKo(e)), "error"); });
