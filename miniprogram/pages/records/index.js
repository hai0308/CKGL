const { call, toast, ensureLogin } = require("../../utils/cloud");

Page({
  data: {
    keyword: "",
    typeIndex: 0,
    typeOptions: [
      { key: "", label: "全部" },
      { key: "in", label: "入库" },
      { key: "out", label: "出库" },
      { key: "gain", label: "盘盈" },
      { key: "loss", label: "盘亏" },
    ],
    records: [],
    loading: false,
  },

  onShow() {
    if (!ensureLogin()) return;
    this.loadRecords();
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onTypeChange(e) {
    this.setData({ typeIndex: Number(e.detail.value) });
    this.loadRecords();
  },

  async loadRecords() {
    this.setData({ loading: true });
    try {
      const type = this.data.typeOptions[this.data.typeIndex].key;
      const data = await call("stock", {
        action: "list",
        keyword: this.data.keyword,
        type,
      });
      this.setData({ records: data.records });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
