const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    code: "",
    item: null,
    canStock: false,
  },

  onLoad() {
    if (!ensureLogin()) return;
    const app = getApp();
    this.setData({ canStock: app.hasRole(["admin", "staff"]) });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value });
  },

  scan() {
    wx.scanCode({
      onlyFromCamera: false,
      success: (res) => {
        this.setData({ code: res.result });
        this.findItem();
      },
    });
  },

  async findItem() {
    if (!this.data.code) {
      toast("请输入物料编码");
      return;
    }
    try {
      const data = await call("item", {
        action: "getByCode",
        code: this.data.code,
      });
      this.setData({ item: data.item });
    } catch (err) {
      this.setData({ item: null });
      toast(err.message || "未找到物料");
    }
  },

  stockIn() {
    wx.navigateTo({ url: `/pages/stock-in/index?id=${this.data.item._id}` });
  },

  stockOut() {
    wx.navigateTo({ url: `/pages/stock-out/index?id=${this.data.item._id}` });
  },
});
