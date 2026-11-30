/**
 * SABTRACK Awareness Hub Content Engine & Educational Catalog
 * Centralized repository and state management for educational articles, guides,
 * and verified instructional videos with persistent staff editing capabilities.
 */

export type TopicCategory =
  | 'ALL'
  | 'VIDEOS'
  | 'SEGREGATION'
  | 'SUSTAINABLE_DEV'
  | 'COMPOSTING';

export interface EducationalItem {
  id: string;
  category: 'VIDEOS' | 'SEGREGATION' | 'SUSTAINABLE_DEV' | 'COMPOSTING' | string;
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
  isPublished?: boolean;
  updatedAt?: string;
  isCustom?: boolean;
}

export const VERIFIED_VIDEOS = [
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

export const DEFAULT_EDUCATIONAL_RESOURCES: EducationalItem[] = [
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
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
    isPublished: true,
  },
];

const STORAGE_KEY = 'sabtrack_awareness_catalog_v2';
const EVENT_NAME = 'sabtrack:awareness_updated';

/**
 * Retrieves the active educational catalog from browser storage,
 * falling back to the default verified resources during initial load.
 */
export function getAwarenessCatalog(): EducationalItem[] {
  if (typeof window === 'undefined') {
    return DEFAULT_EDUCATIONAL_RESOURCES;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_EDUCATIONAL_RESOURCES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) {
    console.warn('Failed to parse awareness catalog from storage:', err);
  }

  return DEFAULT_EDUCATIONAL_RESOURCES;
}

/**
 * Persists the educational catalog to browser storage and broadcasts
 * an update event across active components.
 */
export function saveAwarenessCatalog(items: EducationalItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: items }));
  } catch (err) {
    console.error('Failed to save awareness catalog:', err);
  }
}

/**
 * Appends a new educational item created by staff.
 */
export function addAwarenessResource(
  item: Omit<EducationalItem, 'id'> & { id?: string }
): EducationalItem {
  const current = getAwarenessCatalog();
  const slugTitle = item.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 30);
  const newId =
    item.id ||
    (item.type === 'video'
      ? `video-custom-${slugTitle}-${Date.now().toString().slice(-4)}`
      : `article-custom-${slugTitle}-${Date.now().toString().slice(-4)}`);

  const created: EducationalItem = {
    ...item,
    id: newId,
    isPublished: item.isPublished ?? true,
    isCustom: true,
    updatedAt: new Date().toISOString(),
  };

  const updatedList = [created, ...current];
  saveAwarenessCatalog(updatedList);
  return created;
}

/**
 * Modifies an existing educational resource.
 */
export function updateAwarenessResource(
  id: string,
  updates: Partial<EducationalItem>
): EducationalItem | null {
  const current = getAwarenessCatalog();
  const index = current.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const updated: EducationalItem = {
    ...current[index],
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  const updatedList = [...current];
  updatedList[index] = updated;
  saveAwarenessCatalog(updatedList);
  return updated;
}

/**
 * Deletes or unpublishes an educational resource.
 */
export function deleteAwarenessResource(id: string): boolean {
  const current = getAwarenessCatalog();
  const filtered = current.filter((item) => item.id !== id);
  if (filtered.length === current.length) return false;
  saveAwarenessCatalog(filtered);
  return true;
}

/**
 * Resets the catalog back to the baseline verified resources.
 */
export function resetAwarenessCatalog(): EducationalItem[] {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(
      new CustomEvent(EVENT_NAME, { detail: DEFAULT_EDUCATIONAL_RESOURCES })
    );
  }
  return DEFAULT_EDUCATIONAL_RESOURCES;
}

/**
 * Helper to subscribe to catalog updates in React components.
 */
export function subscribeToAwarenessUpdates(
  callback: (items: EducationalItem[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<EducationalItem[]>;
    if (customEvent.detail) {
      callback(customEvent.detail);
    } else {
      callback(getAwarenessCatalog());
    }
  };

  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener('storage', handler);

  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
  };
}
