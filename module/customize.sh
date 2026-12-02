#!/system/bin/sh

ui_print " [+] 开始模块自定义..."

# Detect congestion algorithm
ui_print " [+] 检查 TCP 拥塞算法..."
AVAIL_CC="$(cat /proc/sys/net/ipv4/tcp_available_congestion_control)"
ui_print " 可用的拥塞控制算法: $AVAIL_CC"

if echo "$AVAIL_CC" | grep -qw bbr3; then
    CONG="bbr3"
    QDISC="fq"
    ui_print " [+] 检测到 BBR3！"
elif echo "$AVAIL_CC" | grep -qw bbr; then
    CONG="bbr"
    QDISC="fq_codel"
    ui_print " [+] 检测到 BBR！"
else
    CONG="cubic"
    QDISC="fq_codel"
    ui_print " [+] 未检测到 BBR/BBR3，回退到 Cubic！"
fi

MODULE_NAME=$(basename "$MODPATH")
MODULE_PATH="/data/adb/modules/$MODULE_NAME"

# 4.18 改名：模块 id 从 tcp_optimiser 改成 k-network。
# 老模块还在的话，把它的开关/设置文件搬过来，再删掉老模块目录和老
# post-fs-data 脚本（不删会留两个模块同时跑）。老模块的 service 循环
# 在重启前还活着，但它的文件已经没了，读不到标记就什么都不干；重启
# 后只剩 K-network。
OLD_MODULE_PATH="/data/adb/modules/tcp_optimiser"
if [ -d "$OLD_MODULE_PATH" ] && [ "$OLD_MODULE_PATH" != "$MODPATH" ] && [ "$OLD_MODULE_PATH" != "$MODULE_PATH" ]; then
    ui_print " [+] 检测到老模块 tcp_optimiser，正在迁移设置到 K-network..."
    for f in adblock_hosts adblock_123pan adblock_reward wifi7_unlock initcwnd_value initrwnd_value wifi_powersave_off wifi_low_latency wifi_hi_perf data_low_latency set_ip_ttl ttl_value dns_applied hosts.bak; do
        if [ -f "$OLD_MODULE_PATH/$f" ]; then
            cp -a "$OLD_MODULE_PATH/$f" "$MODPATH/" 2>/dev/null
        fi
    done
    # private_dns_* 可能有多个（不同解析器），单独按老目录展开
    for f in "$OLD_MODULE_PATH"/private_dns_*; do
        [ -f "$f" ] && cp -a "$f" "$MODPATH/" 2>/dev/null
    done
    rm -rf "$OLD_MODULE_PATH" 2>/dev/null
    rm -f /data/adb/post-fs-data.d/tcp_optimiser.sh 2>/dev/null
    ui_print " [+] 迁移完成，老模块已删除，重启后只剩 K-network"
fi

# Check both live and update folders
check_exists_anywhere() {
    local prefix="$1"

    # Check in current path
    if ls "$MODPATH"/${prefix}_* >/dev/null 2>&1; then
        return 0
    fi
    
    # Check in Module main path
    if ls "$MODULE_PATH"/${prefix}_* >/dev/null 2>&1; then
        return 0
    fi

    return 1
}

create_file_if_needed() {
    local prefix="$1"
    local suffix="$2"
    local extra="$3"

    local target_name="${prefix}_${suffix}_${extra}"
    local target="$MODPATH/$target_name"

    if check_exists_anywhere "$prefix"; then
        # If file exists and KSU is true, copy any file from MODULEPATH with the same prefix
        if [ "$KSU" = true ]; then
            # Find any file starting with ${prefix}_ in MODULEPATH and copy it to MODPATH
            source_file=$(find "$MODULE_PATH" -name "${prefix}_*" -print -quit)
            if [ -n "$source_file" ]; then
                file_name=$(basename "$source_file")
                cp "$source_file" "$MODPATH/"
                ui_print " [+] 已从 $MODULE_PATH 复制到 $MODPATH: $file_name"
                
                local remainder="${file_name#${prefix}_}"
                if [ "$remainder" = "${remainder%_*}" ]; then
                    mv "$MODPATH/$file_name" "$MODPATH/${file_name}_${extra}"
                    ui_print " [~] 已重命名单后缀文件为: ${file_name}_${extra}"
                fi
            fi
        else
            ui_print " [-] 跳过 $target：文件已存在。"
            source_file=$(find "$MODULE_PATH" -name "${prefix}_*" -print -quit)
            if [ -n "$source_file" ]; then
                file_name=$(basename "$source_file")
                local remainder="${file_name#${prefix}_}"
                if [ "$remainder" = "${remainder%_*}" ]; then
                    mv "$MODULE_PATH/$file_name" "$MODULE_PATH/${file_name}_${extra}"
                    ui_print " [~] 已重命名单后缀文件为: ${file_name}_${extra}"
                fi
            fi
        fi
        return
    fi

    if [ ! -f "$target" ]; then
        touch "$target"
        ui_print " [+] 已创建: $target"
    else
        ui_print " [-] 已跳过: $target 已存在"
    fi
}

# Create wlan_* based on BBR availability
create_file_if_needed "wlan" "$CONG" "$QDISC"

# 蜂窝和 Wi-Fi 一样用检测到的算法（有 bbr 就用 bbr，不再写死 cubic）；
# 已有 rmnet_data_* 标记文件时跳过，不动用户现有的选择
create_file_if_needed "rmnet_data" "$CONG" "$QDISC"

if check_exists_anywhere "kill"; then
    # If file exists and KSU is true, copy any file from MODULEPATH with the same prefix
    if [ "$KSU" = true ]; then
        # Find any file starting with ${prefix}_ in MODULEPATH and copy it to MODPATH
        source_file=$(find "$MODULE_PATH" -name "kill_connections" -print -quit)
        if [ -n "$source_file" ]; then
            cp "$source_file" "$MODPATH/"
            ui_print " [+] 已从 $MODULE_PATH 复制到 $MODPATH: kill_connections"
        fi
    else
        ui_print " [-] 跳过 $MODPATH/kill_connections：文件已存在。"
    fi
fi

if check_exists_anywhere "initcwnd"; then
    # If file exists and KSU is true, copy any file from MODULEPATH with the same prefix
    if [ "$KSU" = true ]; then
        # Find any file starting with ${prefix}_ in MODULEPATH and copy it to MODPATH
        source_file=$(find "$MODULE_PATH" -name "initcwnd_initrwnd" -print -quit)
        if [ -n "$source_file" ]; then
            cp "$source_file" "$MODPATH/"
            ui_print " [+] 已从 $MODULE_PATH 复制到 $MODPATH: initcwnd_initrwnd"
        fi
        # initcwnd / initrwnd 的数值文件也一起保留（设置页写的两个数字）
        for value_file in initcwnd_value initrwnd_value; do
            source_file=$(find "$MODULE_PATH" -name "$value_file" -print -quit)
            if [ -n "$source_file" ]; then
                cp "$source_file" "$MODPATH/"
                ui_print " [+] 已从 $MODULE_PATH 复制到 $MODPATH: $value_file"
            fi
        done
    else
        ui_print " [-] 跳过 $MODPATH/initcwnd_initrwnd：文件已存在。"
    fi
fi

# Wi-Fi 7 解锁：更新/重装时保留开关（标记文件）
if check_exists_anywhere "wifi7_unlock"; then
    if [ "$KSU" = true ]; then
        source_file=$(find "$MODULE_PATH" -name "wifi7_unlock" -print -quit)
        if [ -n "$source_file" ]; then
            cp "$source_file" "$MODPATH/"
            ui_print " [+] 已从 $MODULE_PATH 复制到 $MODPATH: wifi7_unlock"
        fi
    else
        ui_print " [-] 跳过 $MODPATH/wifi7_unlock：文件已存在。"
    fi
fi

# Wi-Fi 7 解锁：安装时先把改好的驱动配置准备好（只准备文件，不挂载、
# 不改 persist；挂载和 persist 改动只在开关打开后由 service.sh 做）
if [ -f /odm/vendor/etc/wifi/WCNSS_qcom_cfg.ini ]; then
    mkdir -p "$MODPATH/xml"
    cp -a /odm/vendor/etc/wifi/WCNSS_qcom_cfg.ini "$MODPATH/xml/WCNSS_qcom_cfg.ini"
    sed -i 's@BandCapability=@#BandCapabilityMOD=@g' "$MODPATH/xml/WCNSS_qcom_cfg.ini"
    ui_print " [+] 已准备 Wi-Fi 7 解锁配置（未启用，开关在设置页）"
fi

cp "$MODPATH/module.prop" "$MODPATH/module.prop.bak"

chmod +x "$MODPATH/bin/tc"

mkdir -p /data/adb/post-fs-data.d
cat << 'EOF' > /data/adb/post-fs-data.d/k-network.sh
#!/system/bin/sh
MODDIR=/data/adb/modules/k-network
cp "$MODDIR/module.prop.bak" "$MODDIR/module.prop"
EOF
chmod +x /data/adb/post-fs-data.d/k-network.sh

# hosts 列表：模块更新会把自带的 hosts（GGAT）盖回来。
# 如果用户之前点“更新 hosts 列表”下载过新版（update_hosts.sh 成功时
# 会另存一份 hosts.saved，不在安装包里，更新时不会被盖掉），用保存的
# 那份恢复。KSU 更新时旧模块在 MODULE_PATH，新模块在 MODPATH，两边都找。
# 只有一个列表，没有档位；老版本留下的 hosts_tier / hosts.saved.<档位>
# 直接忽略，不再恢复（旧的 StevenBlack 列表不再用）。
SAVED_HOSTS=""
for _d in "$MODPATH" "$MODULE_PATH"; do
    [ -f "$_d/hosts.saved" ] && SAVED_HOSTS="$_d/hosts.saved" && break
done
if [ -n "$SAVED_HOSTS" ]; then
    cp -f "$SAVED_HOSTS" "$MODPATH/hosts" 2>/dev/null
    cp -f "$SAVED_HOSTS" "$MODPATH/hosts.saved" 2>/dev/null
    ui_print " [+] 已恢复下载过的 hosts 列表"
fi

# 123云盘去广告 / 广告奖励开关：标记文件不在安装包里，更新时从旧模块
# 目录拷回来（KSU 更新时旧模块在 MODULE_PATH）。
for _f in adblock_123pan adblock_reward; do
    if [ ! -f "$MODPATH/$_f" ] && [ -f "$MODULE_PATH/$_f" ]; then
        cp -f "$MODULE_PATH/$_f" "$MODPATH/$_f" 2>/dev/null
    fi
done
