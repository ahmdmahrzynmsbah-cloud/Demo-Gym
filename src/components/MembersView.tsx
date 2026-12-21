import React, { useState } from 'react';
import { Member, SubscriptionType } from '../types';
import { translations } from '../lib/translations';
import { realmDB, CURRENT_DATE_STR } from '../lib/realm';
import { Plus, Search, HelpCircle, Edit2, Trash2, Printer, Activity, Check, X, Sliders, IdCard, RefreshCw } from 'lucide-react';
import MemberReport from './MemberReport';
import BarcodeCardModal, { BarcodeCardItem, memberToCardItem } from './BarcodeCardModal';
import ScrollableTable from './ScrollableTable';
import { generateUniqueBarcode, getMemberBarcode, sanitizeBarcodeValue } from '../lib/barcode';
import { motion } from 'motion/react';

interface MembersViewProps {
  role: 'admin' | 'male-trainer' | 'female-trainer';
  lang: 'ar' | 'en';
  members: Member[];
  onRefresh: () => void;
}

export default function MembersView({ role, lang, members, onRefresh }: MembersViewProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const isAdmin = role === 'admin';

  const settings = realmDB.getSettings();

  const getSubPrice = (type: SubscriptionType, category: 'regular' | 'cardio') => {
    if (category === 'cardio') {
      if (type === 'monthly') return settings.pricingCardioMonthly ?? 350;
      if (type === '3-months') return settings.pricingCardio3Months ?? 900;
      if (type === '6-months') return settings.pricingCardio6Months ?? 1600;
      if (type === '1-year') return settings.pricingCardio1Year ?? 2500;
    } else {
      if (type === 'monthly') return settings.pricingRegularMonthly ?? 250;
      if (type === '3-months') return settings.pricingRegular3Months ?? 650;
      if (type === '6-months') return settings.pricingRegular6Months ?? 1100;
      if (type === '1-year') return settings.pricingRegular1Year ?? 1800;
    }
    return 250;
  };

  // States
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [selectedReportMember, setSelectedReportMember] = useState<Member | null>(null);
  const [memberToDelete, setMemberToDelete] = useState<Member | null>(null);
  const [barcodeCardsModal, setBarcodeCardsModal] = useState<BarcodeCardItem[] | null>(null);
  const [isManualEnglishDate, setIsManualEnglishDate] = useState(false);
  const [showPriceConfigModal, setShowPriceConfigModal] = useState(false);

  // States for customizing prices
  const [pricingFormData, setPricingFormData] = useState<{
    pricingRegularMonthly: number | '';
    pricingRegular3Months: number | '';
    pricingRegular6Months: number | '';
    pricingRegular1Year: number | '';
    pricingCardioMonthly: number | '';
    pricingCardio3Months: number | '';
    pricingCardio6Months: number | '';
    pricingCardio1Year: number | '';
    pricingSession1: number | '';
    pricingSession4: number | '';
    pricingSession8: number | '';
    pricingSession12: number | '';
    pricingSessionKids: number | '';
    pricingSessionAdults: number | '';
  }>({
    pricingRegularMonthly: settings.pricingRegularMonthly ?? 250,
    pricingRegular3Months: settings.pricingRegular3Months ?? 650,
    pricingRegular6Months: settings.pricingRegular6Months ?? 1100,
    pricingRegular1Year: settings.pricingRegular1Year ?? 1800,
    pricingCardioMonthly: settings.pricingCardioMonthly ?? 350,
    pricingCardio3Months: settings.pricingCardio3Months ?? 900,
    pricingCardio6Months: settings.pricingCardio6Months ?? 1600,
    pricingCardio1Year: settings.pricingCardio1Year ?? 2500,
    pricingSession1: settings.pricingSession1 ?? 50,
    pricingSession4: settings.pricingSession4 ?? 180,
    pricingSession8: settings.pricingSession8 ?? 320,
    pricingSession12: settings.pricingSession12 ?? 450,
    pricingSessionKids: settings.pricingSessionKids ?? 30,
    pricingSessionAdults: settings.pricingSessionAdults ?? 50,
  });

  // Form states
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    gender: 'male' as 'male' | 'female',
    subscriptionType: 'monthly' as SubscriptionType,
    subscriptionPrice: getSubPrice('monthly', 'regular') as number | '',
    paidAmount: getSubPrice('monthly', 'regular') as number | '',
    subscriptionCategory: 'regular' as 'regular' | 'cardio',
    startDate: CURRENT_DATE_STR,
    isActive: true,
    barcode: generateUniqueBarcode('M'),
  });

  const isMaleSectionOnly = role === 'male-trainer';
  const isFemaleSectionOnly = role === 'female-trainer';

  // Filters based on Trainer permissions & status selection
  const filteredMembers = members.filter(m => {
    // Search filter
    const cleanSearch = searchTerm.toLowerCase();
    const matchesSearch = 
      m.fullName.toLowerCase().includes(cleanSearch) || 
      m.phone.includes(searchTerm) ||
      getMemberBarcode(m).toLowerCase().includes(cleanSearch);

    if (!matchesSearch) return false;

    // Segment filter
    if (isMaleSectionOnly && m.gender !== 'male') return false;
    if (isFemaleSectionOnly && m.gender !== 'female') return false;

    // Status filter
    const isExpired = !m.isActive || (m.endDate && m.endDate < CURRENT_DATE_STR);
    if (statusFilter === 'active' && isExpired) return false;
    if (statusFilter === 'expired' && !isExpired) return false;

    return true;
  });

  // Calculate End Date helper
  const calculateEndDate = (startStr: string, type: SubscriptionType): string => {
    const start = new Date(startStr);
    let daysToAdd = 30;
    if (type === '3-months') daysToAdd = 90;
    else if (type === '6-months') daysToAdd = 180;
    else if (type === '1-year') daysToAdd = 365;

    start.setDate(start.getDate() + daysToAdd);
    
    // format as YYYY-MM-DD
    const yyyy = start.getFullYear();
    const mm = String(start.getMonth() + 1).padStart(2, '0');
    const dd = String(start.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const currentCalculatedEndDate = calculateEndDate(formData.startDate, formData.subscriptionType);

  // Helper functions to parse and handle dropdown selectors for English-only numbers in start date
  const parseDateParts = (dateStr: string) => {
    const parts = (dateStr || '').split('-');
    const y = parts[0] || new Date().getFullYear().toString();
    const m = parts[1] || String(new Date().getMonth() + 1).padStart(2, '0');
    const d = parts[2] || String(new Date().getDate()).padStart(2, '0');
    return { y, m, d };
  };

  const handleDatePartChange = (part: 'y' | 'm' | 'd', val: string) => {
    const { y, m, d } = parseDateParts(formData.startDate);
    let newY = y;
    let newM = m;
    let newD = d;
    if (part === 'y') newY = val;
    if (part === 'm') newM = val;
    if (part === 'd') newD = val;

    const formattedY = newY;
    const formattedM = String(Number(newM)).padStart(2, '0');
    const formattedD = String(Number(newD)).padStart(2, '0');

    setFormData({
      ...formData,
      startDate: `${formattedY}-${formattedM}-${formattedD}`
    });
  };

  // Submit Handler
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Prevent gender mismatch for sectional trainers
    let finalGender = formData.gender;
    if (isMaleSectionOnly) finalGender = 'male';
    if (isFemaleSectionOnly) finalGender = 'female';

    const calcEndDate = calculateEndDate(formData.startDate, formData.subscriptionType);
    const totalSubPrice = Number(formData.subscriptionPrice || 0);
    const paidAmt = formData.paidAmount === '' ? totalSubPrice : Number(formData.paidAmount);
    const remainingAmt = Math.max(0, totalSubPrice - paidAmt);

    if (editingMember) {
      const updated: Member = {
        ...editingMember,
        fullName: formData.fullName,
        phone: formData.phone,
        gender: finalGender,
        subscriptionType: formData.subscriptionType,
        subscriptionPrice: totalSubPrice,
        paidAmount: paidAmt,
        remainingAmount: remainingAmt,
        subscriptionCategory: formData.subscriptionCategory,
        startDate: formData.startDate,
        endDate: calcEndDate,
        isActive: formData.isActive,
        barcode: sanitizeBarcodeValue(formData.barcode) || getMemberBarcode(editingMember),
      };
      realmDB.saveMember(updated);
      setEditingMember(null);
    } else {
      const newId = `m-${Date.now()}`;
      const existingCodes = members.map((m) => getMemberBarcode(m));
      const created: Member = {
        id: newId,
        fullName: formData.fullName,
        phone: formData.phone,
        gender: finalGender,
        subscriptionType: formData.subscriptionType,
        subscriptionPrice: totalSubPrice,
        paidAmount: paidAmt,
        remainingAmount: remainingAmt,
        subscriptionCategory: formData.subscriptionCategory,
        startDate: formData.startDate,
        endDate: calcEndDate,
        isActive: formData.isActive,
        registrationDate: CURRENT_DATE_STR,
        barcode: sanitizeBarcodeValue(formData.barcode) || generateUniqueBarcode('M', existingCodes),
        history: {
          attendedDates: [],
          missedDates: []
        }
      };
      realmDB.saveMember(created);
    }

    // Reset Form
    setFormData({
      fullName: '',
      phone: '',
      gender: isFemaleSectionOnly ? 'female' : 'male',
      subscriptionType: 'monthly',
      subscriptionPrice: getSubPrice('monthly', 'regular'),
      paidAmount: getSubPrice('monthly', 'regular'),
      subscriptionCategory: 'regular',
      startDate: CURRENT_DATE_STR,
      isActive: true,
      barcode: generateUniqueBarcode('M', members.map((m) => getMemberBarcode(m))),
    });
    setShowAddModal(false);
    onRefresh();
  };

  const handleEdit = (m: Member) => {
    setEditingMember(m);
    const subPrice = m.subscriptionPrice !== undefined ? m.subscriptionPrice : getSubPrice(m.subscriptionType, m.subscriptionCategory || 'regular');
    setFormData({
      fullName: m.fullName,
      phone: m.phone,
      gender: m.gender,
      subscriptionType: m.subscriptionType,
      subscriptionPrice: subPrice,
      paidAmount: m.paidAmount !== undefined ? m.paidAmount : subPrice,
      subscriptionCategory: m.subscriptionCategory || 'regular',
      startDate: m.startDate,
      isActive: m.isActive,
      barcode: getMemberBarcode(m),
    });
    setShowAddModal(true);
  };

  const handleDelete = (id: string) => {
    if (!isAdmin) return;
    const mem = members.find(m => m.id === id);
    if (mem) {
      setMemberToDelete(mem);
    }
  };

  const confirmDeleteMember = () => {
    if (!isAdmin) return;
    if (memberToDelete) {
      realmDB.deleteMember(memberToDelete.id);
      setMemberToDelete(null);
      onRefresh();
    }
  };

  const toggleMemberActive = (member: Member) => {
    const updated: Member = {
      ...member,
      isActive: !member.isActive
    };
    realmDB.saveMember(updated);
    onRefresh();
  };

  const handleSettleDebt = (member: Member) => {
    const total = member.subscriptionPrice !== undefined ? member.subscriptionPrice : getSubPrice(member.subscriptionType, member.subscriptionCategory || 'regular');
    const prevDebt = member.remainingAmount || 0;
    const updated: Member = {
      ...member,
      paidAmount: total,
      remainingAmount: 0
    };
    realmDB.saveMember(updated);
    realmDB.addLog(
      `تم سداد مديونية العضو "${member.fullName}" بالكامل بقيمة ${prevDebt} ج.م وتصفير حسابه.`,
      `Outstanding debt of ${prevDebt} EGP fully settled and cleared for member: "${member.fullName}".`,
      'subscription'
    );
    onRefresh();
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      
      {/* Upper desk actions */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 border-b border-muted-teal/15 pb-5 no-print">
        <div>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-white uppercase tracking-wider flex items-center gap-2.5 sm:gap-3">
            <span className="w-2 sm:w-2.5 h-6 sm:h-8 bg-primary rounded-full inline-block shrink-0"></span>
            {t.navMembers}
          </h2>
          <p className="text-xs sm:text-sm text-muted-teal mt-1">{t.tagline}</p>
        </div>
        
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
          {isAdmin && (
            <button
              id="btn-configure-prices"
              onClick={() => {
                const s = realmDB.getSettings();
                setPricingFormData({
                  pricingRegularMonthly: s.pricingRegularMonthly ?? 250,
                  pricingRegular3Months: s.pricingRegular3Months ?? 650,
                  pricingRegular6Months: s.pricingRegular6Months ?? 1100,
                  pricingRegular1Year: s.pricingRegular1Year ?? 1800,
                  pricingCardioMonthly: s.pricingCardioMonthly ?? 350,
                  pricingCardio3Months: s.pricingCardio3Months ?? 900,
                  pricingCardio6Months: s.pricingCardio6Months ?? 1600,
                  pricingCardio1Year: s.pricingCardio1Year ?? 2500,
                  pricingSession1: s.pricingSession1 ?? 50,
                  pricingSession4: s.pricingSession4 ?? 180,
                  pricingSession8: s.pricingSession8 ?? 320,
                  pricingSession12: s.pricingSession12 ?? 450,
                  pricingSessionKids: s.pricingSessionKids ?? 30,
                  pricingSessionAdults: s.pricingSessionAdults ?? 50,
                });
                setShowPriceConfigModal(true);
              }}
              className="flex items-center justify-center gap-2 px-4 py-3 bg-[#202931] border border-muted-teal/20 text-[#C4D600] font-bold uppercase tracking-wider text-xs rounded-xl shadow hover:bg-[#2A3540] transition duration-150 cursor-pointer"
              title={isRtl ? "تعديل أسعار الاشتراكات التلقائية" : "Configure Default Pricing"}
            >
              <Sliders className="w-4 h-4 text-primary" />
              <span>{isRtl ? "تعديل تسعيرات العضوية" : "Set Rates"}</span>
            </button>
          )}

          <button
            id="btn-print-all-member-cards"
            type="button"
            onClick={() => setBarcodeCardsModal(filteredMembers.map((m) => memberToCardItem(m, lang)))}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-[#202931] border border-muted-teal/20 text-white font-bold text-xs rounded-xl shadow hover:bg-[#2A3540] transition duration-150 cursor-pointer whitespace-nowrap"
          >
            <IdCard className="w-4 h-4 text-primary" />
            <span>{isRtl ? 'بطاقات الباركود' : 'Barcode Cards'}</span>
          </button>

          <button
            id="btn-add-new-member"
            onClick={() => {
              setEditingMember(null);
              const initialPrice = getSubPrice('monthly', 'regular');
              setFormData({
                fullName: '',
                phone: '',
                gender: isFemaleSectionOnly ? 'female' : 'male',
                subscriptionType: 'monthly',
                subscriptionPrice: initialPrice,
                paidAmount: initialPrice,
                subscriptionCategory: 'regular',
                startDate: CURRENT_DATE_STR,
                isActive: true,
                barcode: generateUniqueBarcode('M'),
              });
              setShowAddModal(true);
            }}
            className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-5 py-3 bg-primary text-black font-extrabold uppercase tracking-widest text-xs rounded-xl shadow-lg hover:opacity-90 transition-all cursor-pointer min-h-[44px]"
          >
            <Plus className="w-4 h-4 text-black stroke-[3]" />
            {t.addNew}
          </button>
        </div>
      </div>

      {/* Grid search and Segment alert */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 sm:gap-4 bg-slate-gray/15 p-3 sm:p-4 rounded-xl border border-muted-teal/10 no-print">
        <div className="relative flex-1 w-full flex flex-col sm:flex-row gap-2.5 sm:gap-3">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 start-3.5 -translate-y-1/2 text-muted-teal w-4 h-4 pointer-events-none" />
            <input
              id="fld-member-search"
              type="text"
              placeholder={t.searchPlaceholder}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 bg-black/30 border border-muted-teal/25 rounded-xl ps-11 pe-4 text-white text-sm focus:outline-none focus:border-primary placeholder-muted-teal/65"
            />
          </div>
          
          {/* Status filtering segmented badges */}
          <div className="grid grid-cols-3 sm:flex bg-black/45 hover:border-muted-teal/40 transition-colors border border-muted-teal/20 rounded-xl p-1 gap-1 w-full sm:w-auto shrink-0">
            <button
              id="filter-all"
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-2 sm:py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-primary text-black shadow-md'
                  : 'text-muted-teal hover:text-white'
              }`}
            >
              {isRtl ? 'الكل' : 'All'}
            </button>
            <button
              id="filter-active"
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-2 sm:py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === 'active'
                  ? 'bg-emerald-500 text-white shadow-md'
                  : 'text-muted-teal hover:text-white'
              }`}
            >
              {isRtl ? 'النشطة' : 'Active'}
            </button>
            <button
              id="filter-expired"
              type="button"
              onClick={() => setStatusFilter('expired')}
              className={`px-2.5 py-2 sm:py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === 'expired'
                  ? 'bg-red-500 text-white shadow-md font-black ring-1 ring-red-400/40'
                  : 'text-muted-teal hover:text-white'
              }`}
            >
              {isRtl ? 'المنتهية' : 'Expired'}
            </button>
          </div>
        </div>
        {(isMaleSectionOnly || isFemaleSectionOnly) && (
          <div className="px-4 py-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-200 text-xs">
            {t.notAuthorized}
          </div>
        )}
      </div>

      {/* Mobile Cards View (< md) */}
      <div className="md:hidden space-y-3 no-print">
        {filteredMembers.length === 0 ? (
          <div className="bg-slate-gray/25 border border-muted-teal/15 rounded-2xl px-5 py-12 text-center text-xs text-muted-teal italic">
            {t.noRecords}
          </div>
        ) : (
          filteredMembers.map((member) => {
            const hasDebt = member.remainingAmount !== undefined && member.remainingAmount > 0;
            const subPrice = member.subscriptionPrice !== undefined
              ? member.subscriptionPrice
              : getSubPrice(member.subscriptionType, member.subscriptionCategory || 'regular');
            const planLabel = member.subscriptionType === 'monthly'
              ? t.monthly
              : member.subscriptionType === '3-months'
              ? t['3-months']
              : member.subscriptionType === '6-months'
              ? t['6-months']
              : t['1-year'];
            return (
              <div
                key={member.id}
                className={`bg-slate-gray/25 border rounded-2xl p-4 space-y-3 shadow-md ${
                  hasDebt ? 'border-red-500/35' : 'border-muted-teal/15'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {hasDebt && (
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0" />
                      )}
                      <h3 className={`text-sm font-black truncate ${hasDebt ? 'text-red-300' : 'text-white'}`}>
                        {member.fullName}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-teal mt-1 tabular-nums">
                      <span dir="ltr">{member.phone}</span>
                      <span>·</span>
                      <span dir="ltr" className="text-primary/90 font-semibold">{getMemberBarcode(member)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleMemberActive(member)}
                    aria-label={member.isActive ? (isRtl ? 'نشط' : 'Active') : (isRtl ? 'متوقف' : 'Inactive')}
                    className="relative flex items-center h-6 w-12 rounded-full p-0.5 cursor-pointer focus:outline-none transition-colors shrink-0"
                    style={{ backgroundColor: member.isActive ? '#C4D600' : '#333F48' }}
                  >
                    <motion.div
                      layout
                      className="bg-white h-5 w-5 rounded-full shadow-md"
                      animate={{ x: member.isActive ? (isRtl ? -22 : 22) : 0 }}
                    />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={`px-2 py-0.5 rounded font-bold ${member.gender === 'male' ? 'bg-blue-900/35 text-blue-300' : 'bg-pink-900/35 text-pink-300'}`}>
                    {member.gender === 'male' ? t.male : t.female}
                  </span>
                  <span className={`px-2 py-0.5 rounded font-bold ${
                    member.subscriptionCategory === 'cardio'
                      ? 'bg-amber-400/15 text-amber-300'
                      : 'bg-emerald-400/15 text-emerald-300'
                  }`}>
                    {member.subscriptionCategory === 'cardio' ? (isRtl ? 'كارديو' : 'Cardio') : (isRtl ? 'جيم' : 'Gym')}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/30 text-light-gray font-semibold">
                    {planLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] bg-black/20 rounded-xl p-2.5 border border-muted-teal/10 tabular-nums">
                  <div>
                    <span className="text-muted-teal block text-[10px]">{t.startDate}</span>
                    <span className="text-white font-semibold" dir="ltr">{member.startDate}</span>
                  </div>
                  <div>
                    <span className="text-muted-teal block text-[10px]">{t.endDate}</span>
                    <span className="text-white font-semibold" dir="ltr">{member.endDate}</span>
                  </div>
                  <div>
                    <span className="text-muted-teal block text-[10px]">{isRtl ? 'السعر / المدفوع' : 'Price / Paid'}</span>
                    <span className="text-primary font-bold">
                      {subPrice} / {member.paidAmount ?? subPrice} {isRtl ? 'ج.م' : 'EGP'}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-teal block text-[10px]">{isRtl ? 'المتبقي' : 'Remaining'}</span>
                    {hasDebt ? (
                      <button
                        type="button"
                        onClick={() => handleSettleDebt(member)}
                        className="text-red-400 font-black underline cursor-pointer text-start"
                      >
                        {member.remainingAmount} {isRtl ? 'ج.م (تسوية)' : 'EGP (Settle)'}
                      </button>
                    ) : (
                      <span className="text-emerald-400 font-bold">{isRtl ? 'خالص' : 'Paid'}</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBarcodeCardsModal([memberToCardItem(member, lang)])}
                    className="h-10 flex items-center justify-center gap-1 bg-black/30 border border-muted-teal/20 text-primary rounded-xl text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                    title={isRtl ? 'بطاقة الباركود' : 'Barcode Card'}
                  >
                    <IdCard className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReportMember(member)}
                    className="h-10 flex items-center justify-center gap-1 bg-black/30 border border-muted-teal/20 text-primary rounded-xl text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                    title={t.printReport}
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(member)}
                    className="h-10 flex items-center justify-center gap-1 bg-black/30 border border-muted-teal/20 text-sky-400 rounded-xl text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                    title={t.editItem}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(member.id)}
                      className="h-10 flex items-center justify-center gap-1 bg-red-950/30 border border-red-500/25 text-red-400 rounded-xl text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                      title={t.deleteItem}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Members Data Table (Desktop md+) */}
      <div className="hidden md:block bg-slate-gray/25 border border-muted-teal/15 rounded-2xl overflow-hidden shadow-xl no-print">
        <ScrollableTable isRtl={isRtl}>
          <table className="w-full min-w-[1140px] text-inner-grid text-sm text-light-gray text-left rtl:text-right border-separate border-spacing-0">
            <thead className="text-xs uppercase bg-black/25 text-muted-teal border-b border-muted-teal/15">
              <tr>
                <th scope="col" className="px-5 py-4 whitespace-nowrap sticky start-0 z-10 bg-[#1A2228] shadow-[inset_-1px_0_0_rgba(138,156,168,0.18)] rtl:shadow-[inset_1px_0_0_rgba(138,156,168,0.18)]">{t.fullName}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap">{t.phone}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap">{t.gender}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap">{t.subType}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap">{t.startDate}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap">{t.endDate}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap text-center">{t.activeStatus}</th>
                <th scope="col" className="px-5 py-4 whitespace-nowrap text-center">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-muted-teal/10">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-xs text-muted-teal italic bg-slate-gray/5">
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => (
                  <tr key={member.id} className="group hover:bg-black/10 transition-colors">
                    <td className="px-5 py-4 font-bold whitespace-nowrap sticky start-0 z-10 bg-[#2D3740] group-hover:bg-[#35414B] transition-colors shadow-[inset_-1px_0_0_rgba(138,156,168,0.16)] rtl:shadow-[inset_1px_0_0_rgba(138,156,168,0.16)]">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          {member.remainingAmount !== undefined && member.remainingAmount > 0 && (
                            <span className="relative flex h-2.5 w-2.5 flex-shrink-0" title={isRtl ? 'باقي مديونية للجيم' : 'Outstanding Debt'}>
                              <span className="animate-ping absolute inline-flex h-[10px] w-[10px] rounded-full bg-red-400 opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                            </span>
                          )}
                          <span className={member.remainingAmount !== undefined && member.remainingAmount > 0 ? "text-red-400 font-extrabold" : "text-white"}>
                            {member.fullName}
                          </span>
                        </div>
                        {member.remainingAmount !== undefined && member.remainingAmount > 0 && (
                          <div className="flex items-center gap-1.5 mt-0.5" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[10px] text-muted-teal/80">
                              {isRtl ? 'تسوية الدفع الكلي:' : 'Settle balance:'}
                            </span>
                            <button
                              id={`btn-settle-switch-${member.id}`}
                              onClick={() => handleSettleDebt(member)}
                              className="relative flex items-center h-4.5 w-9 rounded-full p-0.5 cursor-pointer focus:outline-none bg-black/40 border border-red-500/30 hover:bg-black/80 transition-all shadow"
                              title={isRtl ? 'سداد المديونية بالكامل' : 'Settle outstanding debt fully'}
                            >
                              <div className="bg-red-500 h-3 w-3 rounded-full" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 font-mono font-bold whitespace-nowrap">
                      <div className="tabular-nums" dir="ltr">{member.phone}</div>
                      <div className="text-[11px] text-muted-teal tabular-nums mt-0.5" dir="ltr">
                        {getMemberBarcode(member)}
                      </div>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-bold uppercase ${member.gender === 'male' ? 'bg-blue-900/30 text-blue-300' : 'bg-pink-900/30 text-pink-300'}`}>
                        {member.gender === 'male' ? t.male : t.female}
                      </span>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          {member.subscriptionType === 'monthly' ? t.monthly : 
                           member.subscriptionType === '3-months' ? t['3-months'] : 
                           member.subscriptionType === '6-months' ? t['6-months'] : t['1-year']}
                        </span>
                        <span className={`inline-block px-2 py-0.5 rounded-[5px] text-[10px] font-black border uppercase ${
                          member.subscriptionCategory === 'cardio'
                            ? 'bg-amber-400/15 text-amber-400 border-amber-500/25'
                            : 'bg-emerald-400/15 text-emerald-400 border-emerald-500/25'
                        }`}>
                          {member.subscriptionCategory === 'cardio' ? (isRtl ? 'اشتراك كارديو' : 'Cardio') : (isRtl ? 'اشتراك عادي (جيم)' : 'Regular Gym')}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono font-bold mt-1.5 flex items-center gap-2.5 tabular-nums">
                        <span className="text-primary">
                          {isRtl ? 'السعر: ' : 'Price: '}
                          {member.subscriptionPrice !== undefined ? member.subscriptionPrice : getSubPrice(member.subscriptionType, member.subscriptionCategory || 'regular')} {isRtl ? 'ج.م' : 'EGP'}
                        </span>
                        {member.paidAmount !== undefined && (
                          <span className="text-emerald-400">
                            {isRtl ? 'المدفوع: ' : 'Paid: '}
                            {member.paidAmount} {isRtl ? 'ج.م' : 'EGP'}
                          </span>
                        )}
                      </div>
                      {member.remainingAmount !== undefined && member.remainingAmount > 0 && (
                        <div className="flex items-center gap-2 mt-1.5 pt-1 border-t border-red-500/15">
                          <span className="text-[10px] text-red-400 font-black animate-pulse bg-red-950/20 px-1.5 py-0.5 rounded border border-red-500/25">
                            {isRtl ? 'المتبقي: ' : 'Debt: '}
                            {member.remainingAmount} {isRtl ? 'ج.م' : 'EGP'}
                          </span>
                          <button
                            id={`btn-settle-switch-sub-${member.id}`}
                            onClick={() => handleSettleDebt(member)}
                            className="relative flex items-center h-4.5 w-9 rounded-full p-0.5 cursor-pointer focus:outline-none bg-black/40 border border-red-500/30 hover:bg-black/80 transition-all shadow"
                            title={isRtl ? 'سداد المديونية بالكامل' : 'Settle outstanding debt fully'}
                          >
                            <div className="bg-red-500 h-3 w-3 rounded-full animate-bounce" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs whitespace-nowrap tabular-nums">
                      <span dir="ltr" className="inline-block">{member.startDate}</span>
                    </td>
                    <td className="px-5 py-4 font-mono text-xs whitespace-nowrap tabular-nums">
                      <span dir="ltr" className="inline-block">{member.endDate}</span>
                    </td>
                    
                    {/* Active Status Animated switch button using motion */}
                    <td className="px-5 py-4 text-center whitespace-nowrap">
                      <div className="flex justify-center">
                        <button
                          id={`toggle-active-${member.id}`}
                          onClick={() => toggleMemberActive(member)}
                          className="relative flex items-center h-6 w-12 rounded-full p-0.5 cursor-pointer focus:outline-none transition-colors"
                          style={{ backgroundColor: member.isActive ? '#C4D600' : '#333F48' }}
                        >
                          <motion.div
                            layout
                            className="bg-white h-5 w-5 rounded-full shadow-md"
                            animate={{ x: member.isActive ? (isRtl ? -22 : 22) : 0 }}
                          />
                        </button>
                      </div>
                    </td>

                    {/* Actions Panel */}
                    <td className="px-5 py-4 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          id={`btn-card-mem-${member.id}`}
                          onClick={() => setBarcodeCardsModal([memberToCardItem(member, lang)])}
                          title={isRtl ? 'بطاقة الباركود' : 'Barcode Card'}
                          className="p-1.5 bg-slate-gray/40 border border-muted-teal/20 text-primary hover:bg-primary/20 hover:border-primary/40 rounded transition-all cursor-pointer"
                        >
                          <IdCard className="w-4 h-4" />
                        </button>
                        <button
                          id={`btn-report-mem-${member.id}`}
                          onClick={() => setSelectedReportMember(member)}
                          title={t.printReport}
                          className="p-1.5 bg-slate-gray/40 border border-muted-teal/20 text-primary hover:bg-primary/20 hover:border-primary/40 rounded transition-all cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          id={`btn-edit-mem-${member.id}`}
                          onClick={() => handleEdit(member)}
                          title={t.editItem}
                          className="p-1.5 bg-slate-gray/40 border border-muted-teal/20 text-sky-400 hover:bg-sky-500/15 rounded transition-all cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            id={`btn-del-mem-${member.id}`}
                            onClick={() => handleDelete(member.id)}
                            title={t.deleteItem}
                            className="p-1.5 bg-slate-gray/40 border border-muted-teal/20 text-red-400 hover:bg-red-500/15 rounded transition-all cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollableTable>
      </div>

      {/* Member Report Dialog overlay */}
      {selectedReportMember && (
        <MemberReport
          member={selectedReportMember}
          lang={lang}
          role={role}
          onClose={() => setSelectedReportMember(null)}
        />
      )}

      {/* Barcode Card Modal */}
      {barcodeCardsModal && (
        <BarcodeCardModal
          lang={lang}
          items={barcodeCardsModal}
          onClose={() => setBarcodeCardsModal(null)}
        />
      )}

      {/* Add / Edit Member Overlay Form */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-[#212a32] border border-muted-teal/25 w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-muted-teal/15 bg-[#1a2229] shrink-0">
              <h3 className="text-base font-bold text-white">
                {editingMember ? t.editMemberTitle : t.addMemberTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-muted-teal hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                aria-label={isRtl ? 'إغلاق' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              {/* Scrollable Body */}
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
                {/* Row 1: Full Name & Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'اسم المشترك' : t.fullName}
                    </label>
                    <input
                      id="fld-[fullName]"
                      type="text"
                      required
                      placeholder={isRtl ? 'مثال: أحمد محمد علي' : 'e.g. Youssef Mansour'}
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3.5 text-white text-sm focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'رقم الهاتف' : t.phone}
                    </label>
                    <input
                      id="fld-[phone]"
                      type="tel"
                      required
                      dir="ltr"
                      placeholder="010XXXXXXXX"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3.5 text-white text-sm text-center tabular-nums focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {/* Row 2: Gender & Category */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'النوع' : t.gender}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        id="btn-gender-select-male"
                        type="button"
                        disabled={isFemaleSectionOnly}
                        onClick={() => setFormData({ ...formData, gender: 'male' })}
                        className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formData.gender === 'male'
                            ? 'border-blue-400 text-blue-200 bg-blue-500/15'
                            : 'border-muted-teal/20 text-light-gray bg-[#151c22] hover:border-muted-teal/40'
                        } ${isFemaleSectionOnly ? 'opacity-35 cursor-not-allowed' : ''}`}
                      >
                        {t.male}
                      </button>
                      <button
                        id="btn-gender-select-female"
                        type="button"
                        disabled={isMaleSectionOnly}
                        onClick={() => setFormData({ ...formData, gender: 'female' })}
                        className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formData.gender === 'female'
                            ? 'border-pink-400 text-pink-200 bg-pink-500/15'
                            : 'border-muted-teal/20 text-light-gray bg-[#151c22] hover:border-muted-teal/40'
                        } ${isMaleSectionOnly ? 'opacity-35 cursor-not-allowed' : ''}`}
                      >
                        {t.female}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'نوع الاشتراك' : 'Category'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        id="btn-category-select-regular"
                        type="button"
                        onClick={() => {
                          const p = getSubPrice(formData.subscriptionType, 'regular');
                          setFormData({
                            ...formData,
                            subscriptionCategory: 'regular',
                            subscriptionPrice: p,
                            paidAmount: p,
                          });
                        }}
                        className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formData.subscriptionCategory === 'regular'
                            ? 'border-emerald-400 text-emerald-200 bg-emerald-500/15'
                            : 'border-muted-teal/20 text-light-gray bg-[#151c22] hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'جيم' : 'Gym'}
                      </button>
                      <button
                        id="btn-category-select-cardio"
                        type="button"
                        onClick={() => {
                          const p = getSubPrice(formData.subscriptionType, 'cardio');
                          setFormData({
                            ...formData,
                            subscriptionCategory: 'cardio',
                            subscriptionPrice: p,
                            paidAmount: p,
                          });
                        }}
                        className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          formData.subscriptionCategory === 'cardio'
                            ? 'border-amber-400 text-amber-200 bg-amber-500/15'
                            : 'border-muted-teal/20 text-light-gray bg-[#151c22] hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'كارديو' : 'Cardio'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 3: Subscription Plan Duration */}
                <div>
                  <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                    {isRtl ? 'مدة الباقة' : t.subType}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['monthly', '3-months', '6-months', '1-year'] as SubscriptionType[]).map((st) => (
                      <button
                        id={`tier-select-${st}`}
                        key={st}
                        type="button"
                        onClick={() => {
                          const p = getSubPrice(st, formData.subscriptionCategory);
                          setFormData({
                            ...formData,
                            subscriptionType: st,
                            subscriptionPrice: p,
                            paidAmount: p,
                          });
                        }}
                        className={`h-10 px-2 text-xs font-bold border rounded-xl transition-colors cursor-pointer text-center whitespace-nowrap ${
                          formData.subscriptionType === st
                            ? 'border-primary bg-primary/15 text-primary'
                            : 'border-muted-teal/20 bg-[#151c22] text-light-gray hover:border-muted-teal/40'
                        }`}
                      >
                        {st === 'monthly'
                          ? isRtl ? 'شهري' : '1M'
                          : st === '3-months'
                          ? isRtl ? '3 أشهر' : '3M'
                          : st === '6-months'
                          ? isRtl ? '6 أشهر' : '6M'
                          : isRtl ? 'سنة' : '1Y'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 4: Price, Paid, Remaining (strictly equal height & bottom-aligned) */}
                <div className="grid grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold truncate">
                      {isRtl ? 'السعر (ج.م)' : 'Price (EGP)'}
                    </label>
                    <input
                      id="fld-[subscriptionPrice]"
                      type="number"
                      min="0"
                      required
                      translate="no"
                      dir="ltr"
                      disabled={!isAdmin}
                      value={formData.subscriptionPrice}
                      onChange={(e) => {
                        const val = e.target.value === '' ? '' : Number(e.target.value);
                        setFormData({ ...formData, subscriptionPrice: val, paidAmount: val });
                      }}
                      onFocus={(e) => e.target.select()}
                      className={`w-full h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3 text-white text-sm text-center tabular-nums focus:outline-none focus:border-primary ${
                        !isAdmin ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold truncate">
                      {isRtl ? 'المدفوع' : 'Paid'}
                    </label>
                    <input
                      id="fld-[paidAmount]"
                      type="number"
                      min="0"
                      required
                      translate="no"
                      dir="ltr"
                      value={formData.paidAmount}
                      onChange={(e) => {
                        const val = e.target.value === '' ? '' : Number(e.target.value);
                        setFormData({ ...formData, paidAmount: val });
                      }}
                      onFocus={(e) => e.target.select()}
                      placeholder={String(formData.subscriptionPrice)}
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3 text-white text-sm text-center tabular-nums focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-red-400 mb-1.5 font-semibold truncate">
                      {isRtl ? 'المتبقي' : 'Remaining'}
                    </label>
                    <div className="w-full h-10 bg-red-950/25 border border-red-500/30 rounded-xl px-3 text-red-300 text-sm tabular-nums font-bold flex items-center justify-center">
                      {Math.max(0, Number(formData.subscriptionPrice || 0) - Number(formData.paidAmount || 0))}
                    </div>
                  </div>
                </div>

                {/* Row 5: Start Date & End Date */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'تاريخ البدء' : 'Start Date'}
                    </label>
                    <input
                      id="fld-[startDate]"
                      type="date"
                      required
                      dir="ltr"
                      value={formData.startDate}
                      onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3 text-white text-sm text-center tabular-nums focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'تاريخ الانتهاء' : 'End Date'}
                    </label>
                    <div
                      id="fld-[endDate]"
                      dir="ltr"
                      className="w-full h-10 bg-black/35 border border-muted-teal/20 rounded-xl px-3 text-slate-300 text-sm tabular-nums font-semibold flex items-center justify-center"
                    >
                      {currentCalculatedEndDate}
                    </div>
                  </div>
                </div>

                {/* Row 6: Member Barcode ID */}
                <div>
                  <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                    {isRtl ? 'كود الباركود للعضو' : 'Member Barcode ID'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="fld-member-barcode"
                      type="text"
                      dir="ltr"
                      value={formData.barcode}
                      onChange={(e) => setFormData({ ...formData, barcode: sanitizeBarcodeValue(e.target.value) })}
                      placeholder="M123456"
                      className="flex-1 h-10 bg-[#151c22] border border-muted-teal/25 rounded-xl px-3.5 text-white text-sm text-center font-bold tracking-wider tabular-nums focus:outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, barcode: generateUniqueBarcode('M', members.map((m) => getMemberBarcode(m))) })}
                      title={isRtl ? 'توليد باركود جديد' : 'Generate new barcode'}
                      className="h-10 w-10 shrink-0 flex items-center justify-center bg-[#151c22] hover:bg-primary/15 border border-muted-teal/25 hover:border-primary/40 rounded-xl text-primary cursor-pointer transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-muted-teal/15 bg-[#1a2229] shrink-0">
                <button
                  id="btn-cancel-form"
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-10 px-5 bg-slate-gray hover:bg-slate-gray/80 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  <span>{isRtl ? 'إلغاء' : 'Cancel'}</span>
                </button>
                <button
                  id="btn-save-member-form"
                  type="submit"
                  className="h-10 px-6 bg-primary text-black font-bold text-xs rounded-xl hover:opacity-90 transition-opacity cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{isRtl ? 'حفظ البيانات' : t.saveChange}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal */}
      {memberToDelete && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-4" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="bg-dark-charcoal border border-red-500/30 max-w-md w-full max-h-[90dvh] overflow-y-auto rounded-2xl p-5 sm:p-6 shadow-2xl relative">
            <h3 className="text-base sm:text-lg font-black text-red-400 uppercase tracking-wider mb-2 flex items-center gap-2">
              <span className="w-2.5 h-6 bg-red-500 rounded-full inline-block shrink-0"></span>
              {isRtl ? 'تأكيد الحذف النهائي' : 'Confirm Permanent Deletion'}
            </h3>
            <p className="text-sm text-light-gray mb-5 leading-relaxed">
              {isRtl 
                ? `هل أنت متأكد تماماً من حذف العضو "${memberToDelete.fullName}" بشكل نهائي؟ هذا الإجراء لا يمكن التراجع عنه وسوف يؤثر على كامل المدفوعات والتقارير المرتبطة به.`
                : `Are you sure you want to permanently delete user "${memberToDelete.fullName}"? All historic check-ins, logs, and billing reports associated with this member will be permanently customized or dropped.`}
            </p>
            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5 pt-4 border-t border-muted-teal/15">
              <button
                id="btn-cancel-delete"
                onClick={() => setMemberToDelete(null)}
                className="px-4 py-2 bg-slate-gray text-white font-bold text-xs uppercase tracking-wider rounded-xl hover:bg-slate-gray/80 transition-all cursor-pointer"
              >
                {isRtl ? 'تراجع وإلغاء' : 'Cancel'}
              </button>
              <button
                id="btn-confirm-delete"
                onClick={confirmDeleteMember}
                className="px-4 py-2 bg-red-600 text-white font-extrabold text-xs uppercase tracking-widest rounded-xl hover:bg-red-500 transition-all cursor-pointer"
              >
                {isRtl ? 'تأكيد الحذف' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Price Configuration Modal for Admin of the gym */}
      {showPriceConfigModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-4" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="bg-dark-charcoal border border-primary/20 max-w-4xl w-full max-h-[90dvh] flex flex-col overflow-hidden rounded-2xl shadow-2xl relative">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-muted-teal/15 bg-[#1a2229] shrink-0">
              <div className="min-w-0">
                <h3 className="text-base sm:text-xl font-black text-[#C4D600] uppercase tracking-wide flex items-center gap-2.5">
                  <span className="w-2 h-6 bg-primary rounded-full inline-block shrink-0"></span>
                  <span>{isRtl ? 'إعداد تسعيرات الاشتراك والحصص الافتراضية' : 'Default Program & Ticket Rates'}</span>
                </h3>
                <p className="text-[11px] sm:text-xs text-muted-teal mt-1">
                  {isRtl 
                    ? 'قم بتعيين الرسوم التلقائية للاشتراكات في صالة الجيم، باقات الكارديو وباقات الحصص لتسهيل التسجيل وحفظ سلامة السجلات.' 
                    : 'Define default pricing tables for standard memberships, cardio passes, and single/package sessions.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPriceConfigModal(false)}
                className="p-1.5 text-muted-teal hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => {
              e.preventDefault();
              const s = realmDB.getSettings();
              const updated = {
                ...s,
                pricingRegularMonthly: Number(pricingFormData.pricingRegularMonthly),
                pricingRegular3Months: Number(pricingFormData.pricingRegular3Months),
                pricingRegular6Months: Number(pricingFormData.pricingRegular6Months),
                pricingRegular1Year: Number(pricingFormData.pricingRegular1Year),
                pricingCardioMonthly: Number(pricingFormData.pricingCardioMonthly),
                pricingCardio3Months: Number(pricingFormData.pricingCardio3Months),
                pricingCardio6Months: Number(pricingFormData.pricingCardio6Months),
                pricingCardio1Year: Number(pricingFormData.pricingCardio1Year),
                pricingSession1: Number(pricingFormData.pricingSession1),
                pricingSession4: Number(pricingFormData.pricingSession4),
                pricingSession8: Number(pricingFormData.pricingSession8),
                pricingSession12: Number(pricingFormData.pricingSession12),
                pricingSessionKids: Number(pricingFormData.pricingSessionKids),
                pricingSessionAdults: Number(pricingFormData.pricingSessionAdults),
              };
              realmDB.saveSettings(updated);
              
              realmDB.addLog(
                `تم تحديث قائمة الأسعار الافتراضية للاشتراكات وباقات الحصص.`,
                `Default membership and session pricing strategy updated.`,
                'settings'
              );

              setShowPriceConfigModal(false);
              onRefresh();
            }} className="flex flex-col flex-1 min-h-0">

              <div className="p-4 sm:p-6 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
                
                {/* Regular Gym Column */}
                <div className="bg-slate-gray/10 p-4 rounded-xl border border-emerald-500/10 space-y-4">
                  <h4 className="text-sm font-bold text-emerald-400 border-b border-emerald-500/20 pb-2 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    {isRtl ? 'باقات الجيم العادي (Regular Gym)' : 'Regular Gym Subscription Tiers'}
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'اشتراك شهر واحد' : 'Monthly Tier (1 Month)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingRegularMonthly}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingRegularMonthly: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة 3 أشهر' : 'Quarterly Tier (3 Months)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingRegular3Months}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingRegular3Months: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة 6 أشهر' : 'Semi-Annual Tier (6 Months)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingRegular6Months}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingRegular6Months: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة سنة كاملة' : 'Annual Tier (1 Year)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingRegular1Year}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingRegular1Year: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* Cardio Section Column */}
                <div className="bg-slate-gray/10 p-4 rounded-xl border border-amber-500/10 space-y-4">
                  <h4 className="text-sm font-bold text-amber-400 border-b border-amber-500/20 pb-2 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                    {isRtl ? 'باقات الكارديو واللياقة (Cardio)' : 'Cardio Fitness Tiers'}
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'اشتراك شهر واحد' : 'Monthly Tier (1 Month)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingCardioMonthly}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingCardioMonthly: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة 3 أشهر' : 'Quarterly Tier (3 Months)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingCardio3Months}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingCardio3Months: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة 6 أشهر' : 'Semi-Annual Tier (6 Months)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingCardio6Months}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingCardio6Months: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'باقة سنة كاملة' : 'Annual Tier (1 Year)'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingCardio1Year}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingCardio1Year: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* Session Packages Column */}
                <div className="bg-slate-gray/10 p-4 rounded-xl border border-primary/10 space-y-4">
                  <h4 className="text-sm font-bold text-primary border-b border-primary/20 pb-2 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    {isRtl ? 'تسعير تذاكر وباقات الحصص الرياضية' : 'Session Ticket Prices'}
                  </h4>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'حصة للبالغين (Adults)' : 'Adults Session'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingSessionAdults}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingSessionAdults: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-muted-teal/15 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-muted-teal mb-1">{isRtl ? 'حصة للأطفال (Kids)' : 'Kids Session'}</label>
                      <input
                        type="number"
                        min="0"
                        required
                        translate="no"
                        dir="ltr"
                        value={pricingFormData.pricingSessionKids}
                        onChange={(e) => setPricingFormData({...pricingFormData, pricingSessionKids: e.target.value === '' ? '' : Number(e.target.value)})}
                        onFocus={(e) => e.target.select()}
                        className="w-full bg-black/40 border border-[#3E4E5B] rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-primary text-center notranslate dir-ltr"
                      />
                    </div>
                  </div>
                </div>

              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2.5 px-4 sm:px-6 py-4 border-t border-muted-teal/15 bg-[#1a2229] shrink-0">
                <button
                  id="btn-close-pricing-modal"
                  type="button"
                  onClick={() => setShowPriceConfigModal(false)}
                  className="h-10 px-4 bg-slate-gray text-white font-bold text-xs uppercase tracking-wider rounded-xl hover:bg-slate-gray/80 transition-all cursor-pointer"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  id="btn-save-pricing-modal"
                  type="submit"
                  className="h-10 px-5 bg-primary text-black font-extrabold text-xs uppercase tracking-widest rounded-xl hover:opacity-95 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{isRtl ? 'حفظ السياسة السعرية' : 'Save Rates'}</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
