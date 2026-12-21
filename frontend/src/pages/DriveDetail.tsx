import { SpeedHistogram } from '@/components/DriveStats';
import { DriveTelemetryCard } from '@/dashboard/charts/DriveTelemetryCard';
import { TpmsCard } from '@/dashboard/charts/TpmsCard';
import { DriveTempCard, ElevationProfileCard } from '@/dashboard/charts/DriveSubCharts';
import type { DrivePosition } from '@/types';

export default function DriveAnalysis({
  id,
  positions,
  onSample,
}: {
  id: number;
  positions: DrivePosition[];
  onSample?: (index?: number) => void;
}) {
  return (
    <div className="space-y-4 extra-analysis">
      <DriveTelemetryCard positions={positions} onSample={onSample} />
      <TpmsCard positions={positions} />
      {id ? <SpeedHistogram driveId={id} /> : null}
      <ElevationProfileCard positions={positions} />
      <DriveTempCard positions={positions} />
    </div>
  );
}
