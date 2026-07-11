# 水伴桌宠 🍼

一款清透冰水玻璃拟态风格的喝水记录单页面应用，陪伴你养成健康饮水习惯。

## ✨ 功能特性

- 🍎 **用户认证** - 注册/登录系统，密码使用 bcryptjs 加密存储
- 💧 **喝水记录** - 快速记录喝水量，支持自定义水量
- 💖 **好感度系统** - 每次喝水获得好感度，每日上限 15 点
- 📊 **数据统计** - 近7天饮水柱状图展示，进度环可视化
- 🏠 **桌宠互动** - 可爱水滴桌宠，可拖动位置，实时心情状态
- 🎨 **多皮肤切换** - 默认冰水、草莓甜心、柠檬汽水三种皮肤
- 🔔 **喝水提醒** - 桌面通知提醒，可自定义提醒间隔
- 📝 **健康小贴士** - 可编辑的健康饮水建议

## 🛠️ 技术栈

### 前端
- **Vue 3** - 渐进式 JavaScript 框架
- **Vite** - 下一代前端构建工具
- **Tailwind CSS 3** - 实用优先的 CSS 框架
- **Axios** - HTTP 请求库

### 后端
- **Node.js 20** - 运行时环境
- **腾讯云 CloudBase** - 云函数 + 云数据库
- **bcryptjs** - 密码加密（纯 JavaScript 实现）

## 📁 项目结构

```
├── index.html                    # 入口 HTML
├── src/
│   ├── api/
│   │   └── drink.js              # API 接口封装
│   ├── input.css                 # Tailwind CSS 入口
│   └── main.js                   # 主应用逻辑
├── functions/
│   └── drinkApi/                 # 云函数
│       ├── index.js              # 云函数入口
│       └── package.json          # 云函数依赖
├── cloudbaserc.json              # CloudBase 配置
├── vite.config.js                # Vite 配置
├── tailwind.config.js            # Tailwind 配置
├── postcss.config.js             # PostCSS 配置
└── database-schemas/             # 数据库表结构
    └── drink_record.json
```

## 🚀 本地开发

### 环境要求

- Node.js >= 18
- npm >= 9

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
npm run dev
```

访问 `http://localhost:5173` 查看应用。

### 构建生产版本

```bash
npm run build
```

构建产物位于 `dist/` 目录。

## ☁️ 部署到 CloudBase

### 1. 安装 CloudBase CLI

```bash
npm install -g @cloudbase/cli
```

### 2. 登录 CloudBase

```bash
tcb login
```

### 3. 部署云函数

```bash
tcb fn deploy drinkApi --force
```

### 4. 创建 HTTP 访问服务

```bash
tcb service create -p api -f drinkApi
```

### 5. 部署静态托管

```bash
tcb hosting deploy ./dist
```

## 🔌 API 接口文档

### 基础地址

```
https://<env-id>-<appid>.ap-shanghai.app.tcloudbase.com/api
```

### 接口列表

| 方法 | 路径 | 描述 |
|------|------|------|
| POST | `/register` | 用户注册 |
| POST | `/login` | 用户登录 |
| POST | `/addRecord` | 添加喝水记录 |
| GET | `/getAllRecord` | 查询所有记录 |
| GET | `/getTodayData` | 获取今日数据 |
| DELETE | `/delRecord` | 删除记录 |
| GET | `/getUserInfo` | 获取用户信息 |

### 接口详情

#### 1. 用户注册

```bash
POST /api/register
Content-Type: application/json

{
  "username": "string",
  "password": "string (至少6位)"
}
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": { "userId": "xxx" }
}
```

#### 2. 用户登录

```bash
POST /api/login
Content-Type: application/json

{
  "username": "string",
  "password": "string"
}
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": { "userId": "xxx", "favorPoint": 0 }
}
```

#### 3. 添加喝水记录

```bash
POST /api/addRecord
Content-Type: application/json

{
  "userId": "string",
  "duration": "number (喝水量 ml)",
  "remark": "string (可选)"
}
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": {
    "record": {...},
    "todayFavorGain": 2,
    "remainFavor": 13
  }
}
```

#### 4. 查询所有记录

```bash
GET /api/getAllRecord?userId=xxx
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": [{ "_id": "...", "duration": 200, ... }]
}
```

#### 5. 获取今日数据

```bash
GET /api/getTodayData?userId=xxx
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": {
    "count": 3,
    "todayFavorGain": 6,
    "remainFavor": 9,
    "favorPoint": 10,
    "records": [...]
  }
}
```

#### 6. 删除记录

```bash
DELETE /api/delRecord?_id=xxx&userId=xxx
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": {
    "deleted": 1,
    "todayFavorGain": 4,
    "remainFavor": 11
  }
}
```

#### 7. 获取用户信息

```bash
GET /api/getUserInfo?userId=xxx
```

**返回：**
```json
{
  "code": 200,
  "msg": "success",
  "data": { "favorPoint": 10, "username": "xxx" }
}
```

### 返回格式

**成功：**
```json
{ "code": 200, "msg": "success", "data": {...} }
```

**失败：**
```json
{ "code": 400, "msg": "错误信息", "data": null }
```

## 🗄️ 数据库结构

### users 集合

| 字段 | 类型 | 说明 |
|------|------|------|
| _id | string | 主键（自动生成） |
| username | string | 用户名 |
| password | string | 加密后的密码 |
| favorPoint | number | 总好感度（初始 0） |
| lastGainDay | string | 上次获取好感日期（Y-m-d） |

### drink_record 集合

| 字段 | 类型 | 说明 |
|------|------|------|
| _id | string | 主键（自动生成） |
| userId | string | 用户ID |
| duration | number | 喝水量（ml） |
| drinkTime | date | 喝水时间 |
| remark | string | 备注 |
| isFinish | boolean | 是否完成 |

## 📅 更新日志

### v1.0.0 (2026-07-11)

- ✅ 完成用户认证系统（注册/登录）
- ✅ 实现喝水记录 CRUD 接口
- ✅ 添加好感度系统（每日上限 15 点）
- ✅ 实现桌宠互动功能
- ✅ 支持多皮肤切换
- ✅ 添加喝水提醒通知
- ✅ 部署到腾讯云 CloudBase

## 📝 许可证

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

**清透冰水，伴你左右** 🌊