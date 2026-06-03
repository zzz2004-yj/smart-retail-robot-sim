// ==========================================================
// 智取云递 · 仿真配置文件
// 以后你主要改这个文件，不用改 index.html，也不用改 js/sim.js。
// 修改后保存，刷新网页即可看到效果。
// ==========================================================

window.SIM_CONFIG = {
  projectName: "智取云递 · 智慧零售机器人任务级仿真平台",

  // 1. 场地设置，单位：米
  field: {
    width: 10,
    height: 10
  },

  // 2. 起始区
  startZone: {
    x: 0.85,
    y: 8.80,
    w: 1.0,
    h: 0.75,
    label: "起始区"
  },

  // 3. 送货区 / 顾客接收平台
  deliveryPoint: {
    name: "ZONE_1",
    x: 8.35,
    y: 8.15,
    w: 1.0,
    h: 1.0,
    label: "送货区 ZONE_1"
  },

  // 4. 动态障碍区
  dynamicZone: {
    x: 3.10,
    y: 4.10,
    w: 4.20,
    h: 2.00,
    label: "动态障碍区"
  },

  // 5. 货架设置
  // name：货架名称
  // x、y：货架左上角位置
  // w、h：货架主体尺寸
  // levels：层数
  // columns：列数
  // slotColGap：列间距，想让货位横向更分散就调大
  // slotRowGap：层间距，想让货位纵向更分散就调大
  shelves: [
    { name: "A", x: 0.95, y: 0.95, w: 2.85, h: 0.55, levels: 3, columns: 3, slotColGap: 0.92, slotRowGap: 0.58 },
    { name: "B", x: 3.65, y: 0.95, w: 2.85, h: 0.55, levels: 3, columns: 3, slotColGap: 0.92, slotRowGap: 0.58 },
    { name: "C", x: 6.35, y: 0.95, w: 2.85, h: 0.55, levels: 3, columns: 3, slotColGap: 0.92, slotRowGap: 0.58 }
  ],

  // 6. 默认障碍物
  // x、y 是障碍物左上角坐标，w、h 是尺寸。
  obstacles: [
    { id: 1, x: 3.60, y: 4.40, w: 0.55, h: 0.55 },
    { id: 2, x: 5.80, y: 5.10, w: 0.55, h: 0.55 }
  ],

  // 7. 订单配置
  // shelf：货架名
  // level：第几层
  // pos：第几列
  orders: [
    { id: 1, good_name: "饮料罐", icon: "🥫", shelf: "A", level: 1, pos: 1 },
    { id: 2, good_name: "苹果", icon: "🍎", shelf: "C", level: 3, pos: 2 },
    { id: 3, good_name: "口香糖盒", icon: "▣", shelf: "B", level: 2, pos: 1 },
    { id: 4, good_name: "纸巾包", icon: "▤", shelf: "A", level: 2, pos: 3 },
    { id: 5, good_name: "牛奶盒", icon: "🥛", shelf: "C", level: 1, pos: 3 }
  ],

  // 8. 机器人参数
  robot: {
    radius: 0.18,
    baseSpeed: 0.95
  }
};
