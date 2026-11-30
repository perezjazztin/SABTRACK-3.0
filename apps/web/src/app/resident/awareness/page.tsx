'use client';

import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Bricolage_Grotesque } from 'next/font/google';
import {
  BookOpen,
  Video,
  Play,
  Leaf,
  Recycle,
  Globe,
  AlertTriangle,
  CheckCircle2,
  Check,
  Sparkles,
  Info,
  X,
  ExternalLink,
  ShieldCheck,
  Search,
  Scale,
  Calendar,
  HelpCircle,
  ChevronDown,
  Clock,
  Droplets,
  Package,
  Flame,
  Trophy,
  Timer,
  Target,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  completeArticleReading,
  getArticleReadingStatus,
  getAwarenessStatus,
  getMyPointsSummary,
  openArticleReading,
  submitAwarenessHeartbeat,
} from '@/lib/api-client';
import {
  ArticleReadingCompletion,
  ArticleReadingSession,
  ArticleReadingStatus,
} from '@/types/gamification';
import {
  getAwarenessCatalog,
  subscribeToAwarenessUpdates,
} from '@/lib/awareness-catalog';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', axes: ['opsz'] });
const D = 'font-[family-name:var(--font-display)]';

type TopicCategory = 'ALL' | 'VIDEOS' | 'SEGREGATION' | 'SUSTAINABLE_DEV' | 'COMPOSTING';

interface EducationalItem {
  id: string;
  category: 'VIDEOS' | 'SEGREGATION' | 'SUSTAINABLE_DEV' | 'COMPOSTING';
  type: 'video' | 'article';
  title: string;
  subtitle: string;
  durationOrReadTime: string;
  badge: string;
  badgeColor: string;
  videoUrl?: string;
  externalWatchUrl?: string;
  articleUrl?: string;
  sourceName?: string;
  videoDuration?: string;
  summary: string;
  content: string[];
  keyTakeaways: string[];
}

/**
 * STRICT VERIFIED VIDEO CATALOG
 * Only these 3 verified YouTube resources are authorized for the Awareness Hub.
 */
const VERIFIED_VIDEOS = [
  {
    id: 'video-segregation-3rs',
    title: 'Gabay: Tamang Pagtatapon at Paghihiwalay ng Basura',
    topic: 'Tamang Paghihiwalay ng Basura (Segregation & 3Rs)',
    subtitle: 'Household segregation methods, 3Rs (Reduce, Reuse, Recycle), and clean container preparation before collection.',
    durationOrReadTime: '8 min watch',
    videoDuration: '8:15',
    embedUrl: 'https://www.youtube-nocookie.com/embed/AQbqdQosQEY',
    watchUrl: 'https://www.youtube.com/watch?v=AQbqdQosQEY',
    focus: 'Household segregation methods, 3Rs (Reduce, Reuse, Recycle), and clean container preparation before collection.',
    summary: 'Master household segregation under Philippine ecological standards: sorting Nabubulok, Nareresiklo, Residual, and Special waste, with clean container preparation (Banlawan at Patuyuin).',
    content: [
      'Effective household waste management begins directly at the source: in our kitchens, living spaces, and backyards in Barangay Sabang.',
      'The Golden Rule of Recycling is "Banlawan at Patuyuin" (Clean, Dry, and Empty). Rinsing PET bottles, aluminum cans, and food cartons before storage eliminates foul odors, prevents fly infestations, and prevents recyclables from being contaminated and sent to landfills.',
      'Applying the 3Rs—Reduce, Reuse, and Recycle—drastically cuts down daily household waste. Pair this with our mandatory curbside sorting to support our local sanitation crew and Materials Recovery Facility (MRF).'
    ],
    keyTakeaways: [
      'Always practice "Banlawan at Patuyuin" (Clean, Dry, Empty) before storing recyclables.',
      'Sort waste strictly at source into biodegradable, recyclable, residual, and special bins.',
      'Prevent fly infestations and foul odors by draining liquids from biodegradable food scraps.'
    ],
  },
  {
    id: 'video-ra-9003',
    title: 'Batas RA 9003: Ecological Solid Waste Management Act',
    topic: 'Batas sa Basura (RA 9003 Guidelines)',
    subtitle: 'Government policies, fines, ecological waste classification, and the "No Segregation, No Collection" rule.',
    durationOrReadTime: '6 min watch',
    videoDuration: '6:40',
    embedUrl: 'https://www.youtube-nocookie.com/embed/QGjPyPBpevY',
    watchUrl: 'https://www.youtube.com/watch?v=QGjPyPBpevY',
    focus: 'Government policies, fines, ecological waste classification, and the "No Segregation, No Collection" rule.',
    summary: 'Understand the national legal mandates of Republic Act 9003, barangay enforcement powers, prohibited acts like pagsisiga and open dumping, and strict collection compliance.',
    content: [
      'Republic Act 9003 establishes the nationwide mandate for ecological solid waste management, making segregation at source legally required for all households and establishments.',
      'Under the strict "No Segregation, No Collection" policy enforced in Barangay Sabang, garbage trucks and collection teams will decline unsegregated or improperly bagged waste.',
      'Prohibited acts under RA 9003 include open burning (pagsisiga), littering in public places, dumping in vacant lots and waterways, and mixing hazardous chemicals with regular domestic trash. Violators face barangay citation tickets and municipal fines.'
    ],
    keyTakeaways: [
      'Strict "No Segregation, No Collection" policy is enforced by Barangay Sabang sanitation workers.',
      'Open burning (pagsisiga) and canal dumping are strictly prohibited by law with municipal fines.',
      'Special and hazardous wastes must go directly to the Barangay MRF or designated drop-off stations.'
    ],
  },
  {
    id: 'video-composting-guide',
    title: 'Gabay sa Paggawa ng Compost Gamit ang Tirang Pagkain',
    topic: 'Paano Mag-Compost sa Bahay (Home & Container Composting)',
    subtitle: 'Zero-odor small-space composting, balancing green kitchen scraps with brown dry leaves/cardboard.',
    durationOrReadTime: '7 min watch',
    videoDuration: '7:10',
    embedUrl: 'https://www.youtube-nocookie.com/embed/mDIVpJgjoXQ',
    watchUrl: 'https://www.youtube.com/watch?v=mDIVpJgjoXQ',
    focus: 'Zero-odor small-space composting, balancing green kitchen scraps with brown dry leaves/cardboard.',
    summary: 'Step-by-step practical guide on how to make nutrient-rich organic compost at home or in an apartment using kitchen leftovers, raw vegetable trimmings, and container aeration.',
    content: [
      'Composting transforms over 50% of your household kitchen waste into nutrient-dense organic fertilizer, diverting wet organics away from municipal collection trucks.',
      'Achieve zero-odor composting by balancing Green materials (nitrogen-rich: vegetable peels, fruit rinds, coffee grounds) with Brown materials (carbon-rich: dry leaves, shredded unprinted cardboard, sawdust).',
      'Container and pot composting can be done even in small urban spaces. Aerate or turn the compost weekly, maintain moist sponge consistency, and never add meat, oil, or dairy.'
    ],
    keyTakeaways: [
      'Maintain a balance of Green scraps (nitrogen) and Brown dry matter (carbon) to prevent odor.',
      'Drain liquid from raw kitchen scraps before adding to your composting bin.',
      'Turn the compost weekly for proper aeration; never add meat bones, greasy oils, or dairy.'
    ],
  },
];

const EDUCATIONAL_RESOURCES: EducationalItem[] = [
  {
    id: 'video-segregation-3rs',
    category: 'VIDEOS',
    type: 'video',
    title: 'Gabay: Tamang Pagtatapon at Paghihiwalay ng Basura',
    subtitle: 'Household segregation methods, 3Rs (Reduce, Reuse, Recycle), and clean container preparation before collection.',
    durationOrReadTime: '8 min watch',
    videoDuration: '8:15',
    badge: 'Verified Video Guide',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
    videoUrl: 'https://www.youtube-nocookie.com/embed/AQbqdQosQEY',
    externalWatchUrl: 'https://www.youtube.com/watch?v=AQbqdQosQEY',
    sourceName: 'DENR / Knowledge Channel Community Education',
    summary: 'Master household segregation under Philippine ecological standards: sorting Nabubulok, Nareresiklo, Residual, and Special waste, with clean container preparation (Banlawan at Patuyuin).',
    content: [
      'Effective household waste management begins directly at the source: in our kitchens, living spaces, and backyards in Barangay Sabang.',
      'The Golden Rule of Recycling is "Banlawan at Patuyuin" (Clean, Dry, and Empty). Rinsing PET bottles, aluminum cans, and food cartons before storage eliminates foul odors, prevents fly infestations, and prevents recyclables from being contaminated and sent to landfills.',
      'Applying the 3Rs—Reduce, Reuse, and Recycle—drastically cuts down daily household waste. Pair this with our mandatory curbside sorting to support our local sanitation crew and Materials Recovery Facility (MRF).'
    ],
    keyTakeaways: [
      'Always practice "Banlawan at Patuyuin" (Clean, Dry, Empty) before storing recyclables.',
      'Sort waste strictly at source into biodegradable, recyclable, residual, and special bins.',
      'Prevent fly infestations and foul odors by draining liquids from biodegradable food scraps.'
    ],
  },
  {
    id: 'video-ra-9003',
    category: 'VIDEOS',
    type: 'video',
    title: 'Batas RA 9003: Ecological Solid Waste Management Act',
    subtitle: 'Government policies, fines, ecological waste classification, and the "No Segregation, No Collection" rule.',
    durationOrReadTime: '6 min watch',
    videoDuration: '6:40',
    badge: 'Verified Video Guide',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    videoUrl: 'https://www.youtube-nocookie.com/embed/QGjPyPBpevY',
    externalWatchUrl: 'https://www.youtube.com/watch?v=QGjPyPBpevY',
    sourceName: 'Philippine Ecological Solid Waste Management Broadcast',
    summary: 'Understand the national legal mandates of Republic Act 9003, barangay enforcement powers, prohibited acts like pagsisiga and open dumping, and strict collection compliance.',
    content: [
      'Republic Act 9003 establishes the nationwide mandate for ecological solid waste management, making segregation at source legally required for all households and establishments.',
      'Under the strict "No Segregation, No Collection" policy enforced in Barangay Sabang, garbage trucks and collection teams will decline unsegregated or improperly bagged waste.',
      'Prohibited acts under RA 9003 include open burning (pagsisiga), littering in public places, dumping in vacant lots and waterways, and mixing hazardous chemicals with regular domestic trash. Violators face barangay citation tickets and municipal fines.'
    ],
    keyTakeaways: [
      'Strict "No Segregation, No Collection" policy is enforced by Barangay Sabang sanitation workers.',
      'Open burning (pagsisiga) and canal dumping are strictly prohibited by law with municipal fines.',
      'Special and hazardous wastes must go directly to the Barangay MRF or designated drop-off stations.'
    ],
  },
  {
    id: 'video-composting-guide',
    category: 'COMPOSTING',
    type: 'video',
    title: 'Gabay sa Paggawa ng Compost Gamit ang Tirang Pagkain',
    subtitle: 'Zero-odor small-space composting, balancing green kitchen scraps with brown dry leaves/cardboard.',
    durationOrReadTime: '7 min watch',
    videoDuration: '7:10',
    badge: 'Verified Video Guide',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-300',
    videoUrl: 'https://www.youtube-nocookie.com/embed/mDIVpJgjoXQ',
    externalWatchUrl: 'https://www.youtube.com/watch?v=mDIVpJgjoXQ',
    sourceName: 'Organic Waste Reduction & Household Composting Guide',
    summary: 'Step-by-step practical guide on how to make nutrient-rich organic compost at home or in an apartment using kitchen leftovers, raw vegetable trimmings, and container aeration.',
    content: [
      'Composting transforms over 50% of your household kitchen waste into nutrient-dense organic fertilizer, diverting wet organics away from municipal collection trucks.',
      'Achieve zero-odor composting by balancing Green materials (nitrogen-rich: vegetable peels, fruit rinds, coffee grounds) with Brown materials (carbon-rich: dry leaves, shredded unprinted cardboard, sawdust).',
      'Container and pot composting can be done even in small urban spaces. Aerate or turn the compost weekly, maintain moist sponge consistency, and never add meat, oil, or dairy.'
    ],
    keyTakeaways: [
      'Maintain a balance of Green scraps (nitrogen) and Brown dry matter (carbon) to prevent odor.',
      'Drain liquid from raw kitchen scraps before adding to your composting bin.',
      'Turn the compost weekly for proper aeration; never add meat bones, greasy oils, or dairy.'
    ],
  },
  {
    id: 'article-ra-9003',
    category: 'SUSTAINABLE_DEV',
    type: 'article',
    title: 'RA 9003: Ecological Solid Waste Management Act & Barangay Regulations',
    subtitle: 'The legal framework, "No Segregation, No Collection" enforcement, and prohibited acts in Lipa City.',
    durationOrReadTime: '5 min read',
    badge: 'Pillar 1: The Law',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    articleUrl: 'https://lawphil.net/statutes/repacts/ra2001/ra_9003_2001.html',
    sourceName: 'The Lawphil Project / Philippine Laws (RA 9003)',
    summary: 'A plain-language guide reinforcing Republic Act 9003, mandatory source segregation for households, prohibitions on open burning (pagsisiga), and the essential role of the Sabang MRF.',
    content: [
      'Republic Act 9003 (Ecological Solid Waste Management Act of 2000) mandates that solid waste management is primarily a local government responsibility down to the barangay level.',
      'Section 21 explicitly requires that segregation of waste must be conducted primarily at the source — meaning individual households, commercial establishments, and institutions are legally required to segregate.',
      'Barangay Sabang strictly enforces the "No Segregation, No Collection" policy. Collection teams will reject mixed or unsegregated waste bags at curbside checkpoints.',
      'Prohibited Acts & Fines (Section 48): (1) Open burning of waste (pagsisiga) is strictly banned and carries fines; (2) Littering or dumping in public places, esteros, or vacant lots; (3) Causing or permitting collection of non-segregated waste.',
      'Purpose of the Barangay Materials Recovery Facility (MRF): The Sabang MRF receives sorted recyclables, processes garden trimmings into community compost, and coordinates special collection schedules for hazardous items.'
    ],
    keyTakeaways: [
      'Waste segregation at source is mandatory for every household under Section 21 of RA 9003.',
      'Strict "No Segregation, No Collection" policy applies across all puroks in Barangay Sabang.',
      'Open burning (pagsisiga) and dumping in canals or vacant lots carry official citation tickets and municipal fines.',
      'Deliver recyclable batches and special waste directly to the Barangay MRF.'
    ],
  },
  {
    id: 'article-collection-discipline',
    category: 'SEGREGATION',
    type: 'article',
    title: 'Collection Schedule Discipline & Curbside Protocols',
    subtitle: 'Assigned Purok truck windows, proper bin placement, and eliminating overnight garbage dumping.',
    durationOrReadTime: '4 min read',
    badge: 'Pillar 3: Collection Discipline',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
    articleUrl: 'https://emb.gov.ph/ecological-solid-waste-management/',
    sourceName: 'DENR Environmental Management Bureau (EMB) Solid Waste Policies',
    summary: 'Learn the strict rules for placing waste outside only on your assigned Purok collection day to prevent stray animal scattering, road obstructions, and drainage clogging.',
    content: [
      'System Integration with SABTRACK: Each Purok in Barangay Sabang has designated collection days and specific morning truck windows. Placing bins outside strictly within this window ensures efficient operations.',
      'Prohibition on Overnight Garbage Placement: Residents are strictly prohibited from putting garbage bags or bins on streets overnight. Stray dogs, cats, and rodents tear unmonitored plastic bags, scattering dirty food waste across streets and storm drains.',
      'Bin Positioning Guidelines: Place your covered bins outside 30 minutes before your scheduled Purok collection window. Ensure all bags are tied securely and bins are properly covered.',
      'Keep Drainage Clear: Never position garbage bags or bulky waste on top of gutter grates or drainage manholes.'
    ],
    keyTakeaways: [
      'Place bins outside ONLY on your assigned Purok collection day and truck window.',
      'Never place garbage out overnight; protect streets from stray animal scattering.',
      'Always use covered bins or securely sealed sacks to prevent pest attraction and foul leachate.'
    ],
  },
  {
    id: 'article-home-composting',
    category: 'COMPOSTING',
    type: 'article',
    title: 'Backyard & Apartment Composting Guide (Zero-Odor Methods)',
    subtitle: 'Turn raw kitchen scraps into rich organic fertilizer using container aerobic composting.',
    durationOrReadTime: '5 min read',
    badge: 'Pillar 4: DIY Reduction',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-300',
    articleUrl: 'https://www.epa.gov/recycle/composting-home',
    sourceName: 'US Environmental Protection Agency (EPA) — Composting At Home Official Guide',
    summary: 'Actionable techniques for container aerobic composting, balancing green kitchen scraps with brown dry leaves, and eliminating bad smells.',
    content: [
      'Composting is nature’s recycling engine. Over 50% of typical Filipino household garbage consists of organic kitchen scraps like vegetable trimmings, fruit rinds, and coffee grounds.',
      'The 2:1 Brown-to-Green Balancing Formula: Combine 2 parts "Browns" (carbon-rich: dried leaves, sawdust, shredded unprinted cardboard) with 1 part "Greens" (nitrogen-rich: raw vegetable trimmings, fruit rinds, crushed eggshells).',
      'Apartment Container Composting: Use a 20-liter aerated bucket or terracotta pot. Drill small aeration holes, line the base with 2 inches of dried leaves, add drained green scraps, and top with soil or dry matter. Keep moist like a wrung-out sponge.',
      'Items to Never Compost: Avoid cooked oily foods, meat leftovers, fish bones, dairy, and animal waste to prevent unpleasant odors, flies, and rodent intrusions.'
    ],
    keyTakeaways: [
      'Drain all liquid from raw kitchen scraps before adding to your composting bin.',
      'Balance 2 parts Brown carbon matter with 1 part Green nitrogen scraps for odor-free decomposition.',
      'Aerate or turn your compost weekly to ensure oxygen flow and faster decomposition.'
    ],
  },
  {
    id: 'article-diy-waste-reduction',
    category: 'COMPOSTING',
    type: 'article',
    title: 'Practical DIY Waste Reduction: Eco-Bricking & Safe Upcycling',
    subtitle: 'Zero-waste household strategies for non-recyclable wrappers and everyday plastic containers.',
    durationOrReadTime: '4 min read',
    badge: 'Pillar 4: DIY Reduction',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
    articleUrl: 'https://ecobricks.org/how/',
    sourceName: 'Global Ecobrick Alliance (GEA) Official 10-Step Standard',
    summary: 'Step-by-step instructions on making dense plastic eco-bricks from residual sachets and safely upcycling household containers.',
    content: [
      'The Eco-Brick Solution for Residuals: Multi-layer food packaging, sachet packets, and damaged plastic bags cannot be recycled by standard municipal facilities. Eco-bricking packs these clean, dry plastics into solid building blocks.',
      'How to Build an Eco-Brick: (1) Wash and thoroughly dry single-use plastic sachets and snack foils; (2) Cut larger plastics into small strips; (3) Compact them tightly into a clean PET bottle using a blunt wooden stick until rock-hard.',
      'Safe Household Upcycling: Repurpose clean glass jars for pantry storage, use tin cans as seedling pots, and turn empty laundry detergent bottles into garden watering scoops before sending items to disposal.',
      'Barangay Sabang Eco-Projects: Completed eco-bricks with uniform density can be turned over to the Barangay Hall or MRF for community park benches and garden borders.'
    ],
    keyTakeaways: [
      'Ensure all plastic wrappers are 100% clean and completely dry before eco-bricking.',
      'Pack plastics tightly until the bottle is dense and cannot be compressed with fingers.',
      'Upcycle glass jars and plastic containers for household storage to curb waste generation.'
    ],
  },
  {
    id: 'article-sdgs-sabtrack',
    category: 'SUSTAINABLE_DEV',
    type: 'article',
    title: 'Sustainable Development Goals (SDGs) & Digital Governance',
    subtitle: 'Connecting Barangay Sabang local actions with United Nations SDGs 11 and 12.',
    durationOrReadTime: '4 min read',
    badge: 'Global Goals (SDGs)',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    articleUrl: 'https://sdgs.un.org/goals/goal11',
    sourceName: 'United Nations Sustainable Development Goals (SDG 11: Sustainable Cities)',
    summary: 'Discover how SABTRACK 3.0 aligns local barangay operations with international United Nations sustainability standards for resilient cities and responsible consumption.',
    content: [
      'Sustainable Development Goal 11 (Sustainable Cities and Communities) mandates that cities reduce their per capita adverse environmental impact, with particular attention to air quality and municipal waste management.',
      'Sustainable Development Goal 12 (Responsible Consumption and Production) calls for substantial reduction of waste generation through prevention, reduction, recycling, and reuse by 2030.',
      'SABTRACK 3.0 bridges policy and action by digitizing collection timetables, empowering residents to report illegal dumpings, and rewarding proper segregation through community SAB-Points.'
    ],
    keyTakeaways: [
      'SDG 11 Target 11.6: Halving the per-capita environmental impact of cities through efficient municipal waste collection.',
      'SDG 12 Target 12.5: Substantially reducing waste generation by 2030 via the 3Rs (Reduce, Reuse, Recycle).',
      'Civic engagement in Barangay Sabang directly contributes to national Philippine climate resilience targets.'
    ],
  },
  {
    id: 'article-epr-act-11898',
    category: 'SUSTAINABLE_DEV',
    type: 'article',
    title: 'RA 11898: Extended Producer Responsibility (EPR) Act of 2022',
    subtitle: 'Holding corporate packaging producers accountable and establishing recovery frameworks.',
    durationOrReadTime: '5 min read',
    badge: 'Pillar 1: Corporate Accountability',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    articleUrl: 'https://lawphil.net/statutes/repacts/ra2022/ra_11898_2022.html',
    sourceName: 'The Lawphil Project / Philippine Laws (RA 11898 EPR Act)',
    summary: 'Understand how the EPR Act of 2022 amends RA 9003 to oblige large brand enterprises to take financial and operational responsibility for their plastic packaging footprint throughout its lifecycle.',
    content: [
      'Republic Act No. 11898 institutionalizes Extended Producer Responsibility (EPR) in the Philippines, amending Republic Act 9003 to confront plastic pollution directly at the industrial source.',
      'Obliged Enterprises (manufacturers, brand owners, and importers with total assets exceeding ₱100 million) are legally required to establish verifiable recovery programs for their flexible, rigid, and single-use plastic packaging.',
      'Under the EPR framework, companies must partner with local government units (LGUs), barangay Materials Recovery Facilities (MRFs), and accredited waste collectors to divert plastic packaging from water bodies and landfills.',
      'National recovery targets scale up progressively from 20% to 80% diversion. Through SABTRACK 3.0, Barangay Sabang positions community sorting and collection telemetry to interface transparently with municipal and national EPR audit registers.'
    ],
    keyTakeaways: [
      'RA 11898 obliges large brand owners to recover and recycle post-consumer plastic packaging.',
      'Covers flexible sachets, rigid plastics, multilayer laminates, and polystyrene packaging.',
      'Barangay Sabang collection data helps verify local diversion for national EPR compliance registries.'
    ],
  },
  {
    id: 'article-open-burning-health',
    category: 'SEGREGATION',
    type: 'article',
    title: 'Health Hazards of Open Burning (Pagsisiga) & Clean Air Act (RA 8749)',
    subtitle: 'Respiratory risks of dioxins, fine particulates (PM2.5), and legal penalties under environmental law.',
    durationOrReadTime: '4 min read',
    badge: 'Pillar 1: Public Health & Clean Air',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
    articleUrl: 'https://lawphil.net/statutes/repacts/ra1999/ra_8749_1999.html',
    sourceName: 'The Lawphil Project / Philippine Laws (RA 8749 Clean Air Act)',
    summary: 'A critical public health guide explaining why burning dry leaves, plastics, and household refuse is outlawed under both RA 9003 and the Philippine Clean Air Act of 1999.',
    content: [
      'Open burning of domestic garbage and yard waste—locally known as "pagsisiga"—remains one of the most hazardous mispractices in residential communities, producing hazardous smoke plumes at ground level.',
      'Combusting plastics, food packaging, and chemically treated timber releases persistent organic pollutants (POPs) including dioxins, furans, carbon monoxide, and PM2.5 particulates directly into neighboring homes.',
      'Prolonged smoke exposure severely triggers asthma attacks, chronic bronchitis, cardiovascular stress, and developmental risks for infants, pregnant mothers, and senior citizens.',
      'Both Section 48 of Republic Act 9003 and Section 20 of Republic Act 8749 (Philippine Clean Air Act) strictly outlaw open burning across urban and rural barangays, authorizing barangay citation tickets and police fines against violators.'
    ],
    keyTakeaways: [
      'Open burning (pagsisiga) releases carcinogenic dioxins, furans, and fine particulate matter (PM2.5).',
      'Severely impacts vulnerable neighbors, infants, and residents with asthma and COPD.',
      'Prohibited by both RA 9003 and RA 8749; compost dried leaves instead of burning them.'
    ],
  },
  {
    id: 'article-ewaste-hazardous-safety',
    category: 'SEGREGATION',
    type: 'article',
    title: 'Electronic Waste (E-Waste) & Household Hazardous Materials Protocol',
    subtitle: 'Safe handling of lithium batteries, fluorescent bulbs, broken glass, and toxic chemicals.',
    durationOrReadTime: '5 min read',
    badge: 'Pillar 2: Hazardous Waste Stream',
    badgeColor: 'bg-red-100 text-red-800 border-red-300',
    articleUrl: 'https://lawphil.net/statutes/repacts/ra1990/ra_6969_1990.html',
    sourceName: 'The Lawphil Project / Philippine Laws (RA 6969 Toxic Substances & Hazardous Waste Act)',
    summary: 'Comprehensive household safety protocols for identifying, storing, and safely turning in toxic chemicals, busted fluorescent lamps, and lithium batteries to protect sanitation workers and groundwater.',
    content: [
      'Special and hazardous wastes constitute a small percentage of household output by weight, but pose the greatest catastrophic risks of toxic leaching, chemical poisoning, and landfill fires.',
      'Busted Fluorescent Lamps (CFLs and linear tubes) contain pressurized elemental mercury vapor. If broken in regular garbage bags, mercury vapors contaminate ambient air and can cause neurological trauma to garbage collectors.',
      'Lithium-ion and alkaline batteries can ignite garbage trucks or landfill compactors under compression. Always insulate battery terminals with non-conductive electrical tape before bringing them to special waste drives.',
      'Under Barangay Sabang safety rules, hazardous wastes must never be mixed with curbside trash bags. Bring items directly to the Barangay MRF Special Waste Chamber or the first-Saturday drop-off station.'
    ],
    keyTakeaways: [
      'Never place batteries, CFL tubes, paint cans, or expired medicines into curbside garbage bags.',
      'Tape battery contacts with electrical tape to eliminate friction fires in collection vehicles.',
      'Surrender hazardous waste directly to the Barangay Sabang MRF or scheduled special collection drives.'
    ],
  },
  {
    id: 'article-mrf-circular-economy',
    category: 'SUSTAINABLE_DEV',
    type: 'article',
    title: 'Materials Recovery Facility (MRF) Operations & Circular Economy in Lipa City',
    subtitle: 'How Barangay Sabang processes community recyclables, organic compost, and circular trade.',
    durationOrReadTime: '5 min read',
    badge: 'Pillar 3: Circular Economy',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-300',
    articleUrl: 'https://nswmc.emb.gov.ph/',
    sourceName: 'National Solid Waste Management Commission (NSWMC) MRF Operations Portal',
    summary: 'Discover the inner workings of the Barangay Sabang Materials Recovery Facility (MRF), its circular sorting lines, community organic soil production, and partnerships with local junk shops and recyclers.',
    content: [
      'Section 32 of Republic Act 9003 mandates the establishment of a Materials Recovery Facility (MRF) in every barangay or cluster of contiguous barangays to receive, sort, and process waste.',
      'The Sabang MRF functions as the circular nerve center of our community, diverting over 45% of solid waste away from the Lipa City municipal sanitary landfill through rigorous secondary sorting.',
      'Sorted organic kitchen scraps and yard trimmings are converted into high-grade compost used in community vegetable gardens, urban greening, and school agro-ecological plots.',
      'Cleaned plastics, corrugated boxes, and metals are weighed, bundled, and channeled directly to certified recycling processors and junk shop cooperatives, generating sustainable civic revenue.'
    ],
    keyTakeaways: [
      'Barangay MRF diverts substantial waste volumes from landfills through secondary recovery.',
      'Organic fractions become nutrient-rich compost distributed for community food gardens.',
      'Source-separated clean recyclables support local green livelihood cooperatives.'
    ],
  },
];

/**
 * CITIZEN ACTION CHECKLIST
 * Practical everyday habits for Barangay Sabang residents
 */
// Everyday waste reduction habits and proper bin preparation checklist for residents.
const CITIZEN_ACTION_CHECKLIST = [
  {
    id: 'drain-liquids',
    icon: Droplets,
    badge: 'Step 1: Preparation',
    title: 'Drain All Liquids First',
    desc: 'Drain residual soups, gravies, and oils from food waste before bagging into green biodegradable bins to prevent foul leachate and maggot breeding.',
  },
  {
    id: 'rinse-dry',
    icon: CheckCircle2,
    badge: 'Step 2: Cleanliness',
    title: 'Banlawan at Patuyuin (Rinse & Dry)',
    desc: 'Rinse plastic soda bottles, aluminum beverage cans, and milk boxes with recycled water and let dry before placing in the blue recycling bin.',
  },
  {
    id: 'flatten-boxes',
    icon: Package,
    badge: 'Step 3: Space Saver',
    title: 'Flatten Cardboard & Crush Bottles',
    desc: 'Flatten corrugated boxes and compress plastic bottles to save 70% bin capacity and maximize collection truck payload efficiency.',
  },
  {
    id: 'time-discipline',
    icon: Clock,
    badge: 'Step 4: Timing',
    title: 'Strict 30-Minute Placement Window',
    desc: 'Bring covered bins outside strictly 30 minutes before your assigned Purok truck window. Never leave bins outside overnight.',
  },
  {
    id: 'hazardous-isolation',
    icon: AlertTriangle,
    badge: 'Step 5: Safety First',
    title: 'Isolate Batteries & Busted Glass',
    desc: 'Wrap broken glass securely in cardboard and insulate battery terminals with tape. Bring them to the Barangay MRF on Special Waste Saturdays.',
  },
  {
    id: 'compost-leaves',
    icon: Flame,
    badge: 'Step 6: Zero Smoke',
    title: 'Compost Leaves Instead of Siga',
    desc: 'Do not burn yard trimmings or dried leaves. Layer them with kitchen scraps in a backyard compost pit to create free organic fertilizer.',
  },
];

/**
 * FREQUENTLY ASKED CIVIC QUESTIONS (FAQs)
 */
const CIVIC_FAQS = [
  {
    q: 'Why does Barangay Sabang enforce the strict "No Segregation, No Collection" rule?',
    a: 'Under Section 21 and Section 48 of Republic Act 9003, local governments and waste collectors are legally prohibited from collecting unsegregated waste. Mixing organic and recyclable waste causes contamination, generates greenhouse gases in landfills, and increases municipal trucking costs. Barangay collection crews will decline mixed bags and issue non-compliance notices.',
  },
  {
    q: 'What should I do if my garbage was skipped during the scheduled truck round?',
    a: 'First, check if your bags were placed outside within your assigned Purok morning collection window. Second, inspect if the bag contained mixed or prohibited items (e.g., plastics mixed with food scraps or uninsulated batteries). Correct any segregation issues and set the covered bin outside on your next designated collection day.',
  },
  {
    q: 'Can animal feces and cat litter be placed in the Green Biodegradable bin?',
    a: 'No. Pet feces and animal litter carry pathogenic bacteria, roundworm parasites, and toxoplasmosis organisms that are not eradicated by standard aerobic composting. Always wrap animal waste securely in sealed bags and dispose of it exclusively in the Black (Residual) bin.',
  },
  {
    q: 'Why is open burning (pagsisiga) outlawed even inside my private yard?',
    a: 'Open burning is illegal under both RA 9003 (Section 48) and the Philippine Clean Air Act (RA 8749, Section 20). Smoke from burning yard trimmings and plastics releases carcinogenic dioxins, furans, and fine particulates (PM2.5) that drift into neighbors\' homes and trigger severe respiratory attacks in children and seniors. Violations carry official barangay citation tickets.',
  },
  {
    q: 'Where and when can I surrender busted fluorescent lamps (CFLs) and old electronics?',
    a: 'Never dispose of fluorescent bulbs, lithium batteries, or electronic waste in domestic trash bags as they contain toxic mercury or ignite vehicle fires. Surrender them directly to the Barangay Sabang Materials Recovery Facility (MRF) Hazardous Waste Chamber or during the first-Saturday special waste collection drive.',
  },
  {
    q: 'How do residents earn and redeem SAB-Points through SABTRACK 3.0?',
    a: 'Residents earn SAB-Points by verifying household waste segregation compliance, surrendering sorted recyclables and verified eco-bricks at the Barangay MRF, reporting environmental infractions (such as illegal dumpings or open burning), and completing educational modules. Accumulated SAB-Points can be redeemed for organic fertilizer, seedling kits, and municipal fee discounts.',
  },
];

/**
 * STANDARD WASTE CLASSIFICATION & SEGREGATION (Pillar 2)
 */
// 4-stream color-coded container guidelines pursuant to RA 9003 and municipal standards.
const SEGREGATION_BINS = [
  {
    id: 'biodegradable',
    title: 'Biodegradable (Nabubulok) - Green',
    subtitle: 'Food waste, scraps & garden trim',
    colorClass: 'border-emerald-500 bg-emerald-50/70 text-emerald-950',
    headerBadge: 'bg-emerald-600 text-white',
    icon: Leaf,
    ruleNotice: 'Golden Rule: Must be drained of excess liquid and kept tightly covered.',
    pickupDays: 'Mon, Wed, Fri (6:00 AM - 10:00 AM)',
    allowed: [
      'Food waste & leftover rice/meals',
      'Fruit and vegetable peels & trimmings',
      'Fish, chicken & meat scraps',
      'Crushed eggshells & coffee grounds',
      'Fallen leaves, grass cuttings & garden trim',
    ],
    notAllowed: [
      'Single-use plastic bags & candy wrappers',
      'Disposable diapers & sanitary napkins',
      'Pet feces, litter & veterinary waste',
      'Excess soup, cooking oils & chemical liquids',
    ],
  },
  {
    id: 'recyclable',
    title: 'Recyclables (Maaaring I-recycle) - Blue',
    subtitle: 'Clean plastic, paper, cardboard, glass & metal',
    colorClass: 'border-blue-500 bg-blue-50/70 text-blue-950',
    headerBadge: 'bg-blue-600 text-white',
    icon: Recycle,
    ruleNotice: 'Golden Rule: Clean, Dry, and Empty (Banlawan at Patuyuin) before storage.',
    pickupDays: 'Tues & Sat (8:00 AM - 12:00 PM)',
    allowed: [
      'PET mineral water & soda bottles (rinsed & crushed)',
      'Clean glass containers & unbroken jars',
      'Aluminum beverage cans & tin food cans',
      'Clean corrugated cardboard boxes & cartons',
      'Clean dry white paper, magazines & newspapers',
    ],
    notAllowed: [
      'Greasy pizza boxes & oil-stained paper',
      'Broken mirror glass or window panes',
      'Multi-layer foil snack sachets',
      'Styrofoam food containers',
    ],
  },
  {
    id: 'residual',
    title: 'Residual Waste (Di-Nabubulok) - Black',
    subtitle: 'Non-recyclable wrappers & sanitary waste',
    colorClass: 'border-slate-500 bg-slate-50/80 text-slate-900',
    headerBadge: 'bg-slate-800 text-white',
    icon: AlertTriangle,
    ruleNotice: 'Notice: Non-recyclable items for sanitary disposal; wrap securely.',
    pickupDays: 'Thursday (7:00 AM - 11:00 AM)',
    allowed: [
      'Single-use coffee, shampoo & seasoning sachets',
      'Snack, biscuit & candy plastic wrappers',
      'Damaged plastic slippers & worn-out rags',
      'Used sanitary napkins & baby diapers (wrapped)',
      'Soiled plastic films & disposable cutlery',
    ],
    notAllowed: [
      'Biodegradable organic vegetable scraps',
      'Clean recyclable bottles and aluminum cans',
      'Lead-acid or lithium-ion batteries',
      'Fluorescent bulbs or broken glass',
    ],
  },
  {
    id: 'special',
    title: 'Special / Hazardous (Mapanganib) - Red',
    subtitle: 'E-waste, chemical containers & toxic items',
    colorClass: 'border-rose-500 bg-rose-50/70 text-rose-950',
    headerBadge: 'bg-rose-700 text-white',
    icon: ShieldCheck,
    ruleNotice: 'Safety Precaution: Strictly prohibited in regular garbage collection! Bring directly to Barangay MRF or scheduled special drop-off stations.',
    pickupDays: 'Barangay MRF Drop-Off / 1st Saturday Special Drive',
    allowed: [
      'Busted fluorescent bulbs & CFL light tubes',
      'Vehicle & dry-cell household batteries',
      'Household electronics & cords (e-waste)',
      'Empty aerosol cans, paint cans & varnish tins',
      'Expired medicines & pharmaceutical vials',
    ],
    notAllowed: [
      'Regular household kitchen waste',
      'Unbagged mixing with curbside garbage',
      'Dumping down sink drains, storm gutters or creeks',
    ],
  },
];

function parseTopicFromQuery(query: string | null): TopicCategory {
  if (!query) return 'ALL';
  const upper = query.toUpperCase();
  if (['ALL', 'VIDEOS', 'SEGREGATION', 'SUSTAINABLE_DEV', 'COMPOSTING'].includes(upper)) {
    return upper as TopicCategory;
  }
  return 'ALL';
}

// Educational portal offering video guides, regulatory articles, composting techniques, and reading timer rewards.
function AwarenessHubContent() {
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    router = useRouter();
  } catch {
    router = null;
  }
  let searchParams: URLSearchParams | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    searchParams = useSearchParams();
  } catch {
    searchParams = null;
  }

  const [educationalResources, setEducationalResources] = useState<EducationalItem[]>(() => {
    return typeof window !== 'undefined'
      ? (getAwarenessCatalog().filter((item) => item.isPublished !== false) as unknown as EducationalItem[])
      : EDUCATIONAL_RESOURCES;
  });

  useEffect(() => {
    const syncCatalog = () => {
      setEducationalResources(
        getAwarenessCatalog().filter((item) => item.isPublished !== false) as unknown as EducationalItem[]
      );
    };
    syncCatalog();
    const unsubscribe = subscribeToAwarenessUpdates(syncCatalog);
    return unsubscribe;
  }, []);

  const [selectedCategory, setSelectedCategory] = useState<TopicCategory>(() =>
    parseTopicFromQuery(searchParams?.get('topic') || null)
  );

  // Synchronize category with URL topic parameter
  const queryTopic = searchParams?.get('topic');
  useEffect(() => {
    if (queryTopic) {
      setSelectedCategory(parseTopicFromQuery(queryTopic));
    }
  }, [queryTopic]);

  const handleTopicChange = (topic: TopicCategory) => {
    setSelectedCategory(topic);
    if (router && typeof router.replace === 'function') {
      const url = topic === 'ALL' ? '/resident/awareness' : `/resident/awareness?topic=${topic}`;
      router.replace(url, { scroll: false });
    }
  };

// Colour treatment for each waste stream (selector card and detail panel).
const BIN_STYLE: Record<
  string,
  { bar: string; soft: string; text: string; border: string; solid: string; ring: string }
> = {
  biodegradable: { bar: 'bg-emerald-500', soft: 'bg-emerald-50', text: 'text-emerald-900', border: 'border-emerald-200', solid: 'bg-emerald-600', ring: 'ring-emerald-500' },
  recyclable: { bar: 'bg-sky-500', soft: 'bg-sky-50', text: 'text-sky-900', border: 'border-sky-200', solid: 'bg-sky-600', ring: 'ring-sky-500' },
  residual: { bar: 'bg-slate-600', soft: 'bg-slate-100', text: 'text-slate-900', border: 'border-slate-300', solid: 'bg-slate-700', ring: 'ring-slate-500' },
  special: { bar: 'bg-rose-500', soft: 'bg-rose-50', text: 'text-rose-900', border: 'border-rose-200', solid: 'bg-rose-600', ring: 'ring-rose-500' },
};

// Colour treatment for each guide category.
const CATEGORY_STYLE: Record<string, { box: string; chip: string; bar: string }> = {
  VIDEOS: { box: 'bg-sky-100 text-sky-700', chip: 'bg-sky-50 text-sky-800', bar: 'bg-sky-500' },
  SEGREGATION: { box: 'bg-emerald-100 text-emerald-700', chip: 'bg-emerald-50 text-emerald-800', bar: 'bg-emerald-500' },
  SUSTAINABLE_DEV: { box: 'bg-violet-100 text-violet-700', chip: 'bg-violet-50 text-violet-800', bar: 'bg-violet-500' },
  COMPOSTING: { box: 'bg-amber-100 text-amber-700', chip: 'bg-amber-50 text-amber-800', bar: 'bg-amber-500' },
};

const TOPIC_TABS: { key: TopicCategory; label: string; icon: React.ElementType }[] = [
  { key: 'ALL', label: 'All topics', icon: Globe },
  { key: 'VIDEOS', label: 'Watch & learn', icon: Video },
  { key: 'SEGREGATION', label: 'Waste segregation', icon: Recycle },
  { key: 'SUSTAINABLE_DEV', label: 'SDGs & RA 9003', icon: Sparkles },
  { key: 'COMPOSTING', label: 'Home composting', icon: Leaf },
];

// Splits "Biodegradable (Nabubulok) - Green" into its parts for the selector cards.
function parseBinTitle(title: string) {
  const [name, color = ''] = title.split(' - ');
  const local = name.match(/\(([^)]+)\)/)?.[1] ?? '';
  return { main: name.replace(/\s*\([^)]*\)/, '').trim(), local, color };
}

// Splits "Step 1: Preparation" into its number and label.
function parseStep(badge: string) {
  const m = badge.match(/Step\s+(\d+):\s*(.+)/i);
  return m ? { n: m[1], label: m[2] } : { n: '', label: badge };
}

export default function AwarenessHubPage() {
  const [selectedCategory, setSelectedCategory] = useState<TopicCategory>('ALL');
  const [selectedBinId, setSelectedBinId] = useState<string>(SEGREGATION_BINS[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModalItem, setActiveModalItem] = useState<EducationalItem | null>(null);
  const [activeFeaturedVideoIndex, setActiveFeaturedVideoIndex] = useState(0);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const [readingStatus, setReadingStatus] = useState<ArticleReadingStatus | null>(null);
  const [readingStatusError, setReadingStatusError] = useState<string | null>(null);
  const [readingError, setReadingError] = useState<string | null>(null);
  const [readingSession, setReadingSession] = useState<ArticleReadingSession | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [reachedArticleEnd, setReachedArticleEnd] = useState(false);
  const [completionResult, setCompletionResult] = useState<ArticleReadingCompletion | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  const [refreshedPoints, setRefreshedPoints] = useState<number | null>(null);
  const openedArticleId = useRef<string | null>(null);
  const articleContentRef = useRef<HTMLDivElement | null>(null);

  // Continuous auto-points counting state
  const [secondsLeft, setSecondsLeft] = useState(45);
  const [isPaused, setIsPaused] = useState(false);
  const [resourcePointsMap, setResourcePointsMap] = useState<Record<string, number>>({});
  const [heartbeatToast, setHeartbeatToast] = useState<string | null>(null);
  const isHeartbeatingRef = useRef(false);

  const activeModalItemRef = useRef<EducationalItem | null>(activeModalItem);
  activeModalItemRef.current = activeModalItem;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const resourcePointsMapRef = useRef(resourcePointsMap);
  resourcePointsMapRef.current = resourcePointsMap;

  // Loads current educational reading rewards status and cached point tallies on mount.
  useEffect(() => {
    let active = true;
    getArticleReadingStatus()
      .then((status) => {
        if (active) {
          setReadingStatus(status);
          setReadingStatusError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const reason = error instanceof Error ? `: ${error.message}` : '';
          setReadingStatusError(`Unable to load article reading status${reason}`);
        }
      });

    getAwarenessStatus()
      .then((awareness) => {
        if (active && awareness?.resource_points) {
          setResourcePointsMap(awareness.resource_points);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const triggerHeartbeat = useCallback(async (resourceId: string) => {
    if (isHeartbeatingRef.current) return;
    const currentPts = resourcePointsMapRef.current[resourceId] ?? 0;
    if (currentPts >= 5) return;

    isHeartbeatingRef.current = true;
    try {
      const res = await submitAwarenessHeartbeat(resourceId);
      if (res.status === 'AWARDED') {
        setResourcePointsMap((prevMap) => ({
          ...prevMap,
          [resourceId]: res.points_earned,
        }));
        setHeartbeatToast(`+${res.points_awarded} SAB-Point earned! (${res.points_earned} / 5 pts)`);
        getMyPointsSummary()
          .then((summary) => {
            setRefreshedPoints(summary.total_points);
          })
          .catch(() => {});
        setReadingStatus((curr) =>
          curr ? { ...curr, awards_today: res.daily_points_today } : curr
        );
      } else if (res.status === 'RESOURCE_CAP_REACHED') {
        setResourcePointsMap((prevMap) => ({
          ...prevMap,
          [resourceId]: 5,
        }));
        setHeartbeatToast('Resource Mastered! 5 / 5 SAB-Points earned.');
      } else if (res.status === 'DAILY_LIMIT_REACHED') {
        setHeartbeatToast("Today's 20-point daily limit reached. Resets at midnight.");
      }
    } catch (err: unknown) {
      console.error('Awareness heartbeat error:', err);
      const msg = err instanceof Error ? err.message : 'Unable to record awareness point.';
      setHeartbeatToast(`Point recording error: ${msg}`);
    } finally {
      isHeartbeatingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!activeModalItem) {
      return;
    }

    if (openedArticleId.current === activeModalItem.id) {
      return;
    }
    openedArticleId.current = activeModalItem.id;

    setReadingSession(null);
    setElapsedSeconds(0);
    setSecondsLeft(45);
    setIsPaused(false);
    setHeartbeatToast(null);
    setReadingError(null);

    let active = true;
    openArticleReading(activeModalItem.id)
      .then((session) => {
        if (active) {
          setReadingSession(session);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeModalItem]);

  useEffect(() => {
    if (!activeModalItem || isPaused) {
      return;
    }

    const currentPts = resourcePointsMap[activeModalItem.id] ?? 0;
    if (currentPts >= 5) {
      return;
    }

    let countdown = 45;
    setSecondsLeft(45);

    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      countdown -= 1;
      if (countdown <= 0) {
        countdown = 45;
        setSecondsLeft(45);
        void triggerHeartbeat(activeModalItem.id);
      } else {
        setSecondsLeft(countdown);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeModalItem?.id, isPaused, (resourcePointsMap[activeModalItem?.id ?? ''] ?? 0) >= 5, triggerHeartbeat]);

  useEffect(() => {
    if (!heartbeatToast) return;
    const t = window.setTimeout(() => {
      setHeartbeatToast(null);
    }, 4500);
    return () => window.clearTimeout(t);
  }, [heartbeatToast]);

  const openResource = (item: EducationalItem) => {
    setActiveModalItem(item);
  };

  const closeResource = () => {
    setActiveModalItem(null);
    openedArticleId.current = null;
    setReadingSession(null);
    setElapsedSeconds(0);
    setSecondsLeft(45);
    setIsPaused(false);
    setHeartbeatToast(null);
    setCompletionResult(null);
    setReadingError(null);
  };

  const handleArticleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.scrollTop + element.clientHeight >= element.scrollHeight - 1) {
      setReachedArticleEnd(true);
    }
  };

  const refreshAfterCompletion = async (result: ArticleReadingCompletion) => {
    if (result.status === 'AWARDED' || result.status === 'ALREADY_READ') {
      setReadingStatus((current) =>
        current
          ? {
              ...current,
              awards_today: result.awards_today,
              completed_article_ids: Array.from(
                new Set([...current.completed_article_ids, result.article_id])
              ),
            }
          : current
      );
    } else {
      setReadingStatus((current) =>
        current ? { ...current, awards_today: result.awards_today } : current
      );
    }

    try {
      const [status, pointsSummary] = await Promise.all([
        getArticleReadingStatus(),
        getMyPointsSummary(),
      ]);
      setReadingStatus(status);
      setRefreshedPoints(pointsSummary.total_points);
    } catch (error: unknown) {
      setReadingError(
        error instanceof Error
          ? `The reading result was recorded, but points could not be refreshed: ${error.message}`
          : 'The reading result was recorded, but points could not be refreshed.'
      );
    }
  };

  const handleMarkAsRead = async () => {
    const sessionId = readingSession?.session_id;
    if (!sessionId || isCompleting) {
      return;
    }

    setIsCompleting(true);
    setReadingError(null);
    try {
      const result = await completeArticleReading(sessionId);
      setCompletionResult(result);
      if (result.status === 'DAILY_LIMIT_REACHED') {
        setReadingSession(null);
      }
      await refreshAfterCompletion(result);
    } catch (error: unknown) {
      setReadingError(
        error instanceof Error ? error.message : 'Unable to submit article reading completion.'
      );
    } finally {
      setIsCompleting(false);
    }
  };

  const currentFeaturedVideo = VERIFIED_VIDEOS[activeFeaturedVideoIndex];

  const filteredResources = educationalResources.filter((item) => {
    const matchesCategory =
      selectedCategory === 'ALL' || item.category === selectedCategory;
    const matchesSearch =
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.subtitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.summary.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const dailyPts = readingStatus?.awards_today ?? 0;
  const dailyLimit = readingStatus?.daily_limit ?? 20;
  const dailyPct = Math.min(100, Math.round((dailyPts / dailyLimit) * 100));
  const selectedBin = SEGREGATION_BINS.find((b) => b.id === selectedBinId) ?? SEGREGATION_BINS[0];
  const binStyle = BIN_STYLE[selectedBin.id] ?? BIN_STYLE.residual;
  const SelectedBinIcon = selectedBin.icon;
  const modalPts = activeModalItem ? Math.min(5, resourcePointsMap[activeModalItem.id] ?? 0) : 0;
  const modalMastered = modalPts >= 5;
  const showVideos = (selectedCategory === 'ALL' || selectedCategory === 'VIDEOS') && !searchQuery;
  const showSegregation = selectedCategory === 'ALL' || selectedCategory === 'SEGREGATION';

  return (
    <div className={`${display.variable} space-y-5`}>
      {/* ============ Hero ============ */}
      <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#0b5d3f] via-[#0a6b48] to-[#0f5a52] p-5 text-white shadow-[0_24px_60px_-28px_rgba(6,78,59,0.65)] sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[26rem] w-[26rem] rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-10 -top-10 h-[17rem] w-[17rem] rounded-full border border-white/10" />
        <BookOpen className="pointer-events-none absolute -right-4 top-4 h-44 w-44 rotate-12 text-white/[0.05]" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 h-60 w-60 rounded-full bg-[#b6f23a]/10 blur-3xl" />

        <div className="relative z-10 grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 lg:col-span-7">
            <p className="text-sm font-medium text-emerald-50/75">
              Civic environmental education for Barangay Sabang, Lipa City
            </p>
            <h1 className={`${D} mt-1 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl`}>
              AwarenessHub
            </h1>
            <p className={`${D} mt-0.5 text-lg font-bold text-[#d5fb8a] sm:text-xl`}>
              Waste, SDGs &amp; climate action
            </p>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-emerald-50/85">
              Learn what Republic Act 9003 asks of every household: how to segregate at source, when to put bins
              out, and how to start zero-waste habits at home.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <Scale className="h-3.5 w-3.5 text-[#d5fb8a]" />
                RA 9003 legal mandate
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <Recycle className="h-3.5 w-3.5 text-[#d5fb8a]" />
                No segregation, no collection
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold">
                <Video className="h-3.5 w-3.5 text-[#d5fb8a]" />
                Verified video catalog
              </span>
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Awareness Hub: Waste, SDGs &amp; Climate Action
          </h1>

          <p className="text-xs sm:text-sm text-emerald-100/95 leading-relaxed max-w-2xl">
            Welcome to the SABTRACK Awareness Hub Content Engine. Educating our community on Republic Act 9003, mandatory waste segregation at source, collection schedule discipline, and practical zero-waste living.
          </p>

          <div className="space-y-1 text-xs text-emerald-100/95" aria-live="polite">
            <p>Earn 1 SAB-Point automatically every 45 seconds of active reading or watching.</p>
            <p>Earn up to 5 points per guide, with a daily awareness limit of 20 points.</p>
            {readingStatus && (
              <p className="font-semibold">
                Today&apos;s article awards: {readingStatus.awards_today} / {readingStatus.daily_limit}
          {/* Points you can earn by learning */}
          <div className="rounded-3xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur-sm lg:col-span-5" aria-live="polite">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-emerald-50/80">SAB-Points earned today</p>
                <p className={`${D} mt-0.5 text-4xl font-extrabold leading-none tabular-nums`}>
                  {readingStatus ? dailyPts : '–'}
                  <span className="ml-1 text-lg font-bold text-emerald-50/60">/ {dailyLimit}</span>
                </p>
              </div>
              <Trophy className="h-9 w-9 text-[#b6f23a]" aria-hidden="true" />
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-black/20"
              role="progressbar"
              aria-valuenow={dailyPts}
              aria-valuemin={0}
              aria-valuemax={dailyLimit}
              aria-label="Daily awareness points"
            >
              <div className="h-full rounded-full bg-[#b6f23a] transition-all duration-700" style={{ width: `${dailyPct}%` }} />
            </div>
            <ul className="mt-4 space-y-2 text-sm text-emerald-50/90">
              <li className="flex items-center gap-2.5">
                <Timer className="h-4 w-4 shrink-0 text-[#d5fb8a]" />
                1 point every 45 seconds of active reading or watching
              </li>
              <li className="flex items-center gap-2.5">
                <Target className="h-4 w-4 shrink-0 text-[#d5fb8a]" />
                Up to 5 points per guide
              </li>
            </ul>
            {readingStatusError && (
              <p role="alert" className="mt-3 rounded-xl bg-amber-300/15 px-3 py-2 text-sm text-amber-100">
                {readingStatusError}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ============ Four pillars ============ */}
      <section aria-labelledby="pillars-title" className="space-y-3">
        <div className="px-1">
          <h2 id="pillars-title" className={`${D} text-xl font-extrabold tracking-tight text-[#082f23]`}>
            Four things every household should know
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Barangay Sabang&apos;s solid waste rules, based on Philippine environmental law.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Scale,
              box: 'bg-emerald-100 text-emerald-700',
              title: 'RA 9003 & local law',
              body: (
                <>
                  Segregation at source is required. Under the{' '}
                  <strong className="font-semibold text-slate-800">&ldquo;No Segregation, No Collection&rdquo;</strong>{' '}
                  policy, open burning (<em>pagsisiga</em>) and illegal dumping are fined.
                </>
              ),
            },
            {
              icon: Recycle,
              box: 'bg-sky-100 text-sky-700',
              title: 'Four waste streams',
              body: (
                <>
                  Green (Nabubulok), Blue (Nareresiklo), Black (Residual) and Red (Special or hazardous). Always{' '}
                  <strong className="font-semibold text-slate-800">&ldquo;Banlawan at Patuyuin&rdquo;</strong>.
                </>
              ),
            },
            {
              icon: Calendar,
              box: 'bg-amber-100 text-amber-700',
              title: 'Schedule discipline',
              body: (
                <>
                  Put bins out <strong className="font-semibold text-slate-800">only</strong> on your Purok&apos;s
                  collection day and window. Garbage left overnight gets torn open by stray animals.
                </>
              ),
            },
            {
              icon: Leaf,
              box: 'bg-teal-100 text-teal-700',
              title: 'Reduce at home',
              body: <>Compost raw kitchen scraps in a container or backyard pit, and make eco-bricks from wrappers that can&apos;t be recycled.</>,
            },
          ].map(({ icon: Icon, box, title, body }) => (
            <div key={title} className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <span className={cn('flex h-10 w-10 items-center justify-center rounded-2xl', box)}>
                <Icon className="h-5 w-5" />
              </span>
              <h3 className={`${D} mt-3 text-base font-bold text-[#082f23]`}>{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ============ Filter and search ============ */}
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Topic categories">
          {TOPIC_TABS.map(({ key, label, icon: Icon }) => {
            const active = selectedCategory === key;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={selectedCategory === key}
                onClick={() => handleTopicChange(key as TopicCategory)}
                aria-selected={active}
                onClick={() => setSelectedCategory(key)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors',
                  active ? 'bg-[#0b5d3f] text-white' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                )}
              >
                <Icon className={cn('h-4 w-4', active && 'text-[#b6f23a]')} />
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search guides"
            aria-label="Search guides"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-[#f4f8f5] py-2.5 pl-9 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ============ Video catalog ============ */}
      {showVideos && (
        <section aria-labelledby="videos-title" className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="videos-title" className={`${D} text-xl font-extrabold tracking-tight text-[#082f23]`}>
                Watch and learn
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Video guides checked by the SABTRACK Environmental Council.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 sm:self-auto">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Verified educational media
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Player and description */}
            <div className="space-y-4 lg:col-span-8">
              <div className="relative aspect-video overflow-hidden rounded-2xl bg-slate-900 shadow-md ring-1 ring-emerald-900/10">
                <iframe
                  key={currentFeaturedVideo.embedUrl}
                  title={currentFeaturedVideo.title}
                  src={`${currentFeaturedVideo.embedUrl}?rel=0`}
                  className="h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>

              <div>
                <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  {currentFeaturedVideo.topic}
                </span>
                <h3 className={`${D} mt-2 text-xl font-bold leading-snug text-[#082f23]`}>
                  {currentFeaturedVideo.title}
                </h3>
                <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-slate-600">
                  {currentFeaturedVideo.summary}
                </p>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  <a
                    href={currentFeaturedVideo.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0b5d3f] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0a6b48]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Watch on YouTube
                  </a>
                  <button
                    onClick={() => {
                      const resourceMatch = EDUCATIONAL_RESOURCES.find((r) => r.id === currentFeaturedVideo.id);
                      if (resourceMatch) setActiveModalItem(resourceMatch);
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-bold text-emerald-900 transition-colors hover:bg-emerald-100"
                  >
                    <BookOpen className="h-4 w-4" />
                    Read the full summary
                  </button>
                </div>
              </div>
            </div>

            {/* Playlist and takeaways */}
            <div className="space-y-4 lg:col-span-4">
              <div>
                <h3 className="mb-2 px-1 text-sm font-bold text-slate-700">Playlist</h3>
                <ul className="space-y-2">
                  {VERIFIED_VIDEOS.map((vid, idx) => {
                    const active = activeFeaturedVideoIndex === idx;
                    return (
                      <li key={vid.id}>
                        <button
                          onClick={() => setActiveFeaturedVideoIndex(idx)}
                          aria-current={active}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors',
                            active
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-slate-200 bg-white hover:border-emerald-200 hover:bg-emerald-50/50'
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                              active ? 'bg-[#0b5d3f] text-[#b6f23a]' : 'bg-slate-100 text-slate-500'
                            )}
                          >
                            <Play className="h-4 w-4 fill-current" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-slate-800">{vid.topic}</span>
                            <span className="block text-xs text-slate-500">{vid.durationOrReadTime}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="rounded-2xl bg-[#f4f8f5] p-4">
                <h3 className="text-sm font-bold text-[#082f23]">What you&apos;ll learn</h3>
                <ul className="mt-2 space-y-2 text-sm text-slate-700">
                  {currentFeaturedVideo.keyTakeaways.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-1 flex flex-wrap gap-2.5">
                <a
                  href={currentFeaturedVideo.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-semibold bg-civic-forest text-white shadow-soft-raised hover:bg-civic-forestHover transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                  Watch on YouTube
                </a>

                <button
                  onClick={() => {
                    const resourceMatch = educationalResources.find(
                      (r) => r.id === currentFeaturedVideo.id
                    );
                    if (resourceMatch) setActiveModalItem(resourceMatch);
                  }}
                  className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-civic-forest border border-emerald-200 hover:bg-emerald-100 transition-colors shadow-soft-raised"
                >
                  <BookOpen className="w-3.5 h-3.5 mr-1.5" />
                  Read Full Synopsis
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ============ Daily checklist ============ */}
      {showSegregation && (
        <section aria-labelledby="habits-title" className="space-y-3">
          <div className="px-1">
            <h2 id="habits-title" className={`${D} text-xl font-extrabold tracking-tight text-[#082f23]`}>
              Your daily checklist
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Six habits that keep our streets clean and pest-free, and keep your household compliant with RA 9003.
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CITIZEN_ACTION_CHECKLIST.map((habit) => {
              const Icon = habit.icon;
              const step = parseStep(habit.badge);
              return (
                <li
                  key={habit.id}
                  className="flex gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm"
                >
                  <span
                    className={`${D} flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0b5d3f] text-base font-extrabold text-[#b6f23a]`}
                  >
                    {step.n}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <Icon className="h-3.5 w-3.5" />
                      {step.label}
                    </p>
                    <h3 className={`${D} mt-1 text-base font-bold leading-snug text-[#082f23]`}>{habit.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{habit.desc}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* ============ Segregation guide ============ */}
      {showSegregation && (
        <section aria-labelledby="bins-title" className="space-y-3">
          <div className="flex flex-col gap-2 px-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="bins-title" className={`${D} text-xl font-extrabold tracking-tight text-[#082f23]`}>
                What goes in which bin
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Pick a bin to see what belongs in it, what to keep out, and when it gets collected.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 sm:self-auto">
              <Recycle className="h-3.5 w-3.5 text-emerald-600" />
              No segregation, no collection
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="tablist" aria-label="Waste streams">
            {SEGREGATION_BINS.map((bin) => {
              const s = BIN_STYLE[bin.id] ?? BIN_STYLE.residual;
              const parts = parseBinTitle(bin.title);
              const Icon = bin.icon;
              const active = bin.id === selectedBin.id;
              return (
                <button
                  key={bin.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedBinId(bin.id)}
                  className={cn(
                    'relative overflow-hidden rounded-2xl border bg-white p-4 text-left transition-all',
                    active ? `ring-2 ${s.ring} border-transparent shadow-md` : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
                  )}
                >
                  <span className={cn('absolute inset-x-0 top-0 h-1.5', s.bar)} />
                  <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl text-white', s.solid)}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className={`${D} mt-2.5 block text-base font-bold leading-tight text-[#082f23]`}>{parts.main}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {parts.local}
                    {parts.local && parts.color ? ' · ' : ''}
                    {parts.color && `${parts.color} bin`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={cn('overflow-hidden rounded-3xl border', binStyle.border, binStyle.soft)} role="tabpanel">
            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
              <div className="flex items-start gap-3">
                <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white', binStyle.solid)}>
                  <SelectedBinIcon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className={cn(D, 'text-lg font-bold leading-snug', binStyle.text)}>{selectedBin.title}</h3>
                  <p className="text-sm text-slate-600">{selectedBin.subtitle}</p>
                </div>
              </div>
              <p className="inline-flex items-start gap-2 self-start rounded-xl bg-white/80 px-3 py-2 text-sm font-semibold text-slate-800 ring-1 ring-black/5">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                {selectedBin.pickupDays}
              </p>
            </div>

            <div className="mx-5 mb-4 flex items-start gap-2.5 rounded-2xl bg-white/80 p-3.5 text-sm font-medium text-slate-800 ring-1 ring-black/5 sm:mx-6">
              <Info className={cn('mt-0.5 h-4 w-4 shrink-0', binStyle.text)} />
              {selectedBin.ruleNotice}
            </div>

            <div className="grid grid-cols-1 gap-px bg-black/5 md:grid-cols-2">
              <div className="bg-white p-5 sm:p-6">
                <h4 className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  Goes in this bin
                </h4>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {selectedBin.allowed.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-white p-5 sm:p-6">
                <h4 className="flex items-center gap-2 text-sm font-bold text-rose-800">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-100">
                    <X className="h-3 w-3" strokeWidth={3} />
                  </span>
                  Never put in this bin
                </h4>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {selectedBin.notAllowed.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" strokeWidth={2.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ============ Guides ============ */}
      <section aria-labelledby="guides-title" className="space-y-3">
        <div className="flex flex-col gap-1 px-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="guides-title" className={`${D} text-xl font-extrabold tracking-tight text-[#082f23]`}>
              Guides and tutorials
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Open a guide to read it here and earn SAB-Points while you learn.
            </p>
          </div>
          <span className="text-sm font-semibold text-slate-500">
            {filteredResources.length} {filteredResources.length === 1 ? 'guide' : 'guides'}
          </span>
        </div>

        {filteredResources.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Info className="h-6 w-6" />
            </div>
            <h3 className={`${D} text-base font-bold text-[#082f23]`}>No guides found</h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
              Try a different word, or choose &quot;All topics&quot; to see every guide.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredResources.map((item) => {
              const cat = CATEGORY_STYLE[item.category] ?? CATEGORY_STYLE.SEGREGATION;
              const TypeIcon = item.type === 'video' ? Video : BookOpen;
              const pts = Math.min(5, resourcePointsMap[item.id] ?? 0);
              const isRead = item.type === 'article' && readingStatus?.completed_article_ids.includes(item.id);
              const extHref = item.type === 'video' ? item.externalWatchUrl || item.videoUrl : item.articleUrl;
              return (
                <article
                  key={item.id}
                  className="group relative flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm transition-shadow hover:shadow-md"
                >
                  <span className={cn('h-1.5 w-full', cat.bar)} />
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn('inline-flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', cat.chip)}>
                        <TypeIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.badge}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {item.durationOrReadTime}
                      </span>
                    </div>

                    <h3 className={`${D} mt-3 text-lg font-bold leading-snug text-[#082f23]`}>{item.title}</h3>
                    <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-600">{item.summary}</p>

                    {item.sourceName && (
                      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                        <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span className="truncate">{item.sourceName}</span>
                      </p>
                    )}

                    <div className="mt-auto pt-4">
                      <div className="mb-3 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#b6f23a] transition-all"
                            style={{ width: `${(pts / 5) * 100}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-slate-500">
                          {pts >= 5 ? 'Mastered' : `${pts} / 5 pts`}
                        </span>
                        {isRead && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                            Read
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button
                          onClick={() => openResource(item)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0b5d3f] px-3.5 text-sm font-bold text-white transition-colors hover:bg-[#0a6b48]"
                        >
                          {item.type === 'video' ? (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <BookOpen className="h-3.5 w-3.5" />
                          )}
                          {item.type === 'video' ? 'Watch here' : 'Read here'}
                        </button>
                        {extHref && (
                          <a
                            href={extHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${item.type === 'video' ? 'Watch video' : 'Read guide'} on the original site: ${item.title}`}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:underline"
                          >
                            {item.type === 'video' ? 'YouTube' : 'Original source'}
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ============ FAQ and targets ============ */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section aria-labelledby="faq-title" className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-8">
          <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="faq-title" className={`${D} flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#082f23]`}>
                <HelpCircle className="h-5 w-5 text-emerald-600" />
                Common questions
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Collection rules and citizen guidelines in Barangay Sabang, Lipa City.
              </p>
            </div>
            <span className="self-start rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 sm:self-auto">
              {CIVIC_FAQS.length} key policies
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {CIVIC_FAQS.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left"
                  >
                    <span className={cn('text-[15px] font-bold leading-snug', isOpen ? 'text-emerald-800' : 'text-slate-900')}>
                      {faq.q}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-5 w-5 shrink-0 text-slate-400 transition-transform',
                        isOpen && 'rotate-180 text-emerald-700'
                      )}
                    />
                  </button>
                  {isOpen && (
                    <p className="max-w-2xl pb-5 pr-9 text-[15px] leading-relaxed text-slate-600">{faq.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-labelledby="targets-title"
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b5d3f] to-[#082f23] p-5 text-white sm:p-6 lg:col-span-4"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#b6f23a]/10 blur-3xl" />
          <div className="relative">
            <h2 id="targets-title" className={`${D} text-xl font-extrabold leading-tight tracking-tight`}>
              Sabang&apos;s waste targets
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-emerald-50/75">
              From our 10-Year Solid Waste Management Plan, under Section 16 of RA 9003.
            </p>

            <dl className="mt-4 divide-y divide-white/10">
              {[
                { v: '≥ 45%', t: 'Landfill diversion target', d: 'Diverted through MRF recovery and home composting' },
                { v: '4 streams', t: 'Mandatory sorting', d: 'Biodegradable, recyclable, residual and hazardous' },
                { v: 'Zero', t: 'Open burning tolerance', d: 'Residential pagsisiga is banned (RA 8749)' },
                { v: 'SAB-Points', t: 'Civic rewards', d: 'Earn points for clean community sorting' },
              ].map((s) => (
                <div key={s.t} className="py-3 first:pt-0 last:pb-0">
                  <dt className={`${D} text-2xl font-extrabold leading-none text-[#b6f23a]`}>{s.v}</dt>
                  <dd className="mt-1 text-sm font-semibold">{s.t}</dd>
                  <dd className="text-sm text-emerald-50/70">{s.d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </div>

      {/* ============ Reader / video dialog ============ */}
      {activeModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#082f23]/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          {/* Floating toast when points are earned */}
          {heartbeatToast && (
            <div
              role="status"
              className="fixed left-1/2 top-6 z-[70] flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-[#082f23] px-5 py-3 text-white shadow-2xl ring-2 ring-[#b6f23a]"
            >
              <Sparkles className="h-5 w-5 shrink-0 text-[#b6f23a]" />
              <div>
                <p className="text-sm font-bold">{heartbeatToast}</p>
                {refreshedPoints !== null && (
                  <p className="text-xs text-emerald-100/80">Balance: {refreshedPoints} SAB-Points</p>
                )}
              </div>
            </div>
          )}

          <div className="relative flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            {/* Auto-earning bar, visible the whole time you read */}
            <div className="flex shrink-0 items-center justify-between gap-3 bg-[#0b5d3f] px-5 py-2.5 text-white sm:px-7">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  {!isPaused && !modalMastered && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#b6f23a] opacity-75" />
                  )}
                  <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', isPaused ? 'bg-amber-300' : 'bg-[#b6f23a]')} />
                </span>
                <span className="text-sm font-bold">
                  {modalMastered ? 'Guide mastered' : isPaused ? 'Points paused' : 'Earning SAB-Points'}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="block text-sm font-bold tabular-nums">{modalPts} / 5 pts</span>
                  <span className="block text-xs text-emerald-100/80">
                    {modalMastered ? 'All points earned' : isPaused ? 'Come back to this tab' : `+1 point in ${secondsLeft}s`}
                  </span>
                </div>
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                  <svg width="44" height="44" className="-rotate-90" aria-hidden="true">
                    <circle cx="22" cy="22" r="18" stroke="rgba(255,255,255,0.2)" strokeWidth="3.5" fill="none" />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      stroke="#b6f23a"
                      strokeWidth="3.5"
                      fill="none"
                      strokeDasharray={2 * Math.PI * 18}
                      strokeDashoffset={modalMastered ? 0 : 2 * Math.PI * 18 * (secondsLeft / 45)}
                      strokeLinecap="round"
                      className="transition-all duration-1000 ease-linear"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    {modalMastered ? (
                      <CheckCircle2 className="h-5 w-5 text-[#b6f23a]" />
                    ) : (
                      <span className="text-xs font-bold tabular-nums">{secondsLeft}s</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Scrolling article */}
            <div
              ref={articleContentRef}
              onScroll={handleArticleScroll}
              className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold',
                      (CATEGORY_STYLE[activeModalItem.category] ?? CATEGORY_STYLE.SEGREGATION).chip
                    )}
                  >
                    {activeModalItem.badge} · {activeModalItem.durationOrReadTime}
                  </span>
                  <h2 id="modal-title" className={`${D} mt-2 text-2xl font-extrabold leading-tight tracking-tight text-[#082f23]`}>
                    {activeModalItem.title}
                  </h2>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-500">{activeModalItem.subtitle}</p>
                </div>
                <button
                  onClick={closeResource}
                  aria-label="Close guide"
                  className="shrink-0 rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {activeModalItem.type === 'video' && activeModalItem.videoUrl && (
                <div className="space-y-2">
                  <div className="aspect-video overflow-hidden rounded-2xl bg-slate-900 shadow-md">
                    <iframe
                      title={activeModalItem.title}
                      src={`${activeModalItem.videoUrl}?rel=0`}
                      className="h-full w-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                  {(activeModalItem.externalWatchUrl || activeModalItem.videoUrl) && (
                    <a
                      href={activeModalItem.externalWatchUrl || activeModalItem.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Watch on YouTube
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              {/* Article text */}
              <div role="region" aria-label="Article content" className="max-w-2xl space-y-4">
                {activeModalItem.content.map((p, idx) => (
                  <p
                    key={idx}
                    className={cn(
                      idx === 0 ? 'text-lg font-medium leading-8 text-slate-800' : 'text-base leading-7 text-slate-700'
                    )}
                  >
                    {p}
                  </p>
                ))}
              </div>

              {/* Key takeaways */}
              <div className="rounded-2xl bg-[#f4f8f5] p-5">
                <h4 className={`${D} flex items-center gap-2 text-base font-bold text-[#082f23]`}>
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  Key takeaways
                </h4>
                <ul className="mt-3 space-y-2.5 text-[15px] text-slate-700">
                  {activeModalItem.keyTakeaways.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="leading-relaxed">{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Source banner for articles */}
              {activeModalItem.type === 'article' && activeModalItem.articleUrl && (
                <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-500">Verified source</p>
                    <p className="text-sm font-bold text-slate-800">
                      {activeModalItem.sourceName || 'Official external reference'}
                    </p>
                  </div>
                  <a
                    href={activeModalItem.articleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-xl bg-[#0b5d3f] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0a6b48] sm:self-auto"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Read the full source
                  </a>
                </div>
              )}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-white px-5 py-3 sm:px-8">
              <button
                onClick={closeResource}
                className="h-10 rounded-xl bg-[#0b5d3f] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0a6b48]"
              >
                Close guide
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AwarenessHubPage() {
  return (
    <Suspense
      fallback={
        <div className="neu-card p-14 text-center text-sm text-slate-400 rounded-3xl border border-slate-200/70 shadow-neu-raised">
          <BookOpen className="w-7 h-7 animate-pulse mx-auto mb-3 text-civic-forest" />
          Loading Awareness Hub...
        </div>
      }
    >
      <AwarenessHubContent />
    </Suspense>
  );
}
}
