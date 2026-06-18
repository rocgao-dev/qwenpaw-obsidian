import { requestUrl } from "obsidian";

export interface QwenPawConfig {
	apiUrl: string;
	agentId: string;
	sessionId: string;
}

const CLIENT_ID = "obsidian-v4";

export async function checkServerStatus(config: QwenPawConfig): Promise<boolean> {
	try {
		await requestUrl({
			url: `${config.apiUrl}/api/version`,
			method: "GET",
		});
		return true;
	} catch {
		return false;
	}
}

/**
 * 在后台启动 QwenPaw 服务
 * 使用 child_process.spawn 以完全脱离终端的方式启动
 * 返回 true 表示进程已启动（不保证服务已就绪）
 */
export function launchQwenPawApp(): boolean {
	try {
		// Obsidian 是 Electron 应用，可以直接使用 Node.js child_process
		const { spawn } = require("child_process") as typeof import("child_process");
		const path = require("path") as typeof import("path");

		// QwenPaw 安装目录
		const qwenpawDir = path.join(
			process.env.LOCALAPPDATA || "C:\\Users\\Administrator\\AppData\\Local",
			"QwenPaw",
		);
		const pythonExe = path.join(qwenpawDir, "python.exe");

		// 以完全脱离的方式启动（detached + unref + windowsHide）
		const child = spawn(
			pythonExe,
			["-u", "-m", "qwenpaw", "app"],
			{
				cwd: process.env.USERPROFILE || "C:\\Users\\Administrator",
				detached: true,
				stdio: "ignore",
				windowsHide: true,
				env: { ...process.env },
			},
		);

		// 解除父子进程关联，让 qwenpaw 独立运行
		child.unref();

		console.log("[QwenPaw] Auto-launched qwenpaw app (PID:", child.pid, ")");
		return true;
	} catch (err: any) {
		console.error("[QwenPaw] Failed to auto-launch:", err.message);
		return false;
	}
}

/**
 * 流式聊天 — 用 Obsidian requestUrl 绕过 CORS
 * 
 * requestUrl 返回完整响应体，不是真正流式，但对用户体验影响很小
 * 解析 SSE 文本后分批回调，模拟流式效果
 */
export async function streamChat(
	config: QwenPawConfig,
	text: string,
	contextNote?: string,
	onChunk?: (text: string) => void,
	_onToolCall?: (name: string, input: string) => void,
	_onToolResult?: (output: string) => void,
	onThinking?: (text: string) => void,
	onError?: (err: string) => void,
	onDone?: () => void,
): Promise<string> {
	const url = `${config.apiUrl}/api/console/chat`;

	let userContent = text;
	if (contextNote) {
		userContent = `当前笔记内容：\n\n${contextNote}\n\n---\n\n用户问题：${text}`;
	}

	try {
		console.log("[QwenPaw] Sending request...");
		const resp = await requestUrl({
			url,
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"X-Agent-Id": config.agentId,
			},
			body: JSON.stringify({
				input: [{
					role: "user",
					content: [{ type: "text", text: userContent }],
				}],
				session_id: `${config.sessionId}-${CLIENT_ID}`,
				user_id: "obsidian-user",
				channel: "obsidian-plugin",
			}),
		});

		const responseText = resp.text;
		console.log(`[QwenPaw] Got response (${responseText.length} chars)`);

		// 解析 SSE
		const lines = responseText.split("\n");
		const msgTypes = new Map<string, string>();
		const msgTexts = new Map<string, string>();
		let currentMsgText = "";

		// 模拟流式：每个 content chunk 延迟 10ms 回调
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			if (!line.startsWith("data: ")) continue;

			try {
				const raw = JSON.parse(line.slice(6));
				const object = raw.object;

				// object: "message"
				if (object === "message") {
					msgTypes.set(raw.id, raw.type);
					if (raw.status === "completed" && raw.content) {
						const finalText = extractText(raw.content);
						if (finalText && raw.type === "message") {
							currentMsgText = finalText;
							onChunk?.(finalText);
						}
					}
					continue;
				}

				// object: "content"
				if (object === "content" && raw.text) {
					const msgId = raw.msg_id;
					if (!msgTypes.has(msgId)) {
						// 内容先到，message 定义还没到，先根据是否早出现猜测
						// 通常 reasoning 先出现，message 后出现
						// 安全做法：先缓存
						msgTypes.set(msgId, "unknown");
					}
					const prev = msgTexts.get(msgId) || "";
					msgTexts.set(msgId, prev + raw.text);
					const accumulated = msgTexts.get(msgId) || "";

					const msgType = msgTypes.get(msgId);
					if (msgType === "message") {
						currentMsgText = accumulated;
						onChunk?.(accumulated);
					} else if (msgType === "reasoning") {
						onThinking?.(accumulated);
					}
					// unknown 类型先不回调，等 message 声明
					continue;
				}

				// object: "response"
				if (object === "response") {
					if (raw.status === "completed") {
						if (raw.output) {
							for (const msg of raw.output) {
								if (msg.type === "message" && msg.role === "assistant" && msg.content) {
									const finalText = extractText(msg.content);
									if (finalText) {
										currentMsgText = finalText;
										onChunk?.(finalText);
									}
								}
							}
						}
						console.log(`[QwenPaw] Done. Final text: ${currentMsgText.slice(0, 80)}...`);
						onDone?.();
					}
					if (raw.status === "failed") {
						console.error("[QwenPaw] Failed:", raw.error);
						onError?.(raw.error?.message || "请求失败");
					}
					continue;
				}
			} catch (e) {
				// JSON parse error in middle of SSE - skip
			}
		}

		return currentMsgText;
	} catch (err: any) {
		console.error("[QwenPaw] Error:", err.message);
		onError?.(err.message);
		throw err;
	}
}

function extractText(content: any[]): string {
	if (!Array.isArray(content)) return "";
	return content
		.filter((c: any) => c.type === "text" && c.text)
		.map((c: any) => c.text)
		.join("");
}
