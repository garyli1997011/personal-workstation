/** 看板视图：列渲染、快速添加、指针拖拽排序。 */

import {
  STATUSES,
  STATUS_LABEL,
  PRIORITY_LABEL,
  dueInfo,
  el,
  icon,
  tagStyle,
} from "./ui.js?v=20261201";

let boardEl = null;
let viewEl = null;
let callbacks = { onOpen: () => {}, onMove: () => {}, onQuickAdd: () => {}, onViewAll: () => {} };
let isFiltered = false;

// 已完成列只展示最近几条，完整列表走归档
const DONE_PREVIEW = 5;
let dragState = null;
let suppressClick = false;

const EMPTY_HINT = {
  backlog: "想法和待排期的事先放这里",
  todo: "把任务拖到这里",
  doing: "正在做的事",
  blocked: "暂时卡住的任务",
  done: "完成的任务会留在这里",
};

export function init(options) {
  callbacks = { ...callbacks, ...options };
  boardEl = document.getElementById("board");
  viewEl = document.getElementById("boardView");
  boardEl.addEventListener("scroll", updateScrollHint, { passive: true });
  window.addEventListener("resize", updateScrollHint);
  boardEl.addEventListener("pointerdown", handlePointerDown);
  boardEl.addEventListener("click", handleClick);
  boardEl.addEventListener("keydown", handleKeydown);
  boardEl.addEventListener("dragstart", (event) => event.preventDefault());
}

/* --------------------------------------------------------------------------
   渲染
   -------------------------------------------------------------------------- */
export function render(tasks, options = {}) {
  if (!boardEl) return;
  isFiltered = Boolean(options.filtered);
  const scrollLeft = boardEl.scrollLeft;
  const isRerender = Boolean(boardEl.querySelector(".card"));
  const grouped = Object.fromEntries(STATUSES.map((s) => [s.key, []]));
  tasks.forEach((task) => {
    (grouped[task.status] || grouped.todo).push(task);
  });

  const fragment = document.createDocumentFragment();
  STATUSES.forEach(({ key, label }) => {
    const column = el("section", "column");
    column.dataset.status = key;

    const head = el("header", "column-head");
    head.appendChild(el("span", "column-dot"));
    head.appendChild(el("h2", "column-name", label));
    head.appendChild(el("span", "column-count", String(grouped[key].length)));

    const addBtn = el("button", "column-add");
    addBtn.type = "button";
    addBtn.dataset.add = key;
    addBtn.title = `在「${label}」新建任务`;
    addBtn.setAttribute("aria-label", `在${label}列新建任务`);
    addBtn.appendChild(icon("plus"));
    head.appendChild(addBtn);
    column.appendChild(head);

    const all = grouped[key];
    const isDone = key === "done";
    const ordered = isDone
      ? all.slice().sort((a, b) => completedKey(b).localeCompare(completedKey(a)))
      : all.slice().sort((a, b) => a.position - b.position);
    const shown = isDone ? ordered.slice(0, DONE_PREVIEW) : ordered;

    const cards = el("div", "cards");
    cards.dataset.cards = key;
    shown.forEach((task) => cards.appendChild(createCard(task)));

    if (all.length === 0) {
      cards.appendChild(createEmptyHint(key));
    } else if (isDone) {
      const more = el("button", "column-more", isFiltered ? "打开归档查看全部" : `查看全部 ${all.length} 个`);
      more.type = "button";
      more.dataset.viewAll = "1";
      cards.appendChild(more);
    }

    column.appendChild(cards);
    fragment.appendChild(column);
  });

  boardEl.replaceChildren(fragment);
  boardEl.classList.toggle("no-anim", isRerender);
  boardEl.scrollLeft = scrollLeft;
  requestAnimationFrame(updateScrollHint);
}

/** 右侧还有列时给一点渐隐提示，避免以为看板到边了 */
function updateScrollHint() {
  if (!viewEl || !boardEl) return;
  const remaining = boardEl.scrollWidth - boardEl.clientWidth - boardEl.scrollLeft;
  viewEl.classList.toggle("has-more-right", remaining > 6);
}

function completedKey(task) {
  return task.completed_at || task.updated_at || "";
}

function createCard(task) {
  const card = el("div", "card");
  card.dataset.id = String(task.id);
  card.dataset.priority = task.priority;
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `${task.title}，${PRIORITY_LABEL[task.priority] || "中"}优先级`);
  if (task.status === "done") card.classList.add("is-done");

  card.appendChild(el("span", "card-title", task.title));

  const foot = el("div", "card-foot");

  if (task.priority === "urgent" || task.priority === "high") {
    const chip = el("span", "prio-chip", PRIORITY_LABEL[task.priority]);
    chip.dataset.p = task.priority;
    foot.appendChild(chip);
  }

  if (task.tags && task.tags.length) {
    const tags = el("div", "card-tags");
    task.tags.slice(0, 3).forEach((name) => {
      const tag = el("span", "tag", name);
      tag.setAttribute("style", tagStyle(name));
      tags.appendChild(tag);
    });
    if (task.tags.length > 3) {
      tags.appendChild(el("span", "tag", `+${task.tags.length - 3}`));
    }
    foot.appendChild(tags);
  }

  const due = dueInfo(task.due_date, task.status);
  if (due) {
    const chip = el("span", `due is-${due.tone}`);
    chip.appendChild(icon("calendar"));
    chip.appendChild(el("span", null, due.text));
    foot.appendChild(chip);
  }

  if (foot.childNodes.length) card.appendChild(foot);
  return card;
}

function createEmptyHint(status) {
  const hint = el("div", "column-empty");
  hint.appendChild(icon("inbox"));
  hint.appendChild(el("span", null, EMPTY_HINT[status] || "暂无任务"));
  return hint;
}

/* --------------------------------------------------------------------------
   交互：点击 / 键盘 / 快速添加
   -------------------------------------------------------------------------- */
function handleClick(event) {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  const more = event.target.closest("[data-view-all]");
  if (more) {
    event.preventDefault();
    callbacks.onViewAll();
    return;
  }

  const addBtn = event.target.closest("[data-add]");
  if (addBtn) {
    event.preventDefault();
    openQuickAdd(addBtn.dataset.add);
    return;
  }

  if (event.target.closest(".quick-add")) return;

  const card = event.target.closest(".card");
  if (card && boardEl.contains(card)) {
    callbacks.onOpen(Number(card.dataset.id));
  }
}

function handleKeydown(event) {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".card");
  if (!card) return;
  event.preventDefault();
  callbacks.onOpen(Number(card.dataset.id));
}

function openQuickAdd(status) {
  const column = boardEl.querySelector(`.column[data-status="${status}"]`);
  if (!column) return;
  const cards = column.querySelector(".cards");

  const existing = column.querySelector(".quick-add");
  if (existing) {
    existing.querySelector("textarea").focus();
    return;
  }

  const form = el("div", "quick-add");
  const textarea = document.createElement("textarea");
  textarea.rows = 2;
  textarea.placeholder = `在「${STATUS_LABEL[status]}」新建任务，回车保存`;
  textarea.maxLength = 200;
  form.appendChild(textarea);

  const hint = el("div", "quick-add-hint");
  hint.appendChild(el("span", null, "Enter 创建 · Esc 取消"));
  form.appendChild(hint);

  cards.prepend(form);
  textarea.focus();
  cards.scrollTop = 0;

  let settled = false;
  const close = () => {
    if (settled) return;
    settled = true;
    form.remove();
  };

  const submit = () => {
    if (settled) return;
    const title = textarea.value.trim();
    if (!title) {
      close();
      return;
    }
    settled = true;
    form.remove();
    callbacks.onQuickAdd(title, status);
  };

  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });

  textarea.addEventListener("blur", () => {
    // 失焦时：有内容就保存，没内容就收起
    setTimeout(() => {
      if (settled) return;
      if (textarea.value.trim()) submit();
      else close();
    }, 120);
  });
}

/* --------------------------------------------------------------------------
   拖拽：指针事件 + 浮动克隆 + 占位符
   -------------------------------------------------------------------------- */
function handlePointerDown(event) {
  if (event.button !== 0 || dragState) return;
  if (event.target.closest(".quick-add")) return;
  if (event.target.closest("button")) return;

  const card = event.target.closest(".card");
  if (!card || !boardEl.contains(card)) return;

  const rect = card.getBoundingClientRect();
  const state = {
    card,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    width: rect.width,
    height: rect.height,
    started: false,
    ghost: null,
    column: null,
    pointerX: event.clientX,
    pointerY: event.clientY,
    raf: null,
    cleanup: null,
  };
  dragState = state;

  const onMove = (moveEvent) => {
    state.pointerX = moveEvent.clientX;
    state.pointerY = moveEvent.clientY;
    if (!state.started) {
      if (Math.hypot(moveEvent.clientX - state.startX, moveEvent.clientY - state.startY) < 6) {
        return;
      }
      beginDrag(state);
    }
    updateDrag(state);
  };

  const onUp = () => {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    if (state.started) finishDrag(state);
    dragState = null;
  };

  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
  document.addEventListener("pointercancel", onUp);
}

function beginDrag(state) {
  state.started = true;
  const { card } = state;

  // 空列提示会在拖拽期间消失，落位后重新渲染即可恢复
  boardEl.querySelectorAll(".column-empty").forEach((node) => node.remove());

  const ghost = card.cloneNode(true);
  ghost.classList.add("drag-ghost");
  ghost.removeAttribute("tabindex");
  ghost.style.width = `${state.width}px`;
  ghost.style.left = `${state.pointerX - state.offsetX}px`;
  ghost.style.top = `${state.pointerY - state.offsetY}px`;
  document.body.appendChild(ghost);

  card.classList.add("drag-source");
  card.classList.add("drop-placeholder");
  document.body.classList.add("is-dragging");
  state.ghost = ghost;
  state.column = card.closest(".column");
  state.column?.classList.add("is-drop-target");

  state.raf = requestAnimationFrame(() => autoScroll(state));
}

function updateDrag(state) {
  if (!state.started || !state.ghost) return;

  state.ghost.style.left = `${state.pointerX - state.offsetX}px`;
  state.ghost.style.top = `${state.pointerY - state.offsetY}px`;

  const under = document.elementFromPoint(state.pointerX, state.pointerY);
  const column = under?.closest(".column");
  if (!column) return; // 指针移出看板时保持原位

  if (state.column !== column) {
    state.column?.classList.remove("is-drop-target");
    column.classList.add("is-drop-target");
    state.column = column;
  }

  const container = column.querySelector(".cards");
  if (!container) return;

  const siblings = [...container.querySelectorAll(".card")].filter(
    (node) => node !== state.card
  );
  let before = null;
  for (const node of siblings) {
    const rect = node.getBoundingClientRect();
    if (state.pointerY < rect.top + rect.height / 2) {
      before = node;
      break;
    }
  }

  if (before) {
    if (state.card.nextElementSibling !== before) container.insertBefore(state.card, before);
  } else if (container.lastElementChild !== state.card) {
    container.appendChild(state.card);
  }
}

function finishDrag(state) {
  const { card } = state;
  const column = card.closest(".column");
  const status = column?.dataset.status;
  const next = card.nextElementSibling;
  const beforeId = next && next.classList.contains("card") ? Number(next.dataset.id) : null;

  state.ghost?.remove();
  card.classList.remove("drag-source", "drop-placeholder");
  document.body.classList.remove("is-dragging");
  boardEl.querySelectorAll(".column.is-drop-target").forEach((node) =>
    node.classList.remove("is-drop-target")
  );
  cancelAnimationFrame(state.raf);

  // 拖拽结束后浏览器通常还会补发一次 click，屏蔽掉以免误开抽屉；
  // 用定时器兜底，避免极端情况下标志位残留吞掉下一次正常点击。
  suppressClick = true;
  setTimeout(() => {
    suppressClick = false;
  }, 60);

  // 落位后由上层用服务端数据重绘，这里只负责把意图传出去
  if (status) callbacks.onMove(Number(card.dataset.id), status, beforeId);
}

function autoScroll(state) {
  if (!state.started) return;
  const rect = boardEl.getBoundingClientRect();
  const edge = 70;
  const speed = 16;
  if (state.pointerX < rect.left + edge) boardEl.scrollLeft -= speed;
  else if (state.pointerX > rect.right - edge) boardEl.scrollLeft += speed;
  if (state.pointerY < rect.top + 40) {
    const container = state.column?.querySelector(".cards");
    if (container) container.scrollTop -= speed;
  } else if (state.pointerY > rect.bottom - 40) {
    const container = state.column?.querySelector(".cards");
    if (container) container.scrollTop += speed;
  }
  state.raf = requestAnimationFrame(() => autoScroll(state));
}
