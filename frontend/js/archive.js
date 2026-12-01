/** 归档抽屉：按完成时间浏览已完成任务，支持时间范围 / 标签多选 / 搜索，
 *  并可以「恢复」回待办或删除。 */

import { PRIORITY_LABEL, el, icon, parseDate, tagStyle, toDateStr } from "./ui.js?v=20261201";

let panel = null;
let scrim = null;
let listEl = null;
let totalEl = null;
let tagsEl = null;
let searchEl = null;
let customEl = null;
let fromEl = null;
let toEl = null;
let resetBtn = null;

let callbacks = { onRestore: () => {}, onDelete: () => {} };
let allTasks = [];

const filter = {
  range: "all", // all | today | week | month | custom
  from: "",
  to: "",
  tags: new Set(),
  q: "",
};

let armedDeleteId = null;
let armedTimer = null;

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/* --------------------------------------------------------------------------
   初始化
   -------------------------------------------------------------------------- */
export function init(options) {
  callbacks = { ...callbacks, ...options };

  panel = document.getElementById("archive");
  scrim = document.getElementById("archiveScrim");
  listEl = document.getElementById("archiveList");
  totalEl = document.getElementById("archiveTotal");
  tagsEl = document.getElementById("archiveTags");
  searchEl = document.getElementById("archiveSearch");
  customEl = document.getElementById("archiveCustom");
  fromEl = document.getElementById("archiveFrom");
  toEl = document.getElementById("archiveTo");

  document.getElementById("archiveClose").addEventListener("click", close);
  scrim.addEventListener("click", close);

  document.getElementById("archiveRanges").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-range]");
    if (!btn) return;
    filter.range = btn.dataset.range;
    customEl.hidden = filter.range !== "custom";
    render();
  });

  fromEl.addEventListener("change", () => {
    filter.from = fromEl.value;
    render();
  });

  toEl.addEventListener("change", () => {
    filter.to = toEl.value;
    render();
  });

  let searchTimer = null;
  searchEl.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      filter.q = searchEl.value.trim().toLowerCase();
      render();
    }, 130);
  });

  tagsEl.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-tag]");
    if (!chip) return;
    const tag = chip.dataset.tag;
    if (filter.tags.has(tag)) filter.tags.delete(tag);
    else filter.tags.add(tag);
    render();
  });

  listEl.addEventListener("click", handleListClick);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panel.classList.contains("is-open")) close();
  });
}

/* --------------------------------------------------------------------------
   开关 & 数据
   -------------------------------------------------------------------------- */
export function open(tasks) {
  allTasks = tasks || [];
  resetDeleteArmed();
  searchEl.value = filter.q;
  syncControls();
  render();

  panel.hidden = false;
  scrim.hidden = false;
  void panel.offsetWidth;
  panel.classList.add("is-open");
  scrim.classList.add("is-open");
  panel.setAttribute("aria-hidden", "false");
}

export function close() {
  resetDeleteArmed();
  panel.classList.remove("is-open");
  scrim.classList.remove("is-open");
  panel.setAttribute("aria-hidden", "true");
  setTimeout(() => {
    if (!panel.classList.contains("is-open")) {
      panel.hidden = true;
      scrim.hidden = true;
    }
  }, 260);
}

export function isOpen() {
  return panel?.classList.contains("is-open") || false;
}

/** 看板 / 抽屉里改了数据后同步刷新（关着就只存数据） */
export function setData(tasks) {
  allTasks = tasks || [];
  if (isOpen()) render();
}

function doneTasks() {
  return allTasks.filter((task) => task.status === "done");
}

function completedDate(task) {
  return task.completed_at || task.updated_at || "";
}

/* --------------------------------------------------------------------------
   筛选
   -------------------------------------------------------------------------- */
function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function rangeBounds() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = addDays(today, 1);

  switch (filter.range) {
    case "today":
      return [today, tomorrow];
    case "week": {
      const shift = (today.getDay() + 6) % 7; // 周一为一周起点
      return [addDays(today, -shift), tomorrow];
    }
    case "month":
      return [new Date(now.getFullYear(), now.getMonth(), 1), tomorrow];
    case "custom":
      return [
        filter.from ? parseDate(filter.from) : null,
        filter.to ? addDays(parseDate(filter.to), 1) : null,
      ];
    default:
      return [null, null];
  }
}

function visibleTasks() {
  const [lo, hi] = rangeBounds();
  const keyword = filter.q;

  return doneTasks()
    .filter((task) => {
      const when = new Date(completedDate(task));
      if (Number.isNaN(when.getTime())) return false;
      if (lo && when < lo) return false;
      if (hi && when >= hi) return false;

      if (filter.tags.size) {
        const has = (task.tags || []).some((tag) => filter.tags.has(tag));
        if (!has) return false;
      }

      if (keyword) {
        const haystack = `${task.title} ${(task.tags || []).join(" ")}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    })
    .sort((a, b) => completedDate(b).localeCompare(completedDate(a)));
}

function hasFilters() {
  return filter.range !== "all" || filter.tags.size > 0 || Boolean(filter.q);
}

/* --------------------------------------------------------------------------
   渲染
   -------------------------------------------------------------------------- */
function syncControls() {
  document.querySelectorAll("#archiveRanges [data-range]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.range === filter.range);
  });
  customEl.hidden = filter.range !== "custom";
  fromEl.value = filter.from;
  toEl.value = filter.to;
}

function render() {
  if (!panel) return;
  syncControls();

  const all = doneTasks();
  const items = visibleTasks();

  totalEl.textContent = hasFilters()
    ? `${items.length} / ${all.length} 个`
    : `${all.length} 个`;

  renderTagFilters(all);
  renderReset(hasFilters());

  if (!items.length) {
    listEl.replaceChildren(
      buildEmptyState(all.length === 0)
    );
    return;
  }

  const groups = new Map();
  items.forEach((task) => {
    const key = toDateStr(new Date(completedDate(task)));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(task);
  });

  const fragment = document.createDocumentFragment();
  [...groups.keys()].sort().reverse().forEach((dateKey) => {
    fragment.appendChild(buildGroup(dateKey, groups.get(dateKey)));
  });
  listEl.replaceChildren(fragment);
}

function renderTagFilters(all) {
  const counts = new Map();
  all.forEach((task) => {
    (task.tags || []).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
  });

  // 选中的标签即使暂时没有任务也要保留，避免筛选项自己消失
  // 数据变化后，选中但已不存在的标签清掉，避免「筛不到东西又看不到筛选条件」
  [...filter.tags].forEach((tag) => {
    if (!counts.has(tag)) filter.tags.delete(tag);
  });

  const names = [...counts.keys()].sort(
    (a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, "zh")
  );

  tagsEl.replaceChildren(
    ...names.map((name) => {
      const chip = el("button", `tag-filter${filter.tags.has(name) ? " is-active" : ""}`, name);
      chip.type = "button";
      chip.dataset.tag = name;
      chip.setAttribute("style", tagStyle(name));
      chip.title = `${name} · ${counts.get(name)} 个`;
      return chip;
    })
  );
}

function renderReset(show) {
  const existing = document.getElementById("archiveReset");
  if (!show) {
    existing?.remove();
    return;
  }
  if (existing) return;

  const btn = el("button", "link-btn", "清除筛选");
  btn.type = "button";
  btn.id = "archiveReset";
  btn.addEventListener("click", () => {
    filter.range = "all";
    filter.tags.clear();
    filter.q = "";
    filter.from = "";
    filter.to = "";
    searchEl.value = "";
    render();
  });
  document.querySelector("#archiveRanges").after(btn);
}

function buildGroup(dateKey, items) {
  const date = parseDate(dateKey);
  const group = el("section", "archive-group");

  const head = el("h3", "archive-date");
  const today = toDateStr(new Date());
  const yesterday = toDateStr(addDays(new Date(), -1));
  head.appendChild(el("span", null, dateKey === today ? "今天" : dateKey === yesterday ? "昨天" : `${date.getMonth() + 1}月${date.getDate()}日`));
  head.appendChild(el("em", null, WEEKDAYS[date.getDay()]));
  head.appendChild(el("span", "count", `${items.length} 个`));
  group.appendChild(head);

  const list = el("ul", "archive-items");
  items.forEach((task) => list.appendChild(buildItem(task)));
  group.appendChild(list);
  return group;
}

function buildItem(task) {
  const when = new Date(completedDate(task));
  const pad = (n) => String(n).padStart(2, "0");

  const li = el("li", "archive-item");
  li.dataset.id = String(task.id);

  const check = el("span", "archive-check");
  check.appendChild(icon("#i-check"));
  li.appendChild(check);

  const main = el("div", "archive-main");
  main.appendChild(el("p", "archive-item-title", task.title));

  const meta = el("div", "archive-item-meta");
  if (task.priority === "urgent" || task.priority === "high") {
    const chip = el("span", "prio-chip", PRIORITY_LABEL[task.priority]);
    chip.dataset.p = task.priority;
    meta.appendChild(chip);
  }
  (task.tags || []).forEach((name) => {
    const tag = el("span", "tag", name);
    tag.setAttribute("style", tagStyle(name));
    meta.appendChild(tag);
  });
  if (meta.childNodes.length) main.appendChild(meta);
  li.appendChild(main);

  li.appendChild(el("span", "archive-item-time", `${pad(when.getHours())}:${pad(when.getMinutes())}`));

  const actions = el("div", "archive-actions");
  const restore = el("button", "archive-act");
  restore.type = "button";
  restore.dataset.action = "restore";
  restore.appendChild(icon("#i-rotate"));
  restore.appendChild(el("span", null, "恢复"));

  const remove = el("button", "archive-act");
  remove.type = "button";
  remove.dataset.action = "delete";
  remove.appendChild(icon("#i-trash"));
  remove.appendChild(el("span", null, "删除"));

  actions.append(restore, remove);
  li.appendChild(actions);
  return li;
}

function buildEmptyState(emptyArchive) {
  const box = el("div", "archive-empty");
  box.appendChild(icon("#i-check-circle"));
  box.appendChild(el("strong", null, emptyArchive ? "还没有完成的任务" : "这个范围内没有已完成的任务"));
  box.appendChild(
    el("span", null, emptyArchive ? "把任务拖到「已完成」列，它就会出现在这里" : "换个时间范围，或清掉标签与搜索条件")
  );
  return box;
}

/* --------------------------------------------------------------------------
   行内操作
   -------------------------------------------------------------------------- */
function resetDeleteArmed() {
  armedDeleteId = null;
  clearTimeout(armedTimer);
  document.querySelectorAll(".archive-act.is-armed").forEach((btn) => {
    btn.classList.remove("is-armed");
    const label = btn.querySelector("span");
    if (label) label.textContent = "删除";
  });
}

function handleListClick(event) {
  const btn = event.target.closest("[data-action]");
  if (!btn) return;
  const item = btn.closest(".archive-item");
  const id = Number(item?.dataset.id);
  if (!id) return;

  if (btn.dataset.action === "restore") {
    resetDeleteArmed();
    callbacks.onRestore(id);
    return;
  }

  // 删除：同一按钮点两次才真正执行
  if (armedDeleteId !== id) {
    resetDeleteArmed();
    armedDeleteId = id;
    btn.classList.add("is-armed");
    btn.querySelector("span").textContent = "确认删除";
    armedTimer = setTimeout(resetDeleteArmed, 3000);
    return;
  }

  resetDeleteArmed();
  callbacks.onDelete(id);
}
