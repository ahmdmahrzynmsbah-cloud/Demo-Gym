import React, { useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Member, Trainer } from '../types';
import { getMemberBarcode, getTrainerBarcode } from '../lib/barcode';
import { realmDB } from '../lib/realm';
import BarcodeSvg from './BarcodeSvg';
import GymLogo from './GymLogo';
import { X, Printer, Download, Copy, Check, Users } from 'lucide-react';

export interface BarcodeCardItem {
  id: string;
  name: string;
  subtitle: string;
  code: string;
  type: 'member' | 'trainer';
  gender: 'male' | 'female';
  metaLine: string;
  phone?: string;
}

interface BarcodeCardModalProps {
  lang: 'ar' | 'en';
  items: BarcodeCardItem[];
  title?: string;
  onClose: () => void;
}

export function memberToCardItem(member: Member, lang: 'ar' | 'en'): BarcodeCardItem {
  const isRtl = lang === 'ar';
  const planMap: Record<string, string> = isRtl
    ? { monthly: 'شهري', '3-months': '3 أشهر', '6-months': '6 أشهر', '1-year': 'سنوي' }
    : { monthly: 'Monthly', '3-months': '3 Months', '6-months': '6 Months', '1-year': '1 Year' };
  const cat = member.subscriptionCategory === 'cardio'
    ? (isRtl ? 'كارديو' : 'Cardio')
    : (isRtl ? 'جيم' : 'Gym');
  return {
    id: member.id,
    name: member.fullName,
    subtitle: `${planMap[member.subscriptionType] || member.subscriptionType} · ${cat}`,
    code: getMemberBarcode(member),
    type: 'member',
    gender: member.gender,
    metaLine: isRtl ? `ينتهي: ${member.endDate}` : `Expires: ${member.endDate}`,
    phone: member.phone,
  };
}

export function trainerToCardItem(trainer: Trainer, lang: 'ar' | 'en'): BarcodeCardItem {
  const isRtl = lang === 'ar';
  return {
    id: trainer.id,
    name: trainer.name,
    subtitle: isRtl
      ? `مدرب · ${trainer.gender === 'male' ? 'قسم الرجال' : 'قسم النساء'}`
      : `Coach · ${trainer.gender === 'male' ? 'Male Section' : 'Female Section'}`,
    code: getTrainerBarcode(trainer),
    type: 'trainer',
    gender: trainer.gender,
    metaLine: isRtl
      ? `الوردية: ${trainer.shiftStart} - ${trainer.shiftEnd}`
      : `Shift: ${trainer.shiftStart} - ${trainer.shiftEnd}`,
  };
}

export default function BarcodeCardModal({ lang, items, title, onClose }: BarcodeCardModalProps) {
  const isRtl = lang === 'ar';
  const settings = realmDB.getSettings();
  const appName = settings.appName || (isRtl ? 'ديمو جيم' : 'DEMO GYM');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyCode = async (item: BarcodeCardItem) => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard error
    }
  };

  const handleDownloadCardPng = (item: BarcodeCardItem) => {
    const width = 680;
    const height = 400;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Dark athletic background
    ctx.fillStyle = '#182026';
    ctx.fillRect(0, 0, width, height);

    // Subtle lime top bar
    ctx.fillStyle = '#C4D600';
    ctx.fillRect(0, 0, width, 12);

    // Outer frame
    ctx.strokeStyle = 'rgba(196, 214, 0, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 28, width - 36, height - 46);

    // Gym brand text
    ctx.fillStyle = '#C4D600';
    ctx.font = 'bold 20px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(appName.toUpperCase(), width / 2, 68);

    // Role / Type label
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 15px Cairo, sans-serif';
    ctx.fillText(item.type === 'member' ? (isRtl ? 'بطاقة عضوية' : 'MEMBER CARD') : (isRtl ? 'بطاقة مدرب' : 'COACH CARD'), width / 2, 94);

    // Name
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Cairo, sans-serif';
    ctx.fillText(item.name, width / 2, 142);

    // Subtitle & meta
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 17px Cairo, sans-serif';
    ctx.fillText(`${item.subtitle}  ·  ${item.metaLine}`, width / 2, 178);

    // Generate crisp barcode onto a temporary canvas
    const bcCanvas = document.createElement('canvas');
    JsBarcode(bcCanvas, item.code, {
      format: 'CODE128',
      lineColor: '#000000',
      background: '#ffffff',
      width: 2.8,
      height: 88,
      displayValue: true,
      fontSize: 18,
      fontOptions: 'bold',
      font: 'monospace',
      margin: 26,
      marginLeft: 30,
      marginRight: 30,
    });

    const maxBoxW = width - 84;
    const drawScale = bcCanvas.width > maxBoxW ? maxBoxW / bcCanvas.width : 1;
    const drawW = Math.round(bcCanvas.width * drawScale);
    const drawH = Math.round(bcCanvas.height * drawScale);
    const boxW = Math.max(drawW, 360);
    const boxH = drawH;
    const boxX = (width - boxW) / 2;
    const boxY = 212;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    const drawX = boxX + (boxW - drawW) / 2;
    ctx.drawImage(bcCanvas, drawX, boxY, drawW, drawH);

    // Footer hint
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 13px Cairo, sans-serif';
    ctx.fillText(
      isRtl ? 'امسح البطاقة عند البوابة لتسجيل الحضور والانصراف' : 'Scan at the front desk for check-in & check-out',
      width / 2,
      height - 30
    );

    const link = document.createElement('a');
    link.download = `${item.type}-card-${item.code}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="bg-[#1c242b] border border-muted-teal/30 rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-muted-teal/15 bg-[#161d24] no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 text-primary shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-white truncate">
              {title ||
                (items.length === 1
                  ? (isRtl ? 'بطاقة الباركود' : 'Barcode ID Card')
                  : (isRtl ? `طباعة بطاقات الباركود (${items.length})` : `Print Barcode Cards (${items.length})`))}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-primary text-black text-xs font-bold rounded-lg hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap min-h-[38px]"
            >
              <Printer className="w-4 h-4" />
              <span>{isRtl ? 'طباعة البطاقات' : 'Print Cards'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-muted-teal hover:text-white hover:bg-white/10 rounded-lg cursor-pointer transition-colors"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cards grid */}
        <div
          id="barcode-cards-printable-area"
          className="p-3.5 sm:p-6 overflow-y-auto flex-1 bg-[#212930]"
        >
          {items.length === 0 ? (
            <p className="text-center text-sm text-muted-teal py-10">
              {isRtl ? 'لا توجد بطاقات للعرض حالياً.' : 'No cards available to display.'}
            </p>
          ) : (
            <div
              className={`grid gap-5 ${
                items.length === 1 ? 'grid-cols-1 max-w-md mx-auto' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {items.map((item) => (
                <div
                  key={item.id}
                  className="barcode-id-card bg-[#182026] border border-muted-teal/25 rounded-2xl overflow-hidden flex flex-col"
                >
                  {/* Top brand stripe */}
                  <div className="h-1.5 bg-primary w-full" />

                  <div className="p-5 flex flex-col items-center text-center gap-3">
                    <div className="flex items-center gap-2.5">
                      <GymLogo size={36} className="shrink-0 print-logo-img" />
                      <div className="text-start">
                        <p className="text-sm font-bold text-white leading-tight">{appName}</p>
                        <p className="text-[11px] text-primary font-semibold">
                          {item.type === 'member'
                            ? (isRtl ? 'بطاقة عضوية' : 'Member Card')
                            : (isRtl ? 'بطاقة مدرب' : 'Coach Card')}
                        </p>
                      </div>
                    </div>

                    <div className="w-full border-t border-muted-teal/15 pt-3 space-y-1">
                      <h4 className="text-lg font-bold text-white truncate">{item.name}</h4>
                      <p className="text-xs text-muted-teal">
                        {item.subtitle}
                        <span className="mx-1.5">·</span>
                        <span className="tabular-nums">{item.metaLine}</span>
                      </p>
                    </div>

                    {/* High-contrast white barcode box for effortless optical scanning */}
                    <div className="w-full max-w-full overflow-x-auto flex justify-center pt-1">
                      <BarcodeSvg value={item.code} height={52} width={1.9} fontSize={13} />
                    </div>

                    {/* Actions (Hidden when printing) */}
                    <div className="w-full flex items-center justify-center gap-2 pt-2 border-t border-muted-teal/15 no-print">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(item)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-gray/40 hover:bg-slate-gray/70 border border-muted-teal/20 text-light-gray text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span dir={copiedId === item.id ? undefined : 'ltr'}>
                          {copiedId === item.id ? (isRtl ? 'تم النسخ' : 'Copied') : item.code}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadCardPng(item)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/15 hover:bg-primary/25 border border-primary/35 text-primary text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'حفظ صورة' : 'Save PNG'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
