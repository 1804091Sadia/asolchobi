// Words for findings, verdicts and labels in English and Bangla.
// Templates use {param}; a [[ … ]] part is dropped when a param inside it is empty.

import type { DateSource, Finding, Lang, Verdict } from './types.ts';

type L = { en: string; bn: string };

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export function num(v: string | number, lang: Lang): string {
  const s = String(v);
  return lang === 'bn' ? s.replace(/\d/g, (d) => BN_DIGITS[+d]) : s;
}

export function ago(days: number, lang: Lang): string {
  const bn = lang === 'bn';
  if (days < 1) return bn ? 'এক দিনেরও কম' : 'less than a day';
  if (days < 60) return bn ? `${num(days, lang)} দিন` : `${days} day${days === 1 ? '' : 's'}`;
  const years = days / 365.25;
  if (years < 2) {
    const m = Math.round(days / 30.44);
    return bn ? `${num(m, lang)} মাস` : `${m} months`;
  }
  const y = Math.floor(years);
  return bn ? `${num(y, lang)} বছর` : `${y} years`;
}

const UNITS: Record<string, L> = { days: { en: 'days', bn: 'দিন' }, hours: { en: 'hours', bn: 'ঘণ্টা' } };

export const DATE_SOURCES: Record<DateSource, L> = {
  'exif-original': { en: 'the camera', bn: 'ক্যামেরা' },
  'exif-digitized': { en: 'the camera (digitized)', bn: 'ক্যামেরা (ডিজিটাইজড)' },
  'exif-modified': { en: 'the last-saved date', bn: 'শেষ সেভের তারিখ' },
  gps: { en: 'the GPS clock', bn: 'জিপিএস ঘড়ি' },
  'xmp-create': { en: 'the XMP creation date', bn: 'XMP তৈরির তারিখ' },
  'xmp-modify': { en: 'the XMP modify date', bn: 'XMP পরিবর্তনের তারিখ' },
  'xmp-metadata': { en: 'the XMP metadata date', bn: 'XMP মেটাডেটার তারিখ' },
  'photoshop-created': { en: 'the Photoshop creation date', bn: 'ফটোশপের তৈরির তারিখ' },
  'iptc-created': { en: 'the IPTC creation date', bn: 'IPTC তৈরির তারিখ' },
  'png-time': { en: 'the PNG last-modified time', bn: 'PNG শেষ পরিবর্তনের সময়' },
  'c2pa-action': { en: 'Content Credentials', bn: 'কনটেন্ট ক্রেডেনশিয়াল' },
  'c2pa-signed': { en: 'the Content Credentials signature time', bn: 'কনটেন্ট ক্রেডেনশিয়ালে স্বাক্ষরের সময়' },
  filename: { en: 'the file name', bn: 'ফাইলের নাম' },
  'phone-trailer': { en: 'the phone camera data', bn: 'ফোন ক্যামেরার তথ্য' },
  history: { en: 'the edit history', bn: 'এডিটের ইতিহাস' },
};

export const LABELS: Record<string, L> = {
  camera: { en: 'Camera', bn: 'ক্যামেরা' },
  lens: { en: 'Lens', bn: 'লেন্স' },
  settings: { en: 'Settings', bn: 'সেটিংস' },
  makerNote: { en: 'Maker data', bn: 'নির্মাতার তথ্য' },
  prompt: { en: 'Prompt', bn: 'প্রম্পট' },
  negative: { en: 'Negative prompt', bn: 'নেগেটিভ প্রম্পট' },
  model: { en: 'Model', bn: 'মডেল' },
  seed: { en: 'Seed', bn: 'সিড' },
  steps: { en: 'Steps', bn: 'ধাপ' },
  sampler: { en: 'Sampler', bn: 'স্যাম্পলার' },
  jobId: { en: 'Job ID', bn: 'জব আইডি' },
  fileName: { en: 'File name', bn: 'ফাইলের নাম' },
  date: { en: 'Date', bn: 'তারিখ' },
  label: { en: 'Label', bn: 'লেবেল' },
  digitalSourceType: { en: 'Digital source type', bn: 'ডিজিটাল উৎসের ধরন' },
  c2paGenerator: { en: 'Made with', bn: 'যা দিয়ে তৈরি' },
  c2paSigner: { en: 'Signed by', bn: 'স্বাক্ষরকারী' },
  c2paIssuer: { en: 'Certificate from', bn: 'সার্টিফিকেট দাতা' },
  c2paSigned: { en: 'Signed at', bn: 'স্বাক্ষরের সময়' },
  c2paActions: { en: 'Actions', bn: 'কাজগুলো' },
  c2paIngredients: { en: 'Ingredients', bn: 'উপাদান' },
  c2paManifests: { en: 'Manifests', bn: 'ম্যানিফেস্ট' },
  created: { en: 'created', bn: 'তৈরি' },
  saved: { en: 'saved', bn: 'সেভ' },
  converted: { en: 'converted', bn: 'রূপান্তর' },
  derived: { en: 'derived', bn: 'অন্য ফাইল থেকে' },
};

export function label(key: string, lang: Lang): string {
  return LABELS[key]?.[lang] ?? key;
}

const F: Record<string, { t: L; d: L }> = {
  'ai.c2pa': {
    t: { en: 'Content Credentials say AI generated it', bn: 'কনটেন্ট ক্রেডেনশিয়াল বলছে এটি এআই-তে তৈরি' },
    d: {
      en: 'The signed C2PA record in the file says the picture was created by generative AI[[ (“{tool}”)]]. You can check the signature on the official verify site.',
      bn: 'ফাইলের স্বাক্ষরিত C2PA রেকর্ডে লেখা, ছবিটি জেনারেটিভ এআই দিয়ে তৈরি[[ (“{tool}”)]]। স্বাক্ষরটি অফিসিয়াল যাচাই সাইটে দেখে নিতে পারেন।',
    },
  },
  'ai.c2pa.edit': {
    t: { en: 'Content Credentials say AI changed part of it', bn: 'কনটেন্ট ক্রেডেনশিয়াল বলছে এআই দিয়ে কিছু অংশ বদলানো' },
    d: {
      en: 'The signed C2PA record lists an AI edit, such as generative fill or object removal[[ (“{tool}”)]].',
      bn: 'স্বাক্ষরিত C2PA রেকর্ডে এআই এডিটের কথা আছে, যেমন জেনারেটিভ ফিল বা কিছু মুছে ফেলা[[ (“{tool}”)]]।',
    },
  },
  'origin.c2pa.algo': {
    t: { en: 'Content Credentials say it was computer-generated', bn: 'কনটেন্ট ক্রেডেনশিয়াল বলছে এটি কম্পিউটারে তৈরি' },
    d: { en: 'Made by software (for example 3D rendering), not by a camera[[ (“{tool}”)]].', bn: 'ক্যামেরায় তোলা নয়, সফটওয়্যারে তৈরি (যেমন থ্রিডি রেন্ডারিং)[[ (“{tool}”)]]।' },
  },
  'ai.iptc': {
    t: { en: 'Labeled “made with generative AI”', bn: '“জেনারেটিভ এআই দিয়ে তৈরি” লেবেল আছে' },
    d: {
      en: 'The file carries the standard IPTC label for AI-generated pictures (trainedAlgorithmicMedia). Several AI image services add it to the pictures they make.',
      bn: 'ফাইলে এআই-তে তৈরি ছবির আন্তর্জাতিক IPTC লেবেল আছে (trainedAlgorithmicMedia)। কয়েকটি এআই ছবি সেবা তাদের বানানো ছবিতে এটি যোগ করে।',
    },
  },
  'ai.iptc.edit': {
    t: { en: 'Labeled “edited with AI”', bn: '“এআই দিয়ে এডিট করা” লেবেল আছে' },
    d: {
      en: 'The IPTC label says this is a composite that includes AI-generated parts (compositeWithTrainedAlgorithmicMedia).',
      bn: 'IPTC লেবেল বলছে এটি একটি মিশ্র ছবি, যাতে এআই-তে তৈরি অংশ আছে (compositeWithTrainedAlgorithmicMedia)।',
    },
  },
  'origin.iptc.algo': {
    t: { en: 'Labeled “computer-generated”', bn: '“কম্পিউটারে তৈরি” লেবেল আছে' },
    d: { en: 'The IPTC label says software made this, not a camera.', bn: 'IPTC লেবেল বলছে এটি ক্যামেরায় নয়, সফটওয়্যারে তৈরি।' },
  },
  'ai.params': {
    t: { en: 'Contains AI generator settings ({tool})', bn: 'এআই জেনারেটরের সেটিংস আছে ({tool})' },
    d: {
      en: 'The prompt and settings used to generate this picture are still in the file. Camera photos never contain these.',
      bn: 'ছবিটি বানাতে যে প্রম্পট ও সেটিংস ব্যবহার হয়েছিল, তা ফাইলে রয়ে গেছে। ক্যামেরায় তোলা ছবিতে এগুলো থাকে না।',
    },
  },
  'ai.mj': {
    t: { en: 'Contains a Midjourney job ID', bn: 'মিডজার্নির জব আইডি আছে' },
    d: { en: 'Midjourney writes the prompt and a job ID into the pictures it makes.', bn: 'মিডজার্নি তার বানানো ছবিতে প্রম্পট আর একটি জব আইডি লিখে দেয়।' },
  },
  'ai.software': {
    t: { en: 'Made with an AI tool: {tool}', bn: 'এআই টুল দিয়ে তৈরি: {tool}' },
    d: { en: 'A software field in the file names an AI image generator.', bn: 'ফাইলের সফটওয়্যারের ঘরে একটি এআই ছবি জেনারেটরের নাম লেখা আছে।' },
  },
  'ai.label': {
    t: { en: 'Labeled as made with AI', bn: 'এআই-তে তৈরি বলে লেবেল আছে' },
    d: { en: 'A caption, credit or keyword in the file says the picture was made with AI.', bn: 'ফাইলের ক্যাপশন, ক্রেডিট বা কিওয়ার্ডে লেখা আছে ছবিটি এআই দিয়ে বানানো।' },
  },
  'ai.name': {
    t: { en: 'The file name matches {tool}', bn: 'ফাইলের নাম {tool}-এর মতো' },
    d: {
      en: '{tool} gives downloaded pictures names like this. Names can be changed, so treat it as a clue.',
      bn: '{tool} ডাউনলোড করা ছবির এমন নাম দেয়। নাম বদলানো যায়, তাই এটি শুধু একটি সূত্র।',
    },
  },
  'ai.app.edit': {
    t: { en: 'Processed with an AI photo app: {tool}', bn: 'এআই ফটো অ্যাপে প্রসেস করা: {tool}' },
    d: {
      en: 'Apps like this redraw faces and details with AI, so the result is not the original photo.',
      bn: 'এ ধরনের অ্যাপ এআই দিয়ে মুখ ও খুঁটিনাটি নতুন করে আঁকে, তাই ফলাফলটি মূল ছবি নয়।',
    },
  },
  'ai.phone.edit': {
    t: { en: 'The phone marked an AI edit', bn: 'ফোন এআই এডিট চিহ্নিত করেছে' },
    d: { en: 'The phone’s gallery app stored a note that a generative AI edit was applied.', bn: 'ফোনের গ্যালারি অ্যাপ লিখে রেখেছে যে জেনারেটিভ এআই এডিট করা হয়েছে।' },
  },
  'ai.size': {
    t: { en: 'A typical AI picture size ({w}×{h})', bn: 'এআই ছবির সাধারণ মাপ ({w}×{h})' },
    d: {
      en: 'AI generators often make pictures exactly this size. Many other pictures have it too, so this is only a weak hint.',
      bn: 'এআই জেনারেটর প্রায়ই ঠিক এই মাপের ছবি বানায়। অন্য অনেক ছবিরও এই মাপ হয়, তাই এটি দুর্বল ইঙ্গিত মাত্র।',
    },
  },

  'edit.thumbnail': {
    t: { en: 'The hidden preview shows a different picture', bn: 'লুকানো প্রিভিউতে অন্য ছবি' },
    d: {
      en: 'Cameras save a small preview inside the file. Here it doesn’t match the photo (difference {diff}%): the photo was probably changed and the old preview left behind. Compare them below.',
      bn: 'ক্যামেরা ফাইলের ভেতরে একটি ছোট প্রিভিউ রাখে। এখানে সেটি ছবির সাথে মেলে না (পার্থক্য {diff}%): সম্ভবত ছবি বদলানো হয়েছে আর পুরনো প্রিভিউ রয়ে গেছে। নিচে মিলিয়ে দেখুন।',
    },
  },
  'edit.thumbpart': {
    t: { en: 'Part of the hidden preview is different', bn: 'লুকানো প্রিভিউর একটি অংশ আলাদা' },
    d: {
      en: 'Most of the photo matches its saved preview, but one area doesn’t (difference {diff}%). Something may have been added or removed there. Compare below.',
      bn: 'ছবির বেশিরভাগ অংশ প্রিভিউর সাথে মেলে, কিন্তু একটি জায়গা মেলে না (পার্থক্য {diff}%)। সেখানে কিছু যোগ বা মোছা হয়ে থাকতে পারে। নিচে মিলিয়ে দেখুন।',
    },
  },
  'edit.thumbcrop': {
    t: { en: 'The hidden preview has a different shape', bn: 'লুকানো প্রিভিউর আকার আলাদা' },
    d: { en: 'The saved preview shows a wider or taller scene than the photo: it was probably cropped.', bn: 'প্রিভিউতে ছবির চেয়ে চওড়া বা লম্বা দৃশ্য: ছবিটি সম্ভবত ক্রপ করা।' },
  },
  'edit.software': {
    t: { en: 'Saved with editing software: {tools}', bn: 'এডিটিং সফটওয়্যারে সেভ করা: {tools}' },
    d: { en: 'The file was opened and saved in an editor. That may be harmless (brightness, size) or not.', bn: 'ফাইলটি কোনো এডিটরে খুলে সেভ করা হয়েছে। এটা নিরীহ হতে পারে (আলো, মাপ), আবার না-ও হতে পারে।' },
  },
  'edit.history': {
    t: { en: 'Edit history: {count} steps', bn: 'এডিটের ইতিহাস: {count}টি ধাপ' },
    d: { en: 'The file recorded its own editing steps[[ in {tools}]].', bn: 'ফাইলটি নিজের এডিটের ধাপগুলো লিখে রেখেছে[[ ({tools})]]।' },
  },
  'edit.crs': {
    t: { en: 'Has photo-editing settings (Lightroom / Camera Raw)', bn: 'ফটো এডিটের সেটিংস আছে (লাইটরুম / ক্যামেরা র)' },
    d: { en: 'Adobe’s raw editor stored its adjustments (exposure, colour and so on) in the file.', bn: 'অ্যাডোবির র এডিটর ফাইলে তার পরিবর্তনগুলো (আলো, রং ইত্যাদি) লিখে রেখেছে।' },
  },
  'edit.ancestors': {
    t: { en: 'Built from {n} other files', bn: 'আরও {n}টি ফাইল মিলিয়ে তৈরি' },
    d: {
      en: 'Photoshop recorded other documents that were pasted or placed into this one: a sign of a composite picture.',
      bn: 'ফটোশপ লিখে রেখেছে এতে অন্য ফাইল বসানো বা পেস্ট করা হয়েছে — মিশ্র ছবির লক্ষণ।',
    },
  },
  'edit.c2pa': {
    t: { en: 'Content Credentials list edits: {actions}', bn: 'কনটেন্ট ক্রেডেনশিয়ালে এডিটের তালিকা: {actions}' },
    d: { en: 'The signed record says these changes were made.', bn: 'স্বাক্ষরিত রেকর্ড বলছে এই পরিবর্তনগুলো করা হয়েছে।' },
  },
  'edit.later': {
    t: { en: 'Saved again {gap} after it was taken', bn: 'তোলার {gap} পরে আবার সেভ করা' },
    d: {
      en: 'The file was saved again on {date}. Re-saving often means editing, but phones and backup apps also do it.',
      bn: '{date} তারিখে ফাইলটি আবার সেভ করা হয়েছে। আবার সেভ করা মানে প্রায়ই এডিট, তবে ফোন বা ব্যাকআপ অ্যাপও এমন করে।',
    },
  },
  'edit.cropped': {
    t: { en: 'Cropped after it was taken', bn: 'তোলার পরে ক্রপ করা' },
    d: { en: 'The camera recorded {cw}×{ch} pixels, but the picture is {w}×{h}, with a different shape.', bn: 'ক্যামেরা লিখেছিল {cw}×{ch} পিক্সেল, কিন্তু ছবিটি {w}×{h} — আকারও আলাদা।' },
  },
  'edit.resized': {
    t: { en: 'Made smaller after it was taken', bn: 'তোলার পরে ছোট করা' },
    d: {
      en: 'The camera recorded {cw}×{ch} pixels; the picture is now {w}×{h}. Apps often do this when sharing.',
      bn: 'ক্যামেরা লিখেছিল {cw}×{ch} পিক্সেল; এখন ছবিটি {w}×{h}। শেয়ার করার সময় অ্যাপগুলো প্রায়ই এমন করে।',
    },
  },
  'edit.phone': {
    t: { en: 'Edited in the phone’s gallery', bn: 'ফোনের গ্যালারিতে এডিট করা' },
    d: { en: 'The phone stored data for undoing an edit made in its gallery app.', bn: 'ফোনের গ্যালারি অ্যাপে করা এডিট ফিরিয়ে আনার তথ্য ফাইলে রয়ে গেছে।' },
  },
  'edit.eraser': {
    t: { en: 'Something was erased from the photo', bn: 'ছবি থেকে কিছু মুছে ফেলা হয়েছে' },
    d: { en: 'The phone stored data from its object-eraser tool.', bn: 'ফোনের অবজেক্ট ইরেজার টুলের তথ্য ফাইলে আছে।' },
  },
  'edit.name': {
    t: { en: 'The file name points to an editing app: {app}', bn: 'ফাইলের নাম একটি এডিটিং অ্যাপ নির্দেশ করে: {app}' },
    d: { en: '{app} names the pictures it saves like this.', bn: '{app} তার সেভ করা ছবির এমন নাম দেয়।' },
  },
  'edit.design': {
    t: { en: 'Looks like a design made in {app}', bn: '{app}-এ বানানো ডিজাইনের মতো' },
    d: {
      en: 'This is {app}’s default name for exported designs. Text and pictures in it may have been put together by hand.',
      bn: 'এটি {app}-এর এক্সপোর্ট করা ডিজাইনের সাধারণ নাম। এতে লেখা ও ছবি জুড়ে দেওয়া হয়ে থাকতে পারে।',
    },
  },
  'edit.photoshop': {
    t: { en: 'Saved with Photoshop', bn: 'ফটোশপে সেভ করা' },
    d: { en: 'The file has blocks that Photoshop adds when saving.', bn: 'ফাইলে এমন অংশ আছে যা ফটোশপ সেভ করার সময় যোগ করে।' },
  },

  'date.taken': {
    t: { en: 'Taken on {date}', bn: 'তোলা হয়েছে {date}' },
    d: { en: 'According to {source}.', bn: 'সূত্র: {source}।' },
  },
  'date.old': {
    t: { en: 'This picture is {ago} old', bn: 'ছবিটি {ago} পুরনো' },
    d: {
      en: 'According to {source}, it dates from {date}. If it’s being shared as something that happened today, be careful: old photos are often reused with new stories.',
      bn: '{source} অনুযায়ী তারিখ {date}। আজকের ঘটনা বলে শেয়ার হলে সাবধান: পুরনো ছবি প্রায়ই নতুন গল্পে চালানো হয়।',
    },
  },
  'date.saved': {
    t: { en: 'Saved from {app} on {date}', bn: '{date} তারিখে {app} থেকে সেভ করা' },
    d: { en: 'The file name holds the date it was saved.', bn: 'ফাইলের নামে সেভ করার তারিখ আছে।' },
  },
  'date.saved.old': {
    t: { en: 'Saved from {app} on {date}, {ago} ago', bn: '{date} তারিখে {app} থেকে সেভ করা, {ago} আগে' },
    d: {
      en: 'So the picture already existed {ago} ago. If it’s being shared as new, be careful.',
      bn: 'মানে ছবিটি {ago} আগেও ছিল। নতুন বলে শেয়ার হলে সাবধান।',
    },
  },
  'date.conflict': {
    t: { en: 'The dates don’t agree', bn: 'তারিখগুলো মিলছে না' },
    d: {
      en: 'The picture is dated {a}, but the file name says it was saved on {b}, which is earlier. One of them is wrong or was changed.',
      bn: 'ছবির তারিখ {a}, কিন্তু ফাইলের নাম বলছে সেভ হয়েছে {b} — যা আগের। কোনো একটি ভুল বা বদলানো।',
    },
  },
  'date.future': {
    t: { en: 'Dated in the future ({date})', bn: 'ভবিষ্যতের তারিখ ({date})' },
    d: { en: 'The device clock was probably wrong, or the date was edited.', bn: 'সম্ভবত যন্ত্রের ঘড়ি ভুল ছিল, বা তারিখ বদলানো হয়েছে।' },
  },

  'origin.camera': {
    t: { en: 'Camera: {camera}', bn: 'ক্যামেরা: {camera}' },
    d: {
      en: 'The file has the camera’s details. Apps and fakers can copy or write these, so they support, but don’t prove, that this is an original photo.',
      bn: 'ফাইলে ক্যামেরার তথ্য আছে। অ্যাপ বা প্রতারকও এগুলো কপি করতে বা লিখতে পারে, তাই এটি মূল ছবি হওয়ার পক্ষে সূত্র, প্রমাণ নয়।',
    },
  },
  'origin.c2pa.capture': {
    t: { en: 'Content Credentials say a camera took it', bn: 'কনটেন্ট ক্রেডেনশিয়াল বলছে ক্যামেরায় তোলা' },
    d: {
      en: 'The signed record says this was captured by a camera[[ ({tool})]]. Verify the signature on the official site.',
      bn: 'স্বাক্ষরিত রেকর্ড বলছে এটি ক্যামেরায় তোলা[[ ({tool})]]। অফিসিয়াল সাইটে স্বাক্ষর যাচাই করুন।',
    },
  },
  'origin.screenshot': {
    t: { en: 'A screenshot[[ of {app}]]', bn: 'স্ক্রিনশট[[ ({app})]]' },
    d: {
      en: 'Someone captured their screen. The original post, its date and its author are not in the file: look for them.',
      bn: 'কেউ নিজের স্ক্রিনের ছবি তুলেছে। মূল পোস্ট, তার তারিখ ও লেখকের তথ্য ফাইলে নেই — সেগুলো খুঁজে দেখুন।',
    },
  },
  'origin.facebook': {
    t: { en: 'Downloaded from Facebook or Instagram', bn: 'ফেসবুক বা ইনস্টাগ্রাম থেকে ডাউনলোড করা' },
    d: {
      en: 'These sites add a special code (FBMD) to the images they serve, and remove the original camera details.',
      bn: 'এই সাইটগুলো তাদের ছবিতে একটি বিশেষ কোড (FBMD) যোগ করে এবং মূল ক্যামেরার তথ্য মুছে দেয়।',
    },
  },
  'origin.chat': {
    t: { en: 'Came through {app}', bn: '{app} হয়ে এসেছে' },
    d: {
      en: 'This is how {app} names saved pictures. Chat apps remove camera details and compress photos.',
      bn: '{app} সেভ করা ছবির ঠিক এমন নাম দেয়। চ্যাট অ্যাপ ক্যামেরার তথ্য মুছে ছবি ছোট করে দেয়।',
    },
  },
  'origin.stripped': {
    t: { en: 'No metadata at all', bn: 'কোনো মেটাডেটা নেই' },
    d: {
      en: 'No camera, date, software or AI details. Social media and chat apps remove them, so this is common and proves nothing either way.',
      bn: 'ক্যামেরা, তারিখ, সফটওয়্যার বা এআই — কোনো তথ্যই নেই। সোশ্যাল মিডিয়া ও চ্যাট অ্যাপ এগুলো মুছে দেয়, তাই এটা সাধারণ; এতে কিছুই প্রমাণ হয় না।',
    },
  },
  'origin.resaved': {
    t: { en: 'Re-compressed (quality ≈ {q})', bn: 'আবার কমপ্রেস করা (মান ≈ {q})' },
    d: {
      en: 'Saved by a standard encoder at medium quality, with no camera data: typical of photos passed through apps and websites.',
      bn: 'সাধারণ এনকোডারে মাঝারি মানে সেভ করা, ক্যামেরার তথ্য নেই — অ্যাপ ও ওয়েবসাইট ঘুরে আসা ছবিতে এমন হয়।',
    },
  },
  'origin.motion': {
    t: { en: 'A motion photo from a phone camera', bn: 'ফোন ক্যামেরার মোশন ফটো' },
    d: {
      en: 'The file still carries the short video phones record with the photo. Editing apps usually remove it.',
      bn: 'ফোন ছবির সাথে যে ছোট ভিডিও রাখে, তা ফাইলে এখনও আছে। এডিটিং অ্যাপ সাধারণত এটি মুছে দেয়।',
    },
  },
  'origin.processed': {
    t: { en: 'Processed by software: {tools}', bn: 'সফটওয়্যারে প্রসেস করা: {tools}' },
    d: { en: 'Websites often use these tools to resize pictures.', bn: 'ওয়েবসাইটগুলো প্রায়ই ছবি ছোট করতে এগুলো ব্যবহার করে।' },
  },

  'privacy.gps': {
    t: { en: 'The exact location is inside', bn: 'সঠিক লোকেশন ফাইলে আছে' },
    d: {
      en: 'GPS {lat}, {lon}. Anyone you send this original file to can see where it was taken. Use “Remove details” before sharing.',
      bn: 'জিপিএস {lat}, {lon}। যাকে এই মূল ফাইল পাঠাবেন, সে-ই দেখতে পারবে ছবিটি কোথায় তোলা। শেয়ারের আগে “তথ্য মুছুন” ব্যবহার করুন।',
    },
  },
  'privacy.names': {
    t: { en: 'Names inside: {names}', bn: 'ভেতরে নাম আছে: {names}' },
    d: { en: 'Author or owner names are stored in the file.', bn: 'লেখক বা মালিকের নাম ফাইলে লেখা আছে।' },
  },
  'privacy.serial': {
    t: { en: 'Camera serial number inside', bn: 'ক্যামেরার সিরিয়াল নম্বর আছে' },
    d: { en: 'It can link this photo to other photos from the same camera.', bn: 'এটি একই ক্যামেরার অন্য ছবির সাথে এই ছবিকে যুক্ত করতে পারে।' },
  },

  'info.c2pa': {
    t: { en: 'Has Content Credentials (C2PA)', bn: 'কনটেন্ট ক্রেডেনশিয়াল (C2PA) আছে' },
    d: {
      en: 'A signed record of who made the file and how[[, signed by {signer}]]. AsolChobi reads it but does not check the signature: do that on contentcredentials.org/verify.',
      bn: 'ফাইলটি কে, কীভাবে বানিয়েছে তার স্বাক্ষরিত রেকর্ড[[, স্বাক্ষর করেছে {signer}]]। আসল ছবি এটি পড়ে, কিন্তু স্বাক্ষর যাচাই করে না: সেটি contentcredentials.org/verify-এ করুন।',
    },
  },
  'info.c2pa.unreadable': {
    t: { en: 'Content Credentials found, but unreadable', bn: 'কনটেন্ট ক্রেডেনশিয়াল আছে, কিন্তু পড়া গেল না' },
    d: { en: 'Try the official verify site.', bn: 'অফিসিয়াল যাচাই সাইটে চেষ্টা করুন।' },
  },
  'info.c2pa.remote': {
    t: { en: 'Links to Content Credentials stored online', bn: 'অনলাইনে রাখা কনটেন্ট ক্রেডেনশিয়ালের লিংক আছে' },
    d: { en: '{url}', bn: '{url}' },
  },
  'info.quality': {
    t: { en: 'JPEG quality ≈ {q}', bn: 'JPEG মান ≈ {q}' },
    d: {
      en: '{tables}',
      bn: '{tables}',
    },
  },
  'info.damaged': {
    t: { en: 'The file looks damaged', bn: 'ফাইলটি ক্ষতিগ্রস্ত মনে হচ্ছে' },
    d: { en: 'Some parts could not be read.', bn: 'কিছু অংশ পড়া যায়নি।' },
  },
};

export function hasMessage(id: string): boolean {
  return id in F;
}

function fill(tpl: string, params: Record<string, string>): string {
  const sub = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '');
  return sub(
    tpl.replace(/\[\[([\s\S]*?)\]\]/g, (_, inner: string) => {
      const keys = [...inner.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      return keys.every((k) => params[k]) ? inner : '';
    }),
  );
}

export function prettyDate(text: string, lang: Lang): string {
  // "2019-08-12 10:15:44" -> "12 Aug 2019, 10:15" (wall clock as written in the file)
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(text);
  if (!m) return num(text, lang);
  const en = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const bn = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  const month = (lang === 'bn' ? bn : en)[+m[2] - 1];
  const day = num(+m[3], lang);
  const time = m[4] ? `, ${num(`${m[4]}:${m[5]}`, lang)}` : '';
  return `${day} ${month} ${num(m[1], lang)}${time}`;
}

export function describe(f: Finding, lang: Lang): { title: string; detail: string } {
  const msg = F[f.id === 'date.saved' && f.strength === 'medium' ? 'date.saved.old' : f.id];
  if (!msg) return { title: f.id, detail: '' };
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(f.params)) p[k] = typeof v === 'number' ? num(v, lang) : v;
  if (typeof f.params.date === 'string') p.date = prettyDate(f.params.date, lang);
  if (typeof f.params.a === 'string') p.a = prettyDate(f.params.a, lang);
  if (typeof f.params.b === 'string') p.b = prettyDate(f.params.b, lang);
  if (typeof f.params.days === 'number') p.ago = ago(f.params.days, lang);
  if (typeof f.params.source === 'string') p.source = DATE_SOURCES[f.params.source as DateSource]?.[lang] ?? f.params.source;
  if (typeof f.params.hours === 'number') {
    const h = f.params.hours;
    p.gap = h < 48 ? `${num(h, lang)} ${UNITS.hours[lang]}` : ago(Math.round(h / 24), lang);
  }
  if (f.id === 'info.quality') {
    p.tables =
      f.params.standard === 1
        ? lang === 'bn'
          ? 'সাধারণ এনকোডারের টেবিল (বেশিরভাগ অ্যাপ ও ওয়েবসাইট এটি ব্যবহার করে)।'
          : 'Standard encoder tables (used by most apps and websites).'
        : lang === 'bn'
          ? 'নিজস্ব টেবিল (ক্যামেরা ও কিছু এডিটরে এমন হয়)।'
          : 'Custom tables (typical of cameras and some editors).';
  }
  return { title: fill(msg.t[lang], p), detail: fill(msg.d[lang], p) };
}

// ------------------------------------------------------------ verdicts

const V: Record<string, { t: L; d: L }> = {
  'ai.strong': {
    t: { en: 'The file says AI made this picture', bn: 'ফাইলের তথ্য বলছে ছবিটি এআই দিয়ে বানানো' },
    d: {
      en: 'The maker is recorded in the file[[: {name}]]. A real camera photo would not say this.',
      bn: 'নির্মাতার নাম ফাইলে লেখা আছে[[: {name}]]। ক্যামেরায় তোলা আসল ছবিতে এমন লেখা থাকে না।',
    },
  },
  'ai.medium': {
    t: { en: 'Signs this picture was made with AI', bn: 'ছবিটি এআই দিয়ে বানানোর লক্ষণ আছে' },
    d: {
      en: 'Clue[[: {name}]]. Names and labels can be changed, so check further before you trust or share it.',
      bn: 'সূত্র[[: {name}]]। নাম বা লেবেল বদলানো যায়, তাই বিশ্বাস বা শেয়ারের আগে আরও যাচাই করুন।',
    },
  },
  'ai-edit.strong': {
    t: { en: 'Part of this picture was changed with AI', bn: 'ছবির কিছু অংশ এআই দিয়ে বদলানো হয়েছে' },
    d: { en: 'The file records an AI edit[[ ({name})]]. Things in it may not have been there.', bn: 'ফাইলে এআই এডিটের রেকর্ড আছে[[ ({name})]]। ছবির কিছু জিনিস হয়তো আসলে ছিলই না।' },
  },
  'ai-edit.medium': {
    t: { en: 'Signs this photo was changed with an AI app', bn: 'ছবিটি এআই অ্যাপ দিয়ে বদলানোর লক্ষণ আছে' },
    d: { en: 'Clue[[: {name}]]. Faces and details may have been redrawn.', bn: 'সূত্র[[: {name}]]। মুখ বা খুঁটিনাটি নতুন করে আঁকা হয়ে থাকতে পারে।' },
  },
  'edited.strong': {
    t: { en: 'This photo was changed after it was taken', bn: 'তোলার পরে ছবিটি বদলানো হয়েছে' },
    d: { en: 'The file contains proof of a change. See the details below, and look for the original.', bn: 'ফাইলে পরিবর্তনের প্রমাণ আছে। নিচের বিস্তারিত দেখুন, আর মূল ছবিটি খুঁজুন।' },
  },
  'edited.medium': {
    t: { en: 'Signs this photo was edited or re-saved', bn: 'ছবিটি এডিট বা নতুন করে সেভ করার চিহ্ন আছে' },
    d: {
      en: 'Editing can be harmless (brightness, crop), or not[[. Software: {name}]]. Compare with the original if you can.',
      bn: 'এডিট নিরীহও হতে পারে (আলো, ক্রপ), আবার না-ও হতে পারে[[। সফটওয়্যার: {name}]]। পারলে মূল ছবির সাথে মিলিয়ে দেখুন।',
    },
  },
  'computer.strong': {
    t: { en: 'The file says software made this picture, not a camera', bn: 'ফাইলের তথ্য বলছে ছবিটি ক্যামেরায় নয়, সফটওয়্যারে তৈরি' },
    d: {
      en: 'It is labeled computer-generated (for example a 3D render)[[: {name}]]. It is not a photo of a real scene.',
      bn: 'এতে কম্পিউটারে তৈরি লেবেল আছে (যেমন থ্রিডি রেন্ডার)[[: {name}]]। এটি কোনো বাস্তব দৃশ্যের ছবি নয়।',
    },
  },
  'screenshot.strong': {
    t: { en: 'This is a screenshot', bn: 'এটি একটি স্ক্রিনশট' },
    d: { en: 'A screenshot hides where the picture first came from. Find the original post.', bn: 'স্ক্রিনশটে ছবির আসল উৎস হারিয়ে যায়। মূল পোস্টটি খুঁজে দেখুন।' },
  },
  'screenshot.medium': {
    t: { en: 'This looks like a screenshot[[ of {name}]]', bn: 'এটি একটি স্ক্রিনশট বলে মনে হচ্ছে[[ ({name})]]' },
    d: { en: 'A screenshot hides where the picture first came from. Find the original post.', bn: 'স্ক্রিনশটে ছবির আসল উৎস হারিয়ে যায়। মূল পোস্টটি খুঁজে দেখুন।' },
  },
  'camera.medium': {
    t: { en: 'Camera details found, no signs of editing in the file', bn: 'ক্যামেরার তথ্য আছে, ফাইলে এডিটের চিহ্ন নেই' },
    d: {
      en: 'Details can be faked, and they can’t show whether a scene was staged. If it matters, search where else it appears.',
      bn: 'এসব তথ্য নকল করা যায়, আর দৃশ্যটা সাজানো কিনা তা-ও বলতে পারে না। জরুরি হলে ছবিটি আর কোথায় আছে খুঁজুন।',
    },
  },
  'forwarded.medium': {
    t: { en: 'Came through {name}; original details removed', bn: '{name} হয়ে এসেছে; মূল তথ্য মুছে গেছে' },
    d: {
      en: 'Apps strip camera details when sharing. That’s normal: it doesn’t mean fake or real. Search where else it appears.',
      bn: 'শেয়ার করার সময় অ্যাপগুলো ক্যামেরার তথ্য মুছে দেয়। এটা স্বাভাবিক — এতে আসল বা নকল কিছুই প্রমাণ হয় না। ছবিটি আর কোথায় আছে খুঁজে দেখুন।',
    },
  },
  'unknown.medium': {
    t: { en: 'No history left in this file', bn: 'এই ফাইলে কোনো ইতিহাস নেই' },
    d: {
      en: 'Normal for photos from Facebook, WhatsApp or X. It doesn’t mean fake or real. Search where else it appears.',
      bn: 'ফেসবুক, হোয়াটসঅ্যাপ বা এক্স থেকে আসা ছবিতে এটা স্বাভাবিক। এতে আসল বা নকল কিছুই প্রমাণ হয় না। ছবিটি আর কোথায় আছে খুঁজে দেখুন।',
    },
  },
};

export function describeVerdict(v: Verdict, lang: Lang): { title: string; detail: string } {
  const key = `${v.kind}.${v.level}`;
  const msg = V[key] ?? V[`${v.kind}.medium`] ?? V['unknown.medium'];
  const p = { name: v.name ?? '' };
  return { title: fill(msg.t[lang], p), detail: fill(msg.d[lang], p) };
}
