function call(name, data) {
  return wx.cloud.callFunction({
    name,
    data: data || {},
  }).then((res) => {
    const result = res.result || {};
    if (!result.success) {
      throw new Error(result.message || "云函数调用失败");
    }
    return result.data;
  });
}

function toast(title, icon) {
  wx.showToast({
    title,
    icon: icon || "none",
  });
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (num) => String(num).padStart(2, "0");
  return [
    date.getFullYear(),
    "-",
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    " ",
    pad(date.getHours()),
    ":",
    pad(date.getMinutes()),
  ].join("");
}

function ensureLogin() {
  const app = getApp();
  if (!app.globalData.user) {
    wx.redirectTo({ url: "/pages/login/index" });
    return false;
  }
  return true;
}

module.exports = {
  call,
  toast,
  formatTime,
  ensureLogin,
};
