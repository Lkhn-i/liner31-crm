# 04. Statuses and State Machines

## 1. Order status

Статусы заявки MVP:

- `draft` - черновик.
- `ready` - готова к запуску, все обязательные данные заполнены.
- `in_work` - рейс запущен.
- `at_loading` - водитель/геозона подтвердили прибытие на загрузку.
- `loaded` - загрузка завершена.
- `in_transit` - в пути.
- `at_unloading` - прибытие на выгрузку.
- `unloaded` - выгрузка завершена.
- `completed` - заявка завершена логистом или системой.
- `cancelled` - заявка отменена.

Mermaid:

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> ready: заполнены обязательные данные
    ready --> in_work: запуск в работу
    in_work --> at_loading: прибытие на загрузку
    at_loading --> loaded: загрузка завершена
    loaded --> in_transit: выезд
    in_transit --> at_unloading: прибытие на выгрузку
    at_unloading --> unloaded: выгрузка завершена
    unloaded --> completed: завершить
    draft --> cancelled: отменить
    ready --> cancelled: отменить
    in_work --> cancelled: отменить с причиной
    ready --> draft: вернуть в черновик
    completed --> draft: только корректировка с правом override
```

Правила:

- `draft` можно редактировать свободно в рамках прав.
- `ready` означает, что заявка валидна, но еще не исполняется.
- `in_work` блокирует критичные поля без специальной операции изменения.
- `completed` не редактируется напрямую.
- `cancelled` требует причину.

## 2. Order point status

Статусы точки:

- `planned`.
- `approaching`.
- `arrived_auto`.
- `arrived_manual`.
- `started`.
- `finished`.
- `skipped`.
- `problem`.

Переходы:

| From | To | Условие |
|---|---|---|
| `planned` | `approaching` | ETA/расстояние меньше порога |
| `planned` | `arrived_auto` | попадание в геозону |
| `planned` | `arrived_manual` | водитель поставил статус |
| `arrived_auto` | `started` | подтверждено начало операции |
| `arrived_manual` | `started` | подтверждено начало операции |
| `started` | `finished` | водитель/логист завершил операцию |
| `planned` | `skipped` | логист пропустил точку |
| any | `problem` | создана проблема по точке |

## 3. Assignment status

Статусы назначения:

- `planned`.
- `confirmed`.
- `rejected`.
- `changed`.
- `completed`.

Правила:

- Назначение водителя должно быть подтверждено push-событием или первым действием водителя.
- Замена водителя/ТС после запуска заявки создает новое назначение и помечает старое `changed`.
- История назначений не удаляется.

## 4. Driver action status

Водительские действия:

- `accepted_order`.
- `declined_order`.
- `arrived_loading`.
- `loading_started`.
- `loading_finished`.
- `departed_loading`.
- `arrived_unloading`.
- `unloading_started`.
- `unloading_finished`.
- `uploaded_document`.
- `reported_problem`.

Правила:

- Каждое действие имеет `deviceId`, `createdAt`, `clientCreatedAt`, `location`, если доступна.
- Offline action имеет `clientActionId` для идемпотентной синхронизации.

## 5. Document status

Статусы документа:

- `draft`.
- `generated`.
- `checked`.
- `sent_email`.
- `sent_edi`.
- `received`.
- `signed`.
- `rejected`.
- `archived`.

Mermaid:

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> generated
    generated --> checked
    checked --> sent_email
    checked --> sent_edi
    sent_email --> received
    sent_edi --> received
    received --> signed
    received --> rejected
    signed --> archived
    rejected --> draft
```

Правила:

- `signed` файл не перезаписывается.
- `sent_edi` в MVP можно оставить как зарезервированный статус, если ЭДО не входит в релиз.
- `rejected` требует причину.

## 6. Payment status

Статусы оплаты:

- `not_required`.
- `not_invoiced`.
- `invoiced`.
- `partially_paid`.
- `paid`.
- `overdue`.
- `cancelled`.

Правила:

- `overdue` может выставляться автоматически по сроку оплаты.
- Оплаченная сумма хранится отдельно от статуса.
- Корректировка цены после оплаты требует отдельного события.

## 7. Integration job status

Статусы задачи интеграции:

- `created`.
- `queued`.
- `running`.
- `success`.
- `partial_success`.
- `failed`.
- `retry_wait`.
- `cancelled`.

Mermaid:

```mermaid
stateDiagram-v2
    [*] --> created
    created --> queued
    queued --> running
    running --> success
    running --> partial_success
    running --> failed
    failed --> retry_wait
    retry_wait --> queued
    running --> cancelled
```

Правила:

- `partial_success` обязателен для пакетных импортов.
- У job есть техническая ошибка и пользовательская ошибка.
- Retry не должен создавать дубли.

## 8. Incident status

Типы инцидентов:

- `route_deviation`.
- `late_risk`.
- `long_stop`.
- `no_tracker_data`.
- `invalid_location`.
- `manual_problem`.
- `document_missing`.

Статусы инцидента:

- `open`.
- `acknowledged`.
- `in_progress`.
- `resolved`.
- `false_positive`.
- `ignored`.

Правила:

- Инцидент имеет severity: `low`, `medium`, `high`, `critical`.
- Закрытие требует автора и причины.
- Повторный инцидент того же типа может объединяться по заявке и периоду.

## 9. Vehicle status

Статусы автомобиля:

- `active`.
- `inactive`.
- `maintenance`.
- `blocked`.
- `archived`.

Правила:

- `maintenance`, `blocked`, `archived` не доступны для назначения.
- `inactive` доступен только с override.

## 10. Driver status

Статусы водителя:

- `active`.
- `inactive`.
- `on_trip`.
- `on_vacation`.
- `sick_leave`.
- `blocked`.
- `archived`.

Правила:

- `on_trip`, `on_vacation`, `sick_leave`, `blocked`, `archived` блокируют новое назначение без специальных правил.

## 11. Route version status

Статусы версии маршрута:

- `calculated`.
- `manual_edited`.
- `approved`.
- `obsolete`.

Правила:

- У заявки может быть одна активная approved route version.
- Старые версии не удаляются.

## 12. Sync conflict status

Статусы конфликтов:

- `new`.
- `needs_mapping`.
- `needs_user_decision`.
- `resolved`.
- `ignored`.

Правила:

- Конфликт внешнего ID не должен автоматически перезаписывать существующую связь.
