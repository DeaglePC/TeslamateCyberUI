import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/settings';
import { driveApi } from '@/services/api';
import { UniversalMap } from '@/components/UniversalMap';
import { DriveStatsSummary, DriveTrack } from '@/types';
import { formatDistance, formatSpeed } from '@/utils/format';
import { Loading } from '@/components/States';
import { useCopy } from '@/dashboard/format';
import '@/dashboard/charts/metrics.css';

interface Props {
  carId: number;
  startDate?: string;
  endDate?: string;
}

export function DriveStats({ carId, startDate, endDate }: Props) {
  const { unit } = useSettingsStore();
  const copy = useCopy();
  const [stats, setStats] = useState<DriveStatsSummary | null>(null);
  const [tracks, setTracks] = useState<DriveTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [tracksLoading, setTracksLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const fetchStats = async () => {
      try {
        setLoading(true);
        const data = await driveApi.getStatsSummary(carId, startDate, endDate, controller.signal);
        if (!controller.signal.aborted) setStats(data);
      } catch (err) {
        if (!controller.signal.aborted) console.error('Failed to fetch drive stats', err);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (carId) fetchStats();
    return () => controller.abort();
  }, [carId, startDate, endDate]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchTracks = async () => {
      try {
        setTracksLoading(true);
        const data = await driveApi.getAllDrivesPositions(carId, startDate, endDate, controller.signal);
        if (!controller.signal.aborted) setTracks(data);
      } catch (err) {
        if (!controller.signal.aborted) console.error('Failed to fetch drive tracks', err);
      } finally {
        if (!controller.signal.aborted) setTracksLoading(false);
      }
    };
    if (carId) fetchTracks();
    return () => controller.abort();
  }, [carId, startDate, endDate]);

  if (loading) {
    return (
      <div className="h-40 flex items-center justify-center">
        <Loading />
      </div>
    );
  }

  if (!stats) return null;

  const tiles = [
    { label: copy('记录距离', 'Total distance'), value: formatDistance(stats.totalDistance, unit) },
    { label: copy('中位距离', 'Median trip'), value: formatDistance(stats.medianDistance, unit) },
    { label: copy('日均行驶', 'Daily average'), value: formatDistance(stats.avgDailyDistance, unit) },
    { label: copy('最高速度', 'Max speed'), value: formatSpeed(stats.maxSpeed, unit) },
    { label: copy('月里程（推算）', 'Monthly (est.)'), value: formatDistance(stats.extrapolatedMonthlyKm, unit) },
    { label: copy('年里程（推算）', 'Annual (est.)'), value: formatDistance(stats.extrapolatedAnnualKm, unit) },
  ];

  return (
    <div className="space-y-4">
      <section className="panel metric-card" aria-label={copy('里程推算与极值', 'Mileage and extremes')}>
        <div className="metric-head">
          <div className="metric-head-copy">
            <h3>{copy('里程分析与推算', 'Mileage analysis')}</h3>
            <small>{copy('基于所选时段行驶频率推算月度与年度里程', 'Extrapolated from selected period')}</small>
          </div>
        </div>
        <div className="drive-summary-grid">
          {tiles.map((t) => (
            <div key={t.label} className="drive-summary-tile">
              <small>{t.label}</small>
              <strong>{t.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="panel metric-card" aria-label={copy('行驶轨迹总览', 'Drive tracks')}>
        <div className="metric-head">
          <div className="metric-head-copy">
            <h3>{copy('行驶轨迹总览', 'Drive tracks')}</h3>
          </div>
          {tracks.length > 0 && (
            <small>
              {tracks.length} {copy('条记录', 'trips')}
            </small>
          )}
        </div>
        <div className="h-64 md:h-96 w-full relative z-0 rounded-[14px] overflow-hidden">
          {tracksLoading ? (
            <div className="h-full flex items-center justify-center">
              <Loading />
            </div>
          ) : tracks.length > 0 ? (
            <UniversalMap tracks={tracks} />
          ) : (
            <div className="notice">{copy('暂无轨迹数据', 'No track data available')}</div>
          )}
        </div>
      </section>
    </div>
  );
}
