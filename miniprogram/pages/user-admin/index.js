const { call, toast, ensureLogin } = require("../../utils/cloud");

const roleOptions = [
  { value: "admin", label: "管理员" },
  { value: "staff", label: "仓库人员" },
  { value: "viewer", label: "查看人员" },
];

function decorateUser(user, currentOpenid) {
  const role = roleOptions.find((item) => item.value === user.role) || roleOptions[2];
  return Object.assign({}, user, {
    editName: user.name || "",
    roleName: role.label,
    activeText: user.active ? "启用" : "停用",
    activeClass: user.active ? "" : "tag-danger",
    statusAction: user.active ? "停用" : "启用",
    isSelf: user.openid === currentOpenid,
  });
}

Page({
  data: {
    users: [],
    loading: false,
    roleOptions,
    currentOpenid: "",
  },

  onLoad() {
    if (!ensureLogin()) return;
    const app = getApp();
    if (!app.hasRole(["admin"])) {
      toast("只有管理员可以管理用户");
      wx.navigateBack();
      return;
    }
    this.setData({ currentOpenid: app.globalData.user.openid });
    this.loadUsers();
  },

  onPullDownRefresh() {
    this.loadUsers().finally(() => wx.stopPullDownRefresh());
  },

  async loadUsers() {
    this.setData({ loading: true });
    try {
      const data = await call("user", { action: "list" });
      this.setData({
        users: (data.users || []).map((user) => decorateUser(user, this.data.currentOpenid)),
      });
    } catch (err) {
      toast(err.message || "加载失败");
    } finally {
      this.setData({ loading: false });
    }
  },

  onNameInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({
      [`users[${index}].editName`]: e.detail.value,
    });
  },

  async saveName(e) {
    const index = Number(e.currentTarget.dataset.index);
    const user = this.data.users[index];
    if (!user) return;
    const name = String(user.editName || "").trim();
    if (!name) {
      toast("姓名不能为空");
      return;
    }
    if (name === user.name) {
      toast("姓名没有变化");
      return;
    }

    await this.updateUser(user._id, { name }, "姓名已保存");
  },

  changeRole(e) {
    const index = Number(e.currentTarget.dataset.index);
    const user = this.data.users[index];
    if (!user) return;

    wx.showActionSheet({
      itemList: roleOptions.map((item) => item.label),
      success: async (res) => {
        const role = roleOptions[res.tapIndex] && roleOptions[res.tapIndex].value;
        if (!role || role === user.role) return;
        await this.updateUser(user._id, { role }, "角色已更新");
      },
    });
  },

  toggleActive(e) {
    const index = Number(e.currentTarget.dataset.index);
    const user = this.data.users[index];
    if (!user) return;
    if (user.isSelf && user.active) {
      toast("不能停用自己的账号");
      return;
    }

    wx.showModal({
      title: user.active ? "停用账号" : "启用账号",
      content: user.active ? `停用后 ${user.name} 将不能登录和操作库存。` : `启用后 ${user.name} 可以重新登录小程序。`,
      confirmText: user.active ? "停用" : "启用",
      confirmColor: user.active ? "#B84040" : "#1F7A5B",
      success: async (res) => {
        if (!res.confirm) return;
        await this.updateUser(user._id, { active: !user.active }, user.active ? "账号已停用" : "账号已启用");
      },
    });
  },

  async updateUser(id, patch, message) {
    this.setData({ loading: true });
    try {
      const data = await call("user", Object.assign({ action: "update", id }, patch));
      const nextUser = decorateUser(data.user, this.data.currentOpenid);
      const users = this.data.users.map((item) => (item._id === id ? nextUser : item));
      this.setData({ users });

      const app = getApp();
      if (nextUser.openid === app.globalData.user.openid) {
        app.setUser(Object.assign({}, app.globalData.user, nextUser));
      }
      toast(message, "success");
    } catch (err) {
      toast(err.message || "更新失败");
    } finally {
      this.setData({ loading: false });
    }
  },
});
