import { exec, toast } from './kernelsu.js';
import router_state from './router.js';
import { addLog } from './logs.js';
import { fetchModuleDirListing } from './common.js';

async function getSelectedQdisc(prefix, listing) {
	try {
		let fileName;
		if (listing) {
			fileName = listing.find(name => name.startsWith(prefix + '_')) || "";
		} else {
			const { stdout: rawFile } = await exec(`ls ${router_state.moduleInformation.moduleDir}/${prefix}_* 2>/dev/null | xargs -n 1 basename | head -n1`);
			fileName = rawFile.trim();
		}
		if (!fileName) return "fifo";
		const stripInterface = fileName.replace(`${prefix}_`, '');
		const qdisc = stripInterface.substring(stripInterface.indexOf('_') + 1);
		switch(prefix)
		{
			case "wlan":
				router_state.settingsPageParams.wlanQdisc = qdisc.trim();
				return router_state.settingsPageParams.wlanQdisc;
				break;
			
			case "rmnet_data":
				router_state.settingsPageParams.rmnetQdisc = qdisc.trim();
				return router_state.settingsPageParams.rmnetQdisc;
				break;
		}
	} catch (error) {
		console.error('Error fetching qdiscs:', error);
		addLog('获取队列调度规则出错');
		toast("获取队列调度规则出错。");
		return null;
	}
}

async function getSelectedAlgorithm(prefix, listing) {
	try {
		let fileName;
		if (listing) {
			fileName = listing.find(name => name.startsWith(prefix + '_')) || "";
		} else {
			const { stdout: rawFile } = await exec(`ls ${router_state.moduleInformation.moduleDir}/${prefix}_* 2>/dev/null | xargs -n 1 basename | head -n1`);
			fileName = rawFile.trim();
		}
		if (!fileName) return "fifo";
		const stripInterface = fileName.replace(`${prefix}_`, '');
		const algo = stripInterface.substring(0, stripInterface.indexOf('_'));
		switch(prefix)
		{
			case "wlan":
				router_state.settingsPageParams.wlanAlgo = algo.trim();
				return router_state.settingsPageParams.wlanAlgo;
				break;
			
			case "rmnet_data":
				router_state.settingsPageParams.rmnetAlgo = algo.trim();
				return router_state.settingsPageParams.rmnetAlgo;
				break;
		}
	} catch (error) {
		console.error('Error fetching algorithm:', error);
		addLog('获取拥塞控制算法出错');
		toast("获取拥塞控制算法出错。");
		return null;
	}
}

async function checkAndGetPrefixValueExists(prefix, type, listing) {
	switch(prefix)
	{
		case "wlan":
			switch(type)
			{
				case "algo":
					return router_state.settingsPageParams.wlanAlgo == null ? await getSelectedAlgorithm(prefix, listing): router_state.settingsPageParams.wlanAlgo;
					break;
				case "qdisc":
					return router_state.settingsPageParams.wlanQdisc == null ? await getSelectedQdisc(prefix, listing): router_state.settingsPageParams.wlanQdisc;
					break;
			}
		break;
		
		case "rmnet_data":
			switch(type)
			{
				case "algo":
					return router_state.settingsPageParams.rmnetAlgo == null ? await getSelectedAlgorithm(prefix, listing): router_state.settingsPageParams.rmnetAlgo;
					break;
				case "qdisc":
					return router_state.settingsPageParams.rmnetQdisc == null ? await getSelectedQdisc(prefix, listing): router_state.settingsPageParams.rmnetQdisc;
					break;
			}
			break;
	}
}

async function populateDropdown(dropdown, options, prefix, type, listing) {
	// 先等当前值回来再清选项：之前先清空再等，等待期间下拉框是空的，
	// 看起来像坏了。原来的“正在加载选项”占位就一直留到值回来。
	var value = await checkAndGetPrefixValueExists(prefix, type, listing);
	dropdown.innerHTML = '';

	var valueExists = false;
  
	options.forEach(option => {
		const optionElement = document.createElement('option');
		optionElement.textContent = optionElement.value = option;
		dropdown.appendChild(optionElement);
		valueExists = (value == option) ? true: valueExists;
	});

	switch(type)
	{
		case "algo":
			dropdown.value = valueExists ? value : "cubic";
			break;
		case "qdisc":
			dropdown.value = valueExists ? value : "fifo";
			break;
	}
}

const fetchAvailableAlgorithms = async (force = false) => {
	try {
		if(router_state.available_algorithms.length == 0 || force)
		{
			const { stdout: output } = await exec('cat /proc/sys/net/ipv4/tcp_available_congestion_control');
			if (output) {
				// Split by whitespace and convert each into an object
				router_state.available_algorithms = output.trim().split(/\s+/).map(algo => algo);
			} else {
				addLog('获取拥塞控制算法失败');
				toast("未找到拥塞控制算法。");
			}
		}
		
	} catch (error) {
		console.error('Error fetching algorithms:', error);
		addLog('获取拥塞控制算法出错');
		toast("获取拥塞控制算法出错。");
	}
};

const fetchAvailableQdiscs = async (force = false) => {
	try {
		if (router_state.available_qdiscs.length === 0 || force) {
			const { stdout: output } = await exec('zcat /proc/config.gz | grep "CONFIG_NET_SCH_"');
			if (output) {
				const qdiscs = [];
				output.split('\n').forEach(line => {
					const match = line.match(/^CONFIG_NET_SCH_([A-Z0-9_]+)=y$/);
					if (match) {
						const qdiscName = match[1];
						if (qdiscName !== "INGRESS" && qdiscName !== "NETEM")
						{
							if(qdiscName === "FIFO")
							{
								qdiscs.push("pfifo");
								qdiscs.push("bfifo");
								qdiscs.push("pfifo_head_drop");
							}
							else
							{
								qdiscs.push(qdiscName.toLowerCase());
							}
						}
					}
				});

				if (!qdiscs.includes("pfifo_fast")) {
					qdiscs.push("pfifo_fast");
				}
				router_state.available_qdiscs = qdiscs;
			} else {
				// /proc/config.gz 读不到（有些内核没开 IKCONFIG_PROC）时给一份
				// 常见内置队列兜底，不然下拉框是空的、没法选
				router_state.available_qdiscs = ["fq_codel", "fq", "pfifo_fast", "htb", "noqueue"];
				addLog('读取内核队列配置失败，使用内置队列列表');
			}
		}
		
	} catch (error) {
		console.error('Error fetching queuing disciplines:', error);
		addLog('获取队列调度规则出错');
		toast("获取队列调度规则出错。");
	}
};

export async function initSettings() {
	const wifiAlgo = document.getElementById('wifi-algo');
	const wifiQdisc = document.getElementById('wifi-qdisc');
	const cellularAlgo = document.getElementById('cellular-algo');
	const cellularQdisc = document.getElementById('cellular-qdisc');
	const killConnections = document.getElementById('kill-connections');
	const initcwndInitrwnd = document.getElementById('initcwnd-initrwnd');
	const initcwndValue = document.getElementById('initcwnd-value');
	const initrwndValue = document.getElementById('initrwnd-value');
	const dataLowLatency = document.getElementById('data-low-latency');
	const setTtl = document.getElementById('set-ttl');
	const ttlValue = document.getElementById('ttl-value');
	const applyBtn = document.getElementById('apply');
	const forceApplyBtn = document.getElementById('force-apply');

	// 数字框只认 1–100，超了就夹住，不是数字就回默认值
	const clampValue = (v, def) => { const n = parseInt(v, 10); if(isNaN(n)) return def; return Math.min(100, Math.max(1, n)); };
	const clampTtl = (v, def) => { const n = parseInt(v, 10); if(isNaN(n)) return def; return Math.min(255, Math.max(1, n)); };
	
	// 打开设置页一共只跑 3 个 shell 命令：一次 ls 拿回目录列表、
	// 读可用算法、读可用队列。3 个标记文件和 4 个下拉框的当前值
	// 全从这一次 ls 里本地推导，不再每个各跑一次 shell。
	// （之前是 9 个串行命令；4.11 改成并行也没用——真正慢的是排在
	// 前面的 dumpsys 和 ping 占着 exec 通道，见 common.js 的状态文件。）
	const [listing] = await Promise.all([
		fetchModuleDirListing(),
		(async () => { if(router_state.available_algorithms.length == 0) await fetchAvailableAlgorithms(); })(),
		(async () => { if(router_state.available_qdiscs.length == 0) await fetchAvailableQdiscs(); })(),
	]);

	if(router_state.settingsPageParams.killConnections == null)
		router_state.settingsPageParams.killConnections = listing.includes("kill_connections");

	if(router_state.settingsPageParams.initcwndInitrwnd == null)
		router_state.settingsPageParams.initcwndInitrwnd = listing.includes("initcwnd_initrwnd");

	if(router_state.settingsPageParams.dataLowLatency == null)
		router_state.settingsPageParams.dataLowLatency = listing.includes("data_low_latency");

	if(router_state.settingsPageParams.ttlEnabled == null)
		router_state.settingsPageParams.ttlEnabled = listing.includes("set_ip_ttl");

	// initcwnd / initrwnd 的值存在两个文件里，一次 cat 读回来；
	// 不存在就是默认 10 / 20。
	if(router_state.settingsPageParams.initcwndValue == null || router_state.settingsPageParams.initrwndValue == null || router_state.settingsPageParams.ttlValue == null) {
		const dir = (router_state.moduleInformation && router_state.moduleInformation.moduleDir) || '/data/adb/modules/k-network';
		const { stdout: cwndOut } = await exec(`cat ${dir}/initcwnd_value 2>/dev/null; echo; cat ${dir}/initrwnd_value 2>/dev/null; echo; cat ${dir}/ttl_value 2>/dev/null`);
		const lines = (cwndOut || '').split('\n');
		if(router_state.settingsPageParams.initcwndValue == null) router_state.settingsPageParams.initcwndValue = clampValue(lines[0], 10);
		if(router_state.settingsPageParams.initrwndValue == null) router_state.settingsPageParams.initrwndValue = clampValue(lines[1], 20);
		if(router_state.settingsPageParams.ttlValue == null) router_state.settingsPageParams.ttlValue = clampTtl(lines[2], 64);
	}

	await Promise.all([
		populateDropdown(wifiAlgo, router_state.available_algorithms, "wlan", "algo", listing),
		populateDropdown(wifiQdisc, router_state.available_qdiscs, "wlan", "qdisc", listing),
		populateDropdown(cellularAlgo, router_state.available_algorithms, "rmnet_data", "algo", listing),
		populateDropdown(cellularQdisc, router_state.available_qdiscs, "rmnet_data", "qdisc", listing),
	]);
	killConnections.checked =  router_state.settingsPageParams.killConnections;
	initcwndInitrwnd.checked = router_state.settingsPageParams.initcwndInitrwnd;
	dataLowLatency.checked = router_state.settingsPageParams.dataLowLatency;
	initcwndValue.value = router_state.settingsPageParams.initcwndValue;
	initrwndValue.value = router_state.settingsPageParams.initrwndValue;
	setTtl.checked = router_state.settingsPageParams.ttlEnabled;
	ttlValue.value = router_state.settingsPageParams.ttlValue;

	// 数字框只在 initcwnd 开关打开时能填
	const syncInitcwndInputs = () => { initcwndValue.disabled = !initcwndInitrwnd.checked; initrwndValue.disabled = !initcwndInitrwnd.checked; };
	initcwndInitrwnd.addEventListener('change', syncInitcwndInputs);
	syncInitcwndInputs();

	// TTL 数值框只在 TTL 开关打开时能填
	const syncTtlInput = () => { ttlValue.disabled = !setTtl.checked; };
	setTtl.addEventListener('change', syncTtlInput);
	syncTtlInput();

	async function applySettings() {
		const settings = {
			wifiAlgorithm: wifiAlgo.value,
			wifiQdisc: wifiQdisc.value,
			cellularAlgorithm: cellularAlgo.value,
			cellularQdisc: cellularQdisc.value,
			killOnChange: killConnections.checked,
			setInitcwndInitrwndOnChange: initcwndInitrwnd.checked,
			initcwndValue: clampValue(initcwndValue.value, 10),
			initrwndValue: clampValue(initrwndValue.value, 20),
			dataLowLatency: dataLowLatency.checked,
			ttlEnabled: setTtl.checked,
			ttlValue: clampTtl(ttlValue.value, 64),
		};
		
		try
		{
			// 原先这里十几个 shell 命令一个接一个等，点应用也要卡几秒。
			// 合并成两条命令：一条删旧标记，一条写新标记。
			const dir = router_state.moduleInformation.moduleDir;
			await exec(`rm -f ${dir}/wlan_* ${dir}/rmnet_data_* ${dir}/kill_connections ${dir}/initcwnd_initrwnd ${dir}/initcwnd_value ${dir}/initrwnd_value ${dir}/data_low_latency ${dir}/set_ip_ttl ${dir}/ttl_value`);

			const touches = [];
			touches.push(`touch ${dir}/wlan_${settings.wifiAlgorithm}_${settings.wifiQdisc} && chmod 644 ${dir}/wlan_${settings.wifiAlgorithm}_${settings.wifiQdisc}`);
			touches.push(`touch ${dir}/rmnet_data_${settings.cellularAlgorithm}_${settings.cellularQdisc} && chmod 644 ${dir}/rmnet_data_${settings.cellularAlgorithm}_${settings.cellularQdisc}`);
			if(settings.killOnChange)
				touches.push(`touch ${dir}/kill_connections && chmod 644 ${dir}/kill_connections`);

			if(settings.setInitcwndInitrwndOnChange) {
				touches.push(`touch ${dir}/initcwnd_initrwnd && chmod 644 ${dir}/initcwnd_initrwnd`);
				touches.push(`echo ${settings.initcwndValue} > ${dir}/initcwnd_value && chmod 644 ${dir}/initcwnd_value`);
				touches.push(`echo ${settings.initrwndValue} > ${dir}/initrwnd_value && chmod 644 ${dir}/initrwnd_value`);
			}

			if(settings.dataLowLatency)
				touches.push(`touch ${dir}/data_low_latency && chmod 644 ${dir}/data_low_latency`);

			// 数据低延迟开关变了同样 force_apply，5 秒内就写进系统
			if(settings.dataLowLatency !== router_state.settingsPageParams.dataLowLatency)
				touches.push(`touch ${dir}/force_apply && chmod 644 ${dir}/force_apply`);

			if(settings.ttlEnabled) {
				touches.push(`touch ${dir}/set_ip_ttl && chmod 644 ${dir}/set_ip_ttl`);
				touches.push(`echo ${settings.ttlValue} > ${dir}/ttl_value && chmod 644 ${dir}/ttl_value`);
			}

			// TTL 开关或值变了同样 force_apply，不用等下次切网
			if(settings.ttlEnabled !== router_state.settingsPageParams.ttlEnabled || (settings.ttlEnabled && settings.ttlValue !== router_state.settingsPageParams.ttlValue))
				touches.push(`touch ${dir}/force_apply && chmod 644 ${dir}/force_apply`);

			if(touches.length > 0)
				await exec(touches.join(' ; '));

			console.log('Applied settings:', settings);
		
		router_state.settingsPageParams.wifiAlgo = settings.wifiAlgorithm;
		router_state.settingsPageParams.wlanQdisc = settings.wifiQdisc;
		router_state.settingsPageParams.rmnetAlgo = settings.cellularAlgorithm;
		router_state.settingsPageParams.rmnetQdisc = settings.cellularQdisc;
		router_state.settingsPageParams.killConnections = settings.killOnChange;
		router_state.settingsPageParams.initcwndInitrwnd = settings.setInitcwndInitrwndOnChange;
		router_state.settingsPageParams.initcwndValue = settings.initcwndValue;
		router_state.settingsPageParams.initrwndValue = settings.initrwndValue;
		router_state.settingsPageParams.dataLowLatency = settings.dataLowLatency;
		router_state.settingsPageParams.ttlEnabled = settings.ttlEnabled;
		router_state.settingsPageParams.ttlValue = settings.ttlValue;
		toast("设置已成功应用！");
		addLog(`应用设置: WiFi=${settings.wifiAlgorithm}, WiFi_qdisc=${settings.wifiQdisc}, Cellular=${settings.cellularAlgorithm}, Cellular_qdisc=${settings.cellularQdisc}, Kill=${settings.killOnChange}, initcwnd_initrwnd=${settings.setInitcwndInitrwndOnChange} (initcwnd=${settings.initcwndValue}, initrwnd=${settings.initrwndValue}), data_low_latency=${settings.dataLowLatency}, ttl=${settings.ttlEnabled ? settings.ttlValue : 'off'}`);
		return 0;
	} catch (error) {
		console.error('Error applying settings:', error);
		toast("应用设置出错。");
		return 1;
	}
	}

	// 预设（借鉴 TCP_Optimiser_RS 的预设系统）：只负责把一组推荐值
	// 填进上面的表单，不直接落盘 — 落盘仍走原来的“应用”路径，
	// 这样预设和手动设置共用同一套校验和标记文件逻辑。
	const PRESETS = {
		balanced:   { wifiAlgo: 'bbr',   wifiQdisc: 'fq_codel', cellularAlgo: 'cubic', cellularQdisc: 'fq_codel', killOnChange: false, initOn: true,  initcwnd: 10, initrwnd: 20, lowLatency: false, ttlOn: false, ttl: 64 },
		wifi_speed: { wifiAlgo: 'bbr',   wifiQdisc: 'fq',       cellularAlgo: 'cubic', cellularQdisc: 'fq_codel', killOnChange: false, initOn: true,  initcwnd: 20, initrwnd: 40, lowLatency: false, ttlOn: false, ttl: 64 },
		gaming:     { wifiAlgo: 'bbr',   wifiQdisc: 'fq_codel', cellularAlgo: 'bbr',   cellularQdisc: 'fq_codel', killOnChange: false, initOn: true,  initcwnd: 10, initrwnd: 20, lowLatency: true,  ttlOn: false, ttl: 64 },
		download:   { wifiAlgo: 'bbr',   wifiQdisc: 'fq',       cellularAlgo: 'bbr',   cellularQdisc: 'fq_codel', killOnChange: false, initOn: true,  initcwnd: 30, initrwnd: 60, lowLatency: false, ttlOn: false, ttl: 64 },
		powersave:  { wifiAlgo: 'cubic', wifiQdisc: 'fq_codel', cellularAlgo: 'cubic', cellularQdisc: 'fq_codel', killOnChange: false, initOn: false, initcwnd: 10, initrwnd: 20, lowLatency: false, ttlOn: false, ttl: 64 },
	};

	const setSelectValue = (sel, val, fallback) => {
		const opts = [...sel.options].map(o => o.value);
		if (opts.includes(val)) { sel.value = val; return true; }
		if (fallback && opts.includes(fallback)) { sel.value = fallback; return false; }
		return false;
	};

	function fillFormFromPreset(p) {
		let fellBack = false;
		if (!setSelectValue(wifiAlgo, p.wifiAlgo, 'cubic')) fellBack = true;
		setSelectValue(wifiQdisc, p.wifiQdisc, 'fq_codel');
		if (!setSelectValue(cellularAlgo, p.cellularAlgo, 'cubic')) fellBack = true;
		setSelectValue(cellularQdisc, p.cellularQdisc, 'fq_codel');
		killConnections.checked = !!p.killOnChange;
		initcwndInitrwnd.checked = !!p.initOn;
		initcwndValue.value = clampValue(p.initcwnd, 10);
		initrwndValue.value = clampValue(p.initrwnd, 20);
		dataLowLatency.checked = !!p.lowLatency;
		setTtl.checked = !!p.ttlOn;
		ttlValue.value = clampTtl(p.ttl, 64);
		syncInitcwndInputs();
		syncTtlInput();
		return fellBack;
	}

	function collectFormAsPreset() {
		return {
			wifiAlgo: wifiAlgo.value,
			wifiQdisc: wifiQdisc.value,
			cellularAlgo: cellularAlgo.value,
			cellularQdisc: cellularQdisc.value,
			killOnChange: killConnections.checked,
			initOn: initcwndInitrwnd.checked,
			initcwnd: clampValue(initcwndValue.value, 10),
			initrwnd: clampValue(initrwndValue.value, 20),
			lowLatency: dataLowLatency.checked,
			ttlOn: setTtl.checked,
			ttl: clampTtl(ttlValue.value, 64),
		};
	}

	const presetSelect = document.getElementById('preset-select');
	const presetJson = document.getElementById('preset-json');
	document.getElementById('preset-apply').addEventListener('click', () => {
		const p = PRESETS[presetSelect.value];
		if (!p) return;
		const fellBack = fillFormFromPreset(p);
		toast(fellBack ? "预设已填入（有算法本机不支持，已换成 cubic），请点应用生效" : "预设已填入，请点应用生效");
	});
	document.getElementById('preset-export').addEventListener('click', () => {
		presetJson.value = JSON.stringify(collectFormAsPreset(), null, 2);
		toast("已导出到文本框，复制保存即可");
	});
	document.getElementById('preset-import').addEventListener('click', () => {
		try {
			const p = JSON.parse(presetJson.value);
			if (!p || typeof p !== 'object') throw new Error('not an object');
			const fellBack = fillFormFromPreset(p);
			toast(fellBack ? "已导入（有算法本机不支持，已换成 cubic），请点应用生效" : "已导入，请点应用生效");
		} catch (e) {
			toast("导入失败：JSON 格式不对");
		}
	});

	applyBtn.addEventListener('click', async () => {
		var res = await applySettings();
		if(res == 0)
			toast("请关闭并重新打开连接以应用设置。");
	});
	
	forceApplyBtn.addEventListener('click', async () => {
		var res = await applySettings();
		if(res == 0)
		{
			const { errno: output } = await exec(`touch ${router_state.moduleInformation.moduleDir}/force_apply && chmod 644 ${router_state.moduleInformation.moduleDir}/force_apply`);
			if(output == 0)
				toast("请等待片刻以生效更改！");
		}
	});
	
	
	document.querySelectorAll('.collapsible-header').forEach(header => {
	  const content = header.nextElementSibling;
	  const arrow = header.querySelector('.arrow');

	  // Set initial state
	  content.classList.add('collapsed');
	  // header.classList.add('active'); // Optional: open first by default

	  header.addEventListener('click', () => {
		const isCollapsed = content.classList.contains('collapsed');
		
		// Toggle collapsed state
		if (isCollapsed) {
		  content.style.maxHeight = content.scrollHeight + "px";
		  header.classList.add('active');
		} else {
		  content.style.maxHeight = "0";
		  header.classList.remove('active');
		}

		content.classList.toggle('collapsed');
		arrow.classList.toggle('rotated');
	  });
	});
	
	router_state.isInitializing = false;
}
