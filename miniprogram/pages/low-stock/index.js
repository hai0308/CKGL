const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    items: [],
    loading: false,
    canStock: false,
  },

  onShow() {
    if (!ensureLogin()) return;
    const app = getApp();
    this.setData({ canStock: app.hasRole(["admin", "staff"]) });
    this.loadItems();
  },

  async loadItems() {
    this.setData({ loading: true });
    try {
      const data = await call("item", { action: "lowStock" });
      this.setData({ items: data.items });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  stockIn(e) {
    wx.navigateTo({ url: `/pages/stock-in/index?id=${e.currentTarget.dataset.id}` });
  },
});
