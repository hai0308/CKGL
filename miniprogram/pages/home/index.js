const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    loading: false,
    stats: {
      itemCount: 0,
      lowStockCount: 0,
      totalQty: 0,
      todayRecords: 0,
    },
    recentRecords: [],
    canStock: false,
    canManage: false,
    userName: "",
    roleName: "",
  },

  onShow() {
    if (!ensureLogin()) return;
    const app = getApp();
    const user = app.globalData.user || {};
    this.setData({
      canStock: app.hasRole(["admin", "staff"]),
      canManage: app.hasRole(["admin"]),
      userName: user.name || "内部用户",
      roleName: app.globalData.roles[user.role] || user.role || "",
    });
    this.loadDashboard();
  },

  async loadDashboard() {
    this.setData({ loading: true });
    try {
      const data = await call("dashboard");
      this.setData({
        stats: data.stats,
        recentRecords: data.recentRecords,
      });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  go(e) {
    const url = e.currentTarget.dataset.url;
    wx.navigateTo({ url });
  },

  goTab(e) {
    const url = e.currentTarget.dataset.url;
    wx.switchTab({ url });
  },
});
