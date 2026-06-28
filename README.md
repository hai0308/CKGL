# 微信小程序版仓库管理系统

面向电子公司内部 4-5 人使用的原生微信小程序仓库管理系统，后端使用微信云开发 CloudBase、云函数和云数据库。

## 项目目录结构

```text
CKGL/
  cloudfunctions/
    login/          # 登录、自动创建首个管理员账号
    dashboard/      # 首页统计和最近流水
    item/           # 物料查询、新增、编辑、低库存
    stock/          # 入库、出库、盘盈、盘亏、流水查询
    meta/           # 供应商、库位基础资料
    photoImport/    # 拍照导入、OCR 识别和字段解析
  docs/
    database-design.md
  miniprogram/
    app.js
    app.json
    app.wxss
    utils/
      cloud.js
      photoImport.js
    pages/
      login/
      home/
      items/
      item-edit/
      scan/
      stock-in/
      stock-out/
      records/
      low-stock/
      mine/
```

## 云数据库集合

需要创建 6 个集合：

- `users`
- `items`
- `stock_records`
- `suppliers`
- `locations`
- `operation_logs`

建议把集合权限设置为自定义安全规则：

```json
{
  "read": false,
  "write": false
}
```

所有业务读写都通过云函数完成。

详细字段见 [docs/database-design.md](docs/database-design.md)。

## 云函数列表

- `login`：根据微信 `OPENID` 登录；首个登录用户自动设为 `admin`，后续用户默认为 `viewer`。
- `dashboard`：返回首页统计和最近流水。
- `item`：物料查询、新增、编辑、低库存。
- `stock`：入库、出库、盘盈、盘亏、流水查询。
- `meta`：供应商和库位基础资料。
- `photoImport`：拍照导入，调用 OCR 后解析物料字段。

## 拍照导入

已接入页面：

- 物料列表：拍照后自动填入查询关键字。
- 新增/编辑物料：拍照后自动填充物料编码、名称、分类、型号规格、单位、最低库存、供应商、库位。
- 入库：拍照后自动填入物料编码、数量和备注，并按编码查询物料。
- 出库：拍照后自动填入物料编码、数量和备注，并按编码查询物料。
- 线材照片即使没有物料编码，也会尝试把 `1332` 这类纯数字作为名称识别；入库/出库会按名称或型号匹配物料。
- 支持 `产品名称`、`品名`、`名称` 等字段；没有字段名时，会从纯文字、纯数字、数字+文字中自动猜测物料名称。
- 支持合格证、卷料标签和中英文表格标签，例如 `产品名称`、`产品规格`、`数量`、`工单号`、`生产日期`、`ITEM NO`、`WIRE SIZE`、`LENGTH`、`QTY`。
- 拍照导入会上传原图，云函数会依次尝试高精度 OCR、通用 OCR、精简 OCR、手写 OCR，以提高小标签、斜拍和中英文标签的识别率。

新增/编辑物料的分类已加入：

- `其他`

### OCR 配置

拍照导入需要 OCR 能力。当前 `photoImport` 云函数预留的是腾讯云 OCR 通用文字识别。

需要在云函数环境变量中配置：

```text
TENCENT_SECRET_ID=你的腾讯云 SecretId
TENCENT_SECRET_KEY=你的腾讯云 SecretKey
TENCENT_OCR_REGION=ap-guangzhou
```

如果没有配置密钥，页面仍会显示“拍照导入”入口，但云函数会提示“未配置 OCR 密钥”，不会真正识别照片内容。

## 已实现业务规则

- 入库、出库、盘盈、盘亏统一由 `stock` 云函数处理。
- 每次库存变更都会生成 `stock_records` 流水。
- 新增物料时如果填写初始库存，会自动生成一条“入库”流水。
- 出库和盘亏会校验库存，不足时禁止提交。
- 流水记录操作人、时间、物料、数量、操作前库存、操作后库存、备注。
- 前端未提供删除流水能力，云函数也未提供删除流水接口。
- 错误库存预留 `gain` / `loss` 作为盘盈、盘亏修正接口，仅 `admin` 可调用。
- 扫码内容按物料编码处理，例如 `WIRE-001`。
- 支持按物料编码、名称、型号规格搜索。
- 支持低库存提醒。

## 角色权限

- `admin`：管理物料、修正库存、查看所有数据。
- `staff`：入库、出库、查询库存、查看流水。
- `viewer`：只能查看库存和流水。

## 在微信开发者工具中运行

1. 打开微信开发者工具，选择“导入项目”。
2. 项目目录选择本目录：`D:\14365\VXxcx\CKGL`。
3. AppID 使用 `project.config.json` 中的 AppID，或替换成你自己的小程序 AppID。
4. 点击工具栏“云开发”，创建或选择一个云环境，复制环境 ID。
5. 打开 `miniprogram/app.js`，把 `globalData.env` 改成你的云环境 ID。
6. 在云开发控制台的数据库中创建 6 个集合：`users`、`items`、`stock_records`、`suppliers`、`locations`、`operation_logs`。
7. 右键 `cloudfunctions/login`、`dashboard`、`item`、`stock`、`meta`、`photoImport`，逐个选择“上传并部署：云端安装依赖”。
8. 点击“编译”。首次登录的微信用户会自动成为管理员。

后续要给同事分配角色，可以在云开发控制台直接编辑 `users` 集合里的 `role` 字段：`admin`、`staff` 或 `viewer`。
