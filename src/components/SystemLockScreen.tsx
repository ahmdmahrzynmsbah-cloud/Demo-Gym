import React from 'react';
import { ShieldOff } from 'lucide-react';

export default function SystemLockScreen() {
  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9999] min-h-[100dvh] w-full bg-[#131920] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden"
    >
      {/* Subtle dark atmospheric grid backdrop */}
      <div className="fixed inset-0 bg-[linear-gradient(rgba(239,68,68,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(239,68,68,0.03)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] bg-red-600/10 rounded-full blur-[130px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-lg bg-[#1b232c] border border-red-500/35 rounded-3xl p-7 sm:p-10 shadow-2xl text-center space-y-5">
        <div className="mx-auto w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-red-500/10 border border-red-500/35 flex items-center justify-center">
          <ShieldOff className="w-8 h-8 sm:w-10 sm:h-10 text-red-400" strokeWidth={2.2} />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            تم إيقاف النظام مؤقتاً
          </h1>
          <p dir="ltr" className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">
            System Access Suspended
          </p>
        </div>

        <div className="bg-black/35 border border-red-500/20 rounded-2xl p-4 sm:p-5 space-y-2">
          <p className="text-sm sm:text-base font-bold text-[#F1F5F9] leading-relaxed">
            تم تعطيل الوصول إلى هذا النظام بالكامل بقرار من الإدارة.
            لا يمكن تسجيل الدخول أو تنفيذ أي عمليات في الوقت الحالي.
          </p>
          <p className="text-xs text-[#A3B5C0] leading-relaxed">
            يرجى التواصل مع مسؤول النظام لمزيد من التفاصيل أو لإعادة التفعيل.
          </p>
        </div>

        <div className="pt-1 text-[11px] text-[#8A9CA8] font-semibold">
          جميع البيانات محفوظة ولن يتم فقدان أي سجل.
        </div>
      </div>
    </div>
  );
}
