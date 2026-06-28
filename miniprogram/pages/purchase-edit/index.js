const { call, toast, ensureLogin } = require("../../utils/cloud");

const defaultBuyerInfo = {
  buyerCompanyName: "东莞维诺塑胶电子有限公司",
  buyerAddress: "东莞市常平镇常东路137号凯瑞丰工业园E栋3楼",
  buyerPhone: "0769-82089261",
  buyerFax: "0769-82089260",
};

function pad(num) {
  return String(num).padStart(2, "0");
}

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function emptyLine() {
  return {
    itemId: "",
    itemCode: "",
    itemName: "",
    spec: "",
    unit: "PCS",
    price: "",
    quantity: "",
    amount: 0,
    deliveryDate: "",
    remark: "",
  };
}

function calcAmount(line) {
  const price = Number(line.price || 0);
  const quantity = Number(line.quantity || 0);
  return Math.round(price * quantity * 100) / 100;
}

Page({
  data: {
    id: "",
    loading: false,
    form: {
      orderNo: "",
      supplierName: "",
      supplierCode: "",
      supplierPhone: "",
      supplierFax: "",
      supplierContact: "",
      buyerCompanyName: defaultBuyerInfo.buyerCompanyName,
      buyerAddress: defaultBuyerInfo.buyerAddress,
      buyerPhone: defaultBuyerInfo.buyerPhone,
      buyerFax: defaultBuyerInfo.buyerFax,
      currency: "RMB",
      paymentTerms: "",
      orderDate: "",
      buyerName: "",
      remark: "",
      items: [],
    },
    totalAmount: 0,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin"])) {
      toast("只有管理员可以编辑采购单");
      wx.navigateBack();
      return;
    }
    if (options.id) {
      this.setData({ id: options.id });
      this.loadOrder(options.id);
    } else {
      this.initNewOrder();
    }
  },

  initNewOrder() {
    const app = getApp();
    const user = app.globalData.user || {};
    const orderDate = today();
    this.setData({
      "form.orderNo": "",
      "form.orderDate": orderDate,
      "form.buyerName": user.name || "",
      "form.items": [emptyLine()],
    });
  },

  async loadOrder(id) {
    this.setData({ loading: true });
    try {
      const data = await call("purchase", { action: "get", id });
      const order = data.order;
      if (order.status !== "draft") {
        toast("只有草稿采购单可以编辑");
        wx.navigateBack();
        return;
      }
      this.setData({
        form: Object.assign({}, this.data.form, order, {
          items: order.items && order.items.length ? order.items : [emptyLine()],
        }),
      });
      this.recalcTotal();
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  onLineInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const field = e.currentTarget.dataset.field;
    const items = this.data.form.items.slice();
    items[index] = Object.assign({}, items[index], {
      [field]: e.detail.value,
    });
    items[index].amount = calcAmount(items[index]);
    this.setData({
      "form.items": items,
    });
    this.recalcTotal(items);
  },

  recalcTotal(nextItems) {
    const total = (nextItems || this.data.form.items || []).reduce((sum, line) => sum + calcAmount(line), 0);
    this.setData({ totalAmount: Math.round(total * 100) / 100 });
  },

  addLine() {
    const items = this.data.form.items.concat(emptyLine());
    this.setData({ "form.items": items });
  },

  removeLine(e) {
    const index = Number(e.currentTarget.dataset.index);
    const items = this.data.form.items.slice();
    if (items.length <= 1) {
      toast("至少保留一行明细");
      return;
    }
    items.splice(index, 1);
    this.setData({ "form.items": items });
    this.recalcTotal();
  },

  async fillItem(e) {
    const index = Number(e.currentTarget.dataset.index);
    const line = this.data.form.items[index];
    if (!line || !line.itemCode) {
      toast("请先输入物料编码");
      return;
    }
    try {
      const data = await call("item", {
        action: "getByCode",
        code: line.itemCode,
      });
      const item = data.item;
      const items = this.data.form.items.slice();
      const price = item.price !== undefined && item.price !== null ? item.price : items[index].price;
      items[index] = Object.assign({}, items[index], {
        itemId: item._id,
        itemCode: item.code,
        itemName: item.name,
        spec: item.model || "",
        unit: item.unit || "PCS",
        price,
      });
      items[index].amount = calcAmount(items[index]);
      this.setData({ "form.items": items });
      this.recalcTotal(items);
      toast("已带出物料", "success");
    } catch (err) {
      toast(err.message || "未找到物料");
    }
  },

  async save() {
    this.recalcTotal();
    this.setData({ loading: true });
    try {
      const data = await call("purchase", {
        action: "save",
        id: this.data.id,
        order: this.data.form,
      });
      toast("保存成功", "success");
      wx.redirectTo({ url: `/pages/purchase-detail/index?id=${data.id}` });
    } catch (err) {
      toast(err.message || "保存失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
