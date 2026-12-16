import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import dayjs from 'dayjs';
import { useCopy } from '@/dashboard/format';
import { activityIntervals } from '@/dashboard/curves';
import { Sheet, Notice } from '@/dashboard/UI';
import { formatDuration } from '@/utils/format';
import { useSettingsStore } from '@/store/settings';
import type { StateTimelineItem } from '@/types';

export function ActivityTimeline({
  data,
  from,
  to,
}: {
  data: StateTimelineItem[];
  from: number;
  to: number;
}) {
  const copy = useCopy();
  const language = useSettingsStore((state) => state.language);
  const [open, show] = useState(false);
  const intervals = useMemo(() => activityIntervals(data, from, to), [data, from, to]);
  const title = copy('活动时间线', 'Activity timeline');
  const labels = [
    copy('停放', 'Parked'),
    copy('行驶', 'Driving'),
    copy('充电', 'Charging'),
    copy('离线', 'Offline'),
    copy('休眠', 'Asleep'),
    copy('在线', 'Online'),
    copy('更新', 'Updating'),
  ];
  return (
    <>
      <button className="legend" aria-label={title} onClick={() => show(true)}>
        <span>
          <i className="trace-key" />
          {copy('电量', 'Battery')}
        </span>
        <span>
          <i className="drive-key" />
          {labels[1]}
        </span>
        <span>
          <i className="charge-key" />
          {labels[2]}
        </span>
        <span>
          <i className="idle-key" />
          {labels[0]}
        </span>
        <ChevronRight size={14} />
      </button>
      {open && (
        <Sheet title={title} onClose={() => show(false)}>
          {!intervals.length && <Notice text={copy('暂无活动记录', 'No activity recorded')} />}
          <ul className="timeline-rows">
            {intervals
              .slice()
              .reverse()
              .map(({ start, end, state }) => {
                const sameDay = dayjs(start).isSame(end, 'day');
                const duration = Math.round((end - start) / 60000);
                return (
                  <li key={start} className="between">
                    <span>
                      <b>{labels[state]}</b>
                      <small>
                        {dayjs(start).format('M/D HH:mm')} –{' '}
                        {dayjs(end).format(sameDay ? 'HH:mm' : 'M/D HH:mm')}
                      </small>
                    </span>
                    <span>
                      {duration ? formatDuration(duration, language) : copy('不足 1 分钟', 'Under a minute')}
                    </span>
                  </li>
                );
              })}
          </ul>
        </Sheet>
      )}
    </>
  );
}
