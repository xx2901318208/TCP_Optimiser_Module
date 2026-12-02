import { exec, toast } from './kernelsu.js';
import { formatLocalDateTime } from './common.js';
import router_state from './router.js';

const logHeadingDefaultValue = "日志";
let prev_logs_count = 0;
let prev_logs_last = '';

export async function addLog(message) {
	try
	{
		// 模块目录一般在启动时就备好了；万一调用时还没备好，
		// 用固定路径兜底（readModuleProp 里也是这个写死的路径）。
		const dir = router_state.moduleInformation ? router_state.moduleInformation.moduleDir : "/data/adb/modules/k-network";
		const LOGFILE = `${dir}/service.log`;
		const MAX_LOG_LINES = 200;
		// message 是拼进双引号 shell 字符串的：先转义 " \ $ `，
		// 不然日志内容里带这些字符会把命令拼坏（设置值来自下拉框，
		// 现在受控，但别让明天的调用方踩这个坑）。
		const safeMessage = String(message).replace(/(["\\$`])/g, '\\$1');
		await exec(`echo "${formatLocalDateTime()} - ${safeMessage}" >> ${dir}/service.log`);
		// Count lines in the log file
		const { stdout: lineCountOutput } = await exec(`wc -l < ${LOGFILE}`);
		let lineCount = parseInt(lineCountOutput.trim(), 10);

		// If file has more than MAX_LOG_LINES, truncate (keep all 200 lines,
		// not half — same fix as utils.sh, so the log no longer loses half
		// its history on every trim)
		if (lineCount > MAX_LOG_LINES) {
			await exec(`tail -n ${MAX_LOG_LINES} ${LOGFILE} > ${LOGFILE}.tmp && mv ${LOGFILE}.tmp ${LOGFILE}`);
		}
	} catch (error)
	{
		console.error('Error Adding to log file: ', error);
		addLogToScreen('写入日志文件出错。');
		toast("写入日志文件出错。");
	}
}

export async function read_log_file() {
	try {
		const dir = router_state.moduleInformation ? router_state.moduleInformation.moduleDir : "/data/adb/modules/k-network";
		const { stdout: logs } = await exec(`cat ${dir}/service.log`);
		router_state.logsList = logs.trim().split('\n').filter(line => line.length > 0);
	} catch (error) {
		console.error('Error reading log file: ', error);
		addLog('读取日志文件出错。');
		toast("读取日志文件出错。");
	}
}

function addLogToScreen(message, withTimestamp = false) {
	const logEntry = document.createElement('div');
	logEntry.textContent = withTimestamp ? `${formatLocalDateTime()} - ${message}` : `${message}`;
	document.getElementById('log-content').appendChild(logEntry);
	// 不在这里强制滚到底：每行都滚一次会打断用户往上翻看/选中复制，
	// 滚动位置由 updateLogsUI 按“之前是否已在底部”决定。
}

export function updateLogsUI () {
	if (router_state.isInitializing == false) {
		// 光比行数不够：文件截断到 200 行时行数不变、内容换了，
		// 也要重绘。最后一行一起比，行数相同内容变了也能发现。
		const lastLine = router_state.logsList.length > 0 ? router_state.logsList[router_state.logsList.length - 1] : '';
		if(router_state.logsList.length != prev_logs_count || lastLine != prev_logs_last)
		{
			const logContent = document.getElementById('log-content');
			// 记下重绘前是否已在底部：在底部才跟进新行，否则保持用户正在看的位置，
			// 不然每 5 秒重绘一次就会把翻上去的手打断，根本没法选中复制。
			const nearBottom = logContent.scrollHeight - logContent.scrollTop - logContent.clientHeight < 80;
			document.getElementById('logs-heading').textContent = `${logHeadingDefaultValue} ${router_state.logsList.length > 0 ? `(${router_state.logsList.length})` : ""}`;
			logContent.innerHTML = '';
			router_state.logsList.forEach(log => {
				addLogToScreen(log);
			});
			if (nearBottom) {
				logContent.scrollTop = logContent.scrollHeight;
			}
			// 之前这里写反了：logsList.length = prev_logs_count 会把列表截断，
			// prev_logs_count 永远是 0，导致每 5 秒无条件整页重绘。
			prev_logs_count = router_state.logsList.length;
			prev_logs_last = lastLine;
		}
	}
}

export async function initLogs() {
	const clearLogsBtn = document.getElementById('clear-logs');
	const copyLogsBtn = document.getElementById('copy-logs');

	copyLogsBtn.addEventListener('click', async () => {
		const text = router_state.logsList.join('\n');
		if (!text) {
			toast("暂无日志可复制。");
			return;
		}
		try {
			if (navigator.clipboard && navigator.clipboard.writeText) {
				await navigator.clipboard.writeText(text);
			} else {
				throw new Error('clipboard API unavailable');
			}
		} catch (error) {
			// WebView 里 clipboard 可能不可用：用隐藏输入框 + execCommand 兜底
			const textarea = document.createElement('textarea');
			textarea.value = text;
			textarea.style.position = 'fixed';
			textarea.style.opacity = '0';
			document.body.appendChild(textarea);
			textarea.select();
			const ok = document.execCommand('copy');
			document.body.removeChild(textarea);
			if (!ok) {
				console.error('Error copying logs: ', error);
				toast("复制失败，请长按手动选择复制。");
				return;
			}
		}
		toast(`已复制日志（${router_state.logsList.length} 行）。`);
	});

	clearLogsBtn.addEventListener('click', async () => {
		try
		{
			await exec(`rm -f ${router_state.moduleInformation.moduleDir}/service.log`);
			document.getElementById('log-content').innerHTML = '';
			document.getElementById('logs-heading').textContent = logHeadingDefaultValue;
			router_state.logsList = [];
			prev_logs_count = 0;
			prev_logs_last = '';
		} catch (error)
		{
			console.error('Error clearing log file: ', error);
			addLogToScreen('清除日志文件出错。');
			toast("清除日志文件出错。");
		}
	});
	
	// 打开日志页就直接读一次文件：之前这里只渲染 realtimeUpdater 启动时
	// 读到的旧数据，刚打开时列表还是空的，要等下一个 5 秒轮询才出现，
	// 所以总觉得“打开要等一会才有日志”。
	router_state.isInitializing = false;
	await read_log_file();
	updateLogsUI();
	// 文件为空时给一行可见提示，不然页面全白、看不出是“没记录”
	// 还是“读失败了”。有记录后下一次刷新会整页重绘把它顶掉。
	if (router_state.logsList.length === 0) {
		addLogToScreen('暂无日志记录（service.log 为空，或模块服务还没写过日志）。');
	}
}
