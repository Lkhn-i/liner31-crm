export type CompanySuggestionStatus = "active" | "unverified";

export type CompanySuggestion = {
  name: string;
  legalName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  legalAddress: string;
  status: CompanySuggestionStatus;
};

type CompanyDirectoryEntry = CompanySuggestion & {
  aliases: string[];
};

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

export function listCompanySuggestions(query: string): CompanySuggestion[] {
  const rawQuery = query.trim();
  if (!rawQuery) return [];

  const normalizedQuery = normalizeCompanyText(rawQuery);
  const digitsQuery = rawQuery.replaceAll(/\D/g, "");

  const ranked = companyDirectory
    .map((entry) => ({ entry, score: scoreCompanyEntry(entry, normalizedQuery, digitsQuery) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.entry.name.localeCompare(right.entry.name, "ru"))
    .slice(0, 5)
    .map(({ entry }) => toCompanySuggestion(entry));

  if (ranked.length > 0) return ranked;
  return [createCustomCompanySuggestion(rawQuery, digitsQuery)];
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

function createCustomCompanySuggestion(rawQuery: string, digitsQuery: string): CompanySuggestion {
  const name = normalizeCompanyLabel(rawQuery);
  return {
    name,
    legalName: name,
    inn: digitsQuery,
    kpp: "",
    ogrn: "",
    legalAddress: "",
    status: "unverified"
  };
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
      if (/^\d+$/.test(part) || /^[A-ZА-ЯЁ]{2,}$/.test(part)) return part.toUpperCase();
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
