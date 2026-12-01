/** 应用入口：状态、筛选、视图切换、主题与快捷键。 */

import { api } from "./api.js?v=20261201";
import * as archive from "./archive.js?v=20261201";
import * as board from "./board.js?v=20261201";
import * as calendar from "./calendar.js?v=20261201";
import * as drawer from "./drawer.js?v=20261201";
import { debounce, todayStr, toast } from "./ui.js?v=20261201";

const state = {
  tasks: [],
  tags: [],
  filters: { q: "", priority: "", tag: "" },
  view: "board",
  loaded: false,
};

const dom = {};

/* --------------------------------------------------------------------------
   初始化
   -------------------------------------------------------------------------- */
function boot() {
  dom.board = document.getElementById("board");
  dom.boardView = document.getElementById("boardView");
  dom.calendarView = document.getElementById("calendarView");
  dom.search = document.getElementById("searchInput");
  dom.tagFilter = document.getElementById("tagFilter");
  dom.clearFilters = document.getElementById("clearFilters");
  dom.resultCount = document.getElementById("resultCount");
  dom.toastStack = document.getElementById("toastStack");

  applyTheme(localStorage.getItem("workstation-theme") || "light");
  renderToday();

  board.init({
    onOpen: openTask,
    onMove: handleMove,
    onQuickAdd: handleQuickAdd,
    onViewAll: openArchive,
  });

  archive.init({ onRestore: restoreTask, onDelete: deleteTask });

  calendar.init({ onOpen: openTask, onAdd: (date) => createOnDate(date) });
  calendar.setTasksProvider(() => visibleTasks());

  drawer.init({
    onCreated: () => refresh(),
    onUpdated: () => refresh(),
    onDeleted: () => refresh(),
  });

  bindEvents();
  load();
}

function bindEvents() {
  document.getElementById("newTaskBtn").addEventListener("click", () => {
    drawer.open(null, { status: "todo" });
  });

  document.getElementById("openArchive").addEventListener("click", openArchive);

  document.getElementById("themeToggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem("workstation-theme", next);
  });

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  const onSearch = debounce((value) => {
    state.filters.q = value.trim().toLowerCase();
    renderAll();
  }, 120);

  dom.search.addEventListener("input", (event) => onSearch(event.target.value));
  dom.search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      dom.search.value = "";
      state.filters.q = "";
      renderAll();
      dom.search.blur();
    }
  });

  document.querySelectorAll("[data-priority-filter]").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.filters.priority = chip.dataset.priorityFilter;
      document.querySelectorAll("[data-priority-filter]").forEach((node) => {
        node.classList.toggle("is-active", node === chip);
      });
      renderAll();
    });
  });

  dom.tagFilter.addEventListener("change", () => {
    state.filters.tag = dom.tagFilter.value;
    renderAll();
  });

  dom.clearFilters.addEventListener("click", clearFilters);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

    if (event.key === "/" && !typing && !drawer.isOpen()) {
      event.preventDefault();
      dom.search.focus();
      dom.search.select();
    } else if ((event.key === "n" || event.key === "N") && !typing && !drawer.isOpen() && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      drawer.open(null, { status: "todo" });
    }
  });
}

/* --------------------------------------------------------------------------
   数据
   -------------------------------------------------------------------------- */
async function load() {
  try {
    const data = await api.list();
    state.tasks = data.tasks || [];
    state.tags = data.tags || [];
    state.loaded = true;
    renderAll();
  } catch (error) {
    toast(error.message, { error: true, duration: 5000 });
    renderAll();
  }
}

async function refresh() {
  try {
    const data = await api.list();
    state.tasks = data.tasks || [];
    state.tags = data.tags || [];
    renderAll();
  } catch (error) {
    toast(error.message, { error: true });
  }
}

function visibleTasks() {
  const { q, priority, tag } = state.filters;
  return state.tasks.filter((task) => {
    if (priority && task.priority !== priority) return false;
    if (tag && !(task.tags || []).includes(tag)) return false;
    if (q) {
      const haystack = `${task.title} ${(task.tags || []).join(" ")}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/* --------------------------------------------------------------------------
   渲染
   -------------------------------------------------------------------------- */
function renderAll() {
  const tasks = visibleTasks();

  if (state.view === "board") board.render(tasks, { filtered: isFiltering() });
  else calendar.render(tasks);

  const doneCount = state.tasks.filter((task) => task.status === "done").length;
  const badge = document.getElementById("archiveNavCount");
  badge.textContent = String(doneCount);
  badge.hidden = doneCount === 0;
  archive.setData(state.tasks);

  renderCount(tasks.length);
  renderTagFilter();
  renderClearFilters();
  renderToday();
  drawer.setTags(state.tags);
}

function renderCount(visibleCount) {
  if (!state.loaded) {
    dom.resultCount.textContent = "加载中…";
    return;
  }
  const filtering = Boolean(state.filters.q || state.filters.priority || state.filters.tag);
  dom.resultCount.textContent = filtering
    ? `筛选出 ${visibleCount} / ${state.tasks.length} 个任务`
    : `共 ${state.tasks.length} 个任务`;
}

function renderTagFilter() {
  const selected = state.filters.tag;
  const options = [
    new Option("全部标签", ""),
    ...state.tags.map((tag) => new Option(`# ${tag}`, tag)),
  ];
  dom.tagFilter.replaceChildren(...options);

  if (selected && state.tags.includes(selected)) {
    dom.tagFilter.value = selected;
  } else {
    dom.tagFilter.value = "";
    state.filters.tag = "";
  }
}

function isFiltering() {
  return Boolean(state.filters.q || state.filters.priority || state.filters.tag);
}

function renderClearFilters() {
  const filtering = Boolean(state.filters.q || state.filters.priority || state.filters.tag);
  dom.clearFilters.hidden = !filtering;
}

function renderToday() {
  const now = new Date();
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][now.getDay()];
  const dueToday = state.tasks.filter((task) => task.due_date === todayStr() && task.status !== "done");
  const overdue = state.tasks.filter(
    (task) => task.due_date && task.due_date < todayStr() && task.status !== "done"
  );

  let suffix = "";
  if (dueToday.length) suffix += ` · 今天 ${dueToday.length} 个任务到期`;
  if (overdue.length) suffix += ` · ${overdue.length} 个已逾期`;

  document.getElementById("todayLabel").textContent =
    `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekday}${suffix}`;
}

function setView(view) {
  state.view = view;
  dom.boardView.hidden = view !== "board";
  dom.calendarView.hidden = view !== "calendar";
  document.querySelectorAll("[data-view]").forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  renderAll();
}

/* --------------------------------------------------------------------------
   交互
   -------------------------------------------------------------------------- */
function openTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task) {
    toast("任务已不存在，正在刷新", { error: true });
    refresh();
    return;
  }
  drawer.open(task);
}

function createOnDate(date) {
  drawer.open(null, { due_date: date });
}

function openArchive() {
  archive.open(state.tasks);
}

async function restoreTask(id) {
  try {
    await api.update(id, { status: "todo" });
    toast("已恢复到「待办」");
    await refresh();
  } catch (error) {
    toast(error.message, { error: true });
  }
}

async function deleteTask(id) {
  try {
    await api.remove(id);
    toast("任务已删除");
    await refresh();
  } catch (error) {
    toast(error.message, { error: true });
  }
}

async function handleQuickAdd(title, status) {
  try {
    const task = await api.create({ title, status });
    state.tasks.push(task);
    renderAll();
  } catch (error) {
    toast(error.message, { error: true });
  }
}

async function handleMove(id, status, beforeId) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task) return;

  const column = state.tasks
    .filter((item) => item.status === status && item.id !== id)
    .sort((a, b) => a.position - b.position);

  let index = column.length;
  if (beforeId != null) {
    const at = column.findIndex((item) => item.id === beforeId);
    if (at !== -1) index = at;
  }

  // 先本地落位，保证拖完立刻看到结果
  const previousStatus = task.status;
  task.status = status;
  column.splice(index, 0, task);
  column.forEach((item, position) => {
    item.position = position;
  });

  if (previousStatus !== status) {
    state.tasks
      .filter((item) => item.status === previousStatus)
      .sort((a, b) => a.position - b.position)
      .forEach((item, position) => {
        item.position = position;
      });
  }

  if (state.view === "board") board.render(visibleTasks());
  else calendar.render(visibleTasks());

  try {
    const updated = await api.move(id, status, index);
    Object.assign(task, updated);
    renderToday();
  } catch (error) {
    toast(error.message, { error: true });
    refresh();
  }
}

function clearFilters() {
  state.filters = { q: "", priority: "", tag: "" };
  dom.search.value = "";
  dom.tagFilter.value = "";
  document.querySelectorAll("[data-priority-filter]").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.priorityFilter === "");
  });
  renderAll();
}

/* --------------------------------------------------------------------------
   主题
   -------------------------------------------------------------------------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
  const toggle = document.getElementById("themeToggle");
  if (toggle) {
    toggle.setAttribute(
      "aria-label",
      theme === "dark" ? "切换到浅色模式" : "切换到深色模式"
    );
  }
}

document.addEventListener("DOMContentLoaded", boot);
