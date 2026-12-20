import { Member, Trainer } from '../types';

/**
 * Computes a short, deterministic, Code-128 friendly barcode from an entity ID
 * if an explicit `barcode` field is not yet saved.
 */
function hashToDigits(input: string, length = 6): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0).toString();
  return positive.slice(-length).padStart(length, '0');
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function generateUniqueBarcode(prefix: 'M' | 'T'): string {
  const nowDigits = Date.now().toString().slice(-4);
  const randDigits = Math.floor(10 + Math.random() * 90).toString();
  return `${prefix}${nowDigits}${randDigits}`;
}

export function getMemberBarcode(member: Pick<Member, 'id' | 'barcode'>): string {
  if (member.barcode && member.barcode.trim()) {
    return member.barcode.trim().toUpperCase();
  }
  // Extract trailing numeric digits if it matches m-<timestamp>, else hash
  const match = member.id.match(/(\d{6,})$/);
  if (match) {
    return `M${match[1].slice(-6)}`;
  }
  return `M${hashToDigits(member.id, 6)}`;
}

export function getTrainerBarcode(trainer: Pick<Trainer, 'id' | 'barcode'>): string {
  if (trainer.barcode && trainer.barcode.trim()) {
    return trainer.barcode.trim().toUpperCase();
  }
  const match = trainer.id.match(/(\d{6,})$/);
  if (match) {
    return `T${match[1].slice(-6)}`;
  }
  return `T${hashToDigits(trainer.id, 6)}`;
}

/**
 * Maps Arabic QWERTY physical key characters back to English uppercase
 * so USB barcode scanners work even when the OS keyboard is set to Arabic.
 */
const ARABIC_TO_QWERTY_MAP: Record<string, string> = {
  'ض': 'Q', 'ص': 'W', 'ث': 'E', 'ق': 'R', 'ف': 'T', 'غ': 'Y', 'ع': 'U', 'ه': 'I', 'خ': 'O', 'ح': 'P',
  'ش': 'A', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'أ': 'H', 'إ': 'H', 'آ': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L',
  'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'لا': 'B', 'ى': 'N', 'ة': 'M',
};

/**
 * Normalizes Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩), Arabic QWERTY-mapped letters
 * (e.g. ة->M, ف->T when a USB scanner fires on an Arabic keyboard),
 * control characters, and whitespace from scanner / camera / keyboard input.
 */
export function normalizeScanInput(raw: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';

  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF\r\n\t]/g, '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/لا/g, 'B')
    .split('')
    .map((ch) => ARABIC_TO_QWERTY_MAP[ch] ?? ch)
    .join('')
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function findMemberByBarcode(members: Member[], rawCode: string): Member | undefined {
  const normalized = normalizeScanInput(rawCode);
  if (!normalized) return undefined;

  const normalizedDigits = normalized.replace(/\D/g, '');

  // Pass 1: exact match on barcode, derived barcode, ID, or phone
  const exact = members.find((m) => {
    const derived = getMemberBarcode(m).toUpperCase();
    const rawId = m.id.toUpperCase();
    const cleanPhone = (m.phone || '').replace(/\D/g, '');

    if (derived === normalized) return true;
    if (m.barcode && normalizeScanInput(m.barcode) === normalized) return true;
    if (rawId === normalized) return true;
    if (normalizedDigits.length >= 8 && cleanPhone && (cleanPhone === normalizedDigits || cleanPhone.endsWith(normalizedDigits) || normalizedDigits.endsWith(cleanPhone))) {
      return true;
    }
    return false;
  });

  if (exact) return exact;

  // Pass 2: match numeric suffix of barcode if user/scanner sent digits only (e.g. "648747" -> "M648747")
  if (normalizedDigits.length >= 5 && /^\d+$/.test(normalized)) {
    return members.find((m) => {
      const derivedDigits = getMemberBarcode(m).replace(/\D/g, '');
      return derivedDigits === normalizedDigits;
    });
  }

  return undefined;
}

export function findTrainerByBarcode(trainers: Trainer[], rawCode: string): Trainer | undefined {
  const normalized = normalizeScanInput(rawCode);
  if (!normalized) return undefined;

  const exact = trainers.find((t) => {
    const derived = getTrainerBarcode(t).toUpperCase();
    const rawId = t.id.toUpperCase();

    if (derived === normalized) return true;
    if (t.barcode && normalizeScanInput(t.barcode) === normalized) return true;
    if (rawId === normalized) return true;
    return false;
  });

  if (exact) return exact;

  if (/^\d{5,}$/.test(normalized)) {
    return trainers.find((t) => getTrainerBarcode(t).replace(/\D/g, '') === normalized);
  }

  return undefined;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playScanSound(kind: 'success' | 'checkout' | 'warning' | 'error'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const playTone = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', volume = 0.08) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(volume, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  };

  if (kind === 'success') {
    playTone(880, 0, 0.1, 'sine', 0.09);
    playTone(1320, 0.08, 0.14, 'sine', 0.08);
  } else if (kind === 'checkout') {
    playTone(1046, 0, 0.1, 'sine', 0.08);
    playTone(784, 0.09, 0.14, 'sine', 0.08);
  } else if (kind === 'warning') {
    playTone(520, 0, 0.14, 'triangle', 0.1);
    playTone(440, 0.16, 0.18, 'triangle', 0.1);
  } else {
    playTone(220, 0, 0.22, 'sawtooth', 0.06);
  }
}
