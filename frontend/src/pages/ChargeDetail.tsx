import ReactECharts from 'echarts-for-react';
import { getThemeColors } from '@/utils/theme';
import { useTranslation } from '@/utils/i18n';
import { useSettingsStore } from '@/store/settings';
import { formatDate } from '@/utils/format';
import type { ChargeStats } from '@/types';

export default function ChargeAnalysis({ stats }: { stats: ChargeStats }) {
  const { theme, language } = useSettingsStore();
  const { t } = useTranslation(language);
  const colors = getThemeColors(theme);
  const secondaryColor = colors.chart[1];
  // 充电曲线图表配置
  const getChartOption = () => {
    if (!stats || !stats.dataPoints || stats.dataPoints.length === 0) {
      return null;
    }

    const times = stats.dataPoints.map((p) => formatDate(p.date, 'HH:mm'));
    const batteryLevels = stats.dataPoints.map((p) => p.batteryLevel);
    const chargerPowers = stats.dataPoints.map((p) => p.chargerPower);

    return {
      backgroundColor: 'transparent',
      grid: {
        top: 50,
        right: 10,
        bottom: 25,
        left: 10,
        containLabel: true,
      },
      legend: {
        data: [t('batteryLevel'), t('power')],
        textStyle: { color: colors.muted },
        top: 10,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: colors.bg,
        borderColor: colors.primary,
        textStyle: { color: colors.muted },
      },
      xAxis: {
        type: 'category',
        data: times,
        axisLine: { lineStyle: { color: colors.muted } },
        axisLabel: { color: colors.muted },
      },
      yAxis: [
        {
          type: 'value',
          name: t('batteryLevel'),
          min: 0,
          max: 100,
          axisLine: { lineStyle: { color: colors.primary } },
          axisLabel: { color: colors.primary },
          splitLine: { lineStyle: { color: `${colors.muted}20` } },
        },
        {
          type: 'value',
          name: t('power'),
          axisLine: { lineStyle: { color: secondaryColor } },
          axisLabel: { color: secondaryColor },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: t('batteryLevel'),
          type: 'line',
          data: batteryLevels,
          smooth: 0.6, // 增加平滑度 (0-1)
          symbol: 'circle',
          symbolSize: 4,
          showSymbol: false, // 默认隐藏点
          emphasis: {
            focus: 'series',
            itemStyle: { borderWidth: 2 },
          },
          lineStyle: { color: colors.primary, width: 2 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${colors.primary}40` },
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
          data: chargerPowers,
          smooth: 0.6,
          symbol: 'circle',
          symbolSize: 4,
          showSymbol: false,
          emphasis: {
            focus: 'series',
            itemStyle: { borderWidth: 2 },
          },
          lineStyle: { color: secondaryColor, width: 2 },
          itemStyle: { color: secondaryColor },
        },
      ],
    };
  };

  const chartOption = getChartOption();

  return chartOption ? (
    <ReactECharts option={chartOption} opts={{ renderer: 'svg' }} style={{ height: 285 }} />
  ) : null;
}
