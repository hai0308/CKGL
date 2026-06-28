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

function requireAdmin(user) {
  if (user.role !== "admin") throw new Error("权限不足");
}

function getCollection(type) {
  if (type === "supplier") return "suppliers";
  if (type === "location") return "locations";
  throw new Error("未知基础资料类型");
}

exports.main = async (event = {}) => {
  try {
    const user = await getCurrentUser();
    const action = event.action || "list";
    const collectionName = getCollection(event.type);
    const collection = db.collection(collectionName);

    if (action === "list") {
      const res = await collection.orderBy("name", "asc").limit(200).get();
      return ok({ rows: res.data });
    }

    if (action === "save") {
      requireAdmin(user);
      const now = new Date();
      const row = {
        name: String(event.row && event.row.name || "").trim(),
        code: String(event.row && event.row.code || "").trim(),
        contact: String(event.row && event.row.contact || "").trim(),
        remark: String(event.row && event.row.remark || "").trim(),
        updatedAt: now,
      };
      if (!row.name) throw new Error("名称必填");

      if (event.id) {
        await collection.doc(event.id).update({ data: row });
        return ok({ id: event.id });
      }

      row.createdAt = now;
      const addRes = await collection.add({ data: row });
      return ok({ id: addRes._id });
    }

    throw new Error("未知操作");
  } catch (err) {
    return { success: false, message: err.message || "基础资料操作失败" };
  }
};
