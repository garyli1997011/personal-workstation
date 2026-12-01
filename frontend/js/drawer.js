/** 任务详情抽屉：新建与就地编辑（自动保存）。 */

import { api } from "./api.js?v=20261201";
import {
  autoGrow,
  debounce,
  el,
  formatDateTime,
  icon,
  tagStyle,
  toast,
} from "./ui.js?v=20261201";

let drawer = null;
let scrim = null;
let titleEl = null;
let dueEl = null;
let chipsEl = null;
let tagInput = null;
let suggestEl = null;
let metaEl = null;
let saveBtn = null;
let cancelBtn = null;
let deleteBtn = null;
let saveStateEl = null;

let callbacks = { onCreated() {}, onUpdated() {}, onDeleted() {} };
let current = null;
let isNew = false;
let allTags = [];
let originalTitle = "";
let deleteArmed = false;
let savedTimer = null;

const els = {};

/* --------------------------------------------------------------------------
   初始化
   -------------------------------------------------------------------------- */
export function init(options) {
  callbacks = { ...callbacks, ...options };

  drawer = document.getElementById("drawer");
  scrim = document.getElementById("drawerScrim");
  titleEl = document.getElementById("dTitle");
  dueEl = document.getElementById("dDue");
  chipsEl = document.getElementById("tagChips");
  tagInput = document.getElementById("dTagInput");
  suggestEl = document.getElementById("tagSuggest");
  metaEl = document.getElementById("drawerMeta");
  saveBtn = document.getElementById("drawerSave");
  cancelBtn = document.getElementById("drawerCancel");
  deleteBtn = document.getElementById("deleteTaskBtn");
  saveStateEl = document.getElementById("saveState");
  els.eyebrow = document.getElementById("drawerEyebrow");
  els.statusPicker = document.getElementById("dStatus");
  els.priorityPicker = document.getElementById("dPriority");

  document.getElementById("drawerClose").addEventListener("click", () => close());
  scrim.addEventListener("click", () => close());
  cancelBtn.addEventListener("click", () => close());
  saveBtn.addEventListener("click", () => createTask());

  deleteBtn.addEventListener("click", handleDelete);

  els.statusPicker.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-status]");
    if (!btn || !current) return;
    const status = btn.dataset.status;
    if (status === current.status) return;
    current.status = status;
    paintStatus();
    persist({ status });
  });

  els.priorityPicker.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-priority]");
    if (!btn || !current) return;
    const priority = btn.dataset.priority;
    if (priority === current.priority) return;
    current.priority = priority;
    paintPriority();
    persist({ priority });
  });

  titleEl.addEventListener("input", () => {
    autoGrow(titleEl);
    scheduleTitleSave();
  });

  titleEl.addEventListener("blur", () => {
    flushTitleSave();
    if (current && !isNew && !titleEl.value.trim()) {
      titleEl.value = originalTitle;
      autoGrow(titleEl);
      toast("标题不能为空，已恢复", { error: true });
    }
  });

  titleEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      titleEl.blur();
    }
  });

  dueEl.addEventListener("change", () => {
    if (!current) return;
    current.due_date = dueEl.value || null;
    persist({ due_date: current.due_date });
  });

  document.getElementById("dDueQuick").addEventListener("click", () => {
    if (!current) return;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    dueEl.value = value;
    current.due_date = value;
    persist({ due_date: value });
  });

  document.getElementById("dDueClear").addEventListener("click", () => {
    if (!current) return;
    dueEl.value = "";
    current.due_date = null;
    persist({ due_date: null });
  });

  tagInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addTag(tagInput.value);
      tagInput.value = "";
    } else if (event.key === "Backspace" && !tagInput.value && current?.tags?.length) {
      removeTag(current.tags[current.tags.length - 1]);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      tagInput.blur();
    }
  });

  suggestEl.addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (btn) addTag(btn.dataset.tag);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("is-open")) {
      close();
    }
  });
}

/* --------------------------------------------------------------------------
   打开 / 关闭
   -------------------------------------------------------------------------- */
export function open(task, preset = {}) {
  deleteArmed = false;
  paintDelete();

  if (task) {
    current = { ...task, tags: [...(task.tags || [])] };
    isNew = false;
    originalTitle = task.title;
  } else {
    current = {
      title: "",
      status: preset.status || "todo",
      priority: preset.priority || "medium",
      due_date: preset.due_date || null,
      tags: [],
    };
    isNew = true;
    originalTitle = "";
  }

  fill();
  show();
  requestAnimationFrame(() => autoGrow(titleEl));

  if (isNew) {
    titleEl.focus();
  }
}

export function close() {
  flushTitleSave();
  drawer.classList.remove("is-open");
  drawer.setAttribute("aria-hidden", "true");
  scrim.classList.remove("is-open");
  setTimeout(() => {
    if (!drawer.classList.contains("is-open")) {
      scrim.hidden = true;
      drawer.hidden = true;
    }
  }, 260);
  current = null;
}

export function isOpen() {
  return drawer?.classList.contains("is-open") || false;
}

export function setTags(tags) {
  allTags = tags || [];
  if (current) renderSuggest();
}

function show() {
  drawer.hidden = false;
  scrim.hidden = false;
  // 强制一次重排，保证过渡动画生效
  void drawer.offsetWidth;
  drawer.classList.add("is-open");
  scrim.classList.add("is-open");
  drawer.setAttribute("aria-hidden", "false");
}

function fill() {
  const task = current;
  titleEl.value = task.title;
  // 抽屉处于 hidden 时 scrollHeight 为 0，会把标题框压扁，等显示后再量
  if (!drawer.hidden) autoGrow(titleEl);
  dueEl.value = task.due_date || "";

  els.eyebrow.textContent = isNew ? "新建任务" : `任务 #${task.id}`;
  saveBtn.hidden = !isNew;
  cancelBtn.hidden = !isNew;
  deleteBtn.hidden = isNew;
  saveStateEl.classList.remove("is-visible");

  paintStatus();
  paintPriority();
  renderChips();
  renderSuggest();
  renderMeta();
}

function paintStatus() {
  els.statusPicker.querySelectorAll("[data-status]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.status === current?.status);
  });
}

function paintPriority() {
  els.priorityPicker.querySelectorAll("[data-priority]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.priority === current?.priority);
  });
}

function renderMeta() {
  if (isNew || !current?.id) {
    metaEl.textContent = "填写标题即可创建，创建后每次修改都会自动保存。";
    return;
  }
  metaEl.replaceChildren(
    el("div", null, `创建于 ${formatDateTime(current.created_at)}`),
    el("div", null, `最近更新 ${formatDateTime(current.updated_at)}`)
  );
}

/* --------------------------------------------------------------------------
   标签
   -------------------------------------------------------------------------- */
function renderChips() {
  chipsEl.replaceChildren(
    ...(current?.tags || []).map((name) => {
      const chip = el("span", "tag-chip", name);
      chip.setAttribute("style", tagStyle(name));
      const remove = el("button");
      remove.type = "button";
      remove.setAttribute("aria-label", `移除标签 ${name}`);
      remove.appendChild(icon("close"));
      remove.addEventListener("click", () => removeTag(name));
      chip.appendChild(remove);
      return chip;
    })
  );
}

function renderSuggest() {
  const chosen = new Set((current?.tags || []).map((t) => t.toLowerCase()));
  const candidates = allTags
    .filter((tag) => !chosen.has(tag.toLowerCase()))
    .slice(0, 8);

  suggestEl.replaceChildren(
    ...candidates.map((tag) => {
      const btn = el("button", null, `# ${tag}`);
      btn.type = "button";
      btn.dataset.tag = tag;
      return btn;
    })
  );
}

function addTag(raw) {
  const name = (raw || "").trim().slice(0, 24);
  if (!name || !current) return;
  if (current.tags.length >= 8) {
    toast("最多 8 个标签", { error: true });
    return;
  }
  if (current.tags.some((tag) => tag.toLowerCase() === name.toLowerCase())) {
    tagInput.value = "";
    return;
  }
  current.tags.push(name);
  renderChips();
  renderSuggest();
  persist({ tags: current.tags });
  tagInput.value = "";
}

function removeTag(name) {
  if (!current) return;
  current.tags = current.tags.filter((tag) => tag !== name);
  renderChips();
  renderSuggest();
  persist({ tags: current.tags });
}

/* --------------------------------------------------------------------------
   保存
   -------------------------------------------------------------------------- */
const scheduleTitleSave = debounce(() => {
  if (!current || isNew) return;
  const title = titleEl.value.trim();
  if (!title || title === originalTitle) return;
  originalTitle = title;
  current.title = title;
  persist({ title });
}, 450);

function flushTitleSave() {
  if (!current || isNew) return;
  scheduleTitleSave.flush();
}

async function persist(patch) {
  if (isNew || !current?.id) return;
  try {
    const updated = await api.update(current.id, patch);
    current = { ...updated, tags: [...(updated.tags || [])] };
    originalTitle = updated.title;
    markSaved();
    renderMeta();
    callbacks.onUpdated(updated);
  } catch (error) {
    toast(error.message, { error: true });
  }
}

function markSaved() {
  clearTimeout(savedTimer);
  saveStateEl.textContent = "已保存";
  saveStateEl.classList.add("is-visible");
  savedTimer = setTimeout(() => saveStateEl.classList.remove("is-visible"), 1500);
}

async function createTask() {
  const title = titleEl.value.trim();
  if (!title) {
    titleEl.focus();
    toast("先给任务起个标题吧", { error: true });
    return;
  }
  saveBtn.disabled = true;
  try {
    const task = await api.create({
      title,
      status: current.status,
      priority: current.priority,
      due_date: current.due_date,
      tags: current.tags,
    });
    current = { ...task, tags: [...(task.tags || [])] };
    isNew = false;
    originalTitle = task.title;
    fill();
    markSaved();
    callbacks.onCreated(task);
  } catch (error) {
    toast(error.message, { error: true });
  } finally {
    saveBtn.disabled = false;
  }
}

/* --------------------------------------------------------------------------
   删除（两步确认）
   -------------------------------------------------------------------------- */
function paintDelete() {
  deleteBtn.classList.toggle("is-armed", deleteArmed);
  deleteBtn.querySelector("span").textContent = deleteArmed ? "再点一次确认删除" : "删除任务";
}

function handleDelete() {
  if (!current || isNew) return;
  if (!deleteArmed) {
    deleteArmed = true;
    paintDelete();
    setTimeout(() => {
      if (!deleteArmed) return;
      deleteArmed = false;
      paintDelete();
    }, 3000);
    return;
  }
  const id = current.id;
  api
    .remove(id)
    .then(() => {
      close();
      callbacks.onDeleted(id);
      toast("任务已删除");
    })
    .catch((error) => toast(error.message, { error: true }));
}
