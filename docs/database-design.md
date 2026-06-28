# 云数据库集合设计

## users

内部用户表。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `openid` | string | 微信用户唯一标识 |
| `name` | string | 显示名称 |
| `role` | string | `admin` / `staff` / `viewer` |
| `active` | boolean | 是否启用 |
| `createdAt` | date | 创建时间 |
| `updatedAt` | date | 更新时间 |
| `lastLoginAt` | date | 最近登录时间 |

建议索引：`openid`。

## items

物料主数据。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `code` | string | 物料编码，例如 `WIRE-001` |
| `name` | string | 物料名称 |
| `category` | string | 线材、端子、胶壳、PCB、电子元件、辅料、半成品、成品 |
| `model` | string | 型号规格 |
| `unit` | string | 单位 |
| `stock` | number | 当前库存 |
| `minStock` | number | 最低库存 |
| `supplierName` | string | 供应商名称 |
| `locationName` | string | 库位名称 |
| `remark` | string | 备注 |
| `createdAt` | date | 创建时间 |
| `updatedAt` | date | 更新时间 |

建议索引：`code`、`name`、`model`。

## stock_records

库存流水表，不提供直接删除入口。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `type` | string | `in` 入库、`out` 出库、`gain` 盘盈、`loss` 盘亏 |
| `itemId` | string | 物料 ID |
| `itemCode` | string | 操作时物料编码快照 |
| `itemName` | string | 操作时物料名称快照 |
| `itemModel` | string | 操作时型号规格快照 |
| `quantity` | number | 操作数量 |
| `beforeQty` | number | 操作前库存 |
| `afterQty` | number | 操作后库存 |
| `remark` | string | 备注 |
| `operatorOpenid` | string | 操作人 openid |
| `operatorName` | string | 操作人名称 |
| `operatorRole` | string | 操作人角色 |
| `createdAt` | date | 操作时间 |

建议索引：`createdAt`、`itemCode`、`itemName`、`type`。

## suppliers

供应商基础资料。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `code` | string | 供应商编码 |
| `name` | string | 供应商名称 |
| `contact` | string | 联系方式 |
| `remark` | string | 备注 |
| `createdAt` | date | 创建时间 |
| `updatedAt` | date | 更新时间 |

## locations

库位基础资料。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `code` | string | 库位编码 |
| `name` | string | 库位名称 |
| `remark` | string | 备注 |
| `createdAt` | date | 创建时间 |
| `updatedAt` | date | 更新时间 |

## operation_logs

后台操作日志。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 自动生成 |
| `action` | string | 操作类型 |
| `operatorOpenid` | string | 操作人 openid |
| `operatorName` | string | 操作人名称 |
| `targetId` | string | 目标数据 ID |
| `detail` | string | 操作说明 |
| `createdAt` | date | 操作时间 |
