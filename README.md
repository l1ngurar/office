# Офис

В локальной рабочей копии «Открыть Офис.cmd» запускает рабочую сборку из `dist/`. Для запуска свежего клона сначала выполните `node build-from-github.cjs local-build`, а затем `node serve.cjs --root local-build`.

Для отдельной сборки с актуальными версиями приложений запустите `node build-from-github.cjs` из этой папки. Скрипт читает ветку `main` репозиториев Добавки, Листа подбора и Списания. Результат появляется в новой папке под `synced/`. Файл `versions.json` содержит точные версии включённых приложений.

GitHub Actions собирает сайт после изменений в `main` «Офиса», по расписанию дважды в час и при ручном запуске. Результат сохраняется как артефакт `office` и обновляет ветку `deploy`, если файлы изменились.

На домашнем Linux-сервере с Git и Docker Compose:

```sh
git clone https://github.com/l1ngurar/office.git
cd office
sh deploy/update.sh
docker compose -f deploy/compose.yaml up -d
curl -fsS http://127.0.0.1:8087/versions.json
```

Для обновления запустите `sh deploy/update.sh` из репозитория. Nginx начнёт отдавать новую сборку после переключения ссылки `current`. Эту же команду можно запускать по расписанию на сервере.

Если Caddy работает на хосте, домен `office.l1ngu.com` направляется на этот сервер и добавляется в Caddyfile:

```caddyfile
office.l1ngu.com {
    reverse_proxy 127.0.0.1:8087
}
```
