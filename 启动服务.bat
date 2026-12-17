@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动「国外说唱歌手从夯到拉」本地服务...
echo 电脑访问: http://localhost:8090
echo 手机同 Wi-Fi 访问: http://你的电脑局域网IP:8090
echo 按 Ctrl+C 可停止服务
python -m http.server 8090 --bind 0.0.0.0
pause
