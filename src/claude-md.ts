import { App, TFolder, TFile, stringifyYaml, parseYaml, Notice } from "obsidian";

/**
 * CLAUDE.md 规则解析与遵循
 * 从仓库根目录读取 CLAUDE.md 并解析关键规范
 */

export interface ClaudeMdRules {
	/** 仓库是否遵循 PARA 体系 */
	paraStructure: boolean;
	/** 各个文件夹的用途 */
	folders: Record<string, string>;
	/** 标签体系 */
	tags: {
		type: string[];
		status: string[];
		area: string[];
		tech: string[];
	};
	/** 日记命名格式 */
	dailyFormat: string;
	/** 是否使用 wikilink */
	useWikilinks: boolean;
	/** 投资研究路径 */
	investmentResearchPath: string;
}

const DEFAULT_RULES: ClaudeMdRules = {
	paraStructure: true,
	folders: {
		"00-收件箱": "快速捕获，未经整理的临时笔记",
		"01-日记": "每日日记",
		"02-项目": "有明确目标和截止时间的行动集合",
		"03-领域": "持续维护的责任领域",
		"04-资源": "参考资料、学习笔记",
		"05-归档": "已完成或不再活跃的笔记",
	},
	tags: {
		type: ["permanent", "literature", "meeting", "daily", "note", "index"],
		status: ["draft", "revised", "completed"],
		area: ["ai", "dev", "design", "biz", "investment"],
		tech: ["python", "js", "docker"],
	},
	dailyFormat: "YYYY-MM-DD",
	useWikilinks: true,
	investmentResearchPath: "03-领域/投资研究",
};

export function getDefaultFrontmatter(): Record<string, any> {
	return {
		tags: [],
		created: new Date().toISOString().slice(0, 10),
		updated: new Date().toISOString().slice(0, 10),
	};
}

export function determineNoteFolder(title: string, rules: ClaudeMdRules): string {
	const lower = title.toLowerCase();

	// 日记
	if (/^\d{4}-\d{2}-\d{2}/.test(title)) {
		return "01-日记";
	}

	// 项目相关
	if (
		lower.includes("项目") ||
		lower.includes("方案") ||
		lower.includes("计划") ||
		lower.includes("roadmap") ||
		lower.includes("milestone")
	) {
		return "02-项目";
	}

	// 会议记录
	if (lower.includes("会议") || lower.startsWith("meeting")) {
		return "03-领域";
	}

	// 投资研究
	if (
		lower.includes("投资") ||
		lower.includes("宏观") ||
		lower.includes("行业") ||
		lower.includes("公司") ||
		lower.includes("组合") ||
		lower.includes("估值") ||
		lower.includes("分析")
	) {
		return rules.investmentResearchPath || "03-领域";
	}

	// 默认放入收件箱
	return "00-收件箱";
}

export function generateFileName(title: string, rules: ClaudeMdRules): string {
	const now = new Date();
	const dateStr = now.toISOString().slice(0, 10);

	// 日记
	if (title === "日记" || title === "daily") {
		return `${dateStr}.md`;
	}

	// 会议记录
	if (title.startsWith("会议") || title.toLowerCase().startsWith("meeting")) {
		return `${title}-${dateStr}.md`;
	}

	// 清理不允许的字符
	const cleanName = title.replace(/[\\/:*?"<>|]/g, "-").trim().slice(0, 100);
	return `${cleanName}.md`;
}

export function buildNoteContent(
	title: string,
	body: string,
	folder: string,
	rules: ClaudeMdRules,
): { folder: string; fileName: string; content: string } {
	const targetFolder = folder || determineNoteFolder(title, rules);
	const fileName = generateFileName(title, rules);

	const frontmatter = getDefaultFrontmatter();
	frontmatter.tags = ["type/note"];

	// 根据文件夹自动添加标签
	if (targetFolder.includes("投资研究")) {
		frontmatter.tags.push("area/investment");
	}
	if (targetFolder === "02-项目") {
		frontmatter.tags.push("status/draft");
	}

	const frontmatterStr = stringifyYaml(frontmatter);

	let content = "";
	if (rules.useWikilinks) {
		// 添加反向链接
		content = `---\n${frontmatterStr}---\n\n${body}\n\n`;
		// 添加相关链接区域
		content += `---\n\n**相关笔记：**\n`;
	} else {
		content = `---\n${frontmatterStr}---\n\n${body}\n`;
	}

	return { folder: targetFolder, fileName, content };
}

export async function ensureFolderExists(app: App, folderPath: string): Promise<TFolder | null> {
	const existing = app.vault.getAbstractFileByPath(folderPath);
	if (existing instanceof TFolder) return existing;
	try {
		return await app.vault.createFolder(folderPath);
	} catch {
		return null;
	}
}

export async function createNoteWithRules(
	app: App,
	title: string,
	body: string,
	suggestedFolder?: string,
): Promise<TFile | null> {
	const rules = DEFAULT_RULES;

	const { folder, fileName, content } = buildNoteContent(
		title,
		body,
		suggestedFolder || "",
		rules,
	);

	await ensureFolderExists(app, folder);

	const filePath = `${folder}/${fileName}`;
	const existing = app.vault.getAbstractFileByPath(filePath);

	if (existing instanceof TFile) {
		new Notice(`⚠️ 文件已存在: ${fileName}，已覆盖`);
		await app.vault.modify(existing, content);
		return existing;
	}

	return await app.vault.create(filePath, content);
}
