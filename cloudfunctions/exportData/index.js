const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const TYPE_LABELS = {
  in: "入库",
  out: "出库",
  gain: "盘盈",
  loss: "盘亏",
};

function ok(data) {
  return { success: true, data };
}

function pad(num) {
  return String(num).padStart(2, "0");
}

function stamp() {
  const now = new Date();
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext();
  const res = await db.collection("users").where({ openid: OPENID }).limit(1).get();
  if (!res.data.length || res.data[0].active === false) {
    throw new Error("请先登录或联系管理员启用账号");
  }
  return res.data[0];
}

function requireAdmin(user) {
  if (user.role !== "admin") throw new Error("只有管理员可以导出数据");
}

function setBorder(cell) {
  cell.border = {
    top: { style: "thin", color: { argb: "FFD7DEE8" } },
    left: { style: "thin", color: { argb: "FFD7DEE8" } },
    bottom: { style: "thin", color: { argb: "FFD7DEE8" } },
    right: { style: "thin", color: { argb: "FFD7DEE8" } },
  };
}

function finishWorksheetLayout(ws, lastRow, lastCol) {
  ws.views = [{ state: "frozen", ySplit: 2, showGridLines: false }];
  ws.pageSetup = Object.assign({}, ws.pageSetup, {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A1:${ws.getColumn(lastCol).letter}${lastRow}`,
  });
  for (let col = lastCol + 1; col <= 80; col += 1) {
    ws.getColumn(col).hidden = true;
  }
  for (let row = lastRow + 1; row <= 1000; row += 1) {
    ws.getRow(row).hidden = true;
  }
}

async function createWorkbook(title, columns, rows) {
  const ExcelJS = require("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CKGL";
  workbook.created = new Date();
  const ws = workbook.addWorksheet(title);

  ws.columns = columns.map((col) => ({
    key: col.key,
    width: col.width || 14,
  }));

  ws.mergeCells(1, 1, 1, columns.length);
  ws.getCell(1, 1).value = title;
  ws.getCell(1, 1).font = { name: "Microsoft YaHei", size: 16, bold: true };
  ws.getCell(1, 1).alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  ws.getRow(2).values = columns.map((col) => col.label);
  ws.getRow(2).font = { name: "Microsoft YaHei", bold: true };
  ws.getRow(2).alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 24;
  ws.getRow(2).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F1FB" } };
    setBorder(cell);
  });

  rows.forEach((rowData, index) => {
    const row = ws.getRow(index + 3);
    row.values = columns.map((col) => rowData[col.key]);
    row.height = 24;
    row.alignment = { vertical: "middle", wrapText: true };
    row.eachCell((cell, colNumber) => {
      const column = columns[colNumber - 1] || {};
      cell.font = { name: "Microsoft YaHei", size: 10 };
      if (column.align) cell.alignment = { horizontal: column.align, vertical: "middle", wrapText: true };
      if (column.numFmt) cell.numFmt = column.numFmt;
      setBorder(cell);
    });
  });

  const lastRow = Math.max(rows.length + 2, 3);
  finishWorksheetLayout(ws, lastRow, columns.length);
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

async function uploadWorkbook(filename, buffer) {
  const cloudPath = `data-exports/${filename}`;
  const res = await cloud.uploadFile({ cloudPath, fileContent: buffer });
  return { fileID: res.fileID, filename };
}

async function exportItems() {
  const res = await db.collection("items").orderBy("code", "asc").limit(1000).get();
  const rows = res.data.map((item) => ({
    code: item.code || "",
    name: item.name || "",
    category: item.category || "",
    model: item.model || "",
    price: Number(item.price || 0),
    stock: Number(item.stock || 0),
    unit: item.unit || "",
    minStock: Number(item.minStock || 0),
    supplierName: item.supplierName || "",
    locationName: item.locationName || "",
    status: item.active === false ? "停用" : "启用",
    remark: item.remark || "",
  }));
  const columns = [
    { key: "code", label: "物料编码", width: 16 },
    { key: "name", label: "物料名称", width: 22 },
    { key: "category", label: "分类", width: 12 },
    { key: "model", label: "型号规格", width: 26 },
    { key: "price", label: "价格", width: 10, align: "right", numFmt: "0.00" },
    { key: "stock", label: "库存", width: 10, align: "right", numFmt: "0.##" },
    { key: "unit", label: "单位", width: 10, align: "center" },
    { key: "minStock", label: "最低库存", width: 12, align: "right", numFmt: "0.##" },
    { key: "supplierName", label: "供应商", width: 22 },
    { key: "locationName", label: "库位", width: 16 },
    { key: "status", label: "状态", width: 10, align: "center" },
    { key: "remark", label: "备注", width: 28 },
  ];
  const buffer = await createWorkbook("物料清单", columns, rows);
  const file = await uploadWorkbook(`物料清单-${stamp()}.xlsx`, buffer);
  return ok({ file });
}

async function exportRecords() {
  const res = await db.collection("stock_records").orderBy("createdAt", "desc").limit(1000).get();
  const rows = res.data.map((record) => ({
    createdAtText: formatTime(record.createdAt),
    typeLabel: TYPE_LABELS[record.type] || record.type || "",
    itemCode: record.itemCode || "",
    itemName: record.itemName || "",
    itemModel: record.itemModel || "",
    quantity: Number(record.quantity || 0),
    beforeQty: Number(record.beforeQty || 0),
    afterQty: Number(record.afterQty || 0),
    operatorName: record.operatorName || "",
    remark: record.remark || "",
  }));
  const columns = [
    { key: "createdAtText", label: "操作时间", width: 18 },
    { key: "typeLabel", label: "类型", width: 10, align: "center" },
    { key: "itemCode", label: "物料编码", width: 16 },
    { key: "itemName", label: "物料名称", width: 22 },
    { key: "itemModel", label: "型号规格", width: 26 },
    { key: "quantity", label: "数量", width: 10, align: "right", numFmt: "0.##" },
    { key: "beforeQty", label: "操作前库存", width: 14, align: "right", numFmt: "0.##" },
    { key: "afterQty", label: "操作后库存", width: 14, align: "right", numFmt: "0.##" },
    { key: "operatorName", label: "操作人", width: 14 },
    { key: "remark", label: "备注", width: 32 },
  ];
  const buffer = await createWorkbook("库存流水", columns, rows);
  const file = await uploadWorkbook(`库存流水-${stamp()}.xlsx`, buffer);
  return ok({ file });
}

exports.main = async (event = {}) => {
  try {
    const user = await getCurrentUser();
    requireAdmin(user);
    if (event.action === "items") return exportItems();
    if (event.action === "records") return exportRecords();
    throw new Error("未知导出类型");
  } catch (err) {
    return { success: false, message: err.message || "导出失败" };
  }
};
