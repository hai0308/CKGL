const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

function ok(data) {
  return { success: true, data };
}

async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext();
  const res = await db.collection("users").where({ openid: OPENID }).limit(1).get();
  if (!res.data.length || res.data[0].active === false) {
    throw new Error("请先登录或联系管理员启用账号");
  }
  return res.data[0];
}

function requireRole(user, roles) {
  if (roles.indexOf(user.role) === -1) {
    throw new Error("权限不足");
  }
}

function normalizeItem(input, isCreate) {
  const stock = Number(input.stock || 0);
  const minStock = Number(input.minStock || 0);
  const price = Number(input.price || 0);
  return {
    code: String(input.code || "").trim().toUpperCase(),
    name: String(input.name || "").trim(),
    category: String(input.category || "电子元件").trim(),
    model: String(input.model || "").trim(),
    unit: String(input.unit || "pcs").trim(),
    price: price >= 0 ? price : 0,
    stock: isCreate ? stock : undefined,
    minStock: minStock >= 0 ? minStock : 0,
    active: input.active !== false,
    supplierName: String(input.supplierName || "").trim(),
    locationName: String(input.locationName || "").trim(),
    remark: String(input.remark || "").trim(),
    updatedAt: new Date(),
  };
}

function decorateItem(item) {
  return Object.assign({}, item, {
    active: item.active !== false,
    price: Number(item.price || 0),
    isLowStock: Number(item.stock || 0) <= Number(item.minStock || 0),
  });
}

function matchKeyword(item, keyword) {
  if (!keyword) return true;
  const value = keyword.toLowerCase();
  return [item.code, item.name, item.model]
    .map((text) => String(text || "").toLowerCase())
    .some((text) => text.indexOf(value) > -1);
}

async function list(event, user) {
  const keyword = String(event.keyword || "").trim();
  const includeInactive = event.includeInactive === true;
  if (includeInactive) requireRole(user, ["admin"]);
  const res = await db.collection("items").orderBy("code", "asc").limit(1000).get();
  const items = res.data
    .filter((item) => includeInactive || item.active !== false)
    .filter((item) => matchKeyword(item, keyword))
    .map(decorateItem);
  return ok({ items });
}

async function get(event) {
  if (!event.id) throw new Error("缺少物料 ID");
  const res = await db.collection("items").doc(event.id).get();
  return ok({ item: decorateItem(res.data) });
}

async function getByCode(event) {
  const code = String(event.code || "").trim().toUpperCase();
  if (!code) throw new Error("缺少物料编码");
  const res = await db.collection("items").where({ code }).limit(1).get();
  if (!res.data.length) throw new Error("未找到物料");
  if (res.data[0].active === false) throw new Error("物料已停用");
  return ok({ item: decorateItem(res.data[0]) });
}

async function save(event, user) {
  requireRole(user, ["admin"]);

  const isCreate = !event.id;
  const item = normalizeItem(event.item || {}, isCreate);
  if (!item.code || !item.name) throw new Error("物料编码和名称必填");
  if (isCreate && item.stock < 0) throw new Error("初始库存不能小于 0");

  const duplicateRes = await db.collection("items").where({ code: item.code }).limit(2).get();
  const duplicate = duplicateRes.data.find((row) => row._id !== event.id);
  if (duplicate) throw new Error("物料编码已存在");

  const now = new Date();
  if (isCreate) {
    item.createdAt = now;
    const addRes = await db.collection("items").add({ data: item });
    if (Number(item.stock || 0) > 0) {
      await db.collection("stock_records").add({
        data: {
          type: "in",
          itemId: addRes._id,
          itemCode: item.code,
          itemName: item.name,
          itemModel: item.model || "",
          quantity: Number(item.stock || 0),
          beforeQty: 0,
          afterQty: Number(item.stock || 0),
          remark: "初始库存",
          operatorOpenid: user.openid,
          operatorName: user.name,
          operatorRole: user.role,
          createdAt: now,
        },
      });
    }
    await db.collection("operation_logs").add({
      data: {
        action: "item_create",
        operatorOpenid: user.openid,
        operatorName: user.name,
        targetId: addRes._id,
        detail: `新增物料 ${item.code}`,
        createdAt: now,
      },
    });
    return ok({ id: addRes._id });
  }

  delete item.stock;
  await db.collection("items").doc(event.id).update({ data: item });
  await db.collection("operation_logs").add({
    data: {
      action: "item_update",
      operatorOpenid: user.openid,
      operatorName: user.name,
      targetId: event.id,
      detail: `编辑物料 ${item.code}`,
      createdAt: now,
    },
  });
  return ok({ id: event.id });
}

async function lowStock() {
  const res = await db.collection("items").orderBy("code", "asc").limit(1000).get();
  const items = res.data
    .filter((item) => item.active !== false)
    .map(decorateItem)
    .filter((item) => item.isLowStock);
  return ok({ items });
}

async function setActive(event, user) {
  requireRole(user, ["admin"]);
  if (!event.id) throw new Error("缺少物料 ID");
  const active = event.active !== false;
  const itemRes = await db.collection("items").doc(event.id).get();
  const item = itemRes.data;
  if (!item) throw new Error("物料不存在");

  const now = new Date();
  await db.collection("items").doc(event.id).update({
    data: {
      active,
      updatedAt: now,
    },
  });
  await db.collection("operation_logs").add({
    data: {
      action: active ? "item_enable" : "item_disable",
      operatorOpenid: user.openid,
      operatorName: user.name,
      targetId: event.id,
      detail: `${active ? "启用" : "停用"}物料 ${item.code}`,
      createdAt: now,
    },
  });
  return ok({ id: event.id, active });
}

exports.main = async (event = {}) => {
  try {
    const user = await getCurrentUser();
    const action = event.action || "list";
    if (action === "list") return list(event, user);
    if (action === "get") return get(event);
    if (action === "getByCode") return getByCode(event);
    if (action === "save") return save(event, user);
    if (action === "lowStock") return lowStock(event);
    if (action === "setActive") return setActive(event, user);
    throw new Error("未知操作");
  } catch (err) {
    return { success: false, message: err.message || "物料操作失败" };
  }
};
