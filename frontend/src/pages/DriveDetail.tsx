import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import ReactECharts, { type EChartsInstance, type EChartsOption } from 'echarts-for-react';
import { useSettingsStore } from '@/store/settings';
import { Card } from '@/components/Card';
import { SpeedHistogram } from '@/components/DriveStats';
import { formatDate } from '@/utils/format';
import { distance } from '@/dashboard/format';
import { getThemeColors } from '@/utils/theme';
import { useTranslation } from '@/utils/i18n';
import type { DrivePosition } from '@/types';

function SpeedPowerChart({ option }: { option: EChartsOption }) {
  const [chart, setChart] = useState<EChartsInstance>();
  useEffect(() => {
    if (!chart) return;
    const host = chart.getDom();
    // The wrapper skips its first resize notification, which can already
    // contain a real size change when opening or rotating a narrow pane.
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height || chart.isDisposed()) return;
      if (width !== chart.getWidth() || height !== chart.getHeight()) chart.resize({ width, height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [chart]);
  return (
    <ReactECharts
      option={option}
      onChartReady={setChart}
      autoResize={false}
      style={{ height: 'clamp(166px, 62cqw, 320px)' }}
      opts={{ renderer: 'svg' }}
    />
  );
}

export default function DriveAnalysis({ id, positions }: { id: number; positions: DrivePosition[] }) {
  const { theme, unit, language } = useSettingsStore();
  const { t } = useTranslation(language);
  const colors = getThemeColors(theme);
  const secondaryColor = colors.chart?.[1] || colors.accent;
  const chartColors = [
    colors.primary,
    secondaryColor,
    colors.chart?.[2] || '#10B981',
    colors.chart?.[3] || '#F59E0B',
  ];

  // 检查是否有温度数据 - 必须在 early return 之前
  const hasTempData = useMemo(() => {
    return positions.some((p) => p.outsideTemp !== undefined || p.insideTemp !== undefined);
  }, [positions]);

  // 检查是否有胎压数据 - 必须在 early return 之前
  const hasTirePressureData = useMemo(() => {
    return positions.some(
      (p) =>
        p.tpmsPressureFL !== undefined ||
        p.tpmsPressureFR !== undefined ||
        p.tpmsPressureRL !== undefined ||
        p.tpmsPressureRR !== undefined
    );
  }, [positions]);

  // 数据采样函数 - 对密集数据进行降采样
  // mode: 'max' 保留区间最大值（适用于速度，确保峰值显示）
  // mode: 'maxAbs' 保留区间绝对值最大者（适用于功率，确保加速峰值和动能回收峰值显示）
  // mode: 'avg' 取区间平均值（适用于平滑曲线）
  const sampleData = useCallback(
    (data: number[], targetPoints: number = 150, mode: 'max' | 'avg' | 'maxAbs' = 'avg'): number[] => {
      if (data.length <= targetPoints) return data;

      const step = data.length / targetPoints;
      const sampled: number[] = [];

      for (let i = 0; i < targetPoints; i++) {
        const startIdx = Math.floor(i * step);
        const endIdx = Math.min(Math.floor((i + 1) * step), data.length);

        if (mode === 'max') {
          let maxVal = data[startIdx];
          for (let j = startIdx + 1; j < endIdx; j++) {
            if (data[j] > maxVal) maxVal = data[j];
          }
          sampled.push(maxVal);
        } else if (mode === 'maxAbs') {
          let maxAbsVal = data[startIdx];
          for (let j = startIdx + 1; j < endIdx; j++) {
            if (Math.abs(data[j]) > Math.abs(maxAbsVal)) maxAbsVal = data[j];
          }
          sampled.push(maxAbsVal);
        } else {
          let sum = 0;
          for (let j = startIdx; j < endIdx; j++) {
            sum += data[j];
          }
          sampled.push(Math.round(sum / (endIdx - startIdx)));
        }
      }

      return sampled;
    },
    []
  );

  // 海拔状态统计: 计算累计爬升和累计下降 (参考 Grafana SQL)
  const elevationStats = useMemo(() => {
    if (positions.length < 2) return null;
    let up = 0;
    let down = 0;
    let hasValidElevation = false;

    // We calculate diff between current and previous point.
    for (let i = 1; i < positions.length; i++) {
      const curr = positions[i].elevation;
      const prev = positions[i - 1].elevation;
      if (curr !== undefined && prev !== undefined && curr !== null && prev !== null) {
        hasValidElevation = true;
        const diff = curr - prev;
        if (diff > 0) {
          up += diff;
        } else if (diff < 0) {
          down += diff; // diff is negative
        }
      }
    }

    if (!hasValidElevation) return null;

    return {
      up: Math.round(up),
      down: Math.round(down),
    };
  }, [positions]);
  // 速度/功率图表配置
  const getChartOption = () => {
    if (positions.length === 0) return null;

    // 采样数据，目标约 150 个点
    const targetPoints = Math.min(positions.length, 150);
    const step = positions.length / targetPoints;

    const sampledTimes: string[] = [];
    const speedLabel = t(unit === 'imperial' ? 'speedMph' : 'speedKmh');

    for (let i = 0; i < targetPoints; i++) {
      const idx = Math.floor(i * step);
      sampledTimes.push(formatDate(positions[idx].date, 'HH:mm'));
    }

    // 速度使用最大值采样（保留峰值速度），功率使用绝对最大值采样（保留加速和动能回收峰值）
    const speeds = sampleData(
      positions.map((p) => (unit === 'imperial' ? Math.round(distance(p.speed, unit)) : p.speed)),
      targetPoints,
      'max'
    );
    const powers = sampleData(
      positions.map((p) => p.power),
      targetPoints,
      'maxAbs'
    );

    return {
      backgroundColor: 'transparent',
      // Leave half a time label at each edge even with a series hidden.
      grid: { top: 39, right: 17, bottom: 5, left: 17, containLabel: true },
      legend: {
        data: [speedLabel, t('power')],
        textStyle: { color: colors.muted },
        top: 0,
        itemWidth: 18,
        itemHeight: 8,
        itemGap: 16,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: colors.bg,
        borderColor: colors.primary,
        textStyle: { color: colors.muted },
        axisPointer: {
          type: 'cross',
          crossStyle: { color: colors.muted },
          lineStyle: { color: `${colors.primary}60` },
        },
      },
      xAxis: {
        type: 'category',
        data: sampledTimes,
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: {
          color: colors.muted,
          hideOverlap: true,
          margin: 13,
          showMinLabel: true,
          showMaxLabel: true,
          fontSize: 11,
        },
        boundaryGap: false,
      },
      yAxis: [
        {
          type: 'value',
          splitNumber: 4,
          axisLine: { lineStyle: { color: colors.primary } },
          axisLabel: { color: colors.primary, margin: 6 },
          splitLine: { lineStyle: { color: `${colors.muted}15` } },
        },
        {
          type: 'value',
          splitNumber: 4,
          scale: true, // 自动缩放以包含负值（动能回收）
          axisLine: { lineStyle: { color: secondaryColor } },
          axisLabel: { color: secondaryColor, margin: 6 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: speedLabel,
          type: 'line',
          data: speeds,
          smooth: 0.4,
          symbol: 'none',
          sampling: 'lttb', // Largest-Triangle-Three-Buckets 采样算法
          lineStyle: {
            color: colors.primary,
            width: 2,
            shadowColor: `${colors.primary}40`,
            shadowBlur: 4,
            shadowOffsetY: 2,
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${colors.primary}30` },
                { offset: 0.7, color: `${colors.primary}10` },
                { offset: 1, color: `${colors.primary}00` },
              ],
            },
          },
          itemStyle: { color: colors.primary },
        },
        {
          name: t('power'),
          type: 'line',
          yAxisIndex: 1,
          data: powers,
          smooth: 0.4,
          symbol: 'none',
          sampling: 'lttb',
          lineStyle: {
            color: secondaryColor,
            width: 1.5,
            shadowColor: `${secondaryColor}30`,
            shadowBlur: 3,
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${secondaryColor}25` },
                { offset: 1, color: `${secondaryColor}00` },
              ],
            },
          },
          itemStyle: { color: secondaryColor },
        },
      ],
    };
  };

  // 温度图表配置
  const getTempChartOption = () => {
    if (!hasTempData) return null;

    const tempPositions = positions.filter((p) => p.outsideTemp !== undefined || p.insideTemp !== undefined);
    const sampledTimes = tempPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tempPositions.length / 100)) === 0)
      .map((p) => formatDate(p.date, 'HH:mm'));
    const outsideTemps = tempPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tempPositions.length / 100)) === 0)
      .map((p) => p.outsideTemp);
    const insideTemps = tempPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tempPositions.length / 100)) === 0)
      .map((p) => p.insideTemp);

    return {
      backgroundColor: 'transparent',
      grid: { top: 50, right: 10, bottom: 25, left: 10, containLabel: true },
      legend: {
        data: [t('outsideTemp'), t('insideTemp')],
        textStyle: { color: colors.muted },
        top: 10,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: colors.bg,
        borderColor: colors.primary,
        textStyle: { color: colors.muted },
        formatter: (params: { seriesName: string; value: number; axisValue: string }[]) => {
          let html = `<div style="font-weight: 600;">${params[0]?.axisValue || ''}</div>`;
          params.forEach((p) => {
            if (p.value !== undefined && p.value !== null) {
              const temp = unit === 'imperial' ? ((p.value * 9) / 5 + 32).toFixed(1) : p.value.toFixed(1);
              const unitStr = unit === 'imperial' ? '°F' : '°C';
              html += `<div>${p.seriesName}: ${temp}${unitStr}</div>`;
            }
          });
          return html;
        },
      },
      xAxis: {
        type: 'category',
        data: sampledTimes,
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: { color: colors.muted, interval: 'auto' },
        boundaryGap: false,
      },
      yAxis: {
        type: 'value',
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: {
          color: colors.muted,
          formatter: (val: number) =>
            unit === 'imperial' ? `${((val * 9) / 5 + 32).toFixed(0)}°F` : `${val.toFixed(0)}°C`,
        },
        splitLine: { lineStyle: { color: `${colors.muted}15` } },
      },
      series: [
        {
          name: t('outsideTemp'),
          type: 'line',
          data: outsideTemps,
          smooth: 0.6,
          symbol: 'none',
          lineStyle: { color: '#8AB8FF', width: 2 },
          itemStyle: { color: '#8AB8FF' },
        },
        {
          name: t('insideTemp'),
          type: 'line',
          data: insideTemps,
          smooth: 0.6,
          symbol: 'none',
          lineStyle: { color: '#F2CC0C', width: 2 },
          itemStyle: { color: '#F2CC0C' },
        },
      ],
    };
  };

  // 胎压图表配置
  const getTirePressureChartOption = () => {
    if (!hasTirePressureData) return null;

    const tpPositions = positions.filter((p) => p.tpmsPressureFL !== undefined);
    const sampledTimes = tpPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tpPositions.length / 100)) === 0)
      .map((p) => formatDate(p.date, 'HH:mm'));
    const flPressures = tpPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tpPositions.length / 100)) === 0)
      .map((p) => p.tpmsPressureFL);
    const frPressures = tpPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tpPositions.length / 100)) === 0)
      .map((p) => p.tpmsPressureFR);
    const rlPressures = tpPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tpPositions.length / 100)) === 0)
      .map((p) => p.tpmsPressureRL);
    const rrPressures = tpPositions
      .filter((_, i) => i % Math.max(1, Math.floor(tpPositions.length / 100)) === 0)
      .map((p) => p.tpmsPressureRR);

    return {
      backgroundColor: 'transparent',
      grid: { top: 50, right: 10, bottom: 25, left: 10, containLabel: true },
      legend: {
        data: [t('frontLeft'), t('frontRight'), t('rearLeft'), t('rearRight')],
        textStyle: { color: colors.muted },
        top: 10,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: colors.bg,
        borderColor: colors.primary,
        textStyle: { color: colors.muted },
        formatter: (params: { seriesName: string; value: number; axisValue: string }[]) => {
          let html = `<div style="font-weight: 600;">${params[0]?.axisValue || ''}</div>`;
          params.forEach((p) => {
            if (p.value !== undefined && p.value !== null) {
              html += `<div>${p.seriesName}: ${p.value.toFixed(2)} bar</div>`;
            }
          });
          return html;
        },
      },
      xAxis: {
        type: 'category',
        data: sampledTimes,
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: { color: colors.muted, interval: 'auto' },
        boundaryGap: false,
      },
      yAxis: {
        type: 'value',
        name: 'bar',
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: { color: colors.muted },
        splitLine: { lineStyle: { color: `${colors.muted}15` } },
      },
      series: [
        {
          name: t('frontLeft'),
          type: 'line',
          data: flPressures,
          smooth: 0.5,
          symbol: 'none',
          lineStyle: { color: chartColors[0], width: 1.5 },
          itemStyle: { color: chartColors[0] },
        },
        {
          name: t('frontRight'),
          type: 'line',
          data: frPressures,
          smooth: 0.5,
          symbol: 'none',
          lineStyle: { color: chartColors[1], width: 1.5 },
          itemStyle: { color: chartColors[1] },
        },
        {
          name: t('rearLeft'),
          type: 'line',
          data: rlPressures,
          smooth: 0.5,
          symbol: 'none',
          lineStyle: { color: chartColors[2], width: 1.5 },
          itemStyle: { color: chartColors[2] },
        },
        {
          name: t('rearRight'),
          type: 'line',
          data: rrPressures,
          smooth: 0.5,
          symbol: 'none',
          lineStyle: { color: chartColors[3], width: 1.5 },
          itemStyle: { color: chartColors[3] },
        },
      ],
    };
  };

  // 海拔图表配置
  const getElevationChartOption = () => {
    const hasElevation = positions.some((p) => p.elevation !== undefined && p.elevation !== null);
    if (!hasElevation || positions.length === 0) return null;

    const targetPoints = Math.min(positions.length, 150);
    const step = positions.length / targetPoints;

    const sampledTimes: string[] = [];
    const rawElevations: number[] = [];

    // Extract raw elevation array, filling gaps with previous value if any
    let lastValid = 0;
    for (let i = 0; i < positions.length; i++) {
      if (positions[i].elevation !== undefined && positions[i].elevation !== null) {
        lastValid = positions[i].elevation as number;
      }
      rawElevations.push(lastValid);
    }

    for (let i = 0; i < targetPoints; i++) {
      const idx = Math.floor(i * step);
      sampledTimes.push(formatDate(positions[idx].date, 'HH:mm'));
    }

    // Use avg sampling for elevation to smooth out GPS jitter
    const elevationsStr = sampleData(rawElevations, targetPoints, 'avg');
    // Convert to target unit
    const elevations =
      unit === 'imperial'
        ? elevationsStr.map((e) => Math.round(e * 3.28084)) // meters to feet
        : elevationsStr;

    // 动态调整 Y 轴范围以突出变化
    let minEle = elevations.length > 0 ? Math.min(...elevations) : 0;
    let maxEle = elevations.length > 0 ? Math.max(...elevations) : 100;

    // Prevent Infinity and NaN crash
    if (!isFinite(minEle)) minEle = 0;
    if (!isFinite(maxEle)) maxEle = 100;

    const padding = Math.max(10, (maxEle - minEle) * 0.1);

    const eleUnitLabel = unit === 'imperial' ? 'ft' : 'm';

    return {
      backgroundColor: 'transparent',
      grid: {
        top: 10,
        right: 10,
        bottom: 25,
        left: 35,
        containLabel: false,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: colors.cardBg,
        borderColor: colors.border,
        textStyle: { color: colors.primary },
        formatter: (params: any) => {
          let html = `<div class="mb-1 font-medium">${params[0].axisValue}</div>`;
          params.forEach((param: any) => {
            html += `<div class="flex items-center gap-2">
              <span class="w-2 h-2 rounded-full" style="background: ${param.color}"></span>
              <span class="text-gray-400">${param.seriesName}:</span>
              <span class="font-medium">${param.value} ${eleUnitLabel}</span>
            </div>`;
          });
          return html;
        },
      },
      xAxis: {
        type: 'category',
        data: sampledTimes,
        boundaryGap: false,
        axisLine: { lineStyle: { color: colors.border } },
        axisLabel: { color: colors.muted, margin: 12 },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: colors.border, type: 'dashed', opacity: 0.5 } },
        axisLabel: { color: colors.muted },
        min: Math.floor(minEle - padding),
        max: Math.ceil(maxEle + padding),
      },
      series: [
        {
          name: language === 'zh' ? '海拔' : 'Elevation',
          type: 'line',
          data: elevations,
          smooth: 0.3,
          symbol: 'none',
          lineStyle: { width: 2, color: colors.accent },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${colors.accent}40` },
                { offset: 1, color: `${colors.accent}05` },
              ],
            },
          },
        },
      ],
    };
  };

  const chartOption = getChartOption();
  const tempChartOption = getTempChartOption();
  const tirePressureChartOption = getTirePressureChartOption();
  const elevationChartOption = getElevationChartOption();
  return (
    <div className="space-y-4 extra-analysis">
      {/* 速度/功率曲线 */}
      {chartOption && (
        <Card className="speed-power-card">
          <h3 className="font-semibold mb-2" style={{ color: 'var(--ink)' }}>
            {t('speedPowerCurve')}
          </h3>
          <SpeedPowerChart option={chartOption} />
        </Card>
      )}

      {/* 速度直方图 */}
      {id && <SpeedHistogram driveId={id} />}

      {/* 温度曲线 */}
      {tempChartOption && (
        <Card>
          <h3 className="font-semibold mb-4" style={{ color: 'var(--ink)' }}>
            {t('temperatures')}
          </h3>
          <ReactECharts
            option={tempChartOption}
            style={{ height: 'min(300px, 40vh)' }}
            opts={{ renderer: 'svg' }}
            className="!min-h-[240px]"
          />
        </Card>
      )}

      {/* 胎压曲线 */}
      {tirePressureChartOption && (
        <Card>
          <h3 className="font-semibold mb-4" style={{ color: 'var(--ink)' }}>
            {t('tirePressure')}
          </h3>
          <ReactECharts
            option={tirePressureChartOption}
            style={{ height: 'min(300px, 40vh)' }}
            opts={{ renderer: 'svg' }}
            className="!min-h-[240px]"
          />
        </Card>
      )}
      {/* 海拔曲线与统计 */}
      {elevationChartOption && (
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <h3 className="font-semibold" style={{ color: 'var(--ink)' }}>
              {language === 'zh' ? '海拔曲线' : 'Elevation Profile'}
            </h3>

            {elevationStats && (
              <div
                className="flex items-center gap-4 text-sm rounded-lg px-3 py-1.5 w-fit"
                style={{ background: 'var(--card)', border: '1px solid var(--line)' }}
              >
                <div className="flex items-center gap-1.5" style={{ color: colors.success }}>
                  <ArrowUpRight className="w-4 h-4" />
                  <span className="font-medium">
                    {language === 'zh' ? '爬升' : 'UP'}:{' '}
                    {unit === 'imperial' ? Math.round(elevationStats.up * 3.28084) : elevationStats.up}{' '}
                    {unit === 'imperial' ? 'ft' : 'm'}
                  </span>
                </div>
                <div className="w-px h-3" style={{ background: 'var(--line)' }}></div>
                <div className="flex items-center gap-1.5" style={{ color: colors.danger }}>
                  <ArrowDownRight className="w-4 h-4" />
                  <span className="font-medium">
                    {language === 'zh' ? '下降' : 'DOWN'}:{' '}
                    {unit === 'imperial' ? Math.round(elevationStats.down * 3.28084) : elevationStats.down}{' '}
                    {unit === 'imperial' ? 'ft' : 'm'}
                  </span>
                </div>
              </div>
            )}
          </div>
          <ReactECharts
            option={elevationChartOption}
            style={{ height: 'min(300px, 40vh)' }}
            opts={{ renderer: 'svg' }}
            className="!min-h-[240px]"
          />
        </Card>
      )}
    </div>
  );
}
