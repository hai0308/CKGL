const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    id: "",
    order: null,
    receiveLines: [],
    remark: "",
    loading: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin", "staff"])) {
      toast("无到货入库权限");
      wx.navigateBack();
      return;
    }
    this.setData({ id: options.id || "" });
    this.loadOrder();
  },

  async loadOrder() {
    this.setData({ loading: true });
    try {
      const data = await call("purchase", {
        action: "get",
        id: this.data.id,
      });
      const order = data.order;
      const receiveLines = (order.items || []).map((line, index) => ({
        index,
        itemCode: line.itemCode,
        itemName: line.itemName,
        spec: line.spec,
        unit: line.unit,
        quantity: line.quantity,
        receivedQty: line.receivedQty || 0,
        remainingQty: line.remainingQty,
        receiveQty: "",
      }));
      this.setData({ order, receiveLines });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  onQtyInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({
      [`receiveLines[${index}].receiveQty`]: e.detail.value,
    });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  fillRemaining(e) {
    const index = Number(e.currentTarget.dataset.index);
    const line = this.data.receiveLines[index];
    this.setData({
      [`receiveLines[${index}].receiveQty`]: String(line.remainingQty || 0),
    });
  },

  async submit() {
    const items = this.data.receiveLines
      .map((line) => ({
        index: line.index,
        quantity: Number(line.receiveQty || 0),
      }))
      .filter((line) => line.quantity > 0);
    if (!items.length) {
      toast("请填写本次到货数量");
      return;
    }
    this.setData({ loading: true });
    try {
      await call("purchase", {
        action: "receive",
        id: this.data.id,
        items,
        remark: this.data.remark,
      });
      toast("到货入库成功", "success");
      wx.navigateBack();
    } catch (err) {
      toast(err.message || "到货失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
