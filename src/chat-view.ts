import { App, ItemView, WorkspaceLeaf, Notice, TFile, MarkdownRenderer, Component } from "obsidian";
import QwenPawPlugin from "./main";
import { streamChat, checkServerStatus, launchQwenPawApp } from "./api";
import { createNoteWithRules } from "./claude-md";

export const VIEW_TYPE_CHAT = "qwenpaw-chat-view";

interface StoredMessage {
	role: "user" | "assistant";
	text: string;
	timestamp: number;
}

interface Conversation {
	id: string;
	title: string;
	messages: StoredMessage[];
	createdAt: number;
}

export class QwenPawChatView extends ItemView {
	plugin: QwenPawPlugin;
	private container: HTMLDivElement;
	private messagesEl: HTMLDivElement;
	private inputEl: HTMLTextAreaElement;
	private sendBtn: HTMLButtonElement;
	private statusDot: HTMLSpanElement;
	private statusText: HTMLSpanElement;
	private contextBar: HTMLDivElement;
	private currentContextPath: string = "";
	private isProcessing = false;
	private component: Component;
	private conversations: Conversation[] = [];
	private activeConvId: string = "";
	private tabBarEl: HTMLDivElement;

	constructor(leaf: WorkspaceLeaf, plugin: QwenPawPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.component = new Component();
	}

	getViewType(): string {
		return VIEW_TYPE_CHAT;
	}

	getDisplayText(): string {
		return "QwenPaw";
	}

	getIcon(): string {
		return "message-square";
	}

	/** 外部设置输入框文本（从命令调用） */
	setInputText(text: string) {
		if (this.inputEl) {
			this.inputEl.value = text;
			this.inputEl.focus();
			// 调整高度
			this.inputEl.style.height = "auto";
			this.inputEl.style.height = Math.min(this.inputEl.scrollHeight, 120) + "px";
		}
	}

	async onOpen() {
		this.loadConversations();
		this.render();
		this.updateConnectionStatus();
		this.bindEvents();
		this.registerInterval(window.setInterval(() => this.updateConnectionStatus(), 30000));
	}

	async onClose() {
		this.saveConversations();
		this.component.unload();
		this.container?.empty();
	}

	private render() {
		this.container = this.contentEl.createDiv({ cls: "qwenpaw-container" });
		this.container.innerHTML = `
			<div class="qwenpaw-header">
				<div class="qwenpaw-header-left">
					<span class="qwenpaw-status-dot" id="qwenpaw-status-dot">●</span>
					<span class="qwenpaw-header-title">QwenPaw</span>
				</div>
				<div class="qwenpaw-header-actions">
					<button class="clickable-icon" id="qwenpaw-btn-new" title="新建对话">＋</button>
					<button class="clickable-icon" id="qwenpaw-btn-context" title="附加当前笔记上下文">📎</button>
					<button class="clickable-icon" id="qwenpaw-btn-clear" title="清空对话">🗑️</button>
				</div>
			</div>
			<div class="qwenpaw-tab-bar" id="qwenpaw-tab-bar"></div>
			<div class="qwenpaw-context-bar" id="qwenpaw-context-bar" style="display:none;"></div>
			<div class="qwenpaw-messages" id="qwenpaw-messages"></div>
			<div class="qwenpaw-status-bar" id="qwenpaw-status-bar">
				<span id="qwenpaw-status-text">就绪</span>
			</div>
			<div class="qwenpaw-input-area">
				<textarea class="qwenpaw-input" id="qwenpaw-input" placeholder="输入消息...（Enter 发送，Shift+Enter 换行）" rows="2"></textarea>
				<button class="qwenpaw-send-btn" id="qwenpaw-send-btn">发送</button>
			</div>
		`;

		this.messagesEl = this.container.querySelector("#qwenpaw-messages")!;
		this.inputEl = this.container.querySelector("#qwenpaw-input") as HTMLTextAreaElement;
		this.sendBtn = this.container.querySelector("#qwenpaw-send-btn") as HTMLButtonElement;
		this.statusDot = this.container.querySelector("#qwenpaw-status-dot") as HTMLSpanElement;
		this.statusText = this.container.querySelector("#qwenpaw-status-text") as HTMLSpanElement;
		this.contextBar = this.container.querySelector("#qwenpaw-context-bar") as HTMLDivElement;
		this.tabBarEl = this.container.querySelector("#qwenpaw-tab-bar") as HTMLDivElement;

		// 按钮事件
		this.container.querySelector("#qwenpaw-btn-new")!
			.addEventListener("click", () => this.newConversation());
		this.container.querySelector("#qwenpaw-btn-context")!
			.addEventListener("click", () => this.toggleContextNote());
		this.container.querySelector("#qwenpaw-btn-clear")!
			.addEventListener("click", () => this.clearConversation());

		this.renderTabs();
		this.renderMessages();
	}

	private bindEvents() {
		this.sendBtn.addEventListener("click", () => this.sendMessage());
		this.inputEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				this.sendMessage();
			}
		});
		this.inputEl.addEventListener("input", () => {
			this.inputEl.style.height = "auto";
			this.inputEl.style.height = Math.min(this.inputEl.scrollHeight, 120) + "px";
		});
	}

	private renderTabs() {
		this.tabBarEl.empty();
		this.conversations.forEach((conv) => {
			const tab = this.tabBarEl.createEl("button", {
				cls: `qwenpaw-tab ${conv.id === this.activeConvId ? "qwenpaw-tab-active" : ""}`,
			});
			tab.setText(conv.title.slice(0, 20));
			tab.addEventListener("click", () => this.switchConversation(conv.id));

			if (this.conversations.length > 1) {
				const closeBtn = tab.createSpan({ cls: "qwenpaw-tab-close", text: "×" });
				closeBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					this.closeConversation(conv.id);
				});
			}
		});
	}

	private renderMessages() {
		this.messagesEl.empty();
		const activeConv = this.conversations.find((c) => c.id === this.activeConvId);
		if (!activeConv) return;

		if (activeConv.messages.length === 0) {
			// 空白欢迎状态
			const welcomeEl = this.messagesEl.createDiv({
				cls: "qwenpaw-welcome",
			});
			welcomeEl.innerHTML = `
				<div style="text-align:center;padding:40px 20px;color:var(--text-muted);">
					<div style="font-size:48px;margin-bottom:16px;">🤖</div>
					<div style="font-size:16px;font-weight:600;margin-bottom:8px;">QwenPaw Assistant</div>
					<div style="font-size:13px;margin-bottom:16px;">在 Obsidian 中调用 QwenPaw AI 助手</div>
					<div style="font-size:12px;background:var(--background-secondary);padding:12px;border-radius:8px;display:inline-block;">
						💡 输入消息开始对话<br>
						📎 点击 <strong>📎</strong> 附加当前笔记作为上下文<br>
						🔧 确保 QwenPaw 服务正在运行：<code>qwenpaw app</code>
					</div>
				</div>
			`;
			return;
		}

		activeConv.messages.forEach((msg) => {
			this.appendMessageBubble(msg.role, msg.text, msg.timestamp);
		});
		this.scrollToBottom();
	}

	private appendMessageBubble(
		role: "user" | "assistant",
		text: string,
		timestamp?: number,
	): HTMLDivElement {
		const msgEl = this.messagesEl.createDiv({ cls: `qwenpaw-msg qwenpaw-msg-${role}` });

		const avatar = msgEl.createDiv({ cls: "qwenpaw-msg-avatar" });
		avatar.setText(role === "user" ? "👤" : "🤖");

		const bubble = msgEl.createDiv({ cls: "qwenpaw-msg-bubble" });
		const contentEl = bubble.createDiv({ cls: "qwenpaw-msg-content" });

		if (role === "assistant") {
			// 用 Obsidian 的 MarkdownRenderer 渲染富文本
			MarkdownRenderer.render(
				this.app,
				text || " ",
				contentEl,
				"",
				this.component,
			);
		} else {
			contentEl.setText(text);
		}

		if (this.plugin.settings.showTimestamps && timestamp) {
			bubble.createDiv({ cls: "qwenpaw-msg-time" }).setText(
				new Date(timestamp).toLocaleTimeString(),
			);
		}

		return msgEl;
	}

	private autoLaunchAttempted = false;

	private async updateConnectionStatus() {
		let isRunning = await checkServerStatus({
			apiUrl: this.plugin.settings.apiUrl,
			agentId: this.plugin.settings.agentId,
			sessionId: this.plugin.settings.sessionId,
		});

		// 如果服务未运行，尝试自动启动
		if (!isRunning && !this.autoLaunchAttempted) {
			this.autoLaunchAttempted = true;
			this.statusDot.style.color = "#ff9800";
			this.statusText.setText("正在启动 QwenPaw...");

			const launched = launchQwenPawApp();
			if (launched) {
				// 等待服务启动，最多等 15 秒
				for (let i = 0; i < 15; i++) {
					await new Promise((r) => setTimeout(r, 1000));
					isRunning = await checkServerStatus({
						apiUrl: this.plugin.settings.apiUrl,
						agentId: this.plugin.settings.agentId,
						sessionId: this.plugin.settings.sessionId,
					});
					if (isRunning) break;
					this.statusText.setText(`正在启动 QwenPaw... (${i + 1}s)`);
				}
			}
		}

		this.statusDot.style.color = isRunning ? "#4caf50" : "#f44336";
		if (isRunning) {
			this.statusText.setText("已连接 ✅");
		} else {
			this.statusText.setText("❌ QwenPaw 未启动 — 运行 qwenpaw app");
		}
	}

	private async sendMessage() {
		if (this.isProcessing) return;

		const text = this.inputEl.value.trim();
		if (!text) return;

		this.inputEl.value = "";
		this.inputEl.style.height = "auto";
		this.appendMessageBubble("user", text, Date.now());
		this.scrollToBottom();

		this.isProcessing = true;
		this.sendBtn.disabled = true;
		this.sendBtn.setText("⏳");
		this.statusText.setText("思考中...");

		// 占位气泡
		const placeholderEl = this.appendMessageBubble("assistant", "思考中...");
		const contentEl = placeholderEl.querySelector(".qwenpaw-msg-content")!;
		this.scrollToBottom();

		// 读取上下文笔记
		let contextNote = "";
		if (this.currentContextPath) {
			const file = this.app.vault.getAbstractFileByPath(this.currentContextPath);
			if (file instanceof TFile) {
				contextNote = await this.app.vault.read(file);
			}
		}

		try {
			let fullText = "";

			await streamChat(
				{
					apiUrl: this.plugin.settings.apiUrl,
					agentId: this.plugin.settings.agentId,
					sessionId: this.plugin.settings.sessionId,
				},
				text,
				contextNote,
				// onChunk: 实时更新
				(chunk) => {
					fullText = chunk;
					contentEl.empty();
					MarkdownRenderer.render(
						this.app,
						fullText || " ",
						contentEl,
						"",
						this.component,
					);
					this.scrollToBottom();
				},
				// onToolCall
				(name) => this.statusText.setText(`🔧 使用工具: ${name}`),
				// onToolResult
				() => this.statusText.setText("📊 获取结果..."),
				// onThinking
				() => this.statusText.setText("💭 思考中..."),
				// onError
				(err) => {
					contentEl.setText(`❌ ${err}`);
					this.statusText.setText("出错了");
				},
				// onDone
				() => this.statusText.setText("就绪 ✓"),
			);

			// 保存消息历史
			this.saveMessage("user", text);
			this.saveMessage("assistant", fullText);
		} catch (err: any) {
			contentEl.setText(`❌ 错误: ${err.message}`);
			this.statusText.setText("连接失败");
			new Notice(`QwenPaw 错误: ${err.message}`);
		} finally {
			this.isProcessing = false;
			this.sendBtn.disabled = false;
			this.sendBtn.setText("发送");
		}
	}

	private saveMessage(role: "user" | "assistant", text: string) {
		const conv = this.conversations.find((c) => c.id === this.activeConvId);
		if (!conv) return;

		conv.messages.push({ role, text, timestamp: Date.now() });

		if (conv.messages.length > this.plugin.settings.maxHistoryItems) {
			conv.messages = conv.messages.slice(-this.plugin.settings.maxHistoryItems);
		}

		// 自动命名对话
		if (conv.messages.length === 1 && role === "user") {
			conv.title = text.slice(0, 40) + (text.length > 40 ? "..." : "");
			this.renderTabs();
		}

		this.saveConversations();
	}

	private newConversation() {
		const id = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		this.conversations.push({
			id,
			title: "新对话",
			messages: [],
			createdAt: Date.now(),
		});
		this.activeConvId = id;
		this.renderTabs();
		this.renderMessages();
		this.saveConversations();
	}

	private switchConversation(id: string) {
		this.activeConvId = id;
		this.renderTabs();
		this.renderMessages();
		this.saveConversations();
	}

	private closeConversation(id: string) {
		this.conversations = this.conversations.filter((c) => c.id !== id);
		if (this.activeConvId === id) {
			this.activeConvId =
				this.conversations.length > 0
					? this.conversations[this.conversations.length - 1].id
					: "";
			if (!this.activeConvId) {
				this.newConversation();
				return;
			}
		}
		this.renderTabs();
		this.renderMessages();
		this.saveConversations();
	}

	private clearConversation() {
		const conv = this.conversations.find((c) => c.id === this.activeConvId);
		if (!conv) return;
		conv.messages = [];
		this.renderMessages();
		this.saveConversations();
	}

	private toggleContextNote() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice("没有打开的笔记");
			return;
		}

		if (this.currentContextPath === activeFile.path) {
			this.currentContextPath = "";
			this.contextBar.style.display = "none";
			new Notice("已移除笔记上下文");
			return;
		}

		this.currentContextPath = activeFile.path;
		this.contextBar.style.display = "flex";
		this.contextBar.innerHTML = `
			<span style="font-size:12px;">📄 上下文: ${activeFile.name}</span>
			<button class="clickable-icon" id="qwenpaw-remove-context" style="margin-left:auto;">×</button>
		`;
		this.contextBar.querySelector("#qwenpaw-remove-context")!
			.addEventListener("click", () => {
				this.currentContextPath = "";
				this.contextBar.style.display = "none";
			});
		new Notice(`✅ 已附加笔记: ${activeFile.name}`);
	}

	private scrollToBottom() {
		setTimeout(() => {
			this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
		}, 50);
	}

	private loadConversations() {
		const data = this.plugin.convData;
		if (data.conversations && data.conversations.length > 0) {
			this.conversations = data.conversations as Conversation[];
			this.activeConvId = data.activeConvId || this.conversations[0].id;
		} else {
			this.newConversation();
		}
	}

	private saveConversations() {
		this.plugin.convData = {
			conversations: this.conversations,
			activeConvId: this.activeConvId,
		};
		// 异步保存到磁盘
		this.plugin.saveSettings();
	}
}
