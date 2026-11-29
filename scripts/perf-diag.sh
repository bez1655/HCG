#!/usr/bin/env bash
# ==============================================================================
# HCG Server Performance & Bottleneck Diagnostic (hcg-perf-diag.sh)
# Analyzes CPU, RAM, Disk, Network, Nginx, Docker, Node.js event loop,
# TTFB latency, MTU mismatches, and asset streaming speed.
# Safe to run on live VPS (no secrets printed).
# ==============================================================================

set -uo pipefail

STAMP="$(date +%Y%m%d-%H%M%S)"
REPORT="/root/hcg-perf-diag-$STAMP.log"
exec > >(tee -a "$REPORT") 2>&1

BOLD='\033[1m'
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
NC='\033[0m'

heading() {
  echo -e "\n${BOLD}${CYAN}====================================================================${NC}"
  echo -e "${BOLD}${CYAN}>>> $1${NC}"
  echo -e "${BOLD}${CYAN}====================================================================${NC}"
}

sub() {
  echo -e "\n${BOLD}${YELLOW}[+] $1${NC}"
}

alert() {
  echo -e "${BOLD}${RED}[!] ВНИМАНИЕ: $1${NC}"
}

ok() {
  echo -e "${BOLD}${GREEN}[OK] $1${NC}"
}

echo -e "${BOLD}HCG Performance & Bottleneck Diagnostic${NC}"
echo "Запуск: $(date -Is)"
echo "Хост:   $(hostname) ($(uname -r))"
echo "Отчёт:  $REPORT"

# ------------------------------------------------------------------------------
# 1. СИСТЕМНЫЕ РЕСУРСЫ: CPU, НАГРУЗКА, ПАМЯТЬ, ДИСК
# ------------------------------------------------------------------------------
heading "1. РЕСУРСЫ СЕРВЕРА (CPU, RAM, SWAP, DISK)"

sub "1.1. Load Average и Uptime"
uptime
LOAD_1MIN=$(uptime | awk -F'load average:' '{ print $2 }' | cut -d, -f1 | tr -d ' ')
CPU_CORES=$(nproc 2>/dev/null || echo 1)
echo "Ядер CPU: $CPU_CORES"
if awk "BEGIN {exit !($LOAD_1MIN > $CPU_CORES * 1.5)}"; then
  alert "Высокий Load Average ($LOAD_1MIN) превышает число ядер ($CPU_CORES)!"
else
  ok "Load average ($LOAD_1MIN) в норме."
fi

sub "1.2. Оперативная память и Swap"
free -h
SWAP_TOTAL=$(free -m | awk '/Swap:/ {print $2}')
SWAP_USED=$(free -m | awk '/Swap:/ {print $3}')
MEM_AVAIL=$(free -m | awk '/Mem:/ {print $7}')
echo "Доступно свободной памяти (MemAvailable): ${MEM_AVAIL}MB"
if [ "$SWAP_TOTAL" -gt 0 ] && [ "$SWAP_USED" -gt 200 ]; then
  alert "Активно используется Swap (${SWAP_USED}MB)! Это вызывает задержки дискового ввода-вывода (I/O thrashing) и сильные лаги сервера."
elif [ "$MEM_AVAIL" -lt 150 ]; then
  alert "Критически мало свободной оперативной памяти (<150MB)! Возможен троттлинг или OOM-киллер."
else
  ok "Памяти достаточно, свопинг не перегружен."
fi

sub "1.3. Свободное место на диске"
df -h /
ROOT_USAGE=$(df / | awk 'NR==2 {print $5}' | tr -d '%')
if [ "$ROOT_USAGE" -gt 90 ]; then
  alert "Диск заполнен на ${ROOT_USAGE}%! Переполнение диска блокирует запись логов, базы и кэша."
else
  ok "Свободное место на диске: ${ROOT_USAGE}% занято."
fi

sub "1.4. Топ-5 процессов по потреблению CPU и памяти"
echo "--- По CPU: ---"
ps -eo pid,ppid,cmd,%cpu,%mem --sort=-%cpu | head -6
echo "--- По памяти (RAM): ---"
ps -eo pid,ppid,cmd,%cpu,%mem --sort=-%mem | head -6

# ------------------------------------------------------------------------------
# 2. DOCKER КОНТЕЙНЕРЫ И ИХ СОСТОЯНИЕ
# ------------------------------------------------------------------------------
heading "2. DOCKER: СОСТОЯНИЕ И РЕСУРСЫ КОНТЕЙНЕРОВ"

if command -v docker &>/dev/null; then
  sub "2.1. Список контейнеров и время работы"
  docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}\t{{.Ports}}'

  sub "2.2. Потребление ресурсов контейнерами (docker stats)"
  docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}\t{{.BlockIO}}" 2>/dev/null || true

  sub "2.3. Проверка перезапусков (Restart Count / OOM Killed)"
  for c in hcg_app hcg_bot; do
    if docker inspect "$c" &>/dev/null; then
      OOM=$(docker inspect "$c" --format '{{.State.OOMKilled}}' 2>/dev/null || echo false)
      RESTARTS=$(docker inspect "$c" --format '{{.RestartCount}}' 2>/dev/null || echo 0)
      STATUS=$(docker inspect "$c" --format '{{.State.Status}}' 2>/dev/null || echo unknown)
      echo -n "Контейнер $c: статус=$STATUS, перезапусков=$RESTARTS, OOMKilled=$OOM "
      if [ "$OOM" = "true" ]; then
        alert "Контейнер $c был убит по нехватке памяти (OOMKilled)!"
      elif [ "$RESTARTS" -gt 5 ]; then
        alert "Контейнер $c перезапускался $RESTARTS раз! Возможен цикличный сбой."
      else
        ok "норма"
      fi
    fi
  done
else
  echo "Docker не найден или не запущен."
fi

# ------------------------------------------------------------------------------
# 3. СЕТЬ, MTU, СОЕДИНЕНИЯ И FIREWALL
# ------------------------------------------------------------------------------
heading "3. СЕТЕВАЯ ДИАГНОСТИКА (MTU, TCP, FIREWALL)"

sub "3.1. Проверка MTU сетевых интерфейсов (Частая причина подвисания видео/ассетов!)"
# В ряде VPS MTU внешнего интерфейса 1420-1440, а docker0 по умолчанию 1500.
# Из-за этого большие TCP пакеты (видео/скрипты) фрагментируются или дропаются, вызывая глухой завис загрузки.
ip link show | grep -E '^[0-9]+:|mtu'
WAN_IF=$(ip route show default 2>/dev/null | awk '{print $5}' | head -1)
if [ -n "$WAN_IF" ]; then
  WAN_MTU=$(cat "/sys/class/net/$WAN_IF/mtu" 2>/dev/null || echo 1500)
  echo "Основной сетевой интерфейс: $WAN_IF (MTU: $WAN_MTU)"
  if [ -d "/sys/class/net/docker0" ]; then
    DOCKER_MTU=$(cat "/sys/class/net/docker0/mtu" 2>/dev/null || echo 1500)
    echo "Интерфейс docker0 MTU: $DOCKER_MTU"
    if [ "$WAN_MTU" -lt "$DOCKER_MTU" ]; then
      alert "НЕСООТВЕТСТВИЕ MTU: внешний $WAN_IF ($WAN_MTU) меньше чем docker0 ($DOCKER_MTU)! Это приводит к таймаутам и зависанию загрузки видео/бандлов!"
    else
      ok "MTU docker0 согласуется с внешним интерфейсом."
    fi
  fi
fi

sub "3.2. Статистика TCP соединений"
if command -v ss &>/dev/null; then
  echo "Открытые порты:"
  ss -tulpn | grep -E ':(80|443|3000|3001|3002)' || true
  echo
  echo "Состояния TCP сокетов:"
  ss -s 2>/dev/null || true
  TIME_WAIT_COUNT=$(ss -tan state time-wait 2>/dev/null | wc -l || echo 0)
  ESTAB_COUNT=$(ss -tan state established 2>/dev/null | wc -l || echo 0)
  echo "Активных соединений (ESTABLISHED): $ESTAB_COUNT"
  echo "В ожидании закрытия (TIME_WAIT):   $TIME_WAIT_COUNT"
  if [ "$TIME_WAIT_COUNT" -gt 3000 ]; then
    alert "Очень много соединений в TIME_WAIT ($TIME_WAIT_COUNT). Возможна нехватка локальных портов или отсутствие keepalive в Nginx."
  fi
fi

sub "3.3. Блокировки Firewall / Fail2ban"
if command -v fail2ban-client &>/dev/null; then
  echo "Статус fail2ban:"
  fail2ban-client status 2>&1 || true
else
  echo "Fail2ban не установлен или не запущен."
fi
if command -v ufw &>/dev/null; then
  echo "UFW статус: $(ufw status | head -1)"
fi

# ------------------------------------------------------------------------------
# 4. ТЕСТИРОВАНИЕ СКОРОСТИ, ЗАДЕРЖКИ (TTFB) И ОТВЕТА СЕРВЕРА
# ------------------------------------------------------------------------------
heading "4. ТЕСТ СКОРОСТИ И ЗАДЕРЖКИ ОТВЕТА (TTFB MICRO-BENCHMARK)"

CURL_FMT='  Время DNS:        %{time_namelookup}s\n  Время TCP:        %{time_connect}s\n  Время SSL:        %{time_appconnect}s\n  Время до 1-го байта (TTFB): %{time_starttransfer}s\n  Общее время:      %{time_total}s\n  HTTP код:         %{http_code}\n  Скорость загрузки:%{speed_download} байт/сек\n'

sub "4.1. Локальный опрос Node.js сервера (прямо на 127.0.0.1:3001)"
echo "--- Тест /healthz ---"
curl -s -m 5 -w "$CURL_FMT" -o /dev/null "http://127.0.0.1:3001/healthz" || alert "Локальный /healthz не ответил за 5 секунд!"

echo
echo "--- Тест /api/state ---"
curl -s -m 8 -w "$CURL_FMT" -o /dev/null "http://127.0.0.1:3001/api/state" || alert "Локальный /api/state завис или упал!"

sub "4.2. Тест через Nginx / локальный веб-сервер (порт 80 / 443)"
if curl -s -m 5 "http://127.0.0.1/" -o /dev/null 2>/dev/null; then
  echo "--- Тест главной страницы через локальный Nginx (http://127.0.0.1/) ---"
  curl -s -m 8 -w "$CURL_FMT" -o /dev/null "http://127.0.0.1/"
fi

sub "4.3. Проверка отдачи тяжёлых медиафайлов (BoardHAP.png / BoardHAP.mp4)"
echo "--- Тест отдачи BoardHAP.mp4 (поддержка Range / частичная загрузка) ---"
MP4_HDRS=$(curl -sI -m 8 "http://127.0.0.1:3001/BoardHAP.mp4?v=33" 2>/dev/null || true)
echo "$MP4_HDRS" | grep -E 'HTTP/|Content-Type|Content-Length|Accept-Ranges|Cache-Control' || true

if echo "$MP4_HDRS" | grep -iq "Accept-Ranges: bytes"; then
  ok "Поддержка Accept-Ranges активна (видео может перематываться и быстро стримиться)."
else
  alert "Сервер не возвращает Accept-Ranges: bytes для видео! Браузер вынужден качать видео целиком перед воспроизведением."
fi

# ------------------------------------------------------------------------------
# 5. ВНЕШНЯЯ СВЯЗНОСТЬ И DNS СЕРВЕРА
# ------------------------------------------------------------------------------
heading "5. ВНЕШНЯЯ СВЯЗНОСТЬ И TELEGRAM API"

sub "5.1. Доступность Telegram API с VPS"
curl -s -m 5 -w "$CURL_FMT" -o /dev/null "https://api.telegram.org" || alert "Таймаут или блокировка связи с api.telegram.org!"

sub "5.2. Проверка DNS резолвера"
DNS_TIME=$(curl -s -o /dev/null -w "%{time_namelookup}\n" "https://google.com" 2>/dev/null || echo 999)
echo "Время DNS разрешения (google.com): ${DNS_TIME}s"
if awk "BEGIN {exit !($DNS_TIME > 0.8)}"; then
  alert "Медленный DNS резолвер на сервере (${DNS_TIME}s)! Это замедляет все внешние запросы (Telegram, Firestore, прокси)."
else
  ok "DNS резолвер отвечает быстро."
fi

# ------------------------------------------------------------------------------
# 6. АНАЛИЗ ПОСЛЕДНИХ ОШИБОК В ЛОГАХ
# ------------------------------------------------------------------------------
heading "6. ПОСЛЕДНИЕ ОШИБКИ В ЖУРНАЛАХ HCG"

if docker ps | grep -q "hcg_app"; then
  sub "6.1. Ошибки в логах контейнера приложения (hcg_app)"
  docker logs --tail 200 hcg_app 2>&1 | grep -iE 'error|timeout|failed|warn|exception|econnrefused|etimedout' | tail -25 || echo "Критических ошибок в последних логах hcg_app не обнаружено."
fi

if docker ps | grep -q "hcg_bot"; then
  sub "6.2. Ошибки в логах контейнера бота (hcg_bot)"
  docker logs --tail 200 hcg_bot 2>&1 | grep -iE 'error|timeout|failed|warn|429|flood' | tail -25 || echo "Критических ошибок в последних логах hcg_bot не обнаружено."
fi

# ------------------------------------------------------------------------------
# ИТОГОВОЕ РЕЗЮМЕ
# ------------------------------------------------------------------------------
heading "7. ИТОГОВЫЙ ОТЧЁТ"
echo "Диагностика завершена."
echo -e "Полный лог сохранён в файл: ${BOLD}${GREEN}$REPORT${NC}"
echo "Скопируйте этот отчёт или отправьте его текст для выявления точной причины просадки."
