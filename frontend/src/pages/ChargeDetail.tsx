import { ChargeCurveAnalysisCard } from '@/dashboard/charts/DriveSubCharts';
import type { ChargeStats } from '@/types';

export default function ChargeAnalysis({ stats }: { stats: ChargeStats }) {
  return <ChargeCurveAnalysisCard stats={stats} />;
}
