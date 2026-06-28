const { call, toast, ensureLogin } = require("../../utils/cloud");
const exporter = require("../../utils/export");

Page({
  data: {
    id: "",
    order: null,
    loading: false,
    canManage: false,
    canReceive: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    this.setData({
      id: options.id || "",
      canManage: app.hasRole(["admin"]),
      canReceive: app.hasRole(["admin", "staff"]),
    });
  },

  onShow() {
    if (this.data.id) this.loadOrder();
  },

  async loadOrder() {
    if (!this.data.id) return;
    this.setData({ loading: true });
    try {
      const data = await call("purchase", {
        action: "get",
        id: this.data.id,
      });
      this.setData({ order: data.order });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  editOrder() {
    wx.navigateTo({ url: `/pages/purchase-edit/index?id=${this.data.id}` });
  },

  receiveOrder() {
    wx.navigateTo({ url: `/pages/purchase-receive/index?id=${this.data.id}` });
  },

  exportOrder() {
    if (!this.data.order) return;
    exporter.exportPurchaseOrder(this.data.order).catch((err) => toast(err.message || "导出失败"));
  },

  submitOrder() {
    wx.showModal({
      title: "确认下单",
      content: "下单后采购单不能再编辑，只能到货入库或取消。",
      confirmText: "下单",
      confirmColor: "#1F7A5B",
      success: async (res) => {
        if (!res.confirm) return;
        await this.runAction("submit", "已下单");
      },
    });
  },

  cancelOrder() {
    wx.showModal({
      title: "取消采购单",
      content: "取消后采购单不能继续到货入库。",
      confirmText: "取消订单",
      confirmColor: "#B84040",
      success: async (res) => {
        if (!res.confirm) return;
        await this.runAction("cancel", "已取消");
      },
    });
  },

  async runAction(action, message) {
    this.setData({ loading: true });
    try {
      await call("purchase", {
        action,
        id: this.data.id,
      });
      toast(message, "success");
      this.loadOrder();
    } catch (err) {
      toast(err.message || "操作失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
