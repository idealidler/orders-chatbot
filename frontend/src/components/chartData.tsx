import {
  formatColumnName,
  formatCompactValue,
  formatValue,
  isCurrencyColumn,
  isDimensionColumn,
  isPercentColumn,
  isTimeSeriesColumn,
  pickMetricColumn,
} from "../utils/format";

export type ChartDatum = {
  label: string;
  rawLabel: unknown;
  value: number;
  formattedValue: string;
  fullValue: string;
  pctLabel: string | undefined;
  deltaPct: number | undefined;
};

export type ChartData = {
  labelColumn: string;
  valueColumn: string;
  metricColumns: string[];
  title: string;
  isTimeSeries: boolean;
  hasNegative: boolean;
  isAdditive: boolean;
  total: number;
  peak: ChartDatum | null;
  totalRows: number;
  data: ChartDatum[];
};

export type NiceScale = {
  min: number;
  max: number;
  ticks: number[];
};

type UnknownRow = Record<string, unknown>;

function isRow(value: unknown): value is UnknownRow {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Pick a human-friendly step size (1, 2, 2.5, 5 × 10^n) for clean axis ticks. */
export function computeNiceScale(minValue: number, maxValue: number, tickCount = 4): NiceScale {
  const safeMin = minValue > 0 ? 0 : minValue;
  const safeMax = maxValue < 0 ? 0 : maxValue;
  const span = safeMax - safeMin || 1;
  const roughStep = span / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;

  let niceFactor = 10;
  if (normalized <= 1) niceFactor = 1;
  else if (normalized <= 2) niceFactor = 2;
  else if (normalized <= 2.5) niceFactor = 2.5;
  else if (normalized <= 5) niceFactor = 5;

  const step = niceFactor * magnitude;
  const min = Math.floor(safeMin / step) * step;
  const max = Math.ceil(safeMax / step) * step;

  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.001; v += step) {
    ticks.push(Math.abs(v) < step * 1e-6 ? 0 : Number(v.toPrecision(10)));
  }
  return { min, max: max || step, ticks };
}

/** Sort time-series rows chronologically when labels are numeric years or ISO dates. */
function timeSortKey(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{4}$/.test(trimmed)) return Number(trimmed);
    const iso = Date.parse(trimmed.length === 7 ? `${trimmed}-01T00:00:00Z` : trimmed);
    if (!Number.isNaN(iso)) return iso;
  }
  return null;
}

/** List all plottable numeric metric columns in a result set. */
export function getMetricColumns(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const validRows = rows.filter(isRow);
  const firstRow = validRows[0];
  if (!firstRow) return [];
  return Object.keys(firstRow).filter(
    (col) => !isDimensionColumn(col) && validRows.slice(0, 20).some((r) => isFiniteNumber(r[col])),
  );
}

/** Label column heuristic: prefer string/time/dimension columns over numeric measures. */
function pickLabelColumn(rows: UnknownRow[], valueColumn: string): string | null {
  const columns = Object.keys(rows[0]);
  const candidates = columns.filter((col) => col !== valueColumn);
  if (!candidates.length) return null;

  const timeCol = candidates.find((col) => isTimeSeriesColumn(col));
  if (timeCol) return timeCol;

  const dimCol = candidates.find((col) => isDimensionColumn(col));
  if (dimCol) return dimCol;

  const stringCol = candidates.find((col) => typeof rows[0][col] === "string");
  if (stringCol) return stringCol;

  return candidates[0];
}

const GROWTH_QUESTION_RE = /\b(grow|growth|decline|declined|drop|dropped|change|delta|increase|decrease|yoy|year[- ]over[- ]year|mom|month[- ]over[- ]month|percent(?:age)?|rate)\b/i;
const SHARE_DONUT_RE = /\b(share|mix|proportion|pie|donut|contribution)\b/i;

/** Pick the metric column that best matches what the user actually asked. */
function selectMetricForQuestion(
  row: UnknownRow,
  metricColumns: string[],
  question?: string,
): string | null {
  if (!metricColumns.length) return null;

  if (question && GROWTH_QUESTION_RE.test(question) && !SHARE_DONUT_RE.test(question)) {
    const pctChange = metricColumns.find((col) => /(growth|change|yoy|mom|delta).*(pct|percent|rate)|^(pct|percent).*change/i.test(col));
    if (pctChange) return pctChange;
    const anyPct = metricColumns.find((col) => isPercentColumn(col));
    if (anyPct) return anyPct;
    const anyChange = metricColumns.find((col) => /(change|delta|diff|growth)/i.test(col));
    if (anyChange) return anyChange;
  }

  return pickMetricColumn(row) ?? metricColumns[0];
}

/** Convert an untrusted result payload into rich, chart-ready data.
 * Preserves negative values for diverging bars and optionally aggregates
 * tail categories into an "Other" bucket for part-to-whole donuts. */
export function mapRowsToChartData(
  rows: unknown,
  options?: {
    limit?: number;
    metricColumn?: string;
    question?: string;
    aggregateTailAsOther?: boolean;
  },
): ChartData | null {
  if (!Array.isArray(rows)) return null;
  const validRows = rows.filter(isRow);
  const firstRow = validRows[0];
  if (!firstRow) return null;

  const metricColumns = getMetricColumns(validRows);
  const requested = options?.metricColumn;
  const valueColumn =
    (requested && metricColumns.includes(requested) ? requested : null) ??
    selectMetricForQuestion(firstRow, metricColumns, options?.question);
  if (!valueColumn) return null;

  const labelColumn = pickLabelColumn(validRows, valueColumn);
  if (!labelColumn || labelColumn === valueColumn) return null;

  const isTimeSeries = isTimeSeriesColumn(labelColumn) && validRows.length >= 2;
  const workingRows = isTimeSeries ? [...validRows] : validRows;
  if (isTimeSeries) {
    const keys = workingRows.map((r) => timeSortKey(r[labelColumn]));
    if (keys.every((k): k is number => k !== null)) {
      workingRows.sort((a, b) => (timeSortKey(a[labelColumn]) ?? 0) - (timeSortKey(b[labelColumn]) ?? 0));
    }
  }

  const pctColumn =
    !isPercentColumn(valueColumn)
      ? Object.keys(firstRow).find(
          (col) => col !== valueColumn && col !== labelColumn && isPercentColumn(col),
        )
      : undefined;

  const allParsed = workingRows
    .map((row) => {
      const val = row[valueColumn];
      if (!isFiniteNumber(val)) return null;
      const rawPct = pctColumn ? row[pctColumn] : undefined;
      return {
        rawLabel: row[labelColumn],
        label: formatValue(row[labelColumn], labelColumn),
        value: val,
        pctLabel: isFiniteNumber(rawPct) ? `${rawPct.toFixed(1)}%` : undefined,
      };
    })
    .filter((item): item is { rawLabel: unknown; label: string; value: number; pctLabel: string | undefined } => item !== null);

  if (!allParsed.length) return null;

  const limit = options?.limit ?? 20;
  let limited = allParsed;
  if (allParsed.length > limit) {
    if (options?.aggregateTailAsOther && allParsed.every((item) => item.value >= 0)) {
      const head = allParsed.slice(0, Math.max(limit - 1, 1));
      const tail = allParsed.slice(Math.max(limit - 1, 1));
      const otherValue = tail.reduce((sum, item) => sum + item.value, 0);
      limited = [
        ...head,
        {
          rawLabel: "Other",
          label: `Other (${tail.length})`,
          value: otherValue,
          pctLabel: undefined,
        },
      ];
    } else {
      limited = allParsed.slice(0, limit);
    }
  }

  const total = allParsed.reduce((sum, item) => sum + item.value, 0);
  const hasNegative = allParsed.some((item) => item.value < 0);
  const isAdditive =
    !hasNegative &&
    !isPercentColumn(valueColumn) &&
    !/avg|average|mean|median|aov|order_value/i.test(valueColumn) &&
    (isCurrencyColumn(valueColumn) || /count|total|orders|units|quantity|customers|revenue/i.test(valueColumn));

  const data: ChartDatum[] = limited.map((item, idx) => {
    let deltaPct: number | undefined;
    if (isTimeSeries && idx > 0) {
      const prev = limited[idx - 1].value;
      if (prev !== 0) {
        deltaPct = ((item.value - prev) / Math.abs(prev)) * 100;
      }
    }
    const computedPct =
      item.pctLabel ??
      (isAdditive && total > 0 && !isTimeSeries ? `${((item.value / total) * 100).toFixed(1)}%` : undefined);

    return {
      label: item.label,
      rawLabel: item.rawLabel,
      value: item.value,
      formattedValue: formatCompactValue(item.value, valueColumn),
      fullValue: formatValue(item.value, valueColumn),
      pctLabel: computedPct,
      deltaPct,
    };
  });

  const peak = data.reduce<ChartDatum | null>(
    (best, curr) => (best === null || curr.value > best.value ? curr : best),
    null,
  );

  return {
    labelColumn,
    valueColumn,
    metricColumns,
    title: `${formatColumnName(valueColumn)} by ${formatColumnName(labelColumn)}`,
    isTimeSeries,
    hasNegative,
    isAdditive,
    total,
    peak,
    totalRows: allParsed.length,
    data,
  };
}
