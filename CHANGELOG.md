K-network v4.38（versionCode 55）

本版借鉴同类仓库的好做法：
- 自适应轮询（借鉴 TCP_Optimiser_RS）：网络稳定后后台轮询自动放慢到 10 秒、15 秒，更省电
- 网络统计页（借鉴 TCP_Optimiser_RS）：底部导航新增“统计”，看上下行速率曲线、平均 RTT、TCP 重传率
- 预设（借鉴 TCP_Optimiser_RS）：设置页 5 组内置预设一键填表，支持 JSON 导出/导入自定义预设
- 修改 IP TTL（借鉴 Net-Performance-Booster）：设置页可选开关+数值（1–255），关掉恢复 64

同时包含 v4.37 的内部优化：MTU 读取修正、看门狗无标记时不再误改 qdisc、网络质量检测合并为一次 ping、tcp_mtu_probing=1、123 云盘组件清单去重、WebUI 刷新优化。
