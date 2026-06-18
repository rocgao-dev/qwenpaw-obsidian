import { App, PluginSettingTab, Setting } from "obsidian";
import QwenPawPlugin from "./main";

export const DEFAULT_SETTINGS: PluginSettings = {
	apiUrl: "http://localhost:8088",
	agentId: "default",
	sessionId: "obsidian-qwenpaw",
	defaultFolder: "00-收件箱",
	followClaudeMd: true,
	maxHistoryItems: 100,
	showTimestamps: true,
};

export interface PluginSettings {
	apiUrl: string;
	agentId: string;
	sessionId: string;
	defaultFolder: string;
	followClaudeMd: boolean;
	maxHistoryItems: number;
	showTimestamps: boolean;
}

export class QwenPawSettingTab extends PluginSettingTab {
	plugin: QwenPawPlugin;
	private statusEl: HTMLElement;

	constructor(app: App, plugin: QwenPawPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	async display(): Promise<void> {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "🤖 QwenPaw Assistant 设置" });

		// 连接状态
		const statusDiv = containerEl.createDiv({ cls: "qwenpaw-setting-status" });
		const isRunning = await this.plugin.checkServerStatus();
		statusDiv.innerHTML = `
			<div style="display:flex;align-items:center;gap:8px;padding:12px;border-radius:8px;background:var(--background-secondary);margin-bottom:16px;">
				<span style="color:${isRunning ? "#4caf50" : "#f44336"};font-size:20px;">●</span>
				<span>QwenPaw 服务: <strong>${isRunning ? "已连接 ✅" : "未连接 ❌"}</strong></span>
				${!isRunning ? '<span style="font-size:12px;color:var(--text-muted);">请运行 <code>qwenpaw app</code> 启动服务</span>' : ""}
			</div>
		`;

		containerEl.createEl("h3", { text: "🔗 连接配置" });

		new Setting(containerEl)
			.setName("API 地址")
			.setDesc("QwenPaw 服务的完整地址")
			.addText((text) =>
				text
					.setPlaceholder("http://localhost:8088")
					.setValue(this.plugin.settings.apiUrl)
					.onChange(async (value) => {
						this.plugin.settings.apiUrl = value;
						await this.plugin.saveSettings();
						this.display();
					})
			);

		new Setting(containerEl)
			.setName("Agent ID")
			.setDesc("要对话的 Agent")
			.addText((text) =>
				text
					.setPlaceholder("default")
					.setValue(this.plugin.settings.agentId)
					.onChange(async (value) => {
						this.plugin.settings.agentId = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("会话 ID")
			.setDesc("用于保持对话上下文连续")
			.addText((text) =>
				text
					.setPlaceholder("obsidian-qwenpaw")
					.setValue(this.plugin.settings.sessionId)
					.onChange(async (value) => {
						this.plugin.settings.sessionId = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "📝 笔记配置" });

		new Setting(containerEl)
			.setName("默认保存文件夹")
			.setDesc("快速保存笔记时的默认位置")
			.addText((text) =>
				text
					.setPlaceholder("00-收件箱")
					.setValue(this.plugin.settings.defaultFolder)
					.onChange(async (value) => {
						this.plugin.settings.defaultFolder = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("遵循 CLAUDE.md 规则")
			.setDesc("创建笔记时自动使用 frontmatter、标签、wikilink 等规范")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.followClaudeMd)
					.onChange(async (value) => {
						this.plugin.settings.followClaudeMd = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "🖥️ 显示设置" });

		new Setting(containerEl)
			.setName("最大历史记录数")
			.setDesc("侧边栏保存的最大消息数量")
			.addSlider((slider) =>
				slider
					.setLimits(10, 500, 10)
					.setValue(this.plugin.settings.maxHistoryItems)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.maxHistoryItems = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("显示时间戳")
			.setDesc("在消息气泡上显示时间")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showTimestamps)
					.onChange(async (value) => {
						this.plugin.settings.showTimestamps = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("hr");

		const infoEl = containerEl.createDiv({ cls: "qwenpaw-setting-info" });
		infoEl.innerHTML = `
			<p style="color:var(--text-muted);font-size:12px;">
			💡 提示：确保 QwenPaw 服务正在运行（<code>qwenpaw app</code>）<br>
			📖 插件遵循仓库 <code>CLAUDE.md</code> 规范（PARA 结构、frontmatter、wikilink）<br>
			🔌 API 文档: <a href="https://qwenpaw.agentscope.io">qwenpaw.agentscope.io</a>
			</p>
		`;
	}
}
