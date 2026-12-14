// Universal Garmin Connect (PT/EN) & Strava (PT/EN) CSV Parser

const RUN_KEYWORDS = [
  "run",
  "running",
  "treadmill",
  "track",
  "trail",
  "corrida",
  "esteira",
  "pista",
  "trilha",
  "jog",
];

const PT_EN_MONTHS = {
  jan: 0,
  fev: 1,
  feb: 1,
  mar: 2,
  abr: 3,
  apr: 3,
  mai: 4,
  may: 4,
  jun: 5,
  jul: 6,
  ago: 7,
  aug: 7,
  set: 8,
  sep: 8,
  out: 9,
  oct: 9,
  nov: 10,
  dez: 11,
  dec: 11,
  janeiro: 0,
  fevereiro: 1,
  "março": 2,
  marco: 2,
  abril: 3,
  maio: 4,
  junho: 5,
  julho: 6,
  agosto: 7,
  setembro: 8,
  outubro: 9,
  novembro: 10,
  dezembro: 11,
};

export function detectDelimiter(headerLine) {
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const c = headerLine[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (!inQuotes && c === ",") commas++;
    else if (!inQuotes && c === ";") semis++;
  }
  return semis > commas ? ";" : ",";
}

export function parseCsvRows(text) {
  const cleaned = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const firstNewline = cleaned.indexOf("\n");
  const firstLine = firstNewline >= 0 ? cleaned.slice(0, firstNewline) : cleaned;
  const delim = detectDelimiter(firstLine);

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  return rows;
}

function normHeader(h) {
  return h
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_ ]/g, "")
    .trim();
}

function parseFlexibleDate(raw) {
  if (!raw || raw === "--") return null;
  const s = raw.trim();

  // ISO / Garmin standard: "2026-11-17 17:18:39" or "2026-11-17T17:18:39Z"
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (isoMatch) {
    return new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      Number(isoMatch[4] || 0),
      Number(isoMatch[5] || 0),
      Number(isoMatch[6] || 0)
    );
  }

  // BR / EU slash format: "17/11/2026 17:18"
  const brMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (brMatch) {
    return new Date(
      Number(brMatch[3]),
      Number(brMatch[2]) - 1,
      Number(brMatch[1]),
      Number(brMatch[4] || 0),
      Number(brMatch[5] || 0),
      Number(brMatch[6] || 0)
    );
  }

  // Strava PT: "17 de nov. de 2026, 17:18:39"
  const ptStrava = s
    .toLowerCase()
    .match(/(\d{1,2})\s+de\s+([a-zç]+)\.?\s+de\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (ptStrava && PT_EN_MONTHS[ptStrava[2]] !== undefined) {
    return new Date(
      Number(ptStrava[3]),
      PT_EN_MONTHS[ptStrava[2]],
      Number(ptStrava[1]),
      Number(ptStrava[4] || 0),
      Number(ptStrava[5] || 0),
      Number(ptStrava[6] || 0)
    );
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseDurationSeconds(raw) {
  if (!raw || raw === "--") return null;
  const s = raw.trim();

  // "00:39:07" or "39:07" or "00:09:12.5"
  if (s.includes(":")) {
    const parts = s.split(":").map((p) => parseFloat(p.replace(",", ".")));
    if (parts.some((n) => Number.isNaN(n))) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }

  // Strava raw seconds (e.g. "2347" or "2347.0")
  const num = parseFloat(s.replace(",", "."));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseDistanceKm(raw, typeStr, durationSec) {
  if (!raw || raw === "--") return null;
  const s = raw.trim().replace(/\s*(km|m)$/i, "");

  let val;
  // Detect thousands comma such as Garmin Track Running "4,950" or "10,000"
  if (/^\d{1,2},\d{3}$/.test(s) && /track|pista/i.test(typeStr)) {
    val = parseFloat(s.replace(",", "")) / 1000.0;
  } else if (s.includes(",") && s.includes(".")) {
    // Both present: whichever comes last is decimal separator
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      val = parseFloat(s.replace(/\./g, "").replace(",", "."));
    } else {
      val = parseFloat(s.replace(/,/g, ""));
    }
  } else if (s.includes(",")) {
    const afterComma = s.split(",")[1] || "";
    // If 3 digits after comma (e.g. "4,950") and speed in km would exceed 45 km/h, it's thousands of meters
    const asDecimal = parseFloat(s.replace(",", "."));
    const asThousands = parseFloat(s.replace(",", ""));
    if (afterComma.length === 3 && durationSec > 0 && asThousands / 1000 / (durationSec / 3600) <= 35 && /track|pista/i.test(typeStr)) {
      val = asThousands / 1000.0;
    } else {
      val = asDecimal;
    }
  } else {
    val = parseFloat(s);
  }

  if (!Number.isFinite(val) || val <= 0) return null;

  // Universal meters vs km check: no human runs faster than 45 km/h
  if (durationSec > 0) {
    const speedKmh = val / (durationSec / 3600);
    if (speedKmh > 45 && val >= 100) {
      val /= 1000.0;
    }
  } else if (val >= 250) {
    val /= 1000.0;
  }

  return val;
}

export function parseActivitiesFromCsvTexts(csvTexts) {
  const rawItems = [];

  for (const text of csvTexts) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) continue;

    const headers = rows[0].map(normHeader);

    const findCol = (candidates) => {
      for (const cand of candidates) {
        const idx = headers.findIndex((h) => h === cand);
        if (idx !== -1) return idx;
      }
      for (const cand of candidates) {
        const idx = headers.findIndex((h) => h.includes(cand));
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const idxDate = findCol(["date", "data da atividade", "activity date", "data"]);
    const idxType = findCol(["activity type", "tipo de atividade", "type", "tipo", "sport"]);
    const idxDist = findCol(["distance_km", "distance", "distancia"]);
    const idxTime = findCol(["duration_s", "time", "tempo", "moving time", "tempo de movimentacao", "tempo em movimento"]);
    const idxTimeFallback = findCol(["elapsed time", "tempo decorrido", "moving time", "tempo de movimentacao", "duration"]);
    const idxTitle = findCol(["title", "titulo", "activity name", "nome da atividade", "name"]);

    if (idxDate === -1 || idxDist === -1 || (idxTime === -1 && idxTimeFallback === -1)) continue;

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const dt = parseFlexibleDate(cells[idxDate]);
      if (!dt) continue;

      let sec = idxTime !== -1 ? parseDurationSeconds(cells[idxTime]) : null;
      if ((!sec || sec <= 0) && idxTimeFallback !== -1) {
        sec = parseDurationSeconds(cells[idxTimeFallback]);
      }
      if (!sec || sec <= 0) continue;

      const typeStr = idxType !== -1 ? cells[idxType] || "" : "Running";
      const dist = parseDistanceKm(cells[idxDist], typeStr, sec);
      if (!dist || dist <= 0) continue;

      const title = idxTitle !== -1 ? cells[idxTitle] || "" : typeStr;

      rawItems.push({
        dt,
        ts: dt.getTime(),
        dateKey: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}:${String(dt.getSeconds()).padStart(2, "0")}`,
        isoDay: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`,
        type: typeStr,
        title,
        dist,
        sec,
      });
    }
  }

  // Exact timestamp deduplication across multiple uploaded CSV files
  const byExactDate = new Map();
  for (const item of rawItems) {
    byExactDate.set(item.dateKey, item);
  }

  return Array.from(byExactDate.values()).sort((a, b) => a.ts - b.ts);
}

export function filterActivities(allItems, { onlyRuns = true, dedupSimultaneous = true, dateFrom = "", dateTo = "" } = {}) {
  let list = allItems.filter((item) => {
    if (onlyRuns) {
      const hay = `${item.type} ${item.title}`.toLowerCase();
      const isRun = RUN_KEYWORDS.some((kw) => hay.includes(kw));
      if (!isRun) return false;
    }
    if (dateFrom && item.isoDay < dateFrom) return false;
    if (dateTo && item.isoDay > dateTo) return false;
    return true;
  });

  list.sort((a, b) => a.ts - b.ts);

  if (dedupSimultaneous) {
    const deduped = [];
    for (const item of list) {
      if (deduped.length > 0) {
        const prev = deduped[deduped.length - 1];
        if (Math.abs(item.ts - prev.ts) < 10 * 60 * 1000) {
          if (item.dist > prev.dist) {
            deduped[deduped.length - 1] = item;
          }
          continue;
        }
      }
      deduped.push(item);
    }
    list = deduped;
  }

  return list;
}

export function formatDuration(sec, alwaysHours = false) {
  const total = Math.max(0, Math.round(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0 || alwaysHours) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Built-in realistic Garmin sample CSV so first-time visitors see the live effect immediately
export const SAMPLE_GARMIN_CSV = `Activity Type,Date,Title,Distance,Time
Running,2026-05-18 12:09:34,"Run Workout 5k","5.42","00:44:53"
Treadmill Running,2026-05-26 16:21:57,"Walk/Run Repeats","2.69","00:26:06"
Running,2026-06-08 16:37:20,"Outdoor Run","2.35","00:20:00"
Running,2026-06-12 16:57:35,"Outdoor Run","2.06","00:16:31"
Running,2026-06-21 10:15:10,"Sunday Run","4.12","00:32:18"
Running,2026-07-04 08:20:00,"Morning 5K","5.03","00:38:44"
Treadmill Running,2026-07-14 17:40:12,"Intervalos","3.50","00:28:10"
Running,2026-07-26 07:55:19,"Long Run","6.20","00:48:15"
Running,2026-08-13 06:23:49,"Intervalado 8x2min","5.28","00:38:00"
Running,2026-08-20 06:38:04,"Intervalado 6x400m","6.01","00:47:11"
Running,2026-08-29 07:29:28,"5K Run","5.01","00:39:36"
Running,2026-09-06 15:17:47,"Sunday 5K","5.01","00:37:15"
Running,2026-09-27 16:17:01,"Race 5K","5.00","00:33:07"
Running,2026-10-10 16:19:18,"Tempo Run","3.17","00:21:00"
Running,2026-10-18 10:30:15,"Morning 5K","5.01","00:33:15"
Running,2026-10-22 16:01:23,"Intervalado","4.00","00:31:51"
Running,2026-10-25 17:34:39,"Sunday 6K","6.01","00:46:06"
Running,2026-11-01 16:36:23,"Long Run 7K","7.00","00:54:27"
Running,2026-11-05 16:04:58,"Intervalado","4.00","00:29:11"
Running,2026-11-07 11:11:35,"Outdoor 5K","5.01","00:35:16"
Running,2026-11-12 16:35:21,"Intervalado","4.00","00:30:47"
Running,2026-11-15 17:24:52,"Easy 4K","4.01","00:30:10"
Treadmill Running,2026-11-17 17:18:39,"VO2 Max","1.78","00:26:29"
Running,2026-11-19 16:37:11,"Intervalado","4.01","00:31:13"
Treadmill Running,2026-11-22 17:37:47,"Treadmill Running","5.66","00:47:49"
Treadmill Running,2026-11-26 16:02:34,"Intervalado","2.84","00:20:15"
Treadmill Running,2026-11-29 20:17:05,"Treadmill 5K","5.00","00:36:46"
Treadmill Running,2026-12-01 20:10:00,"VO2 Max","3.28","00:27:12"
Treadmill Running,2026-12-03 16:15:58,"Intervalado","2.52","00:22:00"
Running,2026-12-06 12:04:11,"Snow Run 6K","6.01","00:44:13"
Treadmill Running,2026-12-08 16:49:31,"VO2 Max","3.01","00:30:00"
Running,2026-12-10 15:45:57,"Snow Intervals","4.01","00:31:23"
Track Running,2026-12-13 11:33:30,"Track Running","4,950","00:39:07"`;
