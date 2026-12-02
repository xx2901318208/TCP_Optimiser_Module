import { exec } from './kernelsu.js';
import router_state from './router.js';

// 统计页（借鉴 TCP_Optimiser_RS 的统计页）：数据全部来自 service.sh
// 每轮写好的 net_stats 快照文件，页面每 5 秒 cat 一次，不自己跑
// ss/ping/tc，不占 exec 通道。图表只保留最近 36 个采样点。
const MAX_POINTS = 36;
let rxHist = [];
let txHist = [];
let pollTimer = null;

function fmtRate(bytesPerSec) {
	const b = Number(bytesPerSec) || 0;
	if (b >= 1048576) return (b / 1048576).toFixed(2) + ' MB/s';
	if (b >= 1024) return (b / 1024).toFixed(1) + ' KB/s';
	return b + ' B/s';
}

function drawChart() {
	const canvas = document.getElementById('stats_chart');
	if (!canvas || !canvas.clientWidth) return;
	const dpr = window.devicePixelRatio || 1;
	const w = canvas.clientWidth;
	const h = 160;
	if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
	}
	const ctx = canvas.getContext('2d');
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, w, h);

	const maxVal = Math.max(1024, ...rxHist, ...txHist);
	const pad = 6;
	const plotW = w - pad * 2;
	const plotH = h - pad * 2;

	// 参考线（25% / 50% / 75%）
	ctx.strokeStyle = 'rgba(128,128,128,0.25)';
	ctx.lineWidth = 1;
	for (let i = 1; i <= 3; i++) {
		const y = pad + plotH * i / 4;
		ctx.beginPath();
		ctx.moveTo(pad, y);
		ctx.lineTo(w - pad, y);
		ctx.stroke();
	}

	const drawLine = (hist, color) => {
		if (hist.length < 2) return;
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.beginPath();
		hist.forEach((v, i) => {
			const x = pad + plotW * i / (MAX_POINTS - 1);
			const y = pad + plotH - (v / maxVal) * plotH;
			if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
		});
		ctx.stroke();
	};
	drawLine(rxHist, '#3b82f6');
	drawLine(txHist, '#22c55e');

	ctx.fillStyle = 'rgba(128,128,128,0.9)';
	ctx.font = '10px sans-serif';
	ctx.fillText('峰值 ' + fmtRate(maxVal === 1024 && Math.max(0, ...rxHist, ...txHist) === 0 ? 0 : maxVal), pad, 12);
}

async function pollStats() {
	if (router_state.current_active_page !== 'stats') {
		pollTimer = null;
		return;
	}
	try {
		const dir = (router_state.moduleInformation && router_state.moduleInformation.moduleDir) || '/data/adb/modules/k-network';
		const { stdout } = await exec(`cat ${dir}/net_stats 2>/dev/null`);
		const kv = {};
		(stdout || '').split('\n').forEach(line => {
			const idx = line.indexOf('=');
			if (idx > 0) kv[line.slice(0, idx)] = line.slice(idx + 1).trim();
		});
		if (kv.iface) {
			const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
			setText('stats_iface', `${kv.iface}（${kv.mode || ''}）`);
			setText('stats_rx', fmtRate(kv.rx_rate));
			setText('stats_tx', fmtRate(kv.tx_rate));
			setText('stats_rtt', kv.rtt_ms ? `${kv.rtt_ms} ms` : '—');
			setText('stats_retrans', kv.retrans_pct ? `${kv.retrans_pct} %` : '—');
			setText('stats_algo_ttl', `${kv.algo || '—'} / ${kv.ttl || '—'}`);
			rxHist.push(Number(kv.rx_rate) || 0);
			txHist.push(Number(kv.tx_rate) || 0);
			if (rxHist.length > MAX_POINTS) rxHist.shift();
			if (txHist.length > MAX_POINTS) txHist.shift();
			drawChart();
		}
	} catch (error) {
		console.error('Error polling stats:', error);
	}
	pollTimer = setTimeout(pollStats, 5000);
}

export async function initStats() {
	router_state.isInitializing = false;
	rxHist = [];
	txHist = [];
	if (!pollTimer) pollStats();
}
