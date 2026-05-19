# CargoRun: черновик таксономии функций и пробелов

Область работы: только материалы из `research/sources/`.

Использованные источники:
- Продуктовые страницы: `cargorun_home.txt`, `cargorun_tm.txt`, `cargorun_exp.txt`, `start_home.txt`, `fms_home.txt`, `loadslp_home.txt`, `cargorun_system_req.txt`, `app_price.txt`.
- Документация: `functionality.txt`, `instruction.txt`, `user_guide.txt`.
- SPA-следы: `app_routes_from_bundle.txt`, `app_api_fragments_from_bundle.txt`, `app_component_source_inventory.txt`, `routes_calculator_russian_ui_strings.txt`.

Легенда уверенности:
- `DOC` = функция прямо подтверждена текстом страницы, инструкции или функционального описания.
- `SPA` = функция видна по маршрутам, именам компонентов, enum-ам или API, но поведение не раскрыто.
- `GAP` = пробел, спорная интерпретация или то, что нужно отдельно верифицировать перед сборкой итогового большого файла.

## CR Логистика/TMS

- `DOC` Базовое позиционирование: единое рабочее окно для транспортной компании, оперативное управление перевозками, диспетчеризация и аналитика, снижение простоев и порожнего пробега.
- `DOC` Ядро сценария: заявка -> маршрут -> мониторинг исполнения -> уведомления -> планирование -> отчёты.
- `DOC` Работа в вебе и в облаке; есть облачная и коробочная поставка.
- `DOC` Платформа работает с 1С, SAP и системами GPS/ГЛОНАСС мониторинга; CR Start упрощает тот же класс задач для малого парка.
- `SPA` В SPA есть отдельные сущности и экраны для `bids`, `monitoring`, `planning`, `reports`, `notifications`, `dashboard`, `profile`, `drivers`, `trailers`, `trucks`, `cargoOwners`, `chats`, `tasks`, `organizationFeatureModules`.
- `GAP` Из одних источников нельзя безопасно отделить, где заканчивается "CR Логистика" и где начинаются опциональные модули `CR Start`, `CR Топливо`, `CR Эксплуатация`, `CR Загрузки`.

## CR Start

- `DOC` Отдельный тариф/продукт для компаний до 10 ТС; позиционируется как быстрый запуск "за 17 минут" без тяжёлой 1С-инфраструктуры.
- `DOC` Обещанный набор функций:
- `DOC` Создание заявки с подсказкой точного адреса и сохранением повторяющихся адресов.
- `DOC` Одним кликом формирование счёта, акта, договор-заявки и отправка клиенту по ЭДО или email.
- `DOC` Точное построение маршрута с подсветкой рисков и расчётом себестоимости.
- `DOC` Автоматическая отправка задания водителю и контроль перевозки в реальном времени.
- `DOC` Автоматический планировщик и рекомендации следующих рейсов.
- `DOC` Планирование АЗС по маршруту.
- `DOC` Учёт доходов и расходов.
- `DOC` Автоматический расчёт зарплаты водителей.
- `DOC` Учёт экспедиции в том же окне, что и собственный транспорт.
- `DOC` Контроль дебиторской задолженности.
- `DOC` Контроль доставки ТТН.
- `DOC` 20+ отчётов.
- `DOC` Интеграции, перечисленные на странице: `1С:Бухгалтерия`, `90% всех систем мониторинга транспорта`, `Атракс`, `Логинет`, `ATI.SU`, `Контур.Диадок`, `Почта России`, `СДЭК`.
- `DOC` Есть минимум две мобильные роли: водитель и руководитель; в тексте также отдельно описан мобильный сценарий логиста.
- `SPA` По названиям сущностей это выглядит как тот же основной SPA с включаемыми feature-модулями, а не отдельный фронтенд.
- `GAP` Нужна отдельная верификация, какие функции CR Start реально ограничены тарифом, а какие просто переупакованы из CR Логистики.

## Заявки/рейсы

- `DOC` Создание заявки вручную и через 1С.
- `DOC` Обязательные поля: тип оплаты, НДС, фиксированная цена, водитель, автомобиль, наименование и тип груза, адрес и время загрузки, адрес и время выгрузки.
- `DOC` При создании можно добавлять дополнительные точки загрузки, выгрузки и доп. точки; для международных перевозок упомянуты таможни и границы.
- `DOC` После создания заявка попадает в черновик; если ТС занято, следующая заявка может встать в очередь со статусом `Запланирована`.
- `DOC` Есть запуск из черновика в работу.
- `DOC` Заявки можно создавать задним числом, если за период уже есть трекерные данные; система делает перерасчёт.
- `DOC` Есть редактирование существующей заявки вручную и через 1С.
- `DOC` Изменения делятся на не влияющие на перерасчёт и влияющие на перерасчёт координат/времени.
- `DOC` Есть быстрый сценарий корректировки адресов загрузки/выгрузки по фактическому треку через перенос гео-зоны на фактическое место.
- `DOC` Просмотр заявки включает статус, плановый и фактический маршрут, текущее и плановое местоположение, точки A/B/C, километраж, длительность, плановый руб/км, плановую и расчётную дату прибытия, фактические времена посещения.
- `DOC` Есть отдельные типы заявок: порожние и сборные.
- `DOC` Порожняя заявка скрывает часть полей и оставляет транспорт, водителя и адреса/даты.
- `DOC` Сборная заявка образуется при пересечении по времени нескольких перевозок на одном ТС; система предупреждает о создании такой ситуации.
- `DOC` Есть сборные точки по одному адресу и с одинаковым радиусом.
- `DOC` Есть ручной выбор периода нахождения ТС на точке, если система зафиксировала неверный заезд.
- `DOC` Есть копирование заявки для ускоренного создания новой.
- `DOC` Фильтры списка: статус, номер машины, "с моими машинами", опоздание, порожние, полный адрес, ошибка синхронизации, созданные мной, водитель, номер заявки, контрагент, логист/ответственный, откуда/куда/дата.
- `DOC` Подтверждённые статусы: `Черновик`, `Начата`, `Запланирована`, `Принята водителем`, `На загрузке`, `Загрузился`, `На выгрузке`, `Выгрузился`, `Выполнена`, `Не учтена`, `Отменена`.
- `SPA` Есть отдельные ветки `bids`, `bidItemChanges`, `itemChangePoints`, `manualDates`, `parallelBidChange`, `fixRouteBids`, `parcels`, `documentAssignment`, `truckingBids`, `cargobids`.
- `SPA` В UI есть следы осевых нагрузок, сценариев рейса, уведомлений по рейсу, фиксации сервисных точек и ручной коррекции дат.
- `GAP` Неясно, как разведены сущности `bid`, `truckingBid`, `distributionBid`, `cargobid`, `parcel`; нужна отдельная карта доменных объектов.

## Маршрутизация

- `DOC` Автоматическое построение оптимального маршрута по заявке с учётом координат контрольных точек и графа грузовых дорог.
- `DOC` Ручное редактирование маршрута перетаскиванием участка или добавлением промежуточных точек.
- `DOC` Актуальность грузовых дорог поддерживается анализом перевозок, проходящих через систему.
- `DOC` Есть расчёт расстояния, времени, руб/км, расчётной даты прибытия и подсветка рисков/опозданий.
- `DOC` Есть сохранение шаблонов маршрута и их повторное использование; право сохранения шаблонов ограничено администратором.
- `DOC` Маршрутизация умеет учитывать труд и отдых водителя при расчёте ETA.
- `DOC` CR Start обещает "точные маршруты с подсветкой рисков и расчётом себестоимости".
- `DOC` Из калькулятора маршрутов подтверждаются функции:
- `DOC` Построение маршрута между точками.
- `DOC` Выбор типа маршрута.
- `DOC` Исключение дорог и выбор особых дорог.
- `DOC` Учёт платных дорог, Платона и дорог, требующих пропуск.
- `DOC` Разрешение паромов.
- `DOC` Ограничение маршрута страной.
- `DOC` Расчёт стоимости топлива, платных дорог и Платона.
- `DOC` Расчёт заправок на маршруте с параметрами бака, среднего расхода, минимального остатка и желаемого остатка на конец маршрута.
- `SPA` Выявлены сущности `routeTemplates`, `routeControlPoints`, `customPoints`, `customPointTypes`, `platonPoints`, `registryPoints`, `paymentPoints`, `transportColumns`, `accessPermits`, `regionDryingPeriods`, `unstableZones`, `emergencyArea`, `routeSegments`.
- `SPA` Выявлены API: `api/Routes`, `api/RouteTemplates`, `api/Map`, `api/bidRouteControlPoints/getPoints/${e}`, `api/distributionBidRouteControlPoints/getPoints/${e}`, `api/paymentPoints/getPoints`, `api/registryPoints`, `api/registryPoints/bids/adjustPointByBid`, `api/unstableZones/getListForBid/${e}`.
- `SPA` Enum-ы и компоненты намекают на отдельный набор ограничений: `avoidTollRoadFlags`, `routerCountryTypes`, `routeSegments/refuelingForm`, `map/createRoute`.
- `GAP` В `research/sources/` нет полнотекстового описания отдельного продукта `CR Маршрутизация`; `routes_home.txt` пуст, поэтому алгоритмика, тарифность и список внешних картографических провайдеров раскрыты не полностью.

## GPS/мониторинг

- `DOC` Источники геоданных: трекеры на ТС и мобильные устройства водителей.
- `DOC` Принимаются ретрансляционные данные в формате ЕГТС.
- `DOC` Координаты определяются в реальном времени.
- `DOC` Система сравнивает фактическое нахождение машины с плановым.
- `DOC` Определяются отклонения, прогноз опоздания, длительные остановки, отсутствие данных с трекера.
- `DOC` Уведомления по этим событиям могут дублироваться по email и SMS.
- `DOC` На карте есть цветовое разделение: плановый маршрут, пройденный маршрут, "фиолетовый" неотнесённый трек.
- `DOC` Подтверждены два сценария интеграции с мониторингом:
- `DOC` Ретрансляция ЕГТС от провайдера.
- `DOC` Прямое подключение к системе мониторинга по логину/паролю с передачей координат и датчиков.
- `DOC` Явно перечисленные интеграции мониторинга: `Wialon`, `Автограф`, `Omnicomm`, `AXENTA`, `Fort Monitor`, `КАМАЗ ITIS`, `Scania`, `Gelios`, `Mercedes FleetBoard`, `Volvo`, `GlonassSoft`, `TrustTrack`.
- `DOC` Топливный модуль отдельно подтверждает интеграцию с GPS-мониторингом и ДУТ.
- `SPA` Есть отдельный маршрут `/monitoring`.
- `SPA` Есть развитый блок `trackers`: форма, карточка, история, одометр, tracker info, tracker logs, preserved tracker logs, emulated segments logs, driver device statistics.
- `SPA` Есть API: `api/trackers`, `api/logs`, `api/syncSystems/get`, `api/syncSystems/apply`, `api/syncSystems/delete`, `api/home/ping`.
- `SPA` Есть следы ручной/служебной работы с одометром: `odometerValues`, `odometerHistory`.
- `GAP` Не хватает экранных текстов самого раздела `/monitoring`; нельзя надёжно описать состав его виджетов только по именам файлов.

## Водительские приложения

- `DOC` Водитель видит информацию по заявке в мобильном приложении.
- `DOC` Водитель видит маршрут в приложении, а также может открыть его в Яндекс.Навигаторе и Google Maps.
- `DOC` Водителю приходят push-уведомления по новой и изменённой заявке.
- `DOC` Водитель может нажать факты `На загрузке`, `Загрузился`, `На выгрузке`, `Выгрузился`; кнопки активны в гео-зоне.
- `DOC` Водитель получает push при въезде в гео-зону.
- `DOC` Есть чат с логистом.
- `DOC` Есть отправка копий документов логисту.
- `DOC` Если в заявке указан контакт, водитель может с ним созвониться.
- `DOC` В CR Эксплуатации водитель видит график работы, может оставить заявку на пересменку и создать заявку на ремонт.
- `DOC` Упоминается профиль водителя и электронные акты приёма-передачи ТС.
- `SPA` Есть следы отчётности по использованию приложений: `driverAppInstallReport`, `driverAppUsageReport`, `mobileAppRatings`, `driverEducationResources`.
- `GAP` Не подтверждены офлайн-режим, геокэш, загрузка документов в фоне, QR/подписи внутри мобильного клиента.

## Финансы/документы

- `DOC` CR Start обещает однокликовое формирование счёта, акта, договор-заявки и отправку клиенту по ЭДО или email.
- `DOC` Подтверждены сценарии учёта доходов/расходов, учёта экспедиции, контроля дебиторской задолженности и контроля доставки ТТН.
- `DOC` Водитель отправляет копии документов логисту для проверки комплекта.
- `DOC` В CR Загрузки заявлена поддержка ЭТРН "в привычных интерфейсах".
- `DOC` Прайс отдельно содержит услугу по работе с ЭТРН через `Астрал.Платформа`.
- `SPA` Есть маршруты `/finances`, `/finances/acceptance-certificate`, `/finances/acceptance-certificate-invoice`, `/finances/contract`, `/finances/document-tracking`, `/finances/expenses`, `/finances/invoice`, `/finances/trip-sheets`.
- `SPA` Есть компоненты `expenses`, `finances/documents`, `tripSheets`, `documentTracking`, `documentTemplates`, `legalPersons`.
- `SPA` Есть API: `api/finance`, `api/expenses`, `api/documents`, `api/documents/getDocumentTags`, `api/documentTemplates`, `api/documentAssignment`, `api/documentAssignment/getFile/${e}`, `api/tripSheets`, `api/waybills`.
- `SPA` Есть следы криптографии и подписи: `getCertificate`, `getUserCertificates`, `createAttachedSignature`, `createDetachedSignature`, `createXMLSignature`, `createHash`, `api/certificate/*`.
- `SPA` Есть enum-ы и сущности: `universalDocumentSystems`, `documentTemplateFlags`, `invoiceTriggerTypes`, `documentAssignmentStatuses`, `documentAssignmentFileStatuses`, `universalDocumentSendStatuses`.
- `SPA` По именам отчётов подтверждаются `accountsReceivableReport`, `incomesAndExpensesReport`, `documentAssignmentProgressReport`, `fuelCardsPaymentReport`.
- `GAP` Не раскрыто, что именно создаётся внутри `tripSheets` и `waybills`: путевой лист, маршрутный лист, реестр или несколько типов документов сразу.
- `GAP` Нужна отдельная верификация полного сценария ЭДО/ЭТРН: формирование, подпись, отправка, статусы, возврат отказов.

## Планирование

- `DOC` Базовое планирование подтверждено в двух срезах: по городам и по машинам.
- `DOC` По городам показывается расчётная информация по прибытию машин с учётом текущего положения, отставания/опережения.
- `DOC` Цветовые сценарии: машина со следующей заявкой, машина в пути без следующей заявки, машина в городе без заявки, машина с прогнозируемым опозданием.
- `DOC` Есть комментарий к машине на экране планирования.
- `DOC` В функциональном описании есть планирование по машинам с сопоставлением плановой и фактической занятости.
- `DOC` Домашняя страница обещает планирование загрузок на неделю вперёд.
- `DOC` CR Start обещает автоматическую доску для планирования следующих рейсов и рекомендации следующих рейсов из `CR Загрузки`, `Атракс`, `Логинет` и др.
- `DOC` CR Эксплуатация расширяет планирование пересменками, календарём водителей, ТО, ремонтами и подбором следующего водителя.
- `SPA` Блок `planning` в SPA очень большой: `planning/car`, `planning/city`, `planning/trip`, `planning/intersections`, `planning/realtime`, `planningCommentForm`, `bookingCommentForm`.
- `SPA` Внутри planning есть формы колонного диспетчера, механика и заметок, а также `nearBids`, `notificationsGear`, `legend`, `searchForm`, `city/report`.
- `SPA` Есть API: `api/planning`, `api/tripPlanning`, `api/carsPlanning`, `api/driverJobs/getControlPoints/${e}` и канал `signalr/planning`.
- `GAP` Неясно, что именно является доменной границей между `planning/city`, `planning/trip`, `planning/car`, `tasks` и блоком эксплуатации.

## Отчёты

- `DOC` Базовые типы отчётов из функционального описания: общий, план/факт по заявкам, по городам, по контрагентам, руководительский.
- `DOC` На маркетинговых страницах дополнительно обещаны отчёты "в реальном времени" за любой период.
- `DOC` CR Start обещает `20+ отчётов`.
- `SPA` Набор отчётов в коде заметно шире:
- `SPA` `overallReport`, `overallReportWithVat`, `planFactReport`, `planFactOverallReport`, `emptyMileageReport`, `emptyMileageBidsPlanFactReport`, `excessMileageReport`, `dailyVehicleMileageReport`, `averageTonnageReport`, `marginalityReport`.
- `SPA` `driversReport`, `driverWorkAndRestReport`, `driverAppInstallReport`, `driverAppUsageReport`, `driversStatsOfYearReport`.
- `SPA` `citiesReport`, `counterpartiesReport`, `groupedByLogistReport`, `responsibleLogistsReport`, `interBidIntervalReport`, `loadUnloadTimeReport`, `bidPointDeviationReport`, `bidPriceChangeReport`, `bidsCreatedOnTimeReport`, `bidsWithRegionalFramesReport`.
- `SPA` `accountsReceivableReport`, `incomesAndExpensesReport`, `documentAssignmentProgressReport`.
- `SPA` `refuelingsReport`, `planFactRefuelingsReport`, `refuelingsVisitStatsReport`, `fuelCardsPaymentReport`.
- `SPA` `tripScenariosReport`, `clientStatisticsReport`, `hiredCarReport`.
- `SPA` Есть админ-маршруты для `client-statistics-report`, `driver-stats-of-year-report`, `fuel-limits-report`, `organization-activity-report`, `plan-fact-overall-report`, `suitable-orders-report`, `report-allowed-users`.
- `SPA` По фильтрам видно развитую параметризацию отчётов: период, юрлицо, логист, НДС, международные заявки, типы ТС и прицепов, транспортная колонна, точки и пересечения.
- `GAP` Документация не раскрывает определения метрик и формулы. Без этого нельзя безопасно собирать "словарь KPI" для итогового большого файла.

## CR Топливо

- `DOC` Отдельный продукт/модуль для расчёта оптимального плана заправок.
- `DOC` Система подбирает оптимальные АЗС по маршруту.
- `DOC` Если водитель проехал АЗС, система автоматически перестраивает план.
- `DOC` Перерасчёт также выполняется по фактическому расходу и при изменении цен.
- `DOC` Учитываются актуальные цены и индивидуальные скидки компании.
- `DOC` Есть интеграция с GPS-мониторингом и датчиками уровня топлива.
- `DOC` При приближении к АЗС водитель получает push и звуковое оповещение.
- `DOC` В личном кабинете можно настроить автоматическое закрытие/открытие лимитов топливных карт.
- `DOC` Модуль может работать отдельно от логистического блока CargoRun.
- `DOC` Калькулятор маршрутов подтверждает расчёт топлива по объёму бака, среднему расходу, минимальному остатку и стоимости топлива.
- `SPA` Есть отдельные сущности `fuelCards`, `refueling`, `planRefueling`, `routeSegments/refuelingForm`, `linkFuelCards`, `fuelLimitsReport`.
- `SPA` Есть API `api/fuelCards` и `api/refueling`.
- `SPA` Есть топливные отчёты и статусы: `refuelingsReport`, `planFactRefuelingsReport`, `refuelingsVisitStatsReport`, `fuelCardsPaymentReport`, `gasStationVisitStatuses`, `bidQueuedPlanRefuelStatuses`, `bidPlanRefuelPurposes`, `bidRefuelingServiceTypes`.
- `GAP` Не подтверждены источник цен на топливо, список сетей АЗС и глубина интеграции с эмитентами карт.

## CR Эксплуатация/FMS

- `DOC` Отдельный модуль для техобслуживания ТС и управления водительским составом.
- `DOC` Для колонного: планирование пересменок, календарь водителей, автоматические задачи, подбор следующего водителя с учётом экипажа, подмены и отпусков.
- `DOC` Для механика: канбан-доска задач, контроль исполнения, сервисные работы с GPS-статусами, планирование ТО/ремонтов с отображением маршрута и СТО.
- `DOC` Для водителя: график работы, заявка на пересменку, заявка на ремонт, профиль водителя.
- `DOC` Для руководителя: отчёты по микроскопическим причинам простоя, график доступности ТС в прошлом и будущем, передача потребностей эксплуатации в окно логистов.
- `DOC` Подтверждены онлайн акты приёма-передачи ТС между водителями и настройка вопросов акта.
- `DOC` Запланированные ТО и ремонты отображаются в маршруте заявки с фиксацией дат прибытия и убытия.
- `SPA` Есть следы ролей `columnDispatchers`, `mechanics`, `driverShift`, `serviceWork`, `tasks`, `tasks/kanban`, `tasks/table`, `routeEventPoint`, `serviceWorkPoint`, `driverShiftPoint`.
- `SPA` Есть API `api/exploitation/bids/applyServicePoint`, `api/mechanics`, `api/columnDispatchers`.
- `SPA` Есть feature-ключ `exploitation` в шаблонах модулей организации.
- `GAP` Нет отдельного текстового описания экранов `/tasks`, `/tasks/kanban`, `/tasks/table`; нельзя точно описать статусную модель задач эксплуатации.

## CR Загрузки

- `DOC` Отдельный продукт для грузовладельцев.
- `DOC` Заявки/заказы можно создавать вручную, через интеграцию или загрузкой из Excel.
- `DOC` При создании заказа система сразу показывает рыночную цену и количество свободной техники.
- `DOC` Есть модуль `Предложение цены`.
- `DOC` Есть модуль аукционов на понижение с шагом и временем старта/окончания.
- `DOC` Есть уведомления об откликах, изменениях и отклонениях; могут уходить в email или внешнее ПО.
- `DOC` Есть GPS-мониторинг и прогноз времени выполнения заявки.
- `DOC` Есть список заказов с автоматическими статусами (`Поиск ТС`, `Есть отклики`, `Выбран перевозчик` и др.).
- `DOC` Есть отчёты.
- `DOC` Перевозчики получают уведомления прямо в свои рабочие окна `CR Логистика`.
- `DOC` Есть единый канал коммуникации с перевозчиком, логистом и водителем.
- `DOC` Поддерживается работа с ЭТРН.
- `DOC` Позиционируется как прямой канал к уже подключённым перевозчикам; на странице заявлено `50 000+` единиц подключённой техники.
- `SPA` Наиболее вероятная доменная сущность этого продукта в SPA: `distributionBids`.
- `SPA` В `distributionBids` видны блоки `cargoElem`, `hiredCar`, точки, файлы, договор, номер договора, таймлайн, клон, отмена и действия.
- `SPA` Есть `cargoOwners`, `distributionBidSources`, `cargoOwnerShareAccess`.
- `SPA` Есть API `api/distributionBids`, `api/distributionBidSources`.
- `GAP` Не хватает прямого словаря статусов и сценария выбора перевозчика по шагам внутри `distributionBids`.

## CR Экспедирование

- `DOC` Это отдельное позиционирование для ТЭК и экспедиторов: единое окно с интеграцией с `1С`, `ATI`, мессенджерами.
- `DOC` Заказ публикуется вручную или по API.
- `DOC` Возможна интеграция со своими площадками и создание брендированной платформы на отдельном домене.
- `DOC` Подтверждены функции:
- `DOC` Торги.
- `DOC` Предложение цены.
- `DOC` GPS-отслеживание, которое перевозчик может открыть заказчику.
- `DOC` Формирование договор-заявок из шаблонов или стандартных документов.
- `DOC` Отслеживание статусов перевозки и финансовых параметров.
- `DOC` Выгрузка в 1С для формирования документов.
- `DOC` Работа со своей базой перевозчиков.
- `DOC` Открытый контур, где заявки видят все перевозчики платформы.
- `DOC` Работа с собственным парком на собственных заказах.
- `DOC` Интеграция с ATI.SU.
- `DOC` Автоматическое уведомление перевозчиков, рейтинг перевозчиков и отчётность по ним.
- `SPA` Есть сущности `forwarding`, `forwardingBids`, `forwardingOrderInfo`, `forwarding/order`, `forwardingOrderCarChange`, `shared/forwardingSource`, `suitableOrders`, `forwarding/suitableOrder`.
- `SPA` Есть API `api/forwarding/bids/apply`, `api/suitableOrders`.
- `SPA` Маршрут `/suitable-orders/forwarding` выглядит как отдельная витрина/подбор заявок для экспедирования.
- `GAP` Нужна явная карта связи между `forwarding`, `distributionBids`, `cargoOwners`, `suitableOrders`, `truckingPartners` и `organizationRatings`.

## Мобильные роли

- `DOC` Для логистов: мобильная работа вне офиса, уведомления о ходе перевозки, статусы, чат с водителями.
- `DOC` Для водителей: заявка, маршрут, навигация, чат, документы.
- `DOC` Для руководителей: быстрый просмотр отчётности по парку.
- `DOC` В CR Эксплуатации мобильная роль водителя дополнительно получает график работы, ремонтные и пересменные сценарии.
- `SPA` Есть служебные следы мобильной аналитики: `mobileAppRatings`, `driverAppInstallReport`, `driverAppUsageReport`, `driver-device-statistics`.
- `GAP` Не подтверждено, это три разные мобильные программы или один мобильный клиент с разными ролями.

## Интеграции

- `DOC` Интеграция с 1С подтверждена как базовая и глубоко встроенная.
- `DOC` Для 1С явно подтверждены сценарии:
- `DOC` Импорт парка.
- `DOC` Импорт заявок.
- `DOC` Обновление заявок.
- `DOC` Экспорт статусов и фактических данных исполнения.
- `DOC` Прямо перечислены готовые решения для `1С УАТ` и `1С Автоверсант`.
- `DOC` На маркетинговых страницах дополнительно упоминаются `SAP`, `ATI.SU`, `Атракс`, `Логинет`, `Контур.Диадок`, `Почта России`, `СДЭК`, Excel-импорт, мессенджеры, внешнее ПО, ЭТРН через Astral Platform.
- `DOC` Мониторинг: `Wialon`, `Автограф`, `Omnicomm`, `AXENTA`, `Fort Monitor`, `КАМАЗ ITIS`, `Scania`, `Gelios`, `Mercedes FleetBoard`, `Volvo`, `GlonassSoft`, `TrustTrack`.
- `SPA` Есть маршруты/компоненты `organization/connect-kontur`, `connectKontur/index.js`.
- `SPA` Есть API `api/syncSystems/*`, `api/organizationFeatureModules`, `api/featureModules/getInitialSettingsList`.
- `SPA` Есть следы ЭДО/подписи и унифицированных документных систем.
- `GAP` Не хватает таблицы "система -> тип интеграции -> направление данных -> кто инициирует"; её нужно собирать отдельно, вероятно уже из raw-кода или API-документации.

## Администрирование/справочники

- `SPA` Явно видны крупные административные разделы:
- `SPA` Пользователи и группы: `users`, `usersGroups`, `usersGroupsCars`, приглашения и доступ.
- `SPA` Организации: `organizations`, `organization settings`, `organization feature modules`, `organization recommendations`, `organization activity report`, `organization catalogs`.
- `SPA` Справочники и классификаторы: `dictionaries`, `systemCatalogs`, `classificationTypes`, `customPointTypes`, `transportColumns`, `routeTemplates`, `tripScenarios`, `legalPersons`, `counterpartyGroups`, `counterpartyContracts`, `regionGroups`, `timezones`.
- `SPA` Риск/маршрут/ограничения: `accessPermits`, `paymentPoints`, `routeControlPoints`, `platonPoints`, `regionDryingPeriods`, `unstableZones`, `emergencyArea`, `registryPoints`, `fixRouteBids`.
- `SPA` Контент и коммуникации: `platformNews`, `news`, `popupTemplates`, `popups`, `feedbackTags`, `notificationQueues`, `reportAllowedUsers`.
- `SPA` Мониторинг и техподдержка: `trackerLogs`, `trackersInfo`, `requestStatistics`, `techSupportChat`, `assistantChat`, `messages`.
- `SPA` Финконтроль и статистика: `clientStatistics`, `fuelLimitsReport`, `driversStatsOfYearReport`, `organizationActivityReport`, `planFactOverallReport`, `suitableOrdersReport`.
- `SPA` Служебные разделы: `blockedEmails`, `calculationQueues`, `mobileAppRatings`, `neuralNetworkLogs`, `emulatedSegmentsLogs`, `filterCoordinates`, `relay`, `odometers`.
- `GAP` Для части этих сущностей непонятно, это продуктовые функции клиента или внутренние служебные панели CargoRun.

## Выявленные маршруты/API из SPA

Основные UI-маршруты по доменам:

- `SPA` Операционное ядро: `/bids`, `/monitoring`, `/planning`, `/reports`, `/notifications`, `/dashboard`.
- `SPA` Парк: `/trucks`, `/trailers`, `/drivers`, `/couplings`, `/trackers`, `/trackers/new`, `/hired-park/cars`, `/hired-park/drivers`, `/hired-park/trailers`.
- `SPA` Финансы/документы: `/finances`, `/finances/acceptance-certificate`, `/finances/acceptance-certificate-invoice`, `/finances/contract`, `/finances/document-tracking`, `/finances/expenses`, `/finances/invoice`, `/finances/trip-sheets`, `/document-templates`, `/legal-persons`.
- `SPA` Загрузки/экспедирование: `/distribution-bids`, `/distribution-bids/list/new`, `/cargo-owners`, `/suitable-orders/forwarding`, `/organization-ratings`, `/negotiate`.
- `SPA` Маршруты/ограничения/топливо: `/fuel-cards`, `/route-control-points`, `/route-templates`, `/platon-points`, `/payment-points`, `/custom-points`, `/classification-types`, `/transport-columns`.
- `SPA` Эксплуатация/задачи: `/tasks`, `/tasks/kanban`, `/tasks/table`, `/trip-scenarios`, `/fix-route-bids`.
- `SPA` Админка: `/admin/*` со множеством разделов по организациям, мониторингу, статистике, тарифам, отчётам, контенту и справочникам.

Основные API-маршруты по доменам:

- `SPA` Core TMS: `api/bids`, `api/bids/getlist`, `api/cargobids`, `api/truckingBids`, `api/truckingbids`, `api/truckingbidrates`, `api/planning`, `api/tripPlanning`, `api/carsPlanning`, `api/monitoring` прямым именем не найден, но есть `api/Map`, `api/Routes`.
- `SPA` Документы/финансы: `api/finance`, `api/expenses`, `api/documents`, `api/documentTemplates`, `api/documentAssignment`, `api/tripSheets`, `api/waybills`, `api/legalPersons`.
- `SPA` Топливо: `api/fuelCards`, `api/refueling`.
- `SPA` Загрузки/экспедирование: `api/distributionBids`, `api/distributionBidSources`, `api/forwarding/bids/apply`, `api/suitableOrders`, `api/CargorunOrderTruckMatchings/*`.
- `SPA` Мониторинг/трекинг: `api/trackers`, `api/logs`, `api/syncSystems/*`, `api/mobileApp/getRatingsList${o}`.
- `SPA` Адреса/маршруты/ограничения: `api/registryPoints`, `api/routeControlPoints`, `api/paymentPoints`, `api/platon`, `api/emergencyArea`, `api/unstableZones`, `api/regionDryingPeriods`.
- `SPA` Служебные: `api/account/*`, `api/home`, `api/init/getInitialSettings`, `api/featureModules/getInitialSettingsList`, `api/organizationFeatureModules`, `api/platformNews`, `api/organizationRecommendations`, `api/counterpartiesInsolvencyRegistry`.

Realtime/SignalR-каналы:

- `SPA` `/signalr/aggregationChatMessages`
- `SPA` `/signalr/bids`
- `SPA` `/signalr/distributionbids`
- `SPA` `/signalr/documents`
- `SPA` `/signalr/messages`
- `SPA` `/signalr/notifications`
- `SPA` `/signalr/organizations`
- `SPA` `/signalr/planning`
- `SPA` `/signalr/relays`
- `SPA` `/signalr/syncWorks`
- `SPA` `/signalr/techSupportChat`

`GAP` Файлы `app_api_endpoints_from_sourcemap.txt` и `app_ui_label_lines_from_sourcemap.txt` пустые, поэтому перечень API и UI-лейблов здесь неполный и собран только из bundle fragments/routes.

## Неподтверждённые или спорные функции

- `SPA` `assistantChat`, `assistantChatReport`, `everyWeekRefuelingStatistic`, `involvementAnalysis` выглядят как отдельный ассистент/аналитика вовлечённости, но продуктово это никак не описано.
- `DOC` В прайсе упомянут "универсальный модуль ... расчёта фактического маршрута ... на неполных данных ... с использованием нейронных сетей"; `SPA` содержит `neuralNetworkLogs` и `collectRegistryPoints`. Это сильный сигнал на ML-слой, но без описания его нельзя развернуть в итоговом файле как подтверждённую пользовательскую функцию.
- `SPA` `early_access_features` и `web_experiments` выглядят как фичефлаги/эксперименты.
- `SPA` `postamatPoints`, `parcelStatuses`, `cargoOwners`, `postamatAddresses` намекают на parcel/postamat-сценарии вне классического FTL/TL; в публичных текстах это не раскрыто.
- `SPA` `organizationRecommendations` и `counterpartiesInsolvencyRegistry` похожи на риск-оценку контрагентов, но публично подробно не описаны.
- `SPA` `fixRouteBids`, `registryPoints/bids/adjustPointByBid`, `filterCoordinates`, `emulatedSegmentsLogs` могут быть внутренними инструментами исправления данных/обучения, а не пользовательскими функциями.
- `SPA` `eBillsForm`, `reportSnapshotForm`, `driverEducationResources` в feature-modules выглядят как отдельные платные/скрытые модули, но по открытым текстам это не подтверждено.
- `SPA` `relay`, `create-relay`, `relays`, `relayConnection` требуют отдельного доменного толкования: ретрансляция мониторинга, интеграционный шлюз или tenant-relay.

## Ключевые пробелы перед сборкой итогового большого файла

- `GAP` Нет содержательного текста по отдельному продукту `CR Маршрутизация`; из `research/sources/` остались только строки калькулятора маршрута.
- `GAP` Пустые файлы: `app_api_endpoints_from_sourcemap.txt`, `app_ui_label_lines_from_sourcemap.txt`, `app_registration.txt`, `routes_home.txt`. Это ограничивает полноту карты функций и интерфейсов.
- `GAP` `app_component_source_inventory.txt` даёт только имена файлов, а не их код. Поэтому многие выводы по `финансам`, `эксплуатации`, `экспедированию`, `админке` пока на уровне доменных гипотез, а не точных UX-потоков.
- `GAP` Нужна отдельная доменная схема сущностей: `bid`, `truckingBid`, `distributionBid`, `forwardingBid`, `cargoOwner`, `parcel`, `tripSheet`, `waybill`.
- `GAP` Нужна отдельная карта ролей и прав: администратор, логист, руководитель, колонный, механик, водитель, экспедитор, грузоотправитель.
- `GAP` Нужна отдельная карта интеграций в формате "источник -> данные -> направление -> триггер -> статус ошибки".
- `GAP` Для отчётов не хватает словаря KPI, формул и расшифровки фильтров.
- `GAP` Для документов не хватает подтверждённого списка: какие формы строятся автоматически, какие подписываются, какие только отслеживаются.

## Рекомендуемая структура итогового большого файла

- Раздел 1. Платформа и продуктовые контуры.
- Раздел 2. Сквозной сценарий перевозчика: заявка, маршрут, мониторинг, планирование, отчёты.
- Раздел 3. Дополнительные модули: `CR Start`, `CR Топливо`, `CR Эксплуатация`, `CR Загрузки`, `CR Экспедирование`.
- Раздел 4. Финансы, документы и ЭДО/ЭТРН.
- Раздел 5. Интеграции и realtime-каналы.
- Раздел 6. SPA-карта: UI-маршруты, API, сущности.
- Раздел 7. Спорные/служебные функции и открытые вопросы.
