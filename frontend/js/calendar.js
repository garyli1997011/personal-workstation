/** 日历视图：按月展示截止日期分布，点任务看详情，点 + 直接按当天建任务。 */

import { dueInfo, el, icon, sortByPriority, toDateStr, todayStr } from "./ui.js?v=20261201";

let gridEl = null;
let labelEl = null;
let undatedWrap = null;
let undatedList = null;
let callbacks = { onOpen: () => {}, onAdd: () => {} };
let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

export function init(options) {
  callbacks = { ...callbacks, ...options };
  gridEl = document.getElementById("calendarGrid");
  labelEl = document.getElementById("calendarMonthLabel");
  undatedWrap = document.getElementById("calendarUndated");
  undatedList = document.getElementById("undatedList");

  gridEl.addEventListener("click", (event) => {
    const addBtn = event.target.closest(".day-add");
    if (addBtn) {
      event.stopPropagation();
      callbacks.onAdd(addBtn.dataset.date);
      return;
    }
    const taskBtn = event.target.closest(".day-task");
    if (taskBtn) callbacks.onOpen(Number(taskBtn.dataset.id));
  });

  undatedList.addEventListener("click", (event) => {
    const item = event.target.closest(".undated-item");
    if (item) callbacks.onOpen(Number(item.dataset.id));
  });

  document.getElementById("calendarPrev").addEventListener("click", () => shiftMonth(-1));
  document.getElementById("calendarNext").addEventListener("click", () => shiftMonth(1));
  document.getElementById("calendarToday").addEventListener("click", () => {
    const now = new Date();
    month = new Date(now.getFullYear(), now.getMonth(), 1);
    render(getTasks());
  });
}

/* 由 app.js 注入当前全量任务，便于月份切换时就地重绘 */
let tasksProvider = () => [];
export function setTasksProvider(fn) {
  tasksProvider = fn;
}
function getTasks() {
  return tasksProvider();
}

function shiftMonth(delta) {
  month = new Date(month.getFullYear(), month.getMonth() + delta, 1);
  render(getTasks());
}

export function getMonth() {
  return month;
}

function monthLabel(date) {
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月`;
}

export function render(tasks) {
  if (!gridEl) return;
  labelEl.textContent = monthLabel(month);

  const byDate = new Map();
  const undated = [];
  tasks.forEach((task) => {
    if (!task.due_date) {
      undated.push(task);
      return;
    }
    if (!byDate.has(task.due_date)) byDate.set(task.due_date, []);
    byDate.get(task.due_date).push(task);
  });

  /* 未排期任务条 */
  if (undated.length) {
    undatedWrap.hidden = false;
    undatedList.replaceChildren(
      ...sortByPriority(undated).map((task) => {
        const item = el("button", "undated-item");
        item.type = "button";
        item.dataset.id = String(task.id);
        const dot = el("i", "dot");
        dot.dataset.p = task.priority;
        item.appendChild(dot);
        item.appendChild(el("span", null, task.title));
        return item;
      })
    );
  } else {
    undatedWrap.hidden = true;
    undatedList.replaceChildren();
  }

  /* 网格从周一开始 */
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - offset);

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;

  const today = todayStr();
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < cellCount; i += 1) {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + i);
    const dateStr = toDateStr(date);
    const isOutside = date.getMonth() !== month.getMonth();

    const cell = el("div", `day${isOutside ? " is-outside" : ""}${dateStr === today ? " is-today" : ""}`);
    cell.dataset.date = dateStr;
    cell.title = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;

    const num = el("span", "day-num", String(date.getDate()));
    cell.appendChild(num);

    const addBtn = el("button", "day-add");
    addBtn.type = "button";
    addBtn.dataset.date = dateStr;
    addBtn.setAttribute("aria-label", `在 ${dateStr} 新建任务`);
    addBtn.appendChild(icon("plus"));
    cell.appendChild(addBtn);

    const list = el("div", "day-tasks");
    const dayTasks = byDate.get(dateStr) || [];
    sortByPriority(dayTasks).forEach((task) => list.appendChild(createDayTask(task, dateStr)));    cell.appendChild(list);
    fragment.appendChild(cell);
  }

  gridEl.replaceChildren(fragment);
}

function createDayTask(task, dateStr) {
  const btn = el("button", "day-task");
  btn.type = "button";
  btn.dataset.id = String(task.id);
  btn.draggable = false;
  if (task.status === "done") btn.classList.add("is-done");
  if (task.status === "blocked") btn.classList.add("is-blocked");

  const due = dueInfo(task.due_date, task.status);
  const dot = el("i", "dot");
  dot.dataset.p = task.priority;
  btn.appendChild(dot);

  const label = el("span", null, task.title);
  btn.appendChild(label);

  const statusBg = `var(--c-${task.status === "backlog" ? "backlog" : task.status}-soft)`;
  btn.style.setProperty("--task-bg", statusBg);
  btn.title = `${task.title}${due ? ` · ${due.text}` : ""}`;
  btn.dataset.date = dateStr;
  return btn;
}
