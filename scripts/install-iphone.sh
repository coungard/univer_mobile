#!/bin/bash
# Обновление рабочей копии и установка Release на физический iPhone.
set -euo pipefail

fail() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }

case "${1:-}" in
  -h|--help) echo 'bash scripts/install-iphone.sh [имя iPhone или UDID]'; exit 0 ;;
esac
[[ $# -le 1 ]] || fail 'Передайте имя телефона в кавычках или его UDID.'
[[ $(uname -s) == Darwin ]] || fail 'Для установки требуется Mac с Xcode.'
cd "$(dirname "$0")/.."

for tool in git node npm ruby bundle xcrun xcodebuild; do
  command -v "$tool" >/dev/null || fail "Не найден $tool. См. INSTALL_FROM_MAC.md."
done
xcrun --find devicectl >/dev/null || fail 'Выберите полную установку Xcode с devicectl.'
node -e 'const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit((major === 22 && minor >= 13) || (major === 24 && minor >= 3) || major >= 26 ? 0 : 1)' ||
  fail 'Выберите Node.js 22.13+ ветки 22 или 24.3+ ветки 24.'

echo '[1/6] Проверка подключённого iPhone'
device=$(xcrun xcdevice list | node -e '
  const input = require("fs").readFileSync(0, "utf8");
  const name = process.argv[1];
  const phones = JSON.parse(input).filter(d => !d.simulator && d.available && d.identifier &&
    d.platform === "com.apple.platform.iphoneos" &&
    /^iPhone/.test(d.modelCode || d.modelName || ""));
  const matches = phones.filter(d => !name || name === d.identifier || name === d.name);
  if (matches.length !== 1) {
    console.error(phones.length ? "Укажите имя или UDID одного из устройств:" :
      "Подключите и разблокируйте iPhone, проверьте доверие к Mac и режим разработчика.");
    for (const p of phones) console.error(p.name, p.identifier);
    process.exit(1);
  }
  console.error("Выбран iPhone:", matches[0].name);
  console.log(matches[0].identifier);
' -- "${1:-}")

echo '[2/6] Обновление main из GitHub'
[[ $(git branch --show-current) == main ]] || fail 'Перейдите на main и повторите запуск.'
git status --short
git fetch origin main
git merge-base --is-ancestor HEAD FETCH_HEAD ||
  fail 'В main есть локальные коммиты. Проверьте расхождение с origin/main.'
git merge --ff-only FETCH_HEAD ||
  fail 'Сохраните конфликтующие изменения и повторите запуск.'
git log -1 --oneline

echo '[3/6] Установка зависимостей JavaScript'
npm ci
echo '[4/6] Установка Ruby-зависимостей и CocoaPods'
bundle install
(cd ios && bundle exec pod install)

echo '[5/6] Сборка Release для 1Gb'
derived="$PWD/ios/build/iphone-derived"
app="$derived/Build/Products/Release-iphoneos/univer_mobile.app"
xcodebuild -workspace ios/univer_mobile.xcworkspace -scheme univer_mobile \
  -configuration Release -destination "platform=iOS,id=$device" \
  -derivedDataPath "$derived" -allowProvisioningUpdates \
  NODE_BINARY="$(command -v node)" build ||
  fail 'Проверьте журнал сборки и подпись Release в Xcode. См. INSTALL_FROM_MAC.md.'
[[ -d "$app" && -s "$app/main.jsbundle" ]] || fail 'В сборке отсутствует main.jsbundle.'
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")

echo '[6/6] Установка и запуск Univer'
xcrun devicectl device install app --device "$device" "$app"
xcrun devicectl device process launch --device "$device" "$bundle_id"
echo 'Univer запущен. Для первой синхронизации оставьте интернет включённым.'
