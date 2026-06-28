const { call, toast, ensureLogin } = require("../../utils/cloud");

const categories = ["线材", "端子", "胶壳", "PCB", "电子元件", "辅料", "半成品", "成品", "其他"];

const emptyForm = {
  code: "",
  name: "",
  category: "电子元件",
  model: "",
  unit: "pcs",
  price: 0,
  stock: 0,
  minStock: 0,
  supplierName: "",
  locationName: "",
  remark: "",
};

Page({
  data: {
    id: "",
    form: Object.assign({}, emptyForm),
    categories,
    categoryIndex: 4,
    loading: false,
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin"])) {
      toast("无物料管理权限");
      wx.navigateBack();
      return;
    }
    if (options.id) {
      this.setData({ id: options.id });
      this.loadItem(options.id);
    }
  },

  async loadItem(id) {
    this.setData({ loading: true });
    try {
      const data = await call("item", { action: "get", id });
      const categoryIndex = this.data.categories.indexOf(data.item.category);
      this.setData({
        form: Object.assign({}, emptyForm, data.item),
        categoryIndex: categoryIndex > -1 ? categoryIndex : this.data.categories.length - 1,
      });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({
      [`form.${field}`]: e.detail.value,
    });
  },

  onCategoryChange(e) {
    const index = Number(e.detail.value);
    this.setData({
      categoryIndex: index,
      "form.category": this.data.categories[index],
    });
  },

  scanCode() {
    wx.scanCode({
      onlyFromCamera: false,
      success: (res) => {
        this.setData({ "form.code": res.result });
      },
    });
  },

  async save() {
    const form = this.data.form;
    if (!form.code || !form.name) {
      toast("请填写物料编码和名称");
      return;
    }
    this.setData({ loading: true });
    try {
      await call("item", {
        action: "save",
        id: this.data.id,
        item: form,
      });
      toast("保存成功", "success");
      wx.navigateBack();
    } catch (err) {
      toast(err.message || "保存失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
