import type { IconName } from '../components/Icon.tsx';

export interface Sample {
  id: string;
  file: string;
  icon: IconName;
  title: { en: string; bn: string };
}

// Demo files in public/samples, made by scripts/make_samples.py (and one
// C2PA test file from the open-source C2PA SDK). None is a real news photo.
export const SAMPLES: Sample[] = [
  { id: 'ai', file: 'ai-settings-demo.png', icon: 'sparkles', title: { en: 'AI picture with its settings', bn: 'সেটিংসসহ এআই ছবি' } },
  { id: 'label', file: 'ai-label-demo.jpg', icon: 'tag', title: { en: 'Labeled “made with AI”', bn: '“এআই দিয়ে তৈরি” লেবেল' } },
  { id: 'edited', file: 'edited-demo.jpg', icon: 'pencil', title: { en: 'Edited photo, old preview inside', bn: 'এডিট করা ছবি, ভেতরে পুরনো প্রিভিউ' } },
  { id: 'old', file: 'IMG_20190812_101544.jpg', icon: 'clock', title: { en: 'Old phone photo with location', bn: 'লোকেশনসহ পুরনো ফোনের ছবি' } },
  { id: 'whatsapp', file: 'IMG-20240805-WA0007.jpg', icon: 'forward', title: { en: 'Forwarded on WhatsApp', bn: 'হোয়াটসঅ্যাপে ফরোয়ার্ড করা' } },
  { id: 'screenshot', file: 'Screenshot_2025-11-03-21-14-07-512_com.facebook.katana.png', icon: 'smartphone', title: { en: 'Screenshot of a post', bn: 'পোস্টের স্ক্রিনশট' } },
  { id: 'c2pa', file: 'content-credentials-CA.jpg', icon: 'shield', title: { en: 'Content Credentials (C2PA test file)', bn: 'কনটেন্ট ক্রেডেনশিয়াল (C2PA টেস্ট ফাইল)' } },
];

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id);
