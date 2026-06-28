const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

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

function decorateRecord(record) {
  return Object.assign({}, record, {
    typeLabel: TYPE_LABELS[record.type] || record.type,
    createdAtText: formatTime(record.createdAt),
  });
}

exports.main = async () => {
  try {
    await getCurrentUser();

    const itemsRes = await db.collection("items").limit(1000).get();
    const recordsRes = await db.collection("stock_records").orderBy("createdAt", "desc").limit(5).get();

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayRecords = await db.collection("stock_records").where({
      createdAt: _.gte(startOfDay),
    }).count();

    const items = itemsRes.data.filter((item) => item.active !== false);
    const stats = {
      itemCount: items.length,
      lowStockCount: items.filter((item) => Number(item.stock || 0) <= Number(item.minStock || 0)).length,
      totalQty: items.reduce((sum, item) => sum + Number(item.stock || 0), 0),
      todayRecords: todayRecords.total,
    };

    return ok({
      stats,
      recentRecords: recordsRes.data.map(decorateRecord),
    });
  } catch (err) {
    return { success: false, message: err.message || "首页数据加载失败" };
  }
};
