export type CompanySuggestionStatus = "active" | "unverified";
export type CompanySuggestionProvider = "fns_egrul" | "dadata" | "local_catalog";

export type CompanySuggestion = {
  name: string;
  legalName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  legalAddress: string;
  status: CompanySuggestionStatus;
  registryKind?: "legal" | "individual";
  registryStatus?: "active" | "inactive" | "unverified";
  registrationDate?: string;
  regionName?: string;
  chief?: string;
};

export type CompanySuggestionLookupMeta = {
  provider: CompanySuggestionProvider;
  cached: boolean;
};

export type CompanySuggestionLookupResult = {
  data: CompanySuggestion[];
  meta: CompanySuggestionLookupMeta;
};

type CompanyDirectoryEntry = CompanySuggestion & {
  aliases: string[];
};

type CompanySuggestionCacheEntry = {
  data: CompanySuggestion[];
  expiresAt: number;
  provider: CompanySuggestionProvider;
};

type CompanySuggestionProviderResult = Omit<CompanySuggestionLookupResult, "meta"> & {
  provider: CompanySuggestionProvider;
};

export type CompanyRequisitesVerificationInput = {
  inn?: string;
  kpp?: string;
  ogrn?: string;
  legalName?: string;
};

type DaDataSuggestResponse = {
  suggestions?: DaDataPartySuggestion[];
};

type DaDataPartySuggestion = {
  value?: string | null;
  unrestricted_value?: string | null;
  data?: {
    inn?: string | null;
    kpp?: string | null;
    ogrn?: string | null;
    type?: string | null;
    state?: {
      status?: string | null;
    } | null;
    name?: {
      full_with_opf?: string | null;
      short_with_opf?: string | null;
      full?: string | null;
      short?: string | null;
    } | null;
    address?: {
      value?: string | null;
      unrestricted_value?: string | null;
      data?: {
        source?: string | null;
      } | null;
    } | null;
  } | null;
};

type FnsEgrulSearchResponse = {
  t?: string;
  captchaRequired?: boolean;
};

type FnsEgrulResultResponse = {
  status?: string;
  rows?: FnsEgrulRow[];
};

type FnsEgrulRow = {
  c?: string | null;
  cnt?: string | null;
  e?: string | null;
  g?: string | null;
  i?: string | null;
  k?: string | null;
  n?: string | null;
  o?: string | null;
  p?: string | null;
  r?: string | null;
  rn?: string | null;
  v?: string | null;
};

const DADATA_SUGGEST_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/party";
const DEFAULT_FNS_EGRUL_BASE_URL = "https://egrul.nalog.ru";
const MAX_COMPANY_SUGGESTIONS = 5;
const COMPANY_SUGGESTION_CACHE_TTL_MS = 5 * 60 * 1000;
const FNS_EGRUL_TIMEOUT_MS = 4500;
const FNS_EGRUL_POLL_ATTEMPTS = 4;
const FNS_EGRUL_POLL_INTERVAL_MS = 650;
const UPPERCASE_COMPANY_ABBREVIATIONS = new Set(["АО", "ЗАО", "ИП", "НКО", "НПО", "ОАО", "ООО", "ПАО", "РФ", "ТД", "ТК"]);

const companySuggestionCache = new Map<string, CompanySuggestionCacheEntry>();

const companyDirectory: CompanyDirectoryEntry[] = [
  {
    name: "Газпром",
    legalName: "Публичное акционерное общество \"Газпром\"",
    inn: "7736050003",
    kpp: "997250001",
    ogrn: "1027700070518",
    legalAddress: "117997, Российская Федерация, г. Москва, ул. Намёткина, д. 16",
    status: "active",
    aliases: ["газпром", "пao газпром", "пао газпром", "gazprom"]
  },
  {
    name: "Сбер",
    legalName: "Публичное акционерное общество \"Сбербанк России\"",
    inn: "7707083893",
    kpp: "773601001",
    ogrn: "1027700132195",
    legalAddress: "117312, г. Москва, ул. Вавилова, д. 19",
    status: "active",
    aliases: ["сбер", "сбербанк", "сбербанк россии", "пао сбербанк", "sber", "sberbank"]
  },
  {
    name: "Яндекс",
    legalName: "Общество с ограниченной ответственностью \"ЯНДЕКС\"",
    inn: "7736207543",
    kpp: "997750001",
    ogrn: "1027700229193",
    legalAddress: "119021, Россия, г. Москва, ул. Льва Толстого, д. 16",
    status: "active",
    aliases: ["яндекс", "ооо яндекс", "yandex"]
  },
  {
    name: "Деловые Линии",
    legalName: "Общество с ограниченной ответственностью \"ДЕЛОВЫЕ ЛИНИИ\"",
    inn: "7826156685",
    kpp: "781001001",
    ogrn: "1027810306259",
    legalAddress: "196210, г. Санкт-Петербург, ул. Стартовая, д. 8, литер А, офис 132",
    status: "active",
    aliases: ["деловые линии", "ооо деловые линии", "дл", "dellin"]
  }
];

export async function listCompanySuggestions(query: string): Promise<CompanySuggestionLookupResult> {
  const rawQuery = query.trim();
  const preferredProvider = resolvePreferredCompanySuggestionProvider();
  if (!rawQuery) return createLookupResult(preferredProvider, [], false);

  const cacheKey = `${preferredProvider}:${normalizeCompanyText(rawQuery)}`;
  const cached = readCompanySuggestionCache(cacheKey);
  if (cached) return cached;

  const providerResult = await listCompanySuggestionsFromProviderChain(rawQuery);

  writeCompanySuggestionCache(cacheKey, providerResult.provider, providerResult.data);
  return createLookupResult(providerResult.provider, providerResult.data, false);
}

function resolvePreferredCompanySuggestionProvider(): CompanySuggestionProvider {
  if (isFnsEgrulEnabled()) return "fns_egrul";
  return resolveDaDataApiKey() ? "dadata" : "local_catalog";
}

export async function validateCompanyRequisitesAgainstOfficialRegistry(input: CompanyRequisitesVerificationInput): Promise<string | null> {
  if (!isStrictFnsSignupVerificationEnabled()) return null;
  if (!isFnsEgrulEnabled()) return "Проверка ФНС не настроена.";

  const lookup = digitsOnly(input.inn) || digitsOnly(input.ogrn);
  if (!lookup) return "Для проверки ФНС нужен ИНН или ОГРН.";

  let suggestions: CompanySuggestion[];
  try {
    suggestions = await fetchFnsEgrulCompanySuggestions(lookup);
  } catch {
    return "Реестр ФНС сейчас недоступен. Попробуйте позже.";
  }

  const inn = digitsOnly(input.inn);
  const kpp = digitsOnly(input.kpp);
  const ogrn = digitsOnly(input.ogrn);
  const legalName = collapseCompanyText(input.legalName ?? "");
  const match = suggestions.find((suggestion) => {
    if (inn && suggestion.inn !== inn) return false;
    if (ogrn && suggestion.ogrn !== ogrn) return false;
    return true;
  });

  if (!match) return "Компания с такими реквизитами не найдена в реестре ФНС.";
  if (match.registryStatus === "inactive") return "По данным ФНС компания не действует.";
  if (match.registryKind === "legal" && match.kpp && kpp && match.kpp !== kpp) {
    return "КПП не совпадает с данными ФНС для этого ИНН/ОГРН.";
  }
  if (legalName && !isSameCompanyName(legalName, match.legalName)) {
    return "Название компании не совпадает с данными ФНС для этого ИНН/ОГРН.";
  }

  return null;
}

function isFnsEgrulEnabled() {
  return parseBooleanEnv(process.env.CARGORUN_FNS_EGRUL_ENABLED);
}

function isStrictFnsSignupVerificationEnabled() {
  return parseBooleanEnv(process.env.CARGORUN_FNS_EGRUL_STRICT_SIGNUP);
}

function resolveDaDataApiKey() {
  const value = process.env.CARGORUN_DADATA_API_KEY ?? process.env.DADATA_API_KEY ?? "";
  return value.trim() || null;
}

function resolveFnsEgrulBaseUrl() {
  return normalizeBaseUrl(process.env.CARGORUN_FNS_EGRUL_BASE_URL ?? DEFAULT_FNS_EGRUL_BASE_URL);
}

function readCompanySuggestionCache(cacheKey: string): CompanySuggestionLookupResult | null {
  const cached = companySuggestionCache.get(cacheKey);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    companySuggestionCache.delete(cacheKey);
    return null;
  }
  return createLookupResult(cached.provider, cached.data, true);
}

function writeCompanySuggestionCache(cacheKey: string, provider: CompanySuggestionProvider, data: CompanySuggestion[]) {
  companySuggestionCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + COMPANY_SUGGESTION_CACHE_TTL_MS,
    provider
  });
}

function createLookupResult(
  provider: CompanySuggestionProvider,
  data: CompanySuggestion[],
  cached: boolean
): CompanySuggestionLookupResult {
  return {
    data,
    meta: {
      provider,
      cached
    }
  };
}

async function listDaDataCompanySuggestions(rawQuery: string): Promise<CompanySuggestionProviderResult> {
  const apiKey = resolveDaDataApiKey();
  if (!apiKey) return listLocalCompanySuggestions(rawQuery);

  try {
    return {
      provider: "dadata",
      data: await fetchDaDataCompanySuggestions(rawQuery, apiKey)
    };
  } catch {
    return listLocalCompanySuggestions(rawQuery);
  }
}

async function listCompanySuggestionsFromProviderChain(rawQuery: string): Promise<CompanySuggestionProviderResult> {
  if (isFnsEgrulEnabled()) {
    try {
      return {
        provider: "fns_egrul",
        data: await fetchFnsEgrulCompanySuggestions(rawQuery)
      };
    } catch {
      // Suggestions may fall back; strict registration verification reports FNS failures explicitly.
    }
  }

  if (resolveDaDataApiKey()) return await listDaDataCompanySuggestions(rawQuery);
  return listLocalCompanySuggestions(rawQuery);
}

async function fetchFnsEgrulCompanySuggestions(rawQuery: string): Promise<CompanySuggestion[]> {
  const baseUrl = resolveFnsEgrulBaseUrl();
  const tokenResponse = await fetchJsonWithTimeout<FnsEgrulSearchResponse>(new URL(".", baseUrl), {
    method: "POST",
    headers: {
      "accept": "application/json",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "x-requested-with": "XMLHttpRequest"
    },
    body: new URLSearchParams({
      query: rawQuery.slice(0, 300),
      region: "",
      PreventChromeAutocomplete: ""
    })
  });

  if (!tokenResponse.t || tokenResponse.captchaRequired) {
    throw new Error("FNS EGRUL search token is unavailable");
  }

  for (let attempt = 0; attempt < FNS_EGRUL_POLL_ATTEMPTS; attempt += 1) {
    const resultUrl = new URL(`search-result/${encodeURIComponent(tokenResponse.t)}`, baseUrl);
    resultUrl.searchParams.set("r", String(Date.now()));
    const result = await fetchJsonWithTimeout<FnsEgrulResultResponse>(resultUrl);
    if (result.status !== "wait") {
      const rows = Array.isArray(result.rows) ? result.rows : [];
      return dedupeCompanySuggestions(
        rows
          .map(mapFnsEgrulRow)
          .filter((item): item is CompanySuggestion => Boolean(item))
      ).slice(0, MAX_COMPANY_SUGGESTIONS);
    }
    await delay(FNS_EGRUL_POLL_INTERVAL_MS);
  }

  throw new Error("FNS EGRUL search timed out");
}

function mapFnsEgrulRow(row: FnsEgrulRow): CompanySuggestion | null {
  const inn = digitsOnly(row.i);
  const ogrn = digitsOnly(row.o);
  const legalName = collapseCompanyText(row.n ?? "");
  if (!inn || !ogrn || !legalName || row.cnt === "0") return null;

  const registryKind = row.k === "fl" ? "individual" : "legal";
  const shortName = collapseCompanyText(row.c ?? legalName);
  const inactive = Boolean(collapseCompanyText(row.e ?? "") || collapseCompanyText(row.v ?? ""));

  return {
    name: normalizeCompanyLabel(shortName),
    legalName,
    inn,
    kpp: registryKind === "legal" ? digitsOnly(row.p) : "",
    ogrn,
    legalAddress: "",
    status: inactive ? "unverified" : "active",
    registryKind,
    registryStatus: inactive ? "inactive" : "active",
    registrationDate: collapseCompanyText(row.r ?? ""),
    regionName: collapseCompanyText(row.rn ?? ""),
    chief: collapseCompanyText(row.g ?? "")
  };
}

async function fetchDaDataCompanySuggestions(rawQuery: string, apiKey: string): Promise<CompanySuggestion[]> {
  const response = await fetch(DADATA_SUGGEST_URL, {
    method: "POST",
    headers: {
      "accept": "application/json",
      "authorization": `Token ${apiKey}`,
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({
      query: rawQuery.slice(0, 300),
      count: MAX_COMPANY_SUGGESTIONS,
      status: ["ACTIVE"]
    })
  });

  if (!response.ok) {
    throw new Error(`DaData suggest failed with status ${response.status}`);
  }

  const payload = await response.json() as DaDataSuggestResponse;
  const suggestions = Array.isArray(payload.suggestions) ? payload.suggestions : [];
  return dedupeCompanySuggestions(
    suggestions
      .map(mapDaDataPartySuggestion)
      .filter((item): item is CompanySuggestion => Boolean(item))
  ).slice(0, MAX_COMPANY_SUGGESTIONS);
}

function mapDaDataPartySuggestion(suggestion: DaDataPartySuggestion): CompanySuggestion | null {
  const party = suggestion.data;
  const inn = digitsOnly(party?.inn);
  const ogrn = digitsOnly(party?.ogrn);
  const legalName = collapseCompanyText(
    party?.name?.full_with_opf
    ?? suggestion.unrestricted_value
    ?? suggestion.value
    ?? party?.name?.full
  );
  const shortName = collapseCompanyText(
    party?.name?.short_with_opf
    ?? suggestion.value
    ?? party?.name?.short
    ?? legalName
  );

  if (!inn || !legalName || !shortName) return null;

  return {
    name: normalizeCompanyLabel(shortName),
    legalName,
    inn,
    kpp: digitsOnly(party?.kpp),
    ogrn,
    legalAddress: collapseCompanyText(
      party?.address?.unrestricted_value
      ?? party?.address?.value
      ?? party?.address?.data?.source
    ),
    status: mapDaDataStatus(party?.state?.status)
  };
}

function mapDaDataStatus(status: string | null | undefined): CompanySuggestionStatus {
  return status === "ACTIVE" ? "active" : "unverified";
}

function listLocalCompanySuggestions(rawQuery: string): CompanySuggestionProviderResult {
  const normalizedQuery = normalizeCompanyText(rawQuery);
  const digitsQuery = digitsOnly(rawQuery);

  const ranked = companyDirectory
    .map((entry) => ({ entry, score: scoreCompanyEntry(entry, normalizedQuery, digitsQuery) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.entry.name.localeCompare(right.entry.name, "ru"))
    .slice(0, MAX_COMPANY_SUGGESTIONS)
    .map(({ entry }) => toCompanySuggestion(entry));

  return {
    provider: "local_catalog",
    data: ranked
  };
}

function dedupeCompanySuggestions(suggestions: CompanySuggestion[]) {
  const unique = new Map<string, CompanySuggestion>();
  for (const suggestion of suggestions) {
    const key = [suggestion.inn, suggestion.kpp, suggestion.ogrn, suggestion.legalName].join(":");
    if (!unique.has(key)) unique.set(key, suggestion);
  }
  return [...unique.values()];
}

function scoreCompanyEntry(entry: CompanyDirectoryEntry, normalizedQuery: string, digitsQuery: string) {
  let score = 0;
  const normalizedAliases = entry.aliases.map(normalizeCompanyText);
  const combinedText = normalizeCompanyText(`${entry.name} ${entry.legalName} ${entry.legalAddress}`);
  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  const isNumericQuery = Boolean(digitsQuery) && normalizedQuery === digitsQuery;

  if (isNumericQuery) {
    if (entry.inn === digitsQuery) score += 400;
    else if (entry.inn.startsWith(digitsQuery)) score += 260;

    if (entry.ogrn === digitsQuery) score += 360;
    else if (entry.ogrn.startsWith(digitsQuery)) score += 220;

    if (entry.kpp === digitsQuery) score += 180;
    else if (entry.kpp.startsWith(digitsQuery)) score += 120;
  }

  for (const alias of normalizedAliases) {
    if (!alias) continue;
    if (alias === normalizedQuery) score = Math.max(score, 320);
    else if (alias.startsWith(normalizedQuery)) score = Math.max(score, 240);
    else if (alias.includes(normalizedQuery)) score = Math.max(score, 180);
  }

  if (combinedText === normalizedQuery) score = Math.max(score, 280);
  else if (combinedText.includes(normalizedQuery)) score = Math.max(score, 170);

  if (queryTokens.length > 1 && queryTokens.every((token) => combinedText.includes(token))) {
    score = Math.max(score, 190 + queryTokens.length * 10);
  }

  const overlap = queryTokens.filter((token) => combinedText.includes(token)).length;
  return score + overlap * 12;
}

function toCompanySuggestion(entry: CompanyDirectoryEntry): CompanySuggestion {
  return {
    name: entry.name,
    legalName: entry.legalName,
    inn: entry.inn,
    kpp: entry.kpp,
    ogrn: entry.ogrn,
    legalAddress: entry.legalAddress,
    status: entry.status
  };
}

function collapseCompanyText(value: string | null | undefined) {
  return (value ?? "")
    .replaceAll(/[«»]/g, "\"")
    .replaceAll(/\s+/g, " ")
    .trim();
}

function digitsOnly(value: string | null | undefined) {
  return (value ?? "").replaceAll(/\D/g, "");
}

function normalizeCompanyLabel(value: string) {
  const collapsed = value
    .replaceAll(/[«»"]/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();

  if (!collapsed) return "Новая компания";

  return collapsed
    .split(" ")
    .map((part) => {
      if (/^\d+$/.test(part)) return part.toUpperCase();
      if (UPPERCASE_COMPANY_ABBREVIATIONS.has(part.toUpperCase())) return part.toUpperCase();
      return part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ");
}

function normalizeCompanyText(value: string) {
  return value
    .toLowerCase()
    .replaceAll("ё", "е")
    .replaceAll(/[«»"]/g, " ")
    .replaceAll(/[^a-zа-я0-9]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

async function fetchJsonWithTimeout<T>(url: URL, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FNS_EGRUL_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`FNS EGRUL request failed with status ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeBaseUrl(value: string) {
  const url = new URL(value);
  url.pathname = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  url.search = "";
  url.hash = "";
  return url;
}

function parseBooleanEnv(value: string | undefined) {
  const normalized = (value ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(normalized);
}

function isSameCompanyName(left: string, right: string) {
  const normalizedLeft = normalizeCompanyText(left);
  const normalizedRight = normalizeCompanyText(right);
  return normalizedLeft === normalizedRight
    || normalizedLeft.includes(normalizedRight)
    || normalizedRight.includes(normalizedLeft);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
