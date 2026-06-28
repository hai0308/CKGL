const { call, toast } = require("../../utils/cloud");

Page({
  data: {
    loading: false,
  },

  onShow() {
    const app = getApp();
    if (app.globalData.user) {
      wx.switchTab({ url: "/pages/home/index" });
    }
  },

  async onLogin() {
    const app = getApp();
    this.setData({ loading: true });
    try {
      const user = await call("login");
      app.setUser(user);
      toast("登录成功", "success");
      wx.switchTab({ url: "/pages/home/index" });
    } catch (err) {
      toast(err.message || "登录失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
