App({
  globalData: {
    // 在微信开发者工具「云开发」面板创建环境后，把环境 ID 填到这里。
    env: "cloud1-d1gchgm2xe3417a33",
    user: null,
    roles: {
      admin: "管理员",
      staff: "仓库人员",
      viewer: "查看人员",
    },
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用支持云开发的微信开发者工具和基础库。");
      return;
    }

    wx.cloud.init({
      env: this.globalData.env || undefined,
      traceUser: true,
    });

    this.globalData.user = wx.getStorageSync("user") || null;
  },

  setUser(user) {
    this.globalData.user = user;
    wx.setStorageSync("user", user);
  },

  clearUser() {
    this.globalData.user = null;
    wx.removeStorageSync("user");
  },

  hasRole(roles) {
    const user = this.globalData.user;
    return !!user && roles.indexOf(user.role) > -1;
  },
});
