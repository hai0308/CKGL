const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    keyword: "",
    items: [],
    loading: false,
    canManage: false,
    canStock: false,
    showInactive: false,
  },

  onShow() {
    if (!ensureLogin()) return;
    const app = getApp();
    this.setData({
      canManage: app.hasRole(["admin"]),
      canStock: app.hasRole(["admin", "staff"]),
    });
    this.loadItems();
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  async loadItems() {
    this.setData({ loading: true });
    try {
      const data = await call("item", {
        action: "list",
        keyword: this.data.keyword,
        includeInactive: this.data.showInactive,
      });
      this.setData({ items: data.items });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  addItem() {
    wx.navigateTo({ url: "/pages/item-edit/index" });
  },

  toggleShowInactive() {
    this.setData({ showInactive: !this.data.showInactive });
    this.loadItems();
  },

  editItem(e) {
    wx.navigateTo({ url: `/pages/item-edit/index?id=${e.currentTarget.dataset.id}` });
  },

  stockIn(e) {
    wx.navigateTo({ url: `/pages/stock-in/index?id=${e.currentTarget.dataset.id}` });
  },

  stockOut(e) {
    wx.navigateTo({ url: `/pages/stock-out/index?id=${e.currentTarget.dataset.id}` });
  },

  stockCheck(e) {
    wx.navigateTo({ url: `/pages/stock-check/index?id=${e.currentTarget.dataset.id}` });
  },

  toggleActive(e) {
    const id = e.currentTarget.dataset.id;
    const index = Number(e.currentTarget.dataset.index);
    const current = this.data.items[index] || {};
    const active = current.active === false;
    wx.showModal({
      title: active ? "启用物料" : "停用物料",
      content: active ? "启用后该物料可继续入库、出库和盘点。" : "停用后该物料会从默认列表、低库存和库存操作中隐藏，历史流水仍保留。",
      confirmText: active ? "启用" : "停用",
      confirmColor: active ? "#1F7A5B" : "#B84040",
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call("item", {
            action: "setActive",
            id,
            active,
          });
          toast(active ? "已启用" : "已停用", "success");
          this.loadItems();
        } catch (err) {
          toast(err.message || "操作失败");
        }
      },
    });
  },

  goScan() {
    wx.navigateTo({ url: "/pages/scan/index" });
  },
});
