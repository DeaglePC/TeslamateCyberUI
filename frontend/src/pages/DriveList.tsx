import { DriveStats, SpeedHistogram } from '@/components/DriveStats';

export default function DriveExtras(props: { carId: number; startDate?: string; endDate?: string }) {
  return (
    <div className="extra-analysis space-y-4">
      <DriveStats {...props} />
      <SpeedHistogram {...props} />
    </div>
  );
}
