/** 通用 UI 工具：常量、DOM、日期、标签配色、Toast。 */

export const STATUSES = [
  { key: "backlog", label: "Backlog" },
  { key: "todo", label: "待办" },
  { key: "doing", label: "进行中" },
  { key: "blocked", label: "阻塞" },
  { key: "done", label: "已完成" },
];

export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.key, s.label]));

export const PRIORITIES = [
  { key: "urgent", label: "紧急" },
  { key: "high", label: "高" },
  { key: "medium", label: "中" },
  { key: "low", label: "低" },
];

export const PRIORITY_LABEL = Object.fromEntries(PRIORITIES.map((p) => [p.key, p.label]));

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

export const ICONS = {
  plus: "#i-plus",
  close: "#i-close",
  calendar: "#i-calendar",
  inbox: "#i-inbox",
  check: "#i-check",
  chevronLeft: "#i-chevron-left",
  chevronRight: "#i-chevron-right",
};

export function icon(name, className = "icon") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", className);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", ICONS[name] || name);
  svg.appendChild(use);
  return svg;
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* --------------------------------------------------------------------------
   日期
   -------------------------------------------------------------------------- */
export function parseDate(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayStr() {
  return toDateStr(new Date());
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function daysFromToday(value) {
  const target = startOfDay(parseDate(value)).getTime();
  const base = startOfDay(new Date()).getTime();
  return Math.round((target - base) / 86400000);
}

/** 返回截止日的展示文案与语气，供卡片/日历上色。 */
export function dueInfo(dueDate, status) {
  if (!dueDate) return null;
  const diff = daysFromToday(dueDate);
  const date = parseDate(dueDate);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const short = sameYear
    ? `${date.getMonth() + 1}月${date.getDate()}日`
    : `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;

  if (status === "done") return { text: short, tone: "done" };
  if (diff === 0) return { text: "今天", tone: "today" };
  if (diff === 1) return { text: "明天", tone: "soon" };
  if (diff > 1 && diff <= 3) return { text: `${diff} 天后`, tone: "soon" };
  if (diff === -1) return { text: "逾期 1 天", tone: "overdue" };
  if (diff < -1) return { text: `逾期 ${-diff} 天`, tone: "overdue" };
  return { text: short, tone: "normal" };
}

export function formatDateTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function sortByPriority(tasks) {
  return [...tasks].sort(
    (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.position - b.position
  );
}

/* --------------------------------------------------------------------------
   标签配色：同一标签始终同色
   -------------------------------------------------------------------------- */
export function tagHue(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 360;
  }
  return hash;
}

export function tagStyle(name) {
  return `--tag-hue:${tagHue(name)}`;
}

/* --------------------------------------------------------------------------
   其它
   -------------------------------------------------------------------------- */
export function debounce(fn, wait = 300) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function autoGrow(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

const toastStack = () => document.getElementById("toastStack");

export function toast(message, { error = false, duration = 2400 } = {}) {
  const host = toastStack();
  if (!host) return;
  const node = el("div", `toast${error ? " is-error" : ""}`);
  if (error) node.appendChild(icon("close"));
  else node.appendChild(icon("check"));
  node.appendChild(el("span", null, message));
  host.appendChild(node);

  const remove = () => {
    node.classList.add("is-leaving");
    setTimeout(() => node.remove(), 200);
  };
  setTimeout(remove, duration);
}
