import type { IconName } from '../components/Icon.tsx';

type L = { en: string; bn: string };

export const STEPS: { icon: IconName; title: L; body: L }[] = [
  {
    icon: 'stop',
    title: { en: 'Pause before you share', bn: 'শেয়ারের আগে থামুন' },
    body: {
      en: 'Strong feelings (anger, fear, pride) are what fake posts aim for. If a photo makes you want to share it right now, check it first.',
      bn: 'রাগ, ভয় বা গর্ব জাগানোই ভুয়া পোস্টের লক্ষ্য। কোনো ছবি দেখে এখনই শেয়ার করতে ইচ্ছে হলে আগে যাচাই করুন।',
    },
  },
  {
    icon: 'scan',
    title: { en: 'Check the file', bn: 'ফাইলটি যাচাই করুন' },
    body: {
      en: 'Open it in AsolChobi. AI labels, editing software and old dates are often still inside, especially in files sent as documents or downloaded from news sites.',
      bn: 'আসল ছবিতে খুলুন। এআই লেবেল, এডিটিং সফটওয়্যার আর পুরনো তারিখ প্রায়ই ভেতরে থেকে যায়, বিশেষ করে ডকুমেন্ট হিসেবে পাঠানো বা খবরের সাইট থেকে নামানো ফাইলে।',
    },
  },
  {
    icon: 'search',
    title: { en: 'Find the first copy', bn: 'প্রথম কপিটি খুঁজুন' },
    body: {
      en: 'Use reverse image search (Google Lens, TinEye, Bing). If the same picture was online years ago, or in another country, the new story is false.',
      bn: 'রিভার্স ইমেজ সার্চ ব্যবহার করুন (গুগল লেন্স, টিনআই, বিং)। একই ছবি যদি বছরখানেক আগে বা অন্য দেশের খবরে থাকে, তাহলে নতুন গল্পটি মিথ্যা।',
    },
  },
  {
    icon: 'eye',
    title: { en: 'Look closely', bn: 'খুঁটিয়ে দেখুন' },
    body: {
      en: 'Do the shop signs, number plates, clothes, weather and season match the claim? Bangladeshi signboards are mostly in Bangla; a Hindi or Urdu sign tells you a lot.',
      bn: 'দোকানের সাইনবোর্ড, গাড়ির নম্বর প্লেট, পোশাক, আবহাওয়া আর ঋতু কি দাবির সাথে মেলে? বাংলাদেশের সাইনবোর্ড বেশিরভাগ বাংলায়; হিন্দি বা উর্দু লেখা অনেক কিছু বলে দেয়।',
    },
  },
  {
    icon: 'checkCircle',
    title: { en: 'Ask the fact-checkers', bn: 'ফ্যাক্ট-চেকারদের দেখুন' },
    body: {
      en: 'Search Bangladeshi fact-checking sites. Viral photos are often checked within hours.',
      bn: 'বাংলাদেশি ফ্যাক্ট-চেকিং সাইটে খুঁজুন। ভাইরাল ছবি প্রায়ই কয়েক ঘণ্টার মধ্যেই যাচাই হয়ে যায়।',
    },
  },
];

export const AI_SIGNS: { icon: IconName; title: L; body: L }[] = [
  { icon: 'users', title: { en: 'Hands, teeth and ears', bn: 'হাত, দাঁত ও কান' }, body: { en: 'Extra or merged fingers, odd teeth, earrings that don’t match.', bn: 'বাড়তি বা জোড়া লাগা আঙুল, অদ্ভুত দাঁত, দুই কানে আলাদা দুল।' } },
  { icon: 'fileText', title: { en: 'Writing', bn: 'লেখা' }, body: { en: 'Signs, banners and number plates with letters that are almost, but not quite, real. Bangla text is often broken.', bn: 'সাইনবোর্ড, ব্যানার বা নম্বর প্লেটের অক্ষর প্রায় আসলের মতো, কিন্তু ঠিক নয়। বাংলা লেখা প্রায়ই ভাঙা থাকে।' } },
  { icon: 'sparkles', title: { en: 'Too perfect', bn: 'অতিরিক্ত নিখুঁত' }, body: { en: 'Plastic-smooth skin, glowing light, a movie-poster look in a “news” photo.', bn: 'প্লাস্টিকের মতো মসৃণ ত্বক, ঝলমলে আলো, “খবরের” ছবিতে সিনেমার পোস্টারের মতো ভাব।' } },
  { icon: 'layers', title: { en: 'Backgrounds', bn: 'পেছনের দৃশ্য' }, body: { en: 'Crowds of repeated faces, buildings that bend, objects melting into each other.', bn: 'ভিড়ে একই মুখ বারবার, বাঁকা ভবন, একটার সাথে আরেকটা মিশে যাওয়া জিনিস।' } },
  { icon: 'sun', title: { en: 'Light and shadows', bn: 'আলো ও ছায়া' }, body: { en: 'Shadows pointing different ways, reflections that show something else.', bn: 'ছায়া ভিন্ন ভিন্ন দিকে, প্রতিফলনে অন্য কিছু দেখা যায়।' } },
  { icon: 'image', title: { en: 'Only one picture', bn: 'মাত্র একটি ছবি' }, body: { en: 'A big event with just one dramatic image and no other photos or videos from other people.', bn: 'বড় ঘটনা, অথচ একটিমাত্র নাটকীয় ছবি; অন্য কারও তোলা ছবি বা ভিডিও নেই।' } },
];

export const META_TRUTHS: { ok: boolean; text: L }[] = [
  { ok: true, text: { en: 'An AI label or generator settings in the file are strong evidence: real camera photos never contain them.', bn: 'ফাইলে এআই লেবেল বা জেনারেটরের সেটিংস থাকা জোরালো প্রমাণ: ক্যামেরার ছবিতে এগুলো কখনো থাকে না।' } },
  { ok: true, text: { en: 'A camera date years ago shows the photo is old, unless someone changed it on purpose.', bn: 'কয়েক বছর আগের ক্যামেরার তারিখ দেখায় ছবিটি পুরনো, যদি না কেউ ইচ্ছে করে বদলে থাকে।' } },
  { ok: false, text: { en: 'No metadata proves nothing. Facebook, WhatsApp, X and Telegram remove it from every photo.', bn: 'মেটাডেটা না থাকলে কিছুই প্রমাণ হয় না। ফেসবুক, হোয়াটসঅ্যাপ, এক্স ও টেলিগ্রাম প্রতিটি ছবি থেকে এটি মুছে দেয়।' } },
  { ok: false, text: { en: 'Camera details can be copied or typed in. They support a photo, they don’t prove it.', bn: 'ক্যামেরার তথ্য কপি করা বা হাতে লেখা যায়। এগুলো সমর্থন করে, প্রমাণ করে না।' } },
  { ok: false, text: { en: 'A genuine photo can carry a false caption. Most viral fakes in Bangladesh are real photos with the wrong place or date.', bn: 'আসল ছবিতেও মিথ্যা ক্যাপশন থাকতে পারে। বাংলাদেশে বেশিরভাগ ভাইরাল ভুয়া ছবিই আসল ছবি, শুধু জায়গা বা তারিখ ভুল।' } },
];

export const CR_TEXT: L = {
  en: 'Content Credentials are a signed “nutrition label” inside the file, saying who made it and how. Some AI services (such as OpenAI and Adobe Firefly), cameras (Leica, Sony, Nikon) and phones (Google Pixel, Samsung Galaxy) add them. AsolChobi reads them; to check the signature itself, upload the file at contentcredentials.org/verify.',
  bn: 'কনটেন্ট ক্রেডেনশিয়াল হলো ফাইলের ভেতরে স্বাক্ষর করা একটি “লেবেল”, যেখানে লেখা থাকে কে, কীভাবে বানিয়েছে। কিছু এআই সেবা (যেমন ওপেনএআই ও অ্যাডোবি ফায়ারফ্লাই), ক্যামেরা (লাইকা, সনি, নিকন) ও ফোন (গুগল পিক্সেল, স্যামসাং গ্যালাক্সি) এটি যোগ করে। আসল ছবি এটি পড়ে; স্বাক্ষর নিজে যাচাই করতে contentcredentials.org/verify-এ ফাইলটি আপলোড করুন।',
};

export const CHECKERS: { name: string; url: string; site: string }[] = [
  { name: 'Rumor Scanner', url: 'https://rumorscanner.com', site: 'rumorscanner.com' },
  { name: 'Dismislab', url: 'https://dismislab.com', site: 'dismislab.com' },
  { name: 'FactWatch', url: 'https://www.fact-watch.org', site: 'fact-watch.org' },
  { name: 'AFP Fact Check বাংলা', url: 'https://factcheckbangla.afp.com', site: 'factcheckbangla.afp.com' },
  { name: 'BOOM Bangladesh', url: 'https://www.boombd.com', site: 'boombd.com' },
];

export function factSearchUrl(q: string): string {
  const sites = CHECKERS.map((c) => `site:${c.site}`).join(' OR ');
  return `https://www.google.com/search?q=${encodeURIComponent(`${q} (${sites})`)}`;
}

export function factExplorerUrl(q: string): string {
  return `https://toolbox.google.com/factcheck/explorer/search/${encodeURIComponent(q)};hl=bn`;
}

export interface Engine {
  name: string;
  byUrl: (u: string) => string;
  home: string;
}

export const ENGINES: Engine[] = [
  { name: 'Google Lens', byUrl: (u) => `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(u)}`, home: 'https://images.google.com/' },
  { name: 'Bing', byUrl: (u) => `https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${encodeURIComponent(u)}`, home: 'https://www.bing.com/visualsearch' },
  { name: 'TinEye', byUrl: (u) => `https://tineye.com/search?url=${encodeURIComponent(u)}`, home: 'https://tineye.com/' },
  { name: 'Yandex', byUrl: (u) => `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(u)}`, home: 'https://yandex.com/images/' },
];
