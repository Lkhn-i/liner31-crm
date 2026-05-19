# Acceptance Checklist

## Реализация

- [x] Есть отдельный server install kit в `code/infra/local-server`.
- [x] Комплект не смешан с desktop installer/update flow.
- [x] Compose поднимает API, worker, web и mobile.
- [x] Compose поднимает PostgreSQL, Redis, MinIO и Mailpit.
- [x] Добавлен Dockerfile для server runtime image.
- [x] Добавлен `.env.example` для администратора.
- [x] LAN-facing порты API/web/mobile описаны явно.
- [x] PostgreSQL, Redis, MinIO и Mailpit loopback-only по умолчанию.
- [x] Добавлены `server:config`, `server:config:local`, `server:up`, `server:down`, `server:logs`.
- [x] Добавлены `migrate`, `seed`, `server:migrate`, `server:seed`.
- [x] Backup/restore умеют работать с отдельным compose/env-file.
- [x] `server:backup` включает `app_data`.
- [x] Документация отделяет fresh install, operations, backup/restore и update path.
- [x] Навигация обновлена.

## Проверено Локально

- [x] `npm run server:config`
- [ ] `npm run server:config:local`
- [x] `npm run db:verify`
- [x] `npm run migrate:list`
- [x] `npm run lint`
- [x] `npm test`

## Требует Runtime Проверки С Docker

- [ ] `cp infra/local-server/.env.example infra/local-server/.env`
- [ ] заменить `192.168.1.10` и secrets в `.env`;
- [ ] `npm run server:config:local`;
- [ ] `npm run server:up`;
- [ ] `npm run server:migrate`;
- [ ] `npm run server:seed`;
- [ ] открыть `http://<server>:4200`;
- [ ] desktop подключается к `http://<server>:4200`;
- [ ] `npm run server:backup`;
- [ ] restore на тестовом окружении.
