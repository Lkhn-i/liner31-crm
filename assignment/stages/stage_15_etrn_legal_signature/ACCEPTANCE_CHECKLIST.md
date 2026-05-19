# Acceptance Checklist

- [x] Добавлены runtime-типы сертификатов, ЭТрН, титулов, подписей, signed-lock и отправок ИС ЭПД.
- [x] Добавлен sandbox CAdES adapter для подписи и проверки.
- [x] Добавлен sandbox Astral EPD adapter для подключения, отправки титула и получения статуса.
- [x] `astral_epd` поддержан как provider для EDO connection.
- [x] Сертификат хранит `credentialsRef`, PIN не возвращается наружу.
- [x] ЭТрН создается по заявке и исходному документу.
- [x] На ЭТрН создаются 4 титула участников.
- [x] Некорректная sandbox-подпись отклоняется.
- [x] Успешная подпись создает legal signature и signed file.
- [x] Signed-lock создается один раз на исходный документ и не перезаписывается последующими титулами.
- [x] Титул отправляется в Astral EPD через idempotent route.
- [x] Повторная отправка титула с тем же key возвращает существующий send.
- [x] Статус `accepted` обновляет title/operator send, события и aggregate ETRN status.
- [x] Полный сценарий всех 4 титулов доводит ЭТрН до `completed`.
- [x] Добавлена SQL-миграция `0017_etrn_legal_signature.sql`.
- [x] Обновлены project indexes и модульная документация.
- [x] Web shell содержит ручной сценарий ЭТрН/legal signature.

## Проверка

```bash
node --test code/apps/api/test/documents.test.ts
npm --prefix platform test
npm --prefix platform run lint
npm --prefix platform run migrate:list
```
