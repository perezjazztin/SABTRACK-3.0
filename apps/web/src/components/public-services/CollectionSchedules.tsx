'use client';

import { Pagination } from '@/components/ui/Pagination';
import { useLocalPagination } from '@/lib/pagination';
import { useState } from 'react';
import { AlertTriangle, CalendarDays, Clock, MapPin, Recycle } from 'lucide-react';
import { getPublicCollectionSchedules } from '@/lib/api-client';
import type { AdvisoryType, WasteType } from '@/types/schedules';
import type { PublicCollectionSchedules } from '@/types/public-services';
import { publicCard, PublicData, publicHeading, publicInput, PublicIntro, PublicPage } from './PublicPage';

const wasteLabels: Record<WasteType, string> = {
  BIODEGRADABLE: 'Biodegradable (Nabubulok)',
  NON_BIODEGRADABLE: 'Non-biodegradable (Di-nabubulok)',
  RECYCLABLE: 'Recyclable (Mareresiklo)',
  SPECIAL_HAZARDOUS: 'Special / hazardous waste',
};

const advisoryLabels: Record<AdvisoryType, string> = {
  DELAY: 'Collection delay',
  ROUTE_CHANGE: 'Route change',
  SPECIAL_COLLECTION: 'Special collection',
  HOLIDAY_SUSPENSION: 'Holiday suspension',
};

function ScheduleListings({ data }: { data: PublicCollectionSchedules }) {
  const [area, setArea] = useState('');
  const areas = new Map<number, string>();
  for (const item of [...data.schedules, ...data.advisories]) {
    if (item.area_id !== null && item.area_name) areas.set(item.area_id, item.area_name);
  }
  const selectedArea = areas.has(Number(area)) ? area : '';
  const inArea = (id: number | null) => !selectedArea || id === Number(selectedArea);
  const schedules = data.schedules.filter((schedule) => inArea(schedule.area_id));
  const schedulePage = useLocalPagination(schedules, selectedArea);
  const advisories = data.advisories.filter((advisory) => advisory.area_id === null || inArea(advisory.area_id));

  const advisoryPage = useLocalPagination(advisories, selectedArea);

  return (
    <div className="space-y-8">
      <div className="max-w-xs">
        <label htmlFor="service-area" className="mb-2 block font-bold text-slate-800">Service area</label>
        <select id="service-area" value={selectedArea} onChange={(event) => setArea(event.target.value)} className={publicInput}>
          <option value="">All service areas</option>
          {Array.from(areas).sort((a, b) => a[1].localeCompare(b[1], 'en-PH', { numeric: true })).map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
      </div>

      {advisories.length > 0 && (
        <section aria-labelledby="advisories-heading" className="space-y-3">
          <h2 id="advisories-heading" className={`${publicHeading} text-2xl`}>Active collection advisories</h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {advisoryPage.items.map((advisory) => (
              <li key={advisory.id} className="min-w-0 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
                <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {advisoryLabels[advisory.advisory_type]}
                </p>
                <h3 className="mt-2 break-words text-lg font-extrabold">{advisory.title}</h3>
                <p className="mt-1 break-words text-sm font-semibold">
                  {advisory.area_name ?? 'Barangay-wide'} &middot; Effective {advisory.effective_date}
                </p>
                <p className="mt-2 whitespace-pre-line break-words leading-relaxed">{advisory.message}</p>
              </li>
            ))}
          </ul>
          <Pagination {...advisoryPage.controls} total={advisories.length} label="advisories" />
        </section>
      )}

      <section aria-labelledby="weekly-schedules" className="space-y-3">
        <h2 id="weekly-schedules" className={`${publicHeading} text-2xl`}>Weekly pickup schedule</h2>
        <p className="text-slate-700">Check active advisories for changes to regular pickup times.</p>
        {schedules.length === 0 ? (
          <p role="status" className={publicCard}>
            {data.schedules.length === 0
              ? 'No public collection schedules are available yet.'
              : 'No public collection schedules match the selected service area.'}
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {schedulePage.items.map((schedule) => (
              <li key={schedule.id} className={`${publicCard} min-w-0 space-y-2 break-words`}>
                <h3 className={`${publicHeading} text-xl`}>
                  {schedule.day_of_week[0] + schedule.day_of_week.slice(1).toLowerCase()}
                </h3>
                <p className="flex items-start gap-2 font-bold text-slate-900">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{schedule.start_time} &ndash; {schedule.end_time}</span>
                </p>
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span className="min-w-0">{schedule.area_name}</span>
                </p>
                <p className="flex items-start gap-2">
                  <Recycle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{wasteLabels[schedule.waste_type]}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
        <Pagination {...schedulePage.controls} total={schedules.length} label="pickup slots" />
      </section>
    </div>
  );
}

export function CollectionSchedules() {
  return (
    <PublicPage>
      <PublicIntro icon={CalendarDays} title="Collection Schedules" description="Find your service area’s regular waste pickup days and check for changes before setting waste out." />
      <PublicData load={getPublicCollectionSchedules}>
        {(data) => <ScheduleListings data={data} />}
      </PublicData>
    </PublicPage>
  );
}
