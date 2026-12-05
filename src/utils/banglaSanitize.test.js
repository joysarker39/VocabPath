import { describe, it, expect } from 'vitest';
import { cleanBanglaText } from './banglaSanitize.js';

describe('cleanBanglaText', () => {
  it('preserves all vowels, conjuncts, and matras after য়, ড়, ঢ়, and ৎ', () => {
    const validSentences = [
      'বিভিন্ন জায়গায় আছড়ে পড়ে ক্ষতিগ্রস্ত হয়েছে এবং অনেকে জড়িত ছিলেন।',
      'ব্যবসায়ীরা গিয়েছেন ও দিয়ে চলেছেন আর দাড়াও খুঁজে নাও।',
      'রাশিয়া ও ইউক্রেন যুদ্ধের কারণে হঠাৎ করে দাম বেড়ে যাওয়া স্বাভাবিক।',
      'মায়ের হাতে তৈরি পিঠা খেয়ে ছেলেরা খুশি হয়ে উঠলো।',
      'র‍্যাঞ্চো একজন মেধাবী ছাত্র ছিলেন এবং চাঁদের আলোয় হেঁটেছিলেন।',
      'বৈদ্যুতিক শর্ট সার্কিট থেকে উৎসের সৃষ্টি হয়েছে এবং অঙ্কুরিত বীজ গুঁড়ো হলো।',
      'বাউন্ডারি পেরিয়ে পাঁচে পাঁচ পেয়ে খুশি হওয়ার কারণ স্পষ্ট।',
    ];

    for (const s of validSentences) {
      expect(cleanBanglaText(s)).toBe(s.normalize('NFC'));
    }
  });

  it('repairs OCR broken ligatures, glued digits, and dotted-circle defects', () => {
    expect(cleanBanglaText('প্লামে6 এবং ননছালেন্9 ও এামনেন্5')).toBe(
      'প্লামেট এবং ননছালেন্ট ও এামনেন্স'.normalize('NFC')
    );
    expect(cleanBanglaText('আ্যাডভান্স ব্বেরশাসক বিনামুূল্যে')).toBe(
      'অ্যাডভান্স স্বৈরশাসক বিনামূল্যে'.normalize('NFC')
    );
    expect(cleanBanglaText('রাস্তায় ্ পিলিখিন দ্ূুত এবং বিধবস্ত।')).toBe(
      'রাস্তায় পলিথিন দ্রুত এবং বিধ্বস্ত।'.normalize('NFC')
    );
    expect(cleanBanglaText('বনভমির পরিমান ব্যবসার্ী দ্ুডভাবে।')).toBe(
      'বনভূমির পরিমাণ ব্যবসায়ী দৃঢ়ভাবে।'.normalize('NFC')
    );
  });

  it('leaves zero dotted-circle causing orphan signs or trailing hasantas', () => {
    const dirty = ' া ি ্ প্রাদুাব অবহ্থান কুয়াও্ডার সিম়িউলেছর তাই্।';
    const cleaned = cleanBanglaText(dirty);
    // No leading or space-preceded combining sign, no trailing hasanta before ।
    expect(cleaned).not.toMatch(/(?:^|\s)[\u09be-\u09cd\u09d7\u09bc\u0981-\u0983]/);
    expect(cleaned).not.toMatch(/\u09cd।/);
  });
});

describe('cleanBanglaText expanded OCR and punctuation repairs', () => {
  it('normalizes U+09F7 currency sign and doubled danda to standard danda', () => {
    expect(cleanBanglaText('তিনি অনেক জ্ঞানী মানুষ৷ এবার বিচার হবে।।')).toBe(
      'তিনি অনেক জ্ঞানী মানুষ। এবার বিচার হবে।'
    );
  });

  it('repairs unambiguous word-boundary Bengali OCR errors without mangling valid words', () => {
    expect(cleanBanglaText('ঘদি খণ নিতে হয় ঘখন খতু বদলায় তবে প্রমান দিতে হবে।')).toBe(
      'যদি ঋণ নিতে হয় যখন ঋতু বদলায় তবে প্রমাণ দিতে হবে।'
    );
    expect(cleanBanglaText('ব্যার্থ বকৃতৃতা ও এঁতিহ্য নয়, স্সিতার স্মতিচারণ।')).toBe(
      'ব্যর্থ বক্তৃতা ও ঐতিহ্য নয়, স্মিতার স্মৃতিচারণ।'
    );
    // Guard against corrupting unrelated words containing substring খণ / ঘ
    expect(cleanBanglaText('অখণ্ড আকাশে মেঘের ঘনঘটা ও ক্ষণিক আঘাত।')).toBe(
      'অখণ্ড আকাশে মেঘের ঘনঘটা ও ক্ষণিক আঘাত।'
    );
  });
});
