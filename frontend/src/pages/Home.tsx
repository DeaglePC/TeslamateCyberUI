import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  BatteryCharging,
  BatteryLow,
  CarFront,
  ChevronRight,
  CircleParking,
  Clock3,
  Gauge,
  Info,
  LockKeyhole,
  LockKeyholeOpen,
  Sun,
  Thermometer,
  Zap,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useSettingsStore } from '@/store/settings';
import { useTranslation } from '@/utils/i18n';
import { formatDuration } from '@/utils/format';
import { useMedia } from '@/dashboard/media';
import { useVehicle, type Trip } from '@/dashboard/VehicleData';
import { Activity } from '@/dashboard/Activity';
import { Vehicle } from '@/vehicle/Vehicle';
import { FactDuration, Facts, KeyValue, Metric, Notice, Sheet, type Fact } from '@/dashboard/UI';
import {
  blank,
  carName,
  distance,
  formatted,
  lengthUnit,
  range,
  temperature,
  useCopy,
  valid,
} from '@/dashboard/format';
import { MapCard, validLocation } from '@/components/MapCard';
const SocHistoryChart = lazy(() =>
  import('@/components/SocHistoryChart').then((module) => ({ default: module.SocHistoryChart }))
);
const BatteryHealthCard = lazy(() =>
  import('@/dashboard/charts/BatteryHealthCard').then((module) => ({ default: module.BatteryHealthCard }))
);
const SleepHealthCard = lazy(() =>
  import('@/dashboard/charts/SleepHealthCard').then((module) => ({ default: module.SleepHealthCard }))
);

function HomeInsights({ carId }: { carId: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!ready) return null;
  return (
    <div className="insights-grid">
      <Suspense fallback={<div className="panel skeleton" style={{ minHeight: 240 }} />}>
        <BatteryHealthCard carId={carId} />
      </Suspense>
      <Suspense fallback={<div className="panel skeleton" style={{ minHeight: 240 }} />}>
        <SleepHealthCard carId={carId} />
      </Suspense>
    </div>
  );
}

// Keep the grid positions, but start the map engine and the history requests
// only after the first frame containing a real vehicle reading.
function SecondaryPanels({ carId, ...map }: {
  carId: number;
  marker: { latitude: number; longitude: number };
  address?: string;
  timestamp?: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const chart = <div className="panel skeleton timeline" aria-hidden />;
  return ready ? (
    <>
      <MapCard home {...map} />
      <Suspense fallback={chart}><SocHistoryChart carId={carId} /></Suspense>
    </>
  ) : (
    <><div className="panel skeleton location" aria-hidden />{chart}</>
  );
}

function CarBoard({ onCharge }: { onCharge: () => void }) {
  const {
    car,
    primary: status,
    summary,
    charging,
    status: resource,
    inspect,
    inspecting,
    paint,
    charges,
  } = useVehicle();
  const { unit, language } = useSettingsStore();
  const { getStateLabel } = useTranslation(language);
  const copy = useCopy();
  const [warn, showWarn] = useState(false);
  if (!status || !car) return null;
  const soc = status.hasBattery === false || !valid(status.batteryLevel) ? null : status.batteryLevel;
  const low = !charging && valid(soc) && soc <= 20;
  const distanceLeft = range(status, unit);
  const temp = unit === 'metric' ? '°C' : '°F';
  const odometer = status.odometer || summary?.currentOdometer;
  const eta = summary?.timeToFullCharge;
  const minutes = summary?.chargeDurationMin;
  const ongoing = charges.data?.items?.find((c) => !c.endDate);
  const facts: Fact[] = charging
    ? [
        [copy('充电功率', 'Power'), formatted(summary?.chargingPower, 1), 'kW', Zap, 'charge'],
        [
          copy('已充入', 'Added'),
          formatted(summary?.chargeEnergyAdded ?? ongoing?.chargeEnergyAdded, 1),
          'kWh',
          BatteryCharging,
          'energy',
        ],
        valid(eta) && eta > 0
          ? [
              copy('预计结束', 'Finish'),
              dayjs(resource.updatedAt)
                .add(eta * 60, 'minute')
                .format('HH:mm'),
              '',
              Clock3,
              'time',
            ]
          : [copy('已充时长', 'Elapsed'), <FactDuration minutes={minutes} />, '', Clock3, 'time'],
      ]
    : [
        [
          copy('总里程', 'Odometer'),
          valid(odometer) ? formatted(distance(odometer, unit)) : blank,
          lengthUnit(unit),
          Gauge,
          'drive',
        ],
        [
          copy('车内温度', 'Cabin'),
          temperature(summary?.insideTemp ?? status.insideTemp, unit),
          temp,
          Thermometer,
          'energy',
        ],
        [
          copy('车外温度', 'Outside'),
          temperature(summary?.outsideTemp ?? status.outsideTemp, unit),
          temp,
          Sun,
          'time',
        ],
      ];
  const parked = status.state === 'online' || status.state === 'parked';
  const badge = charging
    ? copy('充电中', 'Charging')
    : low
      ? copy('电量偏低', 'Low battery')
      : parked
        ? copy('已停车', 'Parked')
        : status.state
          ? getStateLabel(status.state)
          : copy('状态未知', 'Unknown');
  const Symbol = charging ? Zap : low ? BatteryLow : parked ? CircleParking : CarFront;
  const lock = typeof status.locked === 'boolean' && (
    <span className="lock-note">
      {status.locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
      {status.locked ? copy('已锁车', 'Locked') : copy('未锁车', 'Unlocked')}
    </span>
  );
  return (
    <section
      className={`panel hero ${charging ? 'plugged' : low ? 'low' : 'parked'}`}
      aria-label={copy('车况', 'Vehicle status')}
    >
      <div className="hero-main">
        <div className="hero-heading">
          <button className="model" onClick={() => inspect(true)}>
            <span>{car.name || carName(car)}</span>
            <Info size={16} />
          </button>
          <button
            className="tag status"
            onClick={() => (charging ? onCharge() : low ? showWarn(true) : inspect(true))}
          >
            <Symbol size={14} />
            {badge}
            <ChevronRight size={13} />
          </button>
          {lock}
        </div>
        <div className="hero-number">
          <div className="battery-main">
            <Metric value={soc ?? blank} unit="%" className="soc" />
            <div className="remaining">
              <Metric value={formatted(distanceLeft)} unit={lengthUnit(unit)} className="range" />
              <small>{copy('剩余续航', 'Range')}</small>
            </div>
          </div>
          <div className="capacity" aria-hidden>
            {Array.from({ length: 25 }, (_, i) => {
              const part = Math.min(100, Math.max(0, ((soc ?? 0) - 4 * i) * 25));
              return (
                <i
                  key={i}
                  className={part === 100 ? 'full' : ''}
                  style={
                    part > 0 && part < 100 ? ({ '--part': part + '%' } as React.CSSProperties) : undefined
                  }
                />
              );
            })}
          </div>
          {lock}
        </div>
        <Vehicle
          car={car}
          className="vehicle-home"
          active={!inspecting}
          paint={paint}
          onOpen={() => inspect(true)}
        />
      </div>
      <div className="hero-footer">
        <Facts items={facts} />
      </div>
      {warn && (
        <Sheet title={badge} onClose={() => showWarn(false)}>
          <h2 className="warning">
            {soc}% · {formatted(distanceLeft)} {lengthUnit(unit)}
          </h2>
          <p>{copy('电量偏低，请留意剩余续航。', 'Battery is low. Check the remaining range.')}</p>
          <Link to="/charges" className="action primary">
            {copy('查看充电记录', 'See charges')}
          </Link>
        </Sheet>
      )}
    </section>
  );
}

export default function Home() {
  const {
    car,
    primary: status,
    summary,
    cars,
    status: carState,
    overview,
    drives,
    charges,
    recent,
    refresh,
    charging,
  } = useVehicle();
  const expanded = useMedia('(min-width: 1760px)');
  const [panel, open] = useState<'all' | 'charge'>();
  const navigate = useNavigate();
  const copy = useCopy();
  const { language } = useSettingsStore();
  useEffect(() => {
    open(undefined);
  }, [car?.id]);
  const settings = (
    <Link className="text-action" to="/settings">
      {copy('连接设置', 'Connection settings')}
    </Link>
  );
  const located = validLocation(status?.latitude, status?.longitude);
  const markerLat = (located ? status?.latitude : summary?.lastLatitude)!;
  const markerLon = (located ? status?.longitude : summary?.lastLongitude)!;
  const marker = useMemo(
    () => ({ latitude: markerLat, longitude: markerLon }),
    [markerLat, markerLon]
  );
  if (!car || !status) {
    if (cars.error || carState.error)
      return (
        <Notice retry={refresh} text={copy('无法读取车辆状态', 'Unable to read vehicle data')}>
          {settings}
        </Notice>
      );
    if (cars.data && !cars.data.length)
      return (
        <Notice retry={refresh} text={copy('已连接，暂无车辆数据', 'Connected, no vehicles yet')}>
          {settings}
        </Notice>
      );
    return (
      <div className="home-grid loading" role="status" aria-label={copy('正在加载车况', 'Loading vehicle')}>
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="skeleton panel" />
        ))}
      </div>
    );
  }
  const ongoing = charges.data?.items?.find((v) => !v.endDate);
  function choose(item: Trip) {
    navigate(`/${item.kind === 'drive' ? 'drives' : 'charges'}/${item.id}`, {
      state: { fromDashboard: true },
    });
  }
  function openCharge() {
    if (ongoing) navigate('/charges/' + ongoing.id, { state: { fromDashboard: true } });
    else open('charge');
  }
  const activities = recent.map((item) => (
    <Activity key={item.kind + item.id} item={item} onClick={() => choose(item)} showDay />
  ));
  return (
    <>
      {cars.error || carState.error || overview.error ? (
        <Notice
          retry={refresh}
          text={copy('更新失败，显示上次车况', 'Refresh failed. Showing last readings')}
        >
          {settings}
        </Notice>
      ) : null}
      <div className="home-grid">
        <CarBoard onCharge={openCharge} />
        <SecondaryPanels
          key={car.id}
          carId={car.id}
          marker={marker}
          address={status.geofence || summary?.lastAddress}
          timestamp={summary?.lastLocationTime}
        />
        <section className="panel recent">
          <div className="between section-heading">
            <h2>{copy('最近活动', 'Recent activity')}</h2>
            {recent.length > 0 && (
              <button className="text-action row" onClick={() => open('all')}>
                {copy('全部', 'View all')}
                <ChevronRight size={15} />
              </button>
            )}
          </div>
          <div className="activity-list">{activities.slice(0, expanded ? 8 : 4)}</div>
          {drives.error || charges.error ? (
            <Notice retry={refresh} text={copy('部分记录加载失败', 'Some records unavailable')} />
          ) : (
            !recent.length && (
              <Notice
                loading={drives.pending || charges.pending}
                text={
                  drives.pending || charges.pending
                    ? copy('加载中', 'Loading')
                    : copy('暂无记录', 'No activity yet')
                }
              />
            )
          )}
        </section>
      </div>
      <HomeInsights key={`insights-${car.id}`} carId={car.id} />
      {panel === 'all' && (
        <Sheet title={copy('最近活动', 'Recent activity')} onClose={() => open(undefined)}>
          <div className="activity-list">{activities}</div>
          <div className="between">
            <Link to="/drives" className="text-action">
              {copy('所有驾驶记录', 'All drives')}
            </Link>
            <Link to="/charges" className="text-action">
              {copy('所有充电记录', 'All charges')}
            </Link>
          </div>
        </Sheet>
      )}
      {panel === 'charge' && charging && (
        <Sheet title={copy('本次充电', 'Current charge')} onClose={() => open(undefined)}>
          <KeyValue label={copy('电压', 'Voltage')}>
            {valid(summary?.chargingVoltage) ? summary.chargingVoltage + ' V' : blank}
          </KeyValue>
          <KeyValue label={copy('功率', 'Power')}>
            {valid(summary?.chargingPower) ? summary.chargingPower + ' kW' : blank}
          </KeyValue>
          <KeyValue label={copy('已充入', 'Added')}>
            {valid(summary?.chargeEnergyAdded) ? formatted(summary.chargeEnergyAdded, 2) + ' kWh' : blank}
          </KeyValue>
          <KeyValue label={copy('已充时长', 'Elapsed')}>
            {valid(summary?.chargeDurationMin) ? formatDuration(summary.chargeDurationMin, language) : blank}
          </KeyValue>
          <Link to="/charges" className="action primary">
            {copy('查看充电记录', 'See charges')}
          </Link>
        </Sheet>
      )}
    </>
  );
}
