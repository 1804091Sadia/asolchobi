import type { Lang } from './engine/types.ts';
import { num } from './engine/messages.ts';
import { load } from './lib/storage.ts';

const D = {
  appName: { en: 'AsolChobi', bn: 'আসল ছবি' },
  tagline: { en: 'Is this photo real?', bn: 'ছবিটা কি আসল?' },
  navCheck: { en: 'Check', bn: 'যাচাই' },
  navLearn: { en: 'Learn', bn: 'শিখুন' },
  navApi: { en: 'API', bn: 'API' },
  navAbout: { en: 'About', bn: 'সম্পর্কে' },
  language: { en: 'Language', bn: 'ভাষা' },
  theme: { en: 'Theme', bn: 'থিম' },
  themeSystem: { en: 'Same as device', bn: 'ডিভাইসের মতো' },
  themeLight: { en: 'Light', bn: 'লাইট' },
  themeDark: { en: 'Dark', bn: 'ডার্ক' },
  offline: { en: 'You are offline. Files still work; links need the internet.', bn: 'আপনি অফলাইনে। ফাইল যাচাই চলবে; লিংকের জন্য ইন্টারনেট লাগবে।' },
  sharedIn: { en: 'Got the shared photo', bn: 'শেয়ার করা ছবি পাওয়া গেছে' },

  heroTitle: { en: 'Check a photo before you share it', bn: 'শেয়ার করার আগে ছবিটা যাচাই করুন' },
  heroSub: {
    en: 'Find AI labels, editing traces and old dates hidden inside the file, then see where else the photo appears.',
    bn: 'ফাইলের ভেতরে লুকানো এআই লেবেল, এডিটের চিহ্ন আর পুরনো তারিখ খুঁজে বের করুন, তারপর দেখুন ছবিটি আর কোথায় আছে।',
  },
  choose: { en: 'Choose a photo', bn: 'ছবি বেছে নিন' },
  dropHint: { en: 'or drop it here · paste with Ctrl+V', bn: 'অথবা এখানে টেনে আনুন · Ctrl+V দিয়ে পেস্ট করুন' },
  dropNow: { en: 'Drop the photo to check it', bn: 'যাচাই করতে ছবিটি ছেড়ে দিন' },
  formats: { en: 'JPEG, PNG, WebP, HEIC, AVIF, GIF, TIFF · up to 40 MB', bn: 'JPEG, PNG, WebP, HEIC, AVIF, GIF, TIFF · সর্বোচ্চ ৪০ MB' },
  tipOriginal: {
    en: 'Use the original file if you can. Screenshots and pictures saved from Facebook lose most clues.',
    bn: 'পারলে মূল ফাইলটি দিন। স্ক্রিনশট বা ফেসবুক থেকে সেভ করা ছবিতে বেশিরভাগ সূত্র হারিয়ে যায়।',
  },
  orLink: { en: 'Or paste a link to a photo or a news page', bn: 'অথবা ছবির বা খবরের পাতার লিংক দিন' },
  urlPh: { en: 'https://…', bn: 'https://…' },
  check: { en: 'Check', bn: 'যাচাই করুন' },
  privacy: {
    en: 'Files are checked on your device. Links are fetched by our server; nothing is stored.',
    bn: 'ফাইল আপনার ডিভাইসেই যাচাই হয়। লিংক আমাদের সার্ভার আনে; কিছুই সংরক্ষণ হয় না।',
  },
  samplesTitle: { en: 'Try an example', bn: 'একটি উদাহরণ দেখুন' },
  demoNote: { en: 'Demo files made for this app, not real news photos.', bn: 'এই অ্যাপের জন্য বানানো ডেমো ফাইল, আসল খবরের ছবি নয়।' },

  busyReading: { en: 'Reading the file…', bn: 'ফাইল পড়া হচ্ছে…' },
  busyFetching: { en: 'Fetching the picture…', bn: 'ছবি আনা হচ্ছে…' },
  busyPixels: { en: 'Comparing pixels…', bn: 'পিক্সেল মেলানো হচ্ছে…' },

  errFile: { en: 'Could not read this file.', bn: 'ফাইলটি পড়া গেল না।' },
  errNotImage: { en: 'This does not look like a picture file.', bn: 'এটি ছবির ফাইল মনে হচ্ছে না।' },
  errTooBig: { en: 'The file is too large (40 MB at most).', bn: 'ফাইলটি অনেক বড় (সর্বোচ্চ ৪০ MB)।' },
  errUrlEmpty: { en: 'Paste a link first.', bn: 'আগে একটি লিংক দিন।' },
  err_bad_url: { en: 'That link does not look right.', bn: 'লিংকটি ঠিক মনে হচ্ছে না।' },
  err_blocked_address: { en: 'That address cannot be fetched.', bn: 'এই ঠিকানা থেকে আনা যাবে না।' },
  err_blocked_port: { en: 'That address cannot be fetched.', bn: 'এই ঠিকানা থেকে আনা যাবে না।' },
  err_not_found: { en: 'Could not find that website.', bn: 'ওয়েবসাইটটি পাওয়া গেল না।' },
  err_timeout: { en: 'The website took too long to answer.', bn: 'ওয়েবসাইটটি উত্তর দিতে বেশি সময় নিয়েছে।' },
  err_no_image: { en: 'No picture found on that page. Open the picture itself and copy its link.', bn: 'পাতায় কোনো ছবি পাওয়া যায়নি। ছবিটি আলাদাভাবে খুলে তার লিংক দিন।' },
  err_image_too_large: { en: 'The picture is too large to fetch (4 MB at most). Download it and choose the file instead.', bn: 'ছবিটি আনার জন্য অনেক বড় (সর্বোচ্চ ৪ MB)। ডাউনলোড করে ফাইল হিসেবে দিন।' },
  err_unsupported_type: { en: 'That link is not a picture or a web page.', bn: 'লিংকটি ছবি বা ওয়েব পাতা নয়।' },
  err_rate_limited: { en: 'Too many checks. Please wait a minute.', bn: 'অনেক বেশি যাচাই হয়েছে। এক মিনিট অপেক্ষা করুন।' },
  err_fetch_failed: { en: 'Could not fetch that link.', bn: 'লিংকটি আনা গেল না।' },
  err_too_many_redirects: { en: 'That link redirects too many times.', bn: 'লিংকটি বারবার অন্য জায়গায় নিয়ে যাচ্ছে।' },
  err_upstream: { en: 'The website answered with error {code}. Some sites (like Facebook) block outside requests: download the picture and choose the file.', bn: 'ওয়েবসাইটটি {code} ত্রুটি দিয়েছে। কিছু সাইট (যেমন ফেসবুক) বাইরের অনুরোধ আটকে দেয়: ছবিটি ডাউনলোড করে ফাইল হিসেবে দিন।' },
  errOffline: { en: 'You are offline. Links need the internet; files work offline.', bn: 'আপনি অফলাইনে। লিংকের জন্য ইন্টারনেট লাগবে; ফাইল অফলাইনেও চলে।' },

  checkAnother: { en: 'Check another photo', bn: 'আরেকটি ছবি যাচাই' },
  fromLink: { en: 'From a link', bn: 'লিংক থেকে' },
  foundOnPage: { en: 'Main picture of the page', bn: 'পাতার প্রধান ছবি' },
  badgeOld: { en: 'Old: {date}', bn: 'পুরনো: {date}' },
  badgeLoc: { en: 'Location inside', bn: 'লোকেশন আছে' },
  badgeCr: { en: 'Content Credentials', bn: 'কনটেন্ট ক্রেডেনশিয়াল' },
  whatFound: { en: 'What the file says', bn: 'ফাইল যা বলছে' },
  moreDetails: { en: 'More details ({n})', bn: 'আরও বিস্তারিত ({n})' },
  fewerDetails: { en: 'Fewer details', bn: 'কম দেখান' },
  strong: { en: 'Strong clue', bn: 'জোরালো সূত্র' },
  medium: { en: 'Clue', bn: 'সূত্র' },
  weak: { en: 'Weak hint', bn: 'দুর্বল ইঙ্গিত' },
  info: { en: 'Info', bn: 'তথ্য' },
  k_ai: { en: 'AI', bn: 'এআই' },
  k_edit: { en: 'Editing', bn: 'এডিট' },
  k_date: { en: 'Date', bn: 'তারিখ' },
  k_origin: { en: 'Origin', bn: 'উৎস' },
  k_privacy: { en: 'Privacy', bn: 'গোপনীয়তা' },
  k_info: { en: 'Details', bn: 'বিস্তারিত' },

  viewPhoto: { en: 'Photo', bn: 'ছবি' },
  viewHeat: { en: 'Heat map', bn: 'হিট ম্যাপ' },
  viewThumb: { en: 'Hidden preview', bn: 'লুকানো প্রিভিউ' },
  noPreview: { en: 'This browser cannot show this format (for example HEIC). The metadata was still read.', bn: 'এই ব্রাউজার এই ফরম্যাট দেখাতে পারে না (যেমন HEIC)। তবে মেটাডেটা পড়া হয়েছে।' },
  heatWorking: { en: 'Making the heat map…', bn: 'হিট ম্যাপ তৈরি হচ্ছে…' },
  heatHelp: {
    en: 'Error-level analysis: the photo is saved again and compared with itself. A part pasted in from another picture often glows differently from similar areas around it. Edges and text always glow brighter, so look for an object that stands out from its surroundings. It is a clue, not proof.',
    bn: 'এরর-লেভেল অ্যানালাইসিস: ছবিটি আবার সেভ করে আগের সাথে মেলানো হয়। অন্য ছবি থেকে বসানো অংশ প্রায়ই আশপাশের একই রকম জায়গা থেকে আলাদাভাবে জ্বলে। কিনারা আর লেখা সবসময় বেশি উজ্জ্বল দেখায়, তাই এমন কিছু খুঁজুন যা আশপাশ থেকে আলাদা। এটি সূত্র, প্রমাণ নয়।',
  },
  heatScaled: { en: 'Large photo: analysed at a smaller size, so fine details are less reliable.', bn: 'বড় ছবি: ছোট করে বিশ্লেষণ করা হয়েছে, তাই সূক্ষ্ম অংশ কম নির্ভরযোগ্য।' },
  heatNotJpeg: { en: 'This is not a JPEG photo, so the heat map tells you little.', bn: 'এটি JPEG ছবি নয়, তাই হিট ম্যাপ থেকে খুব কম জানা যায়।' },
  thumbHelp: {
    en: 'Cameras store a small preview inside the file when a photo is taken. Editing apps often change the photo but leave the old preview behind.',
    bn: 'ছবি তোলার সময় ক্যামেরা ফাইলের ভেতরে একটি ছোট প্রিভিউ রাখে। এডিটিং অ্যাপ প্রায়ই ছবি বদলায়, কিন্তু পুরনো প্রিভিউটি রেখে দেয়।',
  },
  thumbSame: { en: 'The preview matches the photo.', bn: 'প্রিভিউ ছবির সাথে মেলে।' },
  thumbDiff: { en: 'The preview does NOT match the photo. Red marks where they differ.', bn: 'প্রিভিউ ছবির সাথে মেলে না। লাল রং পার্থক্যের জায়গা দেখাচ্ছে।' },
  thumbCropped: { en: 'The preview shows a different framing: the photo was probably cropped.', bn: 'প্রিভিউতে দৃশ্যের কাঠামো আলাদা: ছবিটি সম্ভবত ক্রপ করা।' },
  thumbNone: { en: 'This file has no hidden preview to compare.', bn: 'এই ফাইলে মেলানোর মতো লুকানো প্রিভিউ নেই।' },
  thumbSaved: { en: 'Saved preview', bn: 'সংরক্ষিত প্রিভিউ' },
  thumbNow: { en: 'Differences on the photo', bn: 'ছবিতে পার্থক্য' },
  zoom: { en: 'Full size', bn: 'পূর্ণ আকার' },

  timeline: { en: 'Dates in the file', bn: 'ফাইলের তারিখগুলো' },
  tzUnknown: { en: 'time zone not stored', bn: 'টাইম জোন লেখা নেই' },

  searchTitle: { en: 'Where else is this photo?', bn: 'ছবিটি আর কোথায় আছে?' },
  searchSub: {
    en: 'If the same picture appeared earlier or with another story, that changes everything. Reverse image search finds copies.',
    bn: 'একই ছবি যদি আগে বা অন্য গল্পে এসে থাকে, তাহলে সব বদলে যায়। রিভার্স ইমেজ সার্চ ছবির কপি খুঁজে দেয়।',
  },
  searchCopied: { en: 'Image copied. Paste it (Ctrl+V) on the page that opens.', bn: 'ছবি কপি হয়েছে। যে পাতা খুলবে সেখানে পেস্ট করুন (Ctrl+V)।' },
  searchNoCopy: { en: 'Upload the photo on the page that opens.', bn: 'যে পাতা খুলবে সেখানে ছবিটি আপলোড করুন।' },
  searchShare: { en: 'Send to Google Lens', bn: 'গুগল লেন্সে পাঠান' },
  factTitle: { en: 'Search fact-checks', bn: 'ফ্যাক্ট-চেক খুঁজুন' },
  factPh: { en: 'What does the post claim? e.g. flood in Sylhet today', bn: 'পোস্টে কী দাবি করা হয়েছে? যেমন আজ সিলেটে বন্যা' },
  factBtn: { en: 'Search Bangladeshi fact-checkers', bn: 'বাংলাদেশি ফ্যাক্ট-চেকারদের সাইটে খুঁজুন' },
  factExplorer: { en: 'Google Fact Check Explorer', bn: 'গুগল ফ্যাক্ট চেক এক্সপ্লোরার' },

  metaTitle: { en: 'All metadata', bn: 'সব মেটাডেটা' },
  metaCount: { en: '{n} fields', bn: '{n}টি ঘর' },
  metaNone: { en: 'No metadata in this file.', bn: 'এই ফাইলে কোনো মেটাডেটা নেই।' },
  copyJson: { en: 'Copy as JSON', bn: 'JSON হিসেবে কপি' },
  g_file: { en: 'File', bn: 'ফাইল' },
  g_camera: { en: 'Camera', bn: 'ক্যামেরা' },
  g_dates: { en: 'Dates', bn: 'তারিখ' },
  g_software: { en: 'Software & edits', bn: 'সফটওয়্যার ও এডিট' },
  g_location: { en: 'Location', bn: 'লোকেশন' },
  g_ai: { en: 'AI & provenance', bn: 'এআই ও উৎস' },
  g_people: { en: 'People & rights', bn: 'ব্যক্তি ও স্বত্ব' },
  g_text: { en: 'Text inside the file', bn: 'ফাইলের ভেতরের লেখা' },
  g_other: { en: 'Other', bn: 'অন্যান্য' },

  removeDetails: { en: 'Remove details & save', bn: 'তথ্য মুছে সেভ করুন' },
  removeHelp: { en: 'Saves a copy without location, camera, AI labels or any other metadata.', bn: 'লোকেশন, ক্যামেরা, এআই লেবেলসহ সব মেটাডেটা ছাড়া একটি কপি সেভ করে।' },
  shareReport: { en: 'Share result', bn: 'ফলাফল শেয়ার' },
  verifyCr: { en: 'Verify Content Credentials', bn: 'কনটেন্ট ক্রেডেনশিয়াল যাচাই' },
  openMap: { en: 'Open map', bn: 'ম্যাপে দেখুন' },
  copied: { en: 'Copied', bn: 'কপি হয়েছে' },
  saved: { en: 'Saved', bn: 'সেভ হয়েছে' },
  failed: { en: 'Something went wrong', bn: 'কিছু একটা সমস্যা হয়েছে' },
  reportHead: { en: 'AsolChobi check', bn: 'আসল ছবি যাচাই' },
  reportTail: { en: 'Check a photo yourself:', bn: 'নিজে যাচাই করুন:' },
  limitsTitle: { en: 'What this cannot tell you', bn: 'এটি যা বলতে পারে না' },
  limit1: { en: 'Missing labels do not mean a photo is real: most apps remove metadata, and AI pictures often have none.', bn: 'লেবেল না থাকলেই ছবি আসল নয়: বেশিরভাগ অ্যাপ মেটাডেটা মুছে দেয়, আর এআই ছবিতেও প্রায়ই কিছু থাকে না।' },
  limit2: { en: 'Metadata can be faked. Camera details support, but never prove, that a photo is original.', bn: 'মেটাডেটা নকল করা যায়। ক্যামেরার তথ্য মূল ছবির পক্ষে সূত্র, কখনো প্রমাণ নয়।' },
  limit3: { en: 'A real photo can still tell a false story: wrong place, wrong date, wrong caption.', bn: 'আসল ছবিও মিথ্যা গল্প বলতে পারে: ভুল জায়গা, ভুল তারিখ, ভুল ক্যাপশন।' },

  // learn
  learnTitle: { en: 'How to check a viral photo', bn: 'ভাইরাল ছবি কীভাবে যাচাই করবেন' },
  learnSub: { en: 'Five steps anyone can do in two minutes.', bn: 'যে কেউ দুই মিনিটে পারবেন, এমন পাঁচটি ধাপ।' },
  aiSignsTitle: { en: 'Signs of an AI picture', bn: 'এআই ছবির লক্ষণ' },
  aiSignsNote: { en: 'New generators fix many of these. Use them together with the file check and a reverse search.', bn: 'নতুন জেনারেটর এর অনেকগুলো ঠিক করে ফেলেছে। ফাইল যাচাই আর রিভার্স সার্চের সাথে মিলিয়ে ব্যবহার করুন।' },
  metaTruthTitle: { en: 'What metadata can and cannot prove', bn: 'মেটাডেটা কী প্রমাণ করতে পারে, কী পারে না' },
  crTitle: { en: 'Content Credentials (C2PA)', bn: 'কনটেন্ট ক্রেডেনশিয়াল (C2PA)' },
  checkersTitle: { en: 'Fact-checkers in Bangladesh', bn: 'বাংলাদেশের ফ্যাক্ট-চেকার' },
  tryIt: { en: 'Try it', bn: 'চেষ্টা করুন' },

  // api
  apiTitle: { en: 'Free API', bn: 'বিনামূল্যের API' },
  apiSub: {
    en: 'Check images from your own app, bot or newsroom tool. No key needed. Up to 4 MB per image, 30 checks a minute.',
    bn: 'নিজের অ্যাপ, বট বা নিউজরুম টুল থেকে ছবি যাচাই করুন। কোনো কী লাগবে না। প্রতি ছবি সর্বোচ্চ ৪ MB, মিনিটে ৩০টি।',
  },
  apiUpload: { en: 'Send the image file', bn: 'ছবির ফাইল পাঠান' },
  apiUrl: { en: 'Or send a link', bn: 'অথবা লিংক পাঠান' },
  apiReply: { en: 'Reply (shortened)', bn: 'উত্তর (সংক্ষেপে)' },
  apiNotes: {
    en: 'The API reads metadata only. The thumbnail comparison and heat map need pixels, so they run in the app.',
    bn: 'API শুধু মেটাডেটা পড়ে। থাম্বনেইল মেলানো ও হিট ম্যাপের জন্য পিক্সেল লাগে, তাই সেগুলো অ্যাপে চলে।',
  },
  copy: { en: 'Copy', bn: 'কপি' },

  // about
  aboutTitle: { en: 'About AsolChobi', bn: 'আসল ছবি সম্পর্কে' },
  aboutLead: {
    en: 'Old flood photos shared as today’s news. AI pictures of events that never happened. Edited photos with a new caption. AsolChobi reads what a picture file says about itself, in plain Bangla and English, so you can pause before you share.',
    bn: 'পুরনো বন্যার ছবি আজকের খবর বলে শেয়ার। কখনো না ঘটা ঘটনার এআই ছবি। নতুন ক্যাপশনসহ এডিট করা ছবি। আসল ছবি একটি ছবির ফাইল নিজের সম্পর্কে যা বলে তা সহজ বাংলা ও ইংরেজিতে পড়ে শোনায়, যাতে শেয়ারের আগে একটু থামতে পারেন।',
  },
  howTitle: { en: 'What it checks', bn: 'যা যাচাই করে' },
  privacyTitle: { en: 'Privacy', bn: 'গোপনীয়তা' },
  privacyBody: {
    en: 'Your photos never leave your device: the file is read in your browser or phone. If you paste a link, our server fetches that picture for you and forgets it. No accounts, no tracking, no ads.',
    bn: 'আপনার ছবি কখনো ডিভাইসের বাইরে যায় না: ফাইলটি আপনার ব্রাউজার বা ফোনেই পড়া হয়। লিংক দিলে আমাদের সার্ভার ছবিটি এনে দেয় এবং ভুলে যায়। কোনো অ্যাকাউন্ট, ট্র্যাকিং বা বিজ্ঞাপন নেই।',
  },
  androidApp: { en: 'Android app', bn: 'অ্যান্ড্রয়েড অ্যাপ' },
  androidBody: { en: 'Share any photo from WhatsApp, Facebook or your gallery straight to AsolChobi.', bn: 'হোয়াটসঅ্যাপ, ফেসবুক বা গ্যালারি থেকে যেকোনো ছবি সরাসরি আসল ছবিতে শেয়ার করুন।' },
  downloadApk: { en: 'Download APK', bn: 'APK ডাউনলোড' },
  openSource: { en: 'Open source', bn: 'ওপেন সোর্স' },
  openSourceBody: { en: 'MIT licence. The engine is plain TypeScript with tests; read it, improve it, reuse it.', bn: 'MIT লাইসেন্স। ইঞ্জিনটি টেস্টসহ সাধারণ TypeScript; পড়ুন, উন্নত করুন, ব্যবহার করুন।' },
  viewCode: { en: 'View the code', bn: 'কোড দেখুন' },
  settings: { en: 'Settings', bn: 'সেটিংস' },
  madeBy: { en: 'Made in Bangladesh · open source (MIT)', bn: 'বাংলাদেশে তৈরি · ওপেন সোর্স (MIT)' },
  version: { en: 'Version {v}', bn: 'সংস্করণ {v}' },
} as const;

export type UIKey = keyof typeof D;
export type T = (key: UIKey, params?: Record<string, string | number>) => string;

export function makeT(lang: Lang): T {
  return (key, params) => {
    let s: string = D[key]?.[lang] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, typeof v === 'number' ? num(v, lang) : v);
    return s;
  };
}

export function initialLang(): Lang {
  const saved = load<Lang | null>('asolchobi.lang', null);
  if (saved === 'en' || saved === 'bn') return saved;
  return typeof navigator !== 'undefined' && /^en/i.test(navigator.language) && !/BD/i.test(navigator.language) ? 'en' : 'bn';
}
