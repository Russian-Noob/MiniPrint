# MiniPrint PWA

[Открыть сайт](https://russian-noob.github.io/MiniPrint/) без установки. Включите MXW01, нажмите «Подключить», выберите принтер и подтвердите подключение. Для прямой печати используйте Chrome на Android, Windows, macOS или ChromeOS с Bluetooth LE. В Safari на iOS и iPadOS доступны редакторы, PNG и печать через системный диалог на совместимых принтерах. Системный диалог не добавляет поддержку MXW01. Для системной печати задавайте копии в диалоге ОС.

## Локальный запуск

Из корня репозитория запустите `python web/server.py` (Python 3.10+). Откройте http://127.0.0.1:8765/ на том же компьютере. В Windows можно запустить `web/start.cmd`. Сборка для GitHub Pages выполняется через `python web/build_site.py` без скачивания зависимостей.

Для проверки локальной версии на Android подключите телефон с отладкой по USB и запустите [android.cmd](android.cmd). Скрипт перенаправит порт 8765 через ADB и откроет Chrome.

## Проверка веб-версии

Для тестов нужны Python с пакетом Pillow, а также Node.js, Playwright, sharp и Edge. Из корня репозитория выполните

```sh
node web/tests/printer.mjs
python web/tests/qa/fixtures.py
python web/build_site.py
python -m http.server 8788 --bind 127.0.0.1 --directory build/public-site
```

Во втором терминале откройте нужный сценарий, например

```sh
node web/tests/qa/regions.cjs http://127.0.0.1:8788/
node web/tests/qa/modular.cjs http://127.0.0.1:8788/
```

Остальные сценарии находятся в [tests/qa](tests/qa). Без явного адреса они проверяют публичный сайт. Журналы записываются в build/qa. Печать имитируется.

## Работа без сети

Для первого посещения нужен интернет. После установки service worker все четыре редактора доступны без сети.
