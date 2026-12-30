/**
 * Шрифты из assets/fonts/ — Lora для заголовков и Lato для текста с поддержкой
 * кириллицы (#37, #38, #61). Лицензии лежат в assets/fonts/OFL-*.txt.
 * Android читает копии из android/app/src/main/assets/fonts/.
 * На iOS четыре файла Lora и Lato (Regular и Bold) уже подключены в Xcode
 * через Copy Bundle Resources напрямую из assets/fonts/ (#63).
 * MaterialCommunityIcons.ttf для react-native-paper копирует CocoaPods (#73).
 * После запуска npx react-native-asset проверьте, что этот файл остался
 * в UIAppFonts в Info.plist и не попал в Copy Bundle Resources повторно.
 */
module.exports = {
  assets: ['./assets/fonts'],
};
