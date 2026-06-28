const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const TYPE_LABELS = {
  in: "入库",
  out: "出库",
  gain: "盘盈",
  loss: "盘亏",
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

function decorateRecord(record) {
  return Object.assign({}, record, {
    typeLabel: TYPE_LABELS[record.type] || record.type,
    createdAtText: formatTime(record.createdAt),
  });
}

function matchKeyword(record, keyword) {
  if (!keyword) return true;
  const value = keyword.toLowerCase();
  return [record.itemCode, record.itemName, record.itemModel]
    .map((text) => String(text || "").toLowerCase())
    .some((text) => text.indexOf(value) > -1);
}

async function changeStock(event, user) {
  const type = event.action;
  if (type === "gain" || type === "loss") {
    requireRole(user, ["admin"]);
  } else {
    requireRole(user, ["admin", "staff"]);
  }

  const quantity = Number(event.quantity || 0);
  if (!event.itemId) throw new Error("缺少物料 ID");
  if (!TYPE_LABELS[type]) throw new Error("未知库存操作");
  if (quantity <= 0) throw new Error("数量必须大于 0");

  const now = new Date();
  const result = await db.runTransaction(async (transaction) => {
    const itemRes = await transaction.collection("items").doc(event.itemId).get();
    const item = itemRes.data;
    if (!item) throw new Error("物料不存在");

    if (item.active === false) throw new Error("物料已停用，不能操作库存");
    const beforeQty = Number(item.stock || 0);
    let afterQty = beforeQty;
    if (type === "in" || type === "gain") afterQty = beforeQty + quantity;
    if (type === "out" || type === "loss") {
      if (beforeQty < quantity) throw new Error("库存不足，禁止提交");
      afterQty = beforeQty - quantity;
    }

    await transaction.collection("items").doc(event.itemId).update({
      data: {
        stock: afterQty,
        updatedAt: now,
      },
    });

    const record = {
      type,
      itemId: event.itemId,
      itemCode: item.code,
      itemName: item.name,
      itemModel: item.model || "",
      quantity,
      beforeQty,
      afterQty,
      remark: String(event.remark || "").trim(),
      operatorOpenid: user.openid,
      operatorName: user.name,
      operatorRole: user.role,
      createdAt: now,
    };

    const recordRes = await transaction.collection("stock_records").add({ data: record });
    await transaction.collection("operation_logs").add({
      data: {
        action: `stock_${type}`,
        operatorOpenid: user.openid,
        operatorName: user.name,
        targetId: event.itemId,
        detail: `${TYPE_LABELS[type]} ${item.code} 数量 ${quantity}`,
        createdAt: now,
      },
    });

    return {
      recordId: recordRes._id,
      beforeQty,
      afterQty,
    };
  });

  return ok(result);
}

async function listRecords(event) {
  const keyword = String(event.keyword || "").trim();
  const type = String(event.type || "").trim();
  const limit = Math.min(Number(event.limit || 200), 1000);
  const res = await db.collection("stock_records").orderBy("createdAt", "desc").limit(limit).get();
  const records = res.data
    .filter((record) => !type || record.type === type)
    .filter((record) => matchKeyword(record, keyword))
    .map(decorateRecord);
  return ok({ records });
}

async function checkStock(event, user) {
  requireRole(user, ["admin"]);
  if (!event.itemId) throw new Error("缺少物料 ID");
  const actualQty = Number(event.actualQty);
  if (Number.isNaN(actualQty) || actualQty < 0) throw new Error("实际库存不能小于 0");

  const now = new Date();
  const result = await db.runTransaction(async (transaction) => {
    const itemRes = await transaction.collection("items").doc(event.itemId).get();
    const item = itemRes.data;
    if (!item) throw new Error("物料不存在");
    if (item.active === false) throw new Error("物料已停用，不能盘点");

    const beforeQty = Number(item.stock || 0);
    if (beforeQty === actualQty) throw new Error("库存一致，无需生成盘点流水");

    const quantity = Math.abs(actualQty - beforeQty);
    const type = actualQty > beforeQty ? "gain" : "loss";

    await transaction.collection("items").doc(event.itemId).update({
      data: {
        stock: actualQty,
        updatedAt: now,
      },
    });

    const record = {
      type,
      itemId: event.itemId,
      itemCode: item.code,
      itemName: item.name,
      itemModel: item.model || "",
      quantity,
      beforeQty,
      afterQty: actualQty,
      remark: String(event.remark || "库存盘点").trim(),
      operatorOpenid: user.openid,
      operatorName: user.name,
      operatorRole: user.role,
      createdAt: now,
    };

    const recordRes = await transaction.collection("stock_records").add({ data: record });
    await transaction.collection("operation_logs").add({
      data: {
        action: `stock_${type}`,
        operatorOpenid: user.openid,
        operatorName: user.name,
        targetId: event.itemId,
        detail: `盘点 ${item.code} ${beforeQty} -> ${actualQty}`,
        createdAt: now,
      },
    });

    return {
      recordId: recordRes._id,
      type,
      beforeQty,
      afterQty: actualQty,
      quantity,
    };
  });

  return ok(result);
}

exports.main = async (event = {}) => {
  try {
    const user = await getCurrentUser();
    const action = event.action || "list";
    if (action === "list") return listRecords(event, user);
    if (action === "check") return checkStock(event, user);
    if (["in", "out", "gain", "loss"].indexOf(action) > -1) return changeStock(event, user);
    throw new Error("未知操作");
  } catch (err) {
    return { success: false, message: err.message || "库存操作失败" };
  }
};
