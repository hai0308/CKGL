const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const ROLE_NAMES = {
  admin: "管理员",
  staff: "仓库人员",
  viewer: "查看人员",
};

function ok(data) {
  return { success: true, data };
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (num) => String(num).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function publicUser(user) {
  return {
    _id: user._id,
    openid: user.openid,
    name: user.name || "内部用户",
    role: user.role || "viewer",
    roleName: ROLE_NAMES[user.role] || user.role || "查看人员",
    active: user.active !== false,
    createdAt: user.createdAt || null,
    createdAtText: formatTime(user.createdAt),
    lastLoginAt: user.lastLoginAt || null,
    lastLoginAtText: formatTime(user.lastLoginAt),
  };
}

async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext();
  const res = await db.collection("users").where({ openid: OPENID }).limit(1).get();
  if (!res.data.length || res.data[0].active === false) {
    throw new Error("请先登录或联系管理员启用账号");
  }
  return res.data[0];
}

function requireAdmin(user) {
  if (user.role !== "admin") throw new Error("只有管理员可以管理用户");
}

async function addLog(user, action, targetId, detail) {
  await db.collection("operation_logs").add({
    data: {
      action,
      operatorOpenid: user.openid,
      operatorName: user.name,
      targetId,
      detail,
      createdAt: new Date(),
    },
  });
}

async function list() {
  const res = await db.collection("users").orderBy("createdAt", "asc").limit(1000).get();
  return ok({ users: res.data.map(publicUser) });
}

function normalizeUpdate(event) {
  const data = {};
  if (Object.prototype.hasOwnProperty.call(event, "name")) {
    const name = String(event.name || "").trim();
    if (!name) throw new Error("姓名不能为空");
    data.name = name.slice(0, 20);
  }

  if (Object.prototype.hasOwnProperty.call(event, "role")) {
    const role = String(event.role || "");
    if (!ROLE_NAMES[role]) throw new Error("角色不正确");
    data.role = role;
  }

  if (Object.prototype.hasOwnProperty.call(event, "active")) {
    data.active = event.active !== false;
  }

  if (!Object.keys(data).length) throw new Error("没有要更新的内容");
  data.updatedAt = new Date();
  return data;
}

async function ensureCanUpdateTarget(currentUser, target, data) {
  if (target.openid === currentUser.openid && data.active === false) {
    throw new Error("不能停用自己的账号");
  }

  if (target.role === "admin" && data.active === false) {
    const adminCount = await db.collection("users").where({
      role: "admin",
      active: _.neq(false),
      _id: _.neq(target._id),
    }).count();
    if (adminCount.total === 0) {
      throw new Error("至少保留一个可用管理员");
    }
  }

  if (target.openid === currentUser.openid && data.role && data.role !== "admin") {
    const adminCount = await db.collection("users").where({
      role: "admin",
      active: _.neq(false),
      openid: _.neq(currentUser.openid),
    }).count();
    if (adminCount.total === 0) {
      throw new Error("至少保留一个可用管理员");
    }
  }

  if (target.role === "admin" && data.role && data.role !== "admin") {
    const adminCount = await db.collection("users").where({
      role: "admin",
      active: _.neq(false),
      _id: _.neq(target._id),
    }).count();
    if (adminCount.total === 0) {
      throw new Error("至少保留一个可用管理员");
    }
  }
}

async function update(event, currentUser) {
  if (!event.id) throw new Error("缺少用户 ID");
  const targetRes = await db.collection("users").doc(event.id).get();
  const target = targetRes.data;
  if (!target) throw new Error("用户不存在");

  const data = normalizeUpdate(event);
  await ensureCanUpdateTarget(currentUser, target, data);
  await db.collection("users").doc(event.id).update({ data });

  const detailParts = [];
  if (data.name) detailParts.push(`姓名改为 ${data.name}`);
  if (data.role) detailParts.push(`角色改为 ${ROLE_NAMES[data.role]}`);
  if (Object.prototype.hasOwnProperty.call(data, "active")) {
    detailParts.push(data.active ? "启用账号" : "停用账号");
  }
  await addLog(currentUser, "user_update", event.id, `更新用户 ${target.name || target.openid}: ${detailParts.join("，")}`);

  const nextRes = await db.collection("users").doc(event.id).get();
  return ok({ user: publicUser(nextRes.data) });
}

exports.main = async (event = {}) => {
  try {
    const currentUser = await getCurrentUser();
    requireAdmin(currentUser);

    const action = event.action || "list";
    if (action === "list") return list(event);
    if (action === "update") return update(event, currentUser);
    throw new Error("未知操作");
  } catch (err) {
    return { success: false, message: err.message || "用户管理操作失败" };
  }
};
