const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    itemId: "",
    code: "",
    item: null,
    actualQty: "",
    remark: "库存盘点",
    loading: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin"])) {
      toast("只有管理员可以盘点库存");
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
        actualQty: String(data.item.stock || 0),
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
        actualQty: String(data.item.stock || 0),
      });
    } catch (err) {
      toast(err.message || "未找到物料");
    }
  },

  async submit() {
    if (!this.data.itemId) {
      toast("请选择物料");
      return;
    }
    const actualQty = Number(this.data.actualQty);
    if (Number.isNaN(actualQty) || actualQty < 0) {
      toast("实际库存不能小于 0");
      return;
    }
    this.setData({ loading: true });
    try {
      const result = await call("stock", {
        action: "check",
        itemId: this.data.itemId,
        actualQty,
        remark: this.data.remark,
      });
      const typeText = result.type === "gain" ? "盘盈" : "盘亏";
      toast(`${typeText} ${result.quantity}`, "success");
      wx.navigateBack();
    } catch (err) {
      toast(err.message || "盘点失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
