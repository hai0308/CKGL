const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    keyword: "",
    statusIndex: 0,
    statusOptions: [
      { key: "", label: "全部" },
      { key: "draft", label: "草稿" },
      { key: "ordered", label: "已下单" },
      { key: "partial", label: "部分到货" },
      { key: "completed", label: "已完成" },
      { key: "canceled", label: "已取消" },
    ],
    orders: [],
    loading: false,
    canManage: false,
  },

  onShow() {
    if (!ensureLogin()) return;
    const app = getApp();
    this.setData({ canManage: app.hasRole(["admin"]) });
    this.loadOrders();
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onStatusChange(e) {
    this.setData({ statusIndex: Number(e.detail.value) });
    this.loadOrders();
  },

  async loadOrders() {
    this.setData({ loading: true });
    try {
      const status = this.data.statusOptions[this.data.statusIndex].key;
      const data = await call("purchase", {
        action: "list",
        keyword: this.data.keyword,
        status,
      });
      this.setData({ orders: data.orders || [] });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  addOrder() {
    wx.navigateTo({ url: "/pages/purchase-edit/index" });
  },

  openOrder(e) {
    wx.navigateTo({ url: `/pages/purchase-detail/index?id=${e.currentTarget.dataset.id}` });
  },
});
