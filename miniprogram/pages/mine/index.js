const { call, toast, ensureLogin } = require("../../utils/cloud");
const exporter = require("../../utils/export");

const roleNames = {
  admin: "管理员",
  staff: "仓库人员",
  viewer: "查看人员",
};

Page({
  data: {
    user: null,
    roleName: "",
    canManageUsers: false,
  },

  onShow() {
    if (!ensureLogin()) return;
    this.refreshLocalUser();
  },

  refreshLocalUser() {
    const app = getApp();
    const user = app.globalData.user;
    this.setData({
      user,
      roleName: roleNames[user.role] || user.role,
      canManageUsers: app.hasRole(["admin"]),
    });
  },

  async refreshUser() {
    try {
      const app = getApp();
      const user = await call("login");
      app.setUser(user);
      this.refreshLocalUser();
      toast("已刷新", "success");
    } catch (err) {
      toast(err.message || "刷新失败");
    }
  },

  goUserAdmin() {
    wx.navigateTo({ url: "/pages/user-admin/index" });
  },

  exportItems() {
    exporter.exportItems().catch((err) => toast(err.message || "导出失败"));
  },

  exportRecords() {
    exporter.exportRecords().catch((err) => toast(err.message || "导出失败"));
  },

  logout() {
    getApp().clearUser();
    wx.redirectTo({ url: "/pages/login/index" });
  },
});
