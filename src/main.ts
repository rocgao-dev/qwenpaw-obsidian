import { Plugin, Notice, TFile, Menu, Modal, requestUrl } from "obsidian";
import { VIEW_TYPE_CHAT, QwenPawChatView } from "./chat-view";
import { QwenPawSettingTab, PluginSettings, DEFAULT_SETTINGS } from "./settings";
import { checkServerStatus, launchQwenPawApp } from "./api";

export default class QwenPawPlugin extends Plugin {
	settings: PluginSettings;
	/** 会话数据缓存（由 chat-view 读写） */
	convData: { conversations?: any[]; activeConvId?: string } = {};

	async onload() {
		await this.loadSettings();

		// ===== 注册侧边栏视图 =====
		this.registerView(VIEW_TYPE_CHAT, (leaf) => new QwenPawChatView(leaf, this));

		// ===== 注册 Ribbon 图标 =====
		this.addRibbonIcon("message-square", "QwenPaw 对话", () => {
			this.openChatView();
		});

		// ===== 命令列表 =====
		this.addCommand({
			id: "open-qwenpaw-chat",
			name: "打开 QwenPaw 对话面板",
			callback: () => this.openChatView(),
		});

		this.addCommand({
			id: "ask-qwenpaw-selection",
			name: "将选中内容发送给 QwenPaw",
			editorCallback: (editor) => {
				const selection = editor.getSelection();
				if (!selection) {
					new Notice("请先在编辑器中选中一些内容");
					return;
				}
				this.openChatViewWithText(`请分析以下内容：\n\n${selection}`);
			},
		});

		this.addCommand({
			id: "qwenpaw-quick-capture",
			name: "快速记录到收件箱（打开输入框）",
			callback: () => {
				new QuickCaptureModal(this).open();
			},
		});

		this.addCommand({
			id: "qwenpaw-explain-selection",
			name: "解释选中内容",
			editorCallback: (editor) => {
				const selection = editor.getSelection();
				if (!selection) {
					new Notice("请先选中一些内容");
					return;
				}
				this.openChatViewWithText(`请用通俗易懂的语言解释以下内容：\n\n${selection}`);
			},
		});

		this.addCommand({
			id: "qwenpaw-summarize-note",
			name: "总结当前笔记",
			editorCallback: async (_) => {
				const file = this.app.workspace.getActiveFile();
				if (!file) {
					new Notice("没有打开的笔记");
					return;
				}
				const content = await this.app.vault.read(file);
				this.openChatViewWithText(`请总结以下笔记的核心要点：\n\n${content}`);
			},
		});

		this.addCommand({
			id: "qwenpaw-improve-writing",
			name: "优化当前笔记的写作",
			editorCallback: async (_) => {
				const file = this.app.workspace.getActiveFile();
				if (!file) {
					new Notice("没有打开的笔记");
					return;
				}
				this.openChatViewWithText(
					"请帮我优化当前笔记的写作，改善表达、逻辑和结构。保持原始信息完整。",
				);
			},
		});

		this.addCommand({
			id: "qwenpaw-check-status",
			name: "检查 QwenPaw 服务状态",
			callback: async () => {
				const ok = await checkServerStatus({
					apiUrl: this.settings.apiUrl,
					agentId: this.settings.agentId,
					sessionId: this.settings.sessionId,
				});
				if (ok) {
					new Notice("✅ QwenPaw 服务运行正常");
				} else {
					new Notice(
						`❌ 无法连接 QwenPaw (${this.settings.apiUrl})\n请运行 qwenpaw app 启动服务`,
						5000,
					);
				}
			},
		});

		this.addCommand({
			id: "qwenpaw-research-topic",
			name: "研究一个主题（输入主题）",
			callback: () => {
				new ResearchTopicModal(this).open();
			},
		});

		this.addCommand({
			id: "qwenpaw-daily-note",
			name: "生成今日日记模板",
			callback: async () => {
				const today = new Date().toISOString().slice(0, 10);
				const fileName = `${today}.md`;
				const filePath = `01-日记/${fileName}`;

				const existing = this.app.vault.getAbstractFileByPath(filePath);
				if (existing instanceof TFile) {
					new Notice("今日日记已存在");
					const leaf = this.app.workspace.getLeaf(false);
					await leaf.openFile(existing);
					return;
				}

				const content = `---
tags: [type/daily]
created: ${today}
updated: ${today}
---

# ${today} 日记

## 📌 今日要点

-

## ✅ 待办事项

- [ ]

## 📝 记录

-

## 💭 反思

-

## 📊 投资研究

<!-- 如有投资研究，在此链接 -->
`;
				await this.app.vault.create(filePath, content);
				new Notice("✅ 已创建今日日记");
				const file = this.app.vault.getAbstractFileByPath(filePath);
				if (file instanceof TFile) {
					const leaf = this.app.workspace.getLeaf(false);
					await leaf.openFile(file);
				}
			},
		});

		// ===== 注册右键菜单 =====
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu: Menu, editor) => {
				const selection = editor.getSelection();
				if (selection) {
					menu.addItem((item) => {
						item.setTitle("🤖 QwenPaw: 解释选中内容")
							.setIcon("message-square")
							.onClick(() => {
								this.openChatViewWithText(`请解释以下内容：\n\n${selection}`);
							});
					});
					menu.addItem((item) => {
						item.setTitle("🤖 QwenPaw: 优化选中内容")
							.setIcon("pencil")
							.onClick(() => {
								this.openChatViewWithText(
									`请优化以下内容的写作，改善表达：\n\n${selection}`,
								);
							});
					});
				} else {
					menu.addItem((item) => {
						item.setTitle("🤖 问 QwenPaw")
							.setIcon("message-square")
							.onClick(() => this.openChatView());
					});
				}
			}),
		);

		// ===== 注册设置页 =====
		this.addSettingTab(new QwenPawSettingTab(this.app, this));

		// ===== 调试：测试 API 连接 =====
		this.addCommand({
			id: "qwenpaw-debug-test",
			name: "调试: 测试 API 连接",
			callback: async () => {
				const start = Date.now();
				console.log("=== QwenPaw Debug ===");
				console.log("API:", this.settings.apiUrl);
				
				// 测试连接
				try {
					const resp = await requestUrl({
						url: `${this.settings.apiUrl}/api/version`,
						method: "GET",
					});
					console.log("Version:", resp.json);
				} catch (e: any) {
					console.error("Version check failed:", e.message);
					new Notice("❌ 无法连接: " + e.message);
					return;
				}

				// 测试聊天
				new Notice("🔄 测试中，查看控制台...");
				try {
					const chatResp = await requestUrl({
						url: `${this.settings.apiUrl}/api/console/chat`,
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"X-Agent-Id": this.settings.agentId,
						},
						body: JSON.stringify({
							input: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
							session_id: "debug-test",
							channel: "console",
						}),
					});
					const text = chatResp.text;
					console.log("Response length:", text.length);
					console.log("First 500 chars:", text.slice(0, 500));
					
					// 解析 SSE
					const lines = text.split("\n").filter(l => l.startsWith("data: "));
					console.log("SSE lines:", lines.length);
					
					// 提取最后一条 message
					let finalText = "";
					for (const line of lines) {
						try {
							const data = JSON.parse(line.slice(6));
							if (data.object === "message" && data.type === "message" && data.status === "completed") {
								if (data.content) {
									for (const c of data.content) {
										if (c.type === "text" && c.text) finalText += c.text;
									}
								}
							}
						} catch {}
					}
					console.log("Final text:", finalText);
					new Notice(`✅ 测试通过 (${Date.now() - start}ms): ${finalText.slice(0, 50)}`);
				} catch (e: any) {
					console.error("Chat test failed:", e.message, e);
					new Notice("❌ 聊天测试失败: " + e.message);
				}
			},
		});

		// ===== 检查服务状态，必要时自动启动 =====
		setTimeout(async () => {
			let ok = await checkServerStatus({
				apiUrl: this.settings.apiUrl,
				agentId: this.settings.agentId,
				sessionId: this.settings.sessionId,
			});

			if (!ok) {
				console.log("🔄 QwenPaw 服务未运行，尝试自动启动...");
				launchQwenPawApp();

				// 等待服务就绪
				for (let i = 0; i < 15; i++) {
					await new Promise((r) => setTimeout(r, 1000));
					ok = await checkServerStatus({
						apiUrl: this.settings.apiUrl,
						agentId: this.settings.agentId,
						sessionId: this.settings.sessionId,
					});
					if (ok) break;
				}
			}

			if (ok) {
				console.log("✅ QwenPaw 服务已连接");
			} else {
				console.warn("❌ QwenPaw 服务未运行，请手动执行: qwenpaw app");
			}
		}, 3000);
	}

	async onunload() {
		this.app.workspace.detachLeavesOfType(VIEW_TYPE_CHAT);
	}

	async loadSettings() {
		const data = await this.loadData();
		if (data && typeof data === "object") {
			const { conversations, activeConvId, ...settingsData } = data as any;
			this.settings = Object.assign({}, DEFAULT_SETTINGS, settingsData);
			this.convData = {
				conversations: conversations || [],
				activeConvId: activeConvId || "",
			};
		} else {
			this.settings = Object.assign({}, DEFAULT_SETTINGS);
			this.convData = { conversations: [], activeConvId: "" };
		}
	}

	async saveSettings() {
		await this.saveData({
			...this.settings,
			conversations: this.convData.conversations || [],
			activeConvId: this.convData.activeConvId || "",
		});
	}

	async openChatView() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_CHAT)[0];

		if (!leaf) {
			const rightLeaf = workspace.getRightLeaf(false);
			if (!rightLeaf) {
				new Notice("无法打开侧边栏");
				return;
			}
			leaf = rightLeaf;
			await leaf.setViewState({
				type: VIEW_TYPE_CHAT,
				active: true,
			});
		}

		workspace.revealLeaf(leaf);
	}

	async openChatViewWithText(initialText: string) {
		await this.openChatView();
		setTimeout(() => {
			const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_CHAT);
			if (leaves.length > 0) {
				const view = leaves[0].view;
				if (view instanceof QwenPawChatView) {
					view.setInputText(initialText);
				}
			}
		}, 500);
	}

	async checkServerStatus(): Promise<boolean> {
		return checkServerStatus({
			apiUrl: this.settings.apiUrl,
			agentId: this.settings.agentId,
			sessionId: this.settings.sessionId,
		});
	}
}

// ===== 快速捕获弹窗 =====
class QuickCaptureModal extends Modal {
	plugin: QwenPawPlugin;

	constructor(plugin: QwenPawPlugin) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.style.width = "600px";

		contentEl.createEl("h2", { text: "📥 快速记录" });

		const textarea = contentEl.createEl("textarea", {
			attr: { placeholder: "输入笔记内容...\n\n支持 Markdown 格式", rows: "6" },
		});
		textarea.style.cssText = `
			width: 100%; padding: 12px; border-radius: 8px;
			border: 1px solid var(--background-modifier-border);
			background: var(--background-primary);
			font-size: 14px; resize: vertical; margin-bottom: 12px;
			font-family: var(--font-text);
		`;

		const btnContainer = contentEl.createDiv({ cls: "qwenpaw-modal-buttons" });

		const saveBtn = btnContainer.createEl("button", {
			text: "💾 保存到收件箱",
			cls: "mod-cta",
		});
		const askBtn = btnContainer.createEl("button", { text: "🤖 让 QwenPaw 处理" });
		const cancelBtn = btnContainer.createEl("button", { text: "取消" });

		saveBtn.addEventListener("click", async () => {
			const text = textarea.value.trim();
			if (!text) return;
			try {
				const today = new Date().toISOString().slice(0, 10);
				const time = new Date().toLocaleTimeString().replace(/:/g, "-");
				const frontmatter = `---
tags: [type/note, status/draft]
created: ${today}
updated: ${today}
---

`;
				await this.plugin.app.vault.create(
					`00-收件箱/快速记录-${today}-${time}.md`,
					frontmatter + text,
				);
				new Notice("✅ 已保存到收件箱");
				this.close();
			} catch (err: any) {
				new Notice(`❌ 保存失败: ${err.message}`);
			}
		});

		askBtn.addEventListener("click", () => {
			const text = textarea.value.trim();
			if (!text) return;
			this.close();
			this.plugin.openChatViewWithText(text);
		});

		cancelBtn.addEventListener("click", () => this.close());
		textarea.focus();
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

// ===== 主题研究弹窗 =====
class ResearchTopicModal extends Modal {
	plugin: QwenPawPlugin;

	constructor(plugin: QwenPawPlugin) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.style.width = "500px";

		contentEl.createEl("h2", { text: "🔍 输入研究主题" });

		const input = contentEl.createEl("input", {
			attr: {
				type: "text",
				placeholder: "例如：新能源汽车行业竞争格局",
			},
		});
		input.style.cssText = `
			width: 100%; padding: 10px; border-radius: 6px;
			border: 1px solid var(--background-modifier-border);
			font-size: 14px; margin-bottom: 12px;
		`;

		const btnContainer = contentEl.createDiv();

		const submitBtn = btnContainer.createEl("button", {
			text: "🔍 开始研究",
			cls: "mod-cta",
		});
		btnContainer
			.createEl("button", { text: "取消" })
			.addEventListener("click", () => this.close());

		submitBtn.addEventListener("click", () => {
			const topic = input.value.trim();
			if (!topic) return;
			this.close();
			this.plugin.openChatViewWithText(
				`请研究以下主题，给出全面深入的分析：\n\n**主题：${topic}**\n\n研究要求：\n1. 主题概述与背景\n2. 核心要点分析\n3. 关键数据和趋势\n4. 主要参与方\n5. 前景展望\n6. 参考资料链接`,
			);
		});

		input.addEventListener("keydown", (e) => {
			if (e.key === "Enter") submitBtn.click();
		});

		input.focus();
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
