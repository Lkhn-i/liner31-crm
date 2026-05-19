# Этап 28 / LAN-01. Архитектура локального сервера и desktop-клиентов

Статус: выполнено как архитектурная фиксация перед изменением runtime-кода.

## Цель

Зафиксировать переход от “только web/runtime” к модели:

```text
локальный сервер компании + desktop-клиенты сотрудников + web/mobile как равноправные клиенты
```

## Принятое Решение

Desktop-приложение не хранит главную базу и документы как source of truth. Оно подключается к локальному серверу компании по LAN и работает через публичный API.

Главный источник данных:

- API;
- PostgreSQL;
- Redis;
- server-side object/file storage;
- backups.

Клиенты:

- desktop app для сотрудников;
- web cabinet в браузере;
- mobile shell для водителей.

## Что Изменено

- Обновлена TOP-карта проекта: `../../../TREE.md`.
- Добавлен runtime-документ: `../../../code/docs/LAN_DESKTOP_ARCHITECTURE.md`.
- Добавлен `local-lan` профиль в `../../../code/docs/ENVIRONMENTS.md`.
- Обновлена навигация root/code/docs.

## Инварианты

- Новый runtime-код пишется только в `code/`.
- `assignment/stages` остается историей и acceptance-слоем.
- Desktop будет sibling к `web` и `mobile`, а не заменой API.
- Worker запускается на сервере, а не на компьютерах сотрудников.
- Web/mobile остаются first-class entrypoints.

## Следующий Этап

Этап 29 / LAN-02 должен добавить явный runtime-профиль `local-lan` без изменения поведения `local` по умолчанию:

- bind host;
- advertised public base URL;
- allowed origins;
- host validation;
- LAN health/readiness notes;
- тесты конфигурации.
