# 智交付 · 设备交付管理

一套通用的**设备收货、验收、交付管理系统**。服务器、家电、集装箱、医疗器械……只要是"一批设备从发货到交付"，都能用。

每台设备一个二维码，拿手机一扫，就能看到它从发货、到货、开箱核对、通电测试，到验收、移交的全过程。资料不齐，不许验收。

![首页](docs/home.png)

## 能做什么

- **导入清单**：把 Excel 设备清单拖进来，自动认列（序号、名称、型号、序列号、单位、厂家……）。
- **一物一码**：每台设备生成二维码，手机扫码看全程、改状态、拍照上传。
- **项目分层**：一批货一个项目，项目下面可以再拆子项。
- **AI 读铭牌**：拍一张设备铭牌照片，AI 自动读出型号和序列号。
- **AI 助手 NANA**：用大白话问"还有多少台没验收""某个型号到了几台"，它直接查数据回答。
- **导出验收登记表**：一键导出 Word，模板可以换成你自己的。

## 长什么样

**项目页**：四步走（导入清单 → 印码贴码 → 扫码办理 → 导出资料），一眼看到每个环节有几台。

![项目页](docs/project.png)

**查设备**：搜编号、名称、型号、序列号，每台的进度条走到哪一步一目了然。

![查设备](docs/ledger.png)

**报表**：到货、验收、移交、合格证覆盖，数字实时算出来。

![报表](docs/reports.png)

**手机上**：扫码打开一台设备看全程；待办页告诉你今天要做什么。

<p>
  <img src="docs/device-mobile.png" width="300" alt="手机设备页">
  &nbsp;&nbsp;
  <img src="docs/work-mobile.png" width="300" alt="手机待办页">
</p>

## 用到的东西

- 前端：纯 HTML + JavaScript，不用编译
- 后端：Cloudflare Pages Functions
- 数据：Cloudflare D1（数据库）+ KV（缓存）
- AI：任何兼容 OpenAI 格式的接口

Cloudflare 免费额度就够小团队用，不用绑卡。

## 部署

```bash
npm install -g wrangler
wrangler login

# 1. 建数据库和缓存，把返回的 id 填进 wrangler.toml
wrangler d1 create zhijiaofu
wrangler kv namespace create ZJF

# 2. 建表
wrangler d1 migrations apply zhijiaofu --remote

# 3. 设口令和 AI 钥匙（不会进代码）
wrangler pages secret put OP_PIN
wrangler pages secret put AI_KEY

# 4. 上线
wrangler pages deploy public
```

在 `wrangler.toml` 里填 AI 接口地址和模型名；在 `functions/_lib/read.js` 开头改单位名称和联系人。

本地预览：

```bash
wrangler pages dev public --d1 DB=<你的D1 id> --kv ZJF=<你的KV id>
```

本地的口令和钥匙写在 `.dev.vars`（已在 .gitignore 里，不会上传）：

```
OP_PIN=123456
AI_KEY=你的钥匙
```

## 演示数据

自带的演示数据全部是虚构的。首次打开会自动灌入，可以在后台一键重置。想换成自己的演示数据，改 `scripts/build-seed.mjs` 后运行 `node scripts/build-seed.mjs`。

## 许可

MIT。随便用，随便改。
