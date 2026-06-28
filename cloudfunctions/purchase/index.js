const cloud = require("wx-server-sdk");
const fs = require("fs");
const path = require("path");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const STATUS_LABELS = {
  draft: "草稿",
  ordered: "已下单",
  partial: "部分到货",
  completed: "已完成",
  canceled: "已取消",
};

const DEFAULT_BUYER_INFO = {
  companyName: "东莞维诺塑胶电子有限公司",
  address: "东莞市常平镇常东路137号凯瑞丰工业园E栋3楼",
  phone: "0769-82089261",
  fax: "0769-82089260",
};

const PURCHASE_NOTES = [
  "说明:",
  "1.供应商对采购内容确认无误后,须在一个工作日内签回本公司,逾期视同接受.",
  "2.供应商未能如期交货时,本公司有权取消订单,或每延误一日扣除总货款的百分之一.",
  "3.本公司采购产品环保要求为欧盟标准（REACH）,如产品环保不合格,供应商要承担全部赔偿责任.",
  "4.本公司结算日为每月25日,次月2日前送对账单,到期付款时间为每月28日至次月5号.",
  "5.物品虽经我司验收,但若出现品质不良而致退货和/或索赔时,则由供应商赔偿.",
  "6.物品经检验判退时,本公司有权取消该订单而供应商不得有异议!",
].join("\n");

function ok(data) {
  return { success: true, data };
}

function pad(num) {
  return String(num).padStart(2, "0");
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function orderDateStamp(orderDate) {
  const matched = String(orderDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (matched) return `${matched[1].slice(2)}${matched[2]}${matched[3]}`;
  const chinaNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return `${String(chinaNow.getUTCFullYear()).slice(2)}${pad(chinaNow.getUTCMonth() + 1)}${pad(chinaNow.getUTCDate())}`;
}

async function buildOrderNo(orderDate) {
  const date = String(orderDate || formatDate(new Date())).trim();
  const res = await db.collection("purchase_orders").where({ orderDate: date }).limit(1000).get();
  return `VNPO${orderDateStamp(date)}-${res.data.length + 1}`;
}

async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext();
  const res = await db.collection("users").where({ openid: OPENID }).limit(1).get();
  if (!res.data.length || res.data[0].active === false) {
    throw new Error("请先登录或联系管理员启用账号");
  }
  return res.data[0];
}

function requireRole(user, roles) {
  if (roles.indexOf(user.role) === -1) throw new Error("权限不足");
}

function money(value) {
  const num = Number(value || 0);
  return Math.round(num * 100) / 100;
}

function getBuyerInfo(order = {}) {
  const has = (key) => Object.prototype.hasOwnProperty.call(order, key);
  return {
    companyName: String(has("buyerCompanyName") ? order.buyerCompanyName || "" : DEFAULT_BUYER_INFO.companyName).trim(),
    address: String(has("buyerAddress") ? order.buyerAddress || "" : DEFAULT_BUYER_INFO.address).trim(),
    phone: String(has("buyerPhone") ? order.buyerPhone || "" : DEFAULT_BUYER_INFO.phone).trim(),
    fax: String(has("buyerFax") ? order.buyerFax || "" : DEFAULT_BUYER_INFO.fax).trim(),
  };
}

function pickOrderField(input, oldOrder, key, fallback) {
  if (Object.prototype.hasOwnProperty.call(input, key)) {
    return String(input[key] || "").trim();
  }
  if (oldOrder && Object.prototype.hasOwnProperty.call(oldOrder, key)) {
    return String(oldOrder[key] || "").trim();
  }
  return fallback;
}

function normalizeLine(line, index) {
  const quantity = Number(line.quantity || 0);
  const price = Number(line.price || 0);
  const receivedQty = Number(line.receivedQty || 0);
  const itemCode = String(line.itemCode || "").trim().toUpperCase();
  const itemName = String(line.itemName || "").trim();
  if (!itemCode && !itemName) return null;
  if (!itemCode) throw new Error(`第 ${index + 1} 行缺少物料编码`);
  if (!itemName) throw new Error(`第 ${index + 1} 行缺少品名`);
  if (quantity <= 0) throw new Error(`第 ${index + 1} 行采购数量必须大于 0`);
  if (price < 0) throw new Error(`第 ${index + 1} 行单价不能小于 0`);

  return {
    itemId: String(line.itemId || "").trim(),
    itemCode,
    itemName,
    spec: String(line.spec || "").trim(),
    unit: String(line.unit || "PCS").trim(),
    price: money(price),
    quantity,
    receivedQty: receivedQty > quantity ? quantity : receivedQty,
    amount: money(price * quantity),
    deliveryDate: String(line.deliveryDate || "").trim(),
    remark: String(line.remark || "").trim(),
  };
}

function normalizeOrder(input, oldOrder) {
  const items = (input.items || [])
    .map((line, index) => normalizeLine(line, index))
    .filter(Boolean);
  if (!items.length) throw new Error("请至少添加一行采购明细");

  const totalAmount = money(items.reduce((sum, line) => sum + Number(line.amount || 0), 0));
  return {
    orderNo: String(input.orderNo || oldOrder && oldOrder.orderNo || "").trim().toUpperCase(),
    supplierName: String(input.supplierName || "").trim(),
    supplierCode: String(input.supplierCode || "").trim(),
    supplierPhone: String(input.supplierPhone || "").trim(),
    supplierFax: String(input.supplierFax || "").trim(),
    supplierContact: String(input.supplierContact || "").trim(),
    buyerCompanyName: pickOrderField(input, oldOrder, "buyerCompanyName", DEFAULT_BUYER_INFO.companyName),
    buyerAddress: pickOrderField(input, oldOrder, "buyerAddress", DEFAULT_BUYER_INFO.address),
    buyerPhone: pickOrderField(input, oldOrder, "buyerPhone", DEFAULT_BUYER_INFO.phone),
    buyerFax: pickOrderField(input, oldOrder, "buyerFax", ""),
    currency: String(input.currency || "RMB").trim(),
    paymentTerms: String(input.paymentTerms || "").trim(),
    orderDate: String(input.orderDate || formatDate(new Date())).trim(),
    buyerName: String(input.buyerName || "").trim(),
    remark: String(input.remark || "").trim(),
    items,
    totalAmount,
    updatedAt: new Date(),
  };
}

function decorateOrder(order) {
  const buyer = getBuyerInfo(order);
  const items = (order.items || []).map((line, index) => Object.assign({}, line, {
    index: index + 1,
    remainingQty: Math.max(Number(line.quantity || 0) - Number(line.receivedQty || 0), 0),
  }));
  return Object.assign({}, order, {
    buyerCompanyName: buyer.companyName,
    buyerAddress: buyer.address,
    buyerPhone: buyer.phone,
    buyerFax: buyer.fax,
    items,
    status: order.status || "draft",
    statusLabel: STATUS_LABELS[order.status || "draft"] || order.status,
    orderDateText: order.orderDate || formatDate(order.createdAt),
    createdAtText: formatTime(order.createdAt),
    updatedAtText: formatTime(order.updatedAt),
  });
}

function matchKeyword(order, keyword) {
  if (!keyword) return true;
  const value = keyword.toLowerCase();
  const lineHit = (order.items || []).some((line) => [line.itemCode, line.itemName, line.spec]
    .map((text) => String(text || "").toLowerCase())
    .some((text) => text.indexOf(value) > -1));
  return [order.orderNo, order.supplierName, order.supplierContact]
    .map((text) => String(text || "").toLowerCase())
    .some((text) => text.indexOf(value) > -1) || lineHit;
}

async function addLog(user, action, targetId, detail) {
  await db.collection("operation_logs").add({
    data: {
      action,
      operatorOpenid: user.openid,
      operatorName: user.name,
      targetId,
      detail,
      createdAt: new Date(),
    },
  });
}

async function list(event) {
  const keyword = String(event.keyword || "").trim();
  const status = String(event.status || "").trim();
  const res = await db.collection("purchase_orders").orderBy("createdAt", "desc").limit(1000).get();
  const orders = res.data
    .filter((order) => !status || order.status === status)
    .filter((order) => matchKeyword(order, keyword))
    .map(decorateOrder);
  return ok({ orders });
}

async function get(event) {
  if (!event.id) throw new Error("缺少采购单 ID");
  const res = await db.collection("purchase_orders").doc(event.id).get();
  return ok({ order: decorateOrder(res.data) });
}

async function save(event, user) {
  requireRole(user, ["admin"]);
  const isCreate = !event.id;
  let oldOrder = null;
  if (!isCreate) {
    const oldRes = await db.collection("purchase_orders").doc(event.id).get();
    oldOrder = oldRes.data;
    if (!oldOrder) throw new Error("采购单不存在");
    if (oldOrder.status !== "draft") throw new Error("只有草稿采购单可以编辑");
  }

  const order = normalizeOrder(event.order || {}, oldOrder);
  if (!order.orderNo) order.orderNo = await buildOrderNo(order.orderDate);
  if (!order.supplierName) throw new Error("请填写供应商全称");
  if (!order.buyerCompanyName) throw new Error("请填写采购商公司名称");
  if (!order.buyerAddress) throw new Error("请填写采购商地址");
  if (!order.buyerPhone) throw new Error("请填写采购商电话");
  if (!order.buyerName) order.buyerName = user.name || "";

  const duplicateRes = await db.collection("purchase_orders").where({ orderNo: order.orderNo }).limit(2).get();
  const duplicate = duplicateRes.data.find((row) => row._id !== event.id);
  if (duplicate) throw new Error("订购单号已存在");

  const now = new Date();
  if (isCreate) {
    order.status = "draft";
    order.createdAt = now;
    order.createdByOpenid = user.openid;
    order.createdByName = user.name;
    const addRes = await db.collection("purchase_orders").add({ data: order });
    await addLog(user, "purchase_create", addRes._id, `新建采购单 ${order.orderNo}`);
    return ok({ id: addRes._id });
  }

  await db.collection("purchase_orders").doc(event.id).update({ data: order });
  await addLog(user, "purchase_update", event.id, `编辑采购单 ${order.orderNo}`);
  return ok({ id: event.id });
}

async function submit(event, user) {
  requireRole(user, ["admin"]);
  if (!event.id) throw new Error("缺少采购单 ID");
  const res = await db.collection("purchase_orders").doc(event.id).get();
  const order = res.data;
  if (!order) throw new Error("采购单不存在");
  if (order.status !== "draft") throw new Error("只有草稿采购单可以下单");
  await db.collection("purchase_orders").doc(event.id).update({
    data: {
      status: "ordered",
      orderedAt: new Date(),
      updatedAt: new Date(),
    },
  });
  await addLog(user, "purchase_submit", event.id, `采购单下单 ${order.orderNo}`);
  return ok({ id: event.id });
}

async function cancel(event, user) {
  requireRole(user, ["admin"]);
  if (!event.id) throw new Error("缺少采购单 ID");
  const res = await db.collection("purchase_orders").doc(event.id).get();
  const order = res.data;
  if (!order) throw new Error("采购单不存在");
  if (order.status === "completed") throw new Error("已完成采购单不能取消");
  await db.collection("purchase_orders").doc(event.id).update({
    data: {
      status: "canceled",
      cancelReason: String(event.reason || "").trim(),
      updatedAt: new Date(),
    },
  });
  await addLog(user, "purchase_cancel", event.id, `取消采购单 ${order.orderNo}`);
  return ok({ id: event.id });
}

async function resolveItemIds(lines) {
  const result = {};
  for (const line of lines) {
    if (line.itemId) {
      result[line.itemCode] = line.itemId;
      continue;
    }
    const res = await db.collection("items").where({ code: line.itemCode }).limit(1).get();
    if (!res.data.length || res.data[0].active === false) {
      throw new Error(`物料 ${line.itemCode} 不存在或已停用，不能到货入库`);
    }
    result[line.itemCode] = res.data[0]._id;
  }
  return result;
}

async function receive(event, user) {
  requireRole(user, ["admin", "staff"]);
  if (!event.id) throw new Error("缺少采购单 ID");
  const receiveItems = (event.items || [])
    .map((line) => ({
      index: Number(line.index),
      quantity: Number(line.quantity || 0),
    }))
    .filter((line) => line.quantity > 0);
  if (!receiveItems.length) throw new Error("请填写本次到货数量");

  const orderRes = await db.collection("purchase_orders").doc(event.id).get();
  const baseOrder = orderRes.data;
  if (!baseOrder) throw new Error("采购单不存在");
  if (["ordered", "partial"].indexOf(baseOrder.status) === -1) throw new Error("当前状态不能到货入库");

  const selectedLines = receiveItems.map((row) => {
    const line = (baseOrder.items || [])[row.index];
    if (!line) throw new Error("到货明细不存在");
    return line;
  });
  const itemIds = await resolveItemIds(selectedLines);

  const now = new Date();
  const result = await db.runTransaction(async (transaction) => {
    const orderDoc = await transaction.collection("purchase_orders").doc(event.id).get();
    const order = orderDoc.data;
    const items = (order.items || []).map((line) => Object.assign({}, line));
    const receiptLines = [];

    for (const row of receiveItems) {
      const line = items[row.index];
      if (!line) throw new Error("到货明细不存在");
      const remaining = Number(line.quantity || 0) - Number(line.receivedQty || 0);
      if (row.quantity > remaining) throw new Error(`${line.itemCode} 到货数量不能超过未到数量`);

      const itemId = itemIds[line.itemCode];
      const itemRes = await transaction.collection("items").doc(itemId).get();
      const item = itemRes.data;
      if (!item || item.active === false) throw new Error(`物料 ${line.itemCode} 不存在或已停用`);

      const beforeQty = Number(item.stock || 0);
      const afterQty = beforeQty + row.quantity;
      await transaction.collection("items").doc(itemId).update({
        data: {
          stock: afterQty,
          updatedAt: now,
        },
      });

      await transaction.collection("stock_records").add({
        data: {
          type: "in",
          itemId,
          itemCode: item.code,
          itemName: item.name,
          itemModel: item.model || line.spec || "",
          quantity: row.quantity,
          beforeQty,
          afterQty,
          remark: `采购到货 ${order.orderNo}${event.remark ? `；${event.remark}` : ""}`,
          operatorOpenid: user.openid,
          operatorName: user.name,
          operatorRole: user.role,
          purchaseOrderId: event.id,
          purchaseOrderNo: order.orderNo,
          createdAt: now,
        },
      });

      line.itemId = itemId;
      line.receivedQty = Number(line.receivedQty || 0) + row.quantity;
      receiptLines.push({
        itemId,
        itemCode: line.itemCode,
        itemName: line.itemName,
        spec: line.spec || "",
        unit: line.unit || "",
        quantity: row.quantity,
      });
    }

    const allCompleted = items.every((line) => Number(line.receivedQty || 0) >= Number(line.quantity || 0));
    const status = allCompleted ? "completed" : "partial";

    await transaction.collection("purchase_orders").doc(event.id).update({
      data: {
        items,
        status,
        updatedAt: now,
      },
    });

    const receiptRes = await transaction.collection("purchase_receipts").add({
      data: {
        purchaseOrderId: event.id,
        purchaseOrderNo: order.orderNo,
        supplierName: order.supplierName,
        items: receiptLines,
        remark: String(event.remark || "").trim(),
        operatorOpenid: user.openid,
        operatorName: user.name,
        createdAt: now,
      },
    });

    await transaction.collection("operation_logs").add({
      data: {
        action: "purchase_receive",
        operatorOpenid: user.openid,
        operatorName: user.name,
        targetId: event.id,
        detail: `采购到货 ${order.orderNo}`,
        createdAt: now,
      },
    });

    return { receiptId: receiptRes._id, status };
  });

  return ok(result);
}

function exportStamp() {
  const now = new Date();
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function safeFileName(value) {
  return String(value || "purchase-order").replace(/[\\/:*?"<>|\s]+/g, "-");
}

function setBorder(cell) {
  cell.border = {
    top: { style: "thin" },
    left: { style: "thin" },
    bottom: { style: "thin" },
    right: { style: "thin" },
  };
}

function applyRange(ws, range, callback) {
  const [start, end] = range.split(":");
  const startCell = ws.getCell(start);
  const endCell = ws.getCell(end);
  for (let row = startCell.row; row <= endCell.row; row += 1) {
    for (let col = startCell.col; col <= endCell.col; col += 1) {
      callback(ws.getCell(row, col));
    }
  }
}

function finishWorksheetLayout(ws, lastRow, lastCol) {
  ws.views = [{ showGridLines: false }];
  ws.pageSetup.printArea = `A1:${ws.getColumn(lastCol).letter}${lastRow}`;
  for (let col = lastCol + 1; col <= 24; col += 1) {
    ws.getColumn(col).hidden = true;
  }
  for (let row = lastRow + 1; row <= 80; row += 1) {
    ws.getRow(row).hidden = true;
  }
}

async function createPurchaseXlsx(order) {
  const ExcelJS = require("exceljs");
  const buyer = getBuyerInfo(order);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CKGL";
  workbook.created = new Date();
  const ws = workbook.addWorksheet("订购单", {
    pageSetup: {
      paperSize: 8,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25, header: 0.1, footer: 0.1 },
    },
  });

  ws.columns = [
    { key: "seq", width: 5 },
    { key: "code", width: 14 },
    { key: "description", width: 32 },
    { key: "unit", width: 7 },
    { key: "price", width: 9 },
    { key: "qty", width: 10 },
    { key: "amount", width: 11 },
    { key: "date", width: 12 },
    { key: "remark", width: 14 },
  ];

  ws.mergeCells("A1:I1");
  ws.getCell("A1").value = buyer.companyName;
  ws.getCell("A1").font = { name: "Microsoft YaHei", size: 18, bold: true };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells("A2:I2");
  ws.getCell("A2").value = `地址:${buyer.address}`;
  ws.getCell("A2").alignment = { horizontal: "center" };

  ws.mergeCells("A3:I3");
  ws.getCell("A3").value = `电话:${buyer.phone}${buyer.fax ? `    传真:${buyer.fax}` : ""}`;
  ws.getCell("A3").alignment = { horizontal: "center" };

  ws.mergeCells("A4:I4");
  ws.getCell("A4").value = "订购单";
  ws.getCell("A4").font = { name: "Microsoft YaHei", size: 20, bold: true };
  ws.getCell("A4").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(4).height = 28;

  const infoRows = [
    [`供应商全称:${order.supplierName || ""}`, "", "", "", "", `供应商电话:${order.supplierPhone || ""}`, "", "", ""],
    [`供应商代码:${order.supplierCode || ""}`, "", "", "", "", `供应商传真:${order.supplierFax || ""}`, "", "", ""],
    [`供应商联络人:${order.supplierContact || ""}`, "", "", "", "", `交易币别:${order.currency || "RMB"}`, "", "", ""],
    [`付款条件:${order.paymentTerms || ""}`, "", "", "", "", "", "", "", ""],
    [`订购日期: ${order.orderDateText || order.orderDate || ""}`, "", "", "", "", `订购单号:${order.orderNo || ""}`, "", "", ""],
  ];
  infoRows.forEach((row, index) => {
    const rowNo = 5 + index;
    ws.getRow(rowNo).values = row;
    if (index === 3) {
      ws.mergeCells(`A${rowNo}:I${rowNo}`);
    } else {
      ws.mergeCells(`A${rowNo}:E${rowNo}`);
      ws.mergeCells(`F${rowNo}:I${rowNo}`);
    }
  });

  ws.getRow(10).values = ["序号", "维诺编号", "品名 / 规格", "单位", "单价", "采购数量", "小计金额", "交货日期", "备注"];
  ws.getRow(10).font = { name: "Microsoft YaHei", bold: true };
  ws.getRow(10).alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(10).height = 26;

  const startRow = 11;
  const lines = order.items || [];
  const detailRowCount = Math.max(10, lines.length);
  for (let index = 0; index < detailRowCount; index += 1) {
    const row = ws.getRow(startRow + index);
    const line = lines[index];
    if (!line) {
      if (index === lines.length && lines.length < 10) {
        ws.mergeCells(`A${startRow + index}:I${startRow + index}`);
        row.getCell(1).value = "以下空白";
      }
      row.height = 38;
      row.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      continue;
    }
    row.values = [
      index + 1,
      line.itemCode || "",
      [line.itemName, line.spec].filter(Boolean).join(" "),
      line.unit || "PCS",
      Number(line.price || 0),
      Number(line.quantity || 0),
      Number(line.amount || 0),
      line.deliveryDate || "",
      line.remark || " ",
    ];
    row.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    row.height = 38;
    row.getCell(5).numFmt = "0.00";
    row.getCell(7).numFmt = "0.00";
  }

  const totalRow = startRow + detailRowCount;
  ws.mergeCells(`A${totalRow}:F${totalRow}`);
  ws.mergeCells(`G${totalRow}:H${totalRow}`);
  ws.getCell(`A${totalRow}`).value = "合计金额";
  ws.getCell(`G${totalRow}`).value = Number(order.totalAmount || 0);
  ws.getCell(`G${totalRow}`).numFmt = "0.00";
  ws.getRow(totalRow).height = 26;
  ws.getCell(`A${totalRow}`).alignment = { horizontal: "left", vertical: "middle" };
  ws.getCell(`G${totalRow}`).alignment = { horizontal: "right", vertical: "middle" };

  const noteRow = totalRow + 1;
  ws.mergeCells(`A${noteRow}:I${noteRow}`);
  ws.getCell(`A${noteRow}`).value = PURCHASE_NOTES;
  ws.getCell(`A${noteRow}`).alignment = { wrapText: true, vertical: "top", horizontal: "left" };
  ws.getRow(noteRow).height = 112;

  const signRow = noteRow + 2;
  ws.mergeCells(`A${signRow}:B${signRow}`);
  ws.mergeCells(`C${signRow}:D${signRow}`);
  ws.mergeCells(`E${signRow}:F${signRow}`);
  ws.mergeCells(`G${signRow}:I${signRow}`);
  ws.getCell(`A${signRow}`).value = "核准:";
  ws.getCell(`C${signRow}`).value = `采购员:${order.buyerName || ""}`;
  ws.getCell(`E${signRow}`).value = "供应商签回:";
  ws.getCell(`G${signRow}`).value = "表单编号:VN=QR-018";
  ws.getCell(`G${signRow}`).alignment = { horizontal: "right", vertical: "middle" };
  ws.getRow(signRow).height = 28;

  applyRange(ws, `A5:I${noteRow}`, (cell) => {
    setBorder(cell);
    cell.font = Object.assign({ name: "Microsoft YaHei", size: 10 }, cell.font || {});
  });
  const detailEndRow = startRow + detailRowCount - 1;
  applyRange(ws, `A10:I${detailEndRow}`, (cell) => {
    cell.alignment = Object.assign({ horizontal: "center", vertical: "middle", wrapText: true }, cell.alignment || {});
  });
  applyRange(ws, `A1:I${signRow}`, (cell) => {
    cell.alignment = Object.assign({ vertical: "middle" }, cell.alignment || {});
  });
  finishWorksheetLayout(ws, signRow, 9);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

function collectPdf(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

async function createPurchasePdf(order) {
  const PDFDocument = require("pdfkit");
  const buyer = getBuyerInfo(order);
  const doc = new PDFDocument({ size: "A3", layout: "portrait", margin: 28 });
  const done = collectPdf(doc);
  const fontPath = path.join(__dirname, "assets", "NotoSansSC.otf");
  if (fs.existsSync(fontPath)) doc.registerFont("cn", fontPath);
  doc.font(fs.existsSync(fontPath) ? "cn" : "Helvetica");

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const left = doc.page.margins.left;
  let y = 28;

  doc.fontSize(16).text(buyer.companyName, left, y, { width: pageWidth, align: "center" });
  y += 22;
  doc.fontSize(9).text(`地址:${buyer.address}`, left, y, { width: pageWidth, align: "center" });
  y += 15;
  doc.text(`电话:${buyer.phone}${buyer.fax ? `    传真:${buyer.fax}` : ""}`, left, y, { width: pageWidth, align: "center" });
  y += 20;
  doc.fontSize(20).text("订购单", left, y, { width: pageWidth, align: "center" });
  y += 30;

  const drawRow = (cells, minHeight) => {
    const rowHeight = cells.reduce((height, cell) => {
      doc.fontSize(cell.size || 8);
      const textHeight = doc.heightOfString(String(cell.text || ""), {
        width: cell.w - 8,
        align: cell.align || "left",
        lineGap: 1,
      });
      return Math.max(height, textHeight + 10);
    }, minHeight);
    let x = left;
    cells.forEach((cell) => {
      doc.fontSize(cell.size || 8);
      const text = String(cell.text || "");
      const align = cell.align || "left";
      const textHeight = doc.heightOfString(text, {
        width: cell.w - 8,
        align,
        lineGap: 1,
      });
      const textY = y + Math.max((rowHeight - textHeight) / 2, 4);
      doc.rect(x, y, cell.w, rowHeight).stroke();
      doc.text(text, x + 4, textY, {
        width: cell.w - 8,
        align,
        lineGap: 1,
      });
      x += cell.w;
    });
    y += rowHeight;
  };

  const half = pageWidth / 2;
  drawRow([{ text: `供应商全称:${order.supplierName || ""}`, w: half }, { text: `供应商电话:${order.supplierPhone || ""}`, w: half }], 24);
  drawRow([{ text: `供应商代码:${order.supplierCode || ""}`, w: half }, { text: `供应商传真:${order.supplierFax || ""}`, w: half }], 24);
  drawRow([{ text: `供应商联络人:${order.supplierContact || ""}`, w: half }, { text: `交易币别:${order.currency || "RMB"}`, w: half }], 24);
  drawRow([{ text: `付款条件:${order.paymentTerms || ""}`, w: pageWidth }], 24);
  drawRow([{ text: `订购日期: ${order.orderDateText || order.orderDate || ""}`, w: half }, { text: `订购单号:${order.orderNo || ""}`, w: half }], 24);

  const baseWidths = [36, 92, 260, 44, 54, 64, 72, 76, 88];
  const widthScale = pageWidth / baseWidths.reduce((sum, width) => sum + width, 0);
  const widths = baseWidths.map((width) => width * widthScale);
  const headers = ["序号", "维诺编号", "品名 / 规格", "单位", "单价", "采购数量", "小计金额", "交货日期", "备注"];
  drawRow(headers.map((text, index) => ({ text, w: widths[index], align: "center", size: 8 })), 24);

  const lines = order.items || [];
  const detailRowCount = Math.max(10, lines.length);
  for (let index = 0; index < detailRowCount; index += 1) {
    const line = lines[index];
    if (!line) {
      if (index === lines.length && lines.length < 10) {
        drawRow([{ text: "以下空白", w: pageWidth, align: "center" }], 38);
      } else {
        drawRow(widths.map((width) => ({ text: "", w: width, align: "center" })), 38);
      }
      continue;
    }
    drawRow([
      { text: index + 1, w: widths[0], align: "center" },
      { text: line.itemCode || "", w: widths[1], align: "center" },
      { text: [line.itemName, line.spec].filter(Boolean).join(" "), w: widths[2], align: "center" },
      { text: line.unit || "PCS", w: widths[3], align: "center" },
      { text: line.price || 0, w: widths[4], align: "center" },
      { text: line.quantity || 0, w: widths[5], align: "center" },
      { text: line.amount || 0, w: widths[6], align: "center" },
      { text: line.deliveryDate || "", w: widths[7], align: "center" },
      { text: line.remark || "", w: widths[8], align: "center" },
    ], 38);
  }

  drawRow([
    { text: "合计金额", w: widths.slice(0, 6).reduce((a, b) => a + b, 0) },
    { text: order.totalAmount || 0, w: widths[6] + widths[7], align: "right" },
    { text: "", w: widths[8] },
  ], 24);

  doc.fontSize(8);
  const noteHeight = Math.max(doc.heightOfString(PURCHASE_NOTES, {
    width: pageWidth - 10,
    lineGap: 2,
  }) + 12, 104);
  doc.rect(left, y, pageWidth, noteHeight).stroke();
  doc.text(PURCHASE_NOTES, left + 5, y + 5, { width: pageWidth - 10, lineGap: 2 });
  y += noteHeight + 12;
  const signWidth = pageWidth / 4;
  doc.fontSize(10).text("核准:", left, y, { width: signWidth });
  doc.text(`采购员:${order.buyerName || ""}`, left + signWidth, y, { width: signWidth });
  doc.text("供应商签回:", left + signWidth * 2, y, { width: signWidth });
  doc.text("表单编号:VN=QR-018", left + signWidth * 3, y, { width: signWidth, align: "right" });

  doc.end();
  return done;
}

async function exportOrder(event, user) {
  if (!event.id) throw new Error("缺少采购单 ID");
  const res = await db.collection("purchase_orders").doc(event.id).get();
  if (!res.data) throw new Error("采购单不存在");
  const order = decorateOrder(res.data);
  const format = event.format === "pdf" ? "pdf" : "xlsx";
  const buffer = format === "pdf"
    ? await createPurchasePdf(order)
    : await createPurchaseXlsx(order);
  const baseName = `${safeFileName(order.orderNo)}-${exportStamp()}`;
  const filename = `${baseName}.${format}`;
  const uploadRes = await cloud.uploadFile({
    cloudPath: `purchase-exports/${filename}`,
    fileContent: buffer,
  });
  await addLog(user, "purchase_export", event.id, `导出采购单 ${order.orderNo} ${format.toUpperCase()}`);
  return ok({
    orderNo: order.orderNo,
    format,
    file: {
      fileID: uploadRes.fileID,
      filename: `${order.orderNo}.${format}`,
    },
  });
}

exports.main = async (event = {}) => {
  try {
    const user = await getCurrentUser();
    const action = event.action || "list";
    if (action === "list") return list(event, user);
    if (action === "get") return get(event, user);
    if (action === "save") return save(event, user);
    if (action === "submit") return submit(event, user);
    if (action === "cancel") return cancel(event, user);
    if (action === "receive") return receive(event, user);
    if (action === "export") return exportOrder(event, user);
    throw new Error("未知操作");
  } catch (err) {
    return { success: false, message: err.message || "采购操作失败" };
  }
};
