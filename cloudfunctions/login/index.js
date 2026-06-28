const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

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
    name: user.name,
    role: user.role,
    active: user.active !== false,
    createdAt: user.createdAt,
    createdAtText: formatTime(user.createdAt),
  };
}

exports.main = async () => {
  try {
    const { OPENID } = cloud.getWXContext();
    const users = db.collection("users");
    const userRes = await users.where({ openid: OPENID }).limit(1).get();

    if (userRes.data.length > 0) {
      const user = userRes.data[0];
      if (user.active === false) {
        return { success: false, message: "账号已停用，请联系管理员" };
      }
      await users.doc(user._id).update({
        data: { lastLoginAt: new Date() },
      });
      return ok(publicUser(user));
    }

    const total = await users.count();
    const isFirstUser = total.total === 0;
    const now = new Date();
    const user = {
      openid: OPENID,
      name: isFirstUser ? "系统管理员" : "内部用户",
      role: isFirstUser ? "admin" : "viewer",
      active: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
    const addRes = await users.add({ data: user });
    user._id = addRes._id;

    await db.collection("operation_logs").add({
      data: {
        action: "user_login_create",
        operatorOpenid: OPENID,
        operatorName: user.name,
        detail: isFirstUser ? "创建首个管理员账号" : "创建查看账号",
        createdAt: now,
      },
    });

    return ok(publicUser(user));
  } catch (err) {
    return { success: false, message: err.message || "登录失败" };
  }
};
