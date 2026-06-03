# 智取云递 · 配置文件可修改版 V7

这个版本的重点是：不用再去一大段 `index.html` 里面找代码。

以后你主要修改：

```text
config.js
```

## 1. 怎么打开仿真平台

双击打开：

```text
index.html
```

如果系统显示名称是 `index`，也没关系，它就是 `index.html`，只是 Windows 默认隐藏了后缀名。

## 2. 怎么修改仿真内容

不要双击 `config.js`，建议这样操作：

1. 右键 `config.js`
2. 选择“打开方式”
3. 选择“记事本”或“Visual Studio Code”
4. 修改内容后保存
5. 回到浏览器，刷新网页

## 3. 建议打开文件后缀名

Windows 资源管理器上方：

```text
查看 → 显示 → 文件扩展名
```

打开后，你会看到：

```text
index.html
config.js
README.md
```

这样就不会分不清哪个是网页、哪个是配置文件。

## 4. 你可以改哪些东西

### 改障碍物

在 `config.js` 里面找到：

```js
obstacles: [
  { id: 1, x: 3.60, y: 4.40, w: 0.55, h: 0.55 },
  { id: 2, x: 5.80, y: 5.10, w: 0.55, h: 0.55 }
]
```

### 改订单

找到：

```js
orders: [
  { id: 1, good_name: "饮料罐", icon: "🥫", shelf: "A", level: 1, pos: 1 }
]
```

### 改货架间距

找到：

```js
slotColGap: 0.92
slotRowGap: 0.58
```

- `slotColGap`：横向间距
- `slotRowGap`：纵向间距

## 5. 这个版本为什么更像仿真平台

这个版本把“仿真参数”和“仿真程序”分开了：

```text
config.js       负责场景、货架、订单、障碍物配置
js/sim.js       负责路径规划、任务调度、避障、抓取配送逻辑
css/style.css   负责界面样式
index.html      负责网页入口
```

所以它不是单纯网页，而是一个可以配置和修改的二维任务级仿真系统。
