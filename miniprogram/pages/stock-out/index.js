const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    itemId: "",
    code: "",
    item: null,
    quantity: "",
    remark: "",
    loading: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin", "staff"])) {
      toast("无出库权限");
      wx.navigateBack();
      return;
    }
    if (options.id) {
      this.setData({ itemId: options.id });
      this.loadItem(options.id);
    }
  },

  async loadItem(id) {
    try {
      const data = await call("item", { action: "get", id });
      this.setData({
        item: data.item,
        itemId: data.item._id,
        code: data.item.code,
      });
    } catch (err) {
      toast(err.message || "加载物料失败");
    }
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  scan() {
    wx.scanCode({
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
      this.setData({
        item: data.item,
        itemId: data.item._id,
      });
    } catch (err) {
      toast(err.message || "未找到物料");
    }
  },

  async submit() {
    const quantity = Number(this.data.quantity);
    if (!this.data.itemId) {
      toast("请选择物料");
      return;
    }
    if (quantity <= 0) {
      toast("数量必须大于 0");
      return;
    }
    if (this.data.item && quantity > Number(this.data.item.stock || 0)) {
      toast("库存不足");
      return;
    }
    this.setData({ loading: true });
    try {
      await call("stock", {
        action: "out",
        itemId: this.data.itemId,
        quantity,
        remark: this.data.remark,
      });
      toast("出库成功", "success");
      wx.navigateBack();
    } catch (err) {
      toast(err.message || "出库失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
