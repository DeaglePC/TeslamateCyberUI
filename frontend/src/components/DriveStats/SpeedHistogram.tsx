import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/settings';
import { driveApi } from '@/services/api';
import { SpeedHistogramItem } from '@/types';
import { Loading } from '@/components/States';
import { useTranslation } from '@/utils/i18n';
import { SpeedHistogramCard } from '@/dashboard/charts/DriveSubCharts';

interface Props {
  carId?: number;
  startDate?: string;
  endDate?: string;
  driveId?: number;
  noCard?: boolean;
}

export function SpeedHistogram({ carId, startDate, endDate, driveId }: Props) {
  const { language } = useSettingsStore();
  const { t } = useTranslation(language);
  const [data, setData] = useState<SpeedHistogramItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const fetchData = async () => {
      try {
        setLoading(true);
        let result: SpeedHistogramItem[] = [];
        if (driveId) {
          result = await driveApi.getDriveSpeedHistogram(driveId, controller.signal);
        } else if (carId) {
          result = await driveApi.getSpeedHistogram(carId, startDate, endDate, controller.signal);
        }
        if (!controller.signal.aborted) setData(result || []);
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('Failed to fetch speed histogram', err);
          setData([]);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    if (driveId || carId) {
      fetchData();
    }
    return () => controller.abort();
  }, [carId, startDate, endDate, driveId]);

  if (loading) {
    return (
      <div className="panel metric-card" style={{ minHeight: 160, justifyContent: 'center', alignItems: 'center' }}>
        <Loading />
      </div>
    );
  }

  if (!data || data.length === 0) return null;

  return <SpeedHistogramCard data={data} title={t('speedHistogram')} />;
}
