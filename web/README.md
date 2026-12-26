# MiniPrint PWA

[Открыть сайт](https://russian-noob.github.io/MiniPrint/) без установки. Включите MXW01, нажмите «Подключить», выберите принтер и подтвердите подключение. Для прямой печати используйте Chrome на Android, Windows, macOS или ChromeOS с Bluetooth LE. В Safari на iOS и iPadOS доступны редакторы, PNG и печать через системный диалог на совместимых принтерах. Системный диалог не добавляет поддержку MXW01. Для системной печати задавайте копии в диалоге ОС.

## Локальный запуск

Для сборки нужны Node.js 24, npm и Python 3.10+. Из корня репозитория установите зависимости командой `npm ci --prefix web`. Затем запустите `python web/server.py`. Откройте http://127.0.0.1:8765/ на том же компьютере. В Windows можно запустить `web/start.cmd`. Сборка для GitHub Pages выполняется через `python web/build_site.py` с минификацией CSS и JavaScript. Результат находится в `build/public-site`.

Для проверки локальной версии на Android подключите телефон с отладкой по USB и запустите [android.cmd](android.cmd). Скрипт перенаправит порт 8765 через ADB и откроет Chrome.

## Структура сайта

В `web/public` файл `app.js` связывает интерфейс с состоянием редактора в `editor-state.js`. За соединение, повторное подключение и очередь печати отвечает `session.js`, за обмен командами MXW01 — `printer.js`. Растр и границы заданий рассчитываются в `raster.js`. Общие цвета и элементы управления определены в `components.css`. При добавлении JS или CSS внесите файл в список ресурсов `sw.js` для работы без сети.

## Проверка веб-версии

Для тестов установите Pillow командой `python -m pip install Pillow==11.3.0`. По умолчанию используется Microsoft Edge. Для Chromium установите браузер командой `node web/node_modules/playwright/cli.js install chromium` и задайте переменную окружения `MINIPRINT_BROWSER=chromium`. Полный прогон запускается из корня репозитория командой `python web/tests/run_local.py`. Скрипт проверяет типы JavaScript и service worker, собирает сайт, создаёт тестовые данные, проверяет растр, протокол принтера и обновление PWA, затем запускает браузерные сценарии на временном локальном сервере. Логи редакторов сохраняются в `build/qa/*-local.log`.

Для запуска отдельных сценариев выполните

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
