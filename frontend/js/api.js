/** 后端 API 封装：统一错误信息，方便上层 toast 提示。 */

const BASE = "/api";

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(BASE + path, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch (error) {
    throw new Error("无法连接后端，请确认服务是否在运行");
  }

  if (!response.ok) {
    let detail = `请求失败（${response.status}）`;
    try {
      const data = await response.json();
      if (typeof data.detail === "string") {
        detail = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        // FastAPI 校验错误
        detail = data.detail[0].msg.replace(/^Value error,\s*/, "");
      }
    } catch (_) {
      /* 忽略解析失败 */
    }
    throw new Error(detail);
  }

  if (response.status === 204) return null;
  return response.json();
}

export const api = {
  list() {
    return request("/tasks");
  },
  create(payload) {
    return request("/tasks", { method: "POST", body: JSON.stringify(payload) });
  },
  update(id, payload) {
    return request(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
  },
  remove(id) {
    return request(`/tasks/${id}`, { method: "DELETE" });
  },
  move(id, status, index) {
    return request(`/tasks/${id}/move`, {
      method: "POST",
      body: JSON.stringify({ status, index }),
    });
  },
};
