# QwenPaw Assistant

在 Obsidian 中直接调用 QwenPaw AI Agent —— 聊天、写作、研究、创建笔记、整理知识库。

Chat with QwenPaw AI Agent directly in Obsidian — chat, write, research, create notes, and organize your knowledge base.

---

## 功能 / Features

- 💬 **侧边栏对话** — 在 Obsidian 右侧面板直接与 QwenPaw 对话
- 📎 **笔记上下文** — 将当前笔记作为上下文发送，让 AI 分析/总结/优化
- 📝 **快速记录** — 一键保存内容到收件箱（遵循 CLAUDE.md 的 frontmatter 规范）
- 🔍 **主题研究** — 输入主题，AI 全面深入研究
- 📅 **今日日记** — 自动生成日记模板（PARA 结构）
- 🖱️ **右键菜单** — 选中文本后右键 → QwenPaw 解释/优化
- 🎨 **Markdown 渲染** — AI 回复支持富文本显示
- 🔄 **多会话管理** — 标签页切换，对话历史持久保存
- 🚀 **自动启动后端** — 检测到服务未运行自动启动 `qwenpaw app`

---

## 系统要求 / Requirements

- **Obsidian** ≥ 0.15.0
- **QwenPaw 后端服务**（`qwenpaw app`）已安装
- 仅支持桌面端（Windows / macOS / Linux）

---

## 安装 / Installation

### 1. 安装 QwenPaw 后端

确保 `qwenpaw` 命令行工具已安装，能够在终端中运行：

```bash
qwenpaw app
```

插件启动时会自动检测后端是否运行，如未运行会自动在后台启动。

### 2. 安装插件

#### 方式一：手动安装

1. 在 Obsidian vault 中打开 `.obsidian/plugins/` 目录
2. 创建文件夹 `qwenpaw-obsidian/`
3. 将以下文件复制到该文件夹：
   - `main.js`
   - `manifest.json`
   - `styles.css`
4. 重启 Obsidian
5. 在 设置 → 第三方插件 → 启用 QwenPaw Assistant

#### 方式二：通过 BRAT 安装

1. 安装 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 插件
2. 在 BRAT 设置中添加此仓库的 GitHub URL
3. BRAT 会自动安装并保持更新

#### 方式三：Obsidian 社区插件市场（待上架）

---

## 配置 / Configuration

打开 设置 → QwenPaw Assistant：

| 设置项 | 默认值 | 说明 |
|--------|--------|------|
| API 地址 | `http://localhost:8088` | QwenPaw 服务地址 |
| Agent ID | `default` | 要使用的 Agent |
| 会话 ID | `obsidian-qwenpaw` | 保持对话上下文 |
| 默认保存文件夹 | `00-收件箱` | 快速保存笔记位置 |
| 遵循 CLAUDE.md | 开启 | 自动使用 frontmatter / wikilink 规范 |
| 最大历史记录 | 100 | 每条对话保存的消息上限 |
| 显示时间戳 | 开启 | 消息气泡显示时间 |

---

## 使用 / Usage

### 命令面板（`Ctrl+P`）

| 命令 | 功能 |
|------|------|
| `打开 QwenPaw 对话面板` | 打开/切换到对话侧边栏 |
| `将选中内容发送给 QwenPaw` | 分析选中的文本 |
| `快速记录到收件箱` | 弹出输入框保存笔记 |
| `解释选中内容` | 用通俗语言解释选中文本 |
| `总结当前笔记` | 生成笔记摘要 |
| `优化当前笔记的写作` | 改善表达和逻辑 |
| `研究一个主题` | 输入主题进行全面研究 |
| `生成今日日记模板` | 创建当天的日记文件 |
| `检查 QwenPaw 服务状态` | 测试后端连接 |

### 右键菜单

在编辑器中选中文本后右键：
- **🤖 QwenPaw: 解释选中内容**
- **🤖 QwenPaw: 优化选中内容**

---

## 开发 / Development

```bash
# 克隆仓库
git clone <repo-url>
cd qwenpaw-obsidian

# 安装依赖
npm install

# 开发模式（自动重新编译）
npm run dev

# 生产构建
npm run build
```

---

## 项目结构 / Project Structure

```
qwenpaw-obsidian/
├── src/
│   ├── main.ts        # 插件入口，命令注册，生命周期
│   ├── chat-view.ts   # 对话侧边栏视图
│   ├── api.ts         # 后端 API 通信 + 自动启动
│   ├── settings.ts    # 设置面板
│   └── claude-md.ts   # CLAUDE.md 规则处理
├── main.js            # 编译后的插件文件
├── manifest.json      # Obsidian 插件清单
├── styles.css         # 样式
├── esbuild.config.mjs # 构建配置
├── tsconfig.json      # TypeScript 配置
└── package.json       # 依赖管理
```

---

## License

MIT
