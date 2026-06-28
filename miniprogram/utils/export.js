const { call, toast } = require("./cloud");

function openCloudFile(file, fileType) {
  if (!file || !file.fileID) {
    toast("文件不存在");
    return Promise.resolve();
  }
  return wx.cloud.downloadFile({
    fileID: file.fileID,
  }).then((res) => new Promise((resolve, reject) => {
    wx.openDocument({
      filePath: res.tempFilePath,
      fileType,
      showMenu: true,
      success: resolve,
      fail: reject,
    });
  }));
}

async function exportItems() {
  wx.showLoading({ title: "导出中" });
  try {
    const data = await call("exportData", { action: "items" });
    wx.hideLoading();
    await openCloudFile(data.file, "xlsx");
  } finally {
    wx.hideLoading();
  }
}

async function exportRecords() {
  wx.showLoading({ title: "导出中" });
  try {
    const data = await call("exportData", { action: "records" });
    wx.hideLoading();
    await openCloudFile(data.file, "xlsx");
  } finally {
    wx.hideLoading();
  }
}

function choosePurchaseFormat() {
  return new Promise((resolve) => {
    wx.showActionSheet({
      itemList: ["导出 Excel", "导出 PDF"],
      success: (res) => {
        resolve(res.tapIndex === 1 ? "pdf" : "xlsx");
      },
      fail: () => resolve(""),
    });
  });
}

async function exportPurchaseOrder(order) {
  if (!order || !order._id) {
    toast("缺少采购单数据");
    return;
  }
  const format = await choosePurchaseFormat();
  if (!format) return;
  wx.showLoading({ title: "生成中" });
  try {
    const data = await call("purchase", {
      action: "export",
      id: order._id,
      format,
    });
    wx.hideLoading();
    await openCloudFile(data.file, format);
  } finally {
    wx.hideLoading();
  }
}

module.exports = {
  exportItems,
  exportRecords,
  exportPurchaseOrder,
};
