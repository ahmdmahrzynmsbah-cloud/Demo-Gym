import React, { useState } from 'react';
import { SessionTicket } from '../types';
import { translations } from '../lib/translations';
import { realmDB } from '../lib/realm';
import { 
  Plus, 
  Trash2, 
  Edit2, 
  X, 
  Check, 
  Search, 
  MessageCircle, 
  Phone, 
  User, 
  PlusCircle, 
  MinusCircle, 
  Tag, 
  Coins, 
  Users, 
  ClipboardCopy,
  ChevronRight,
  Filter
} from 'lucide-react';

interface SessionsViewProps {
  role: 'admin' | 'male-trainer' | 'female-trainer';
  lang: 'ar' | 'en';
  sessions: SessionTicket[];
  onRefresh: () => void;
}

export default function SessionsView({ role, lang, sessions, onRefresh }: SessionsViewProps) {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const isAdmin = role === 'admin';

  // State Management
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionTicket | null>(null);
  const [ticketToDelete, setTicketToDelete] = useState<SessionTicket | null>(null);
  
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    sessionsCount: 1 as number | '',
    genderSection: 'male' as 'male' | 'female',
    notes: '',
    price: 0 as number | '',
    sessionType: 'adult' as 'adult' | 'kids'
  });

  const getTodayStr = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  };

  const handleSessionTypeChange = (type: 'adult' | 'kids') => {
    const s = realmDB.getSettings();
    const perSessionPrice = type === 'adult'
      ? (s.pricingSessionAdults ?? 50)
      : (s.pricingSessionKids ?? 30);
    const count = formData.sessionsCount === '' ? 0 : Number(formData.sessionsCount);
    const calculatedPrice = count * perSessionPrice;

    setFormData(prev => ({
      ...prev,
      sessionType: type,
      price: calculatedPrice === 0 && count > 0 ? perSessionPrice : calculatedPrice
    }));
  };

  const handleSessionsCountChange = (count: number | '') => {
    const s = realmDB.getSettings();
    let calculatedPrice = 0;
    if (count !== '') {
      const perSessionPrice = formData.sessionType === 'adult'
        ? (s.pricingSessionAdults ?? 50)
        : (s.pricingSessionKids ?? 30);
      calculatedPrice = count * perSessionPrice;
    }
    
    setFormData(prev => ({
      ...prev,
      sessionsCount: count,
      price: count === '' ? '' : calculatedPrice
    }));
  };

  const handleOpenAdd = () => {
    setEditingSession(null);
    const s = realmDB.getSettings();
    setFormData({
      fullName: '',
      phone: '',
      sessionsCount: 1,
      genderSection: 'male',
      notes: '',
      price: s.pricingSessionAdults ?? 50,
      sessionType: 'adult'
    });
    setShowAddModal(true);
  };

  const handleOpenEdit = (ticket: SessionTicket) => {
    setEditingSession(ticket);
    setFormData({
      fullName: ticket.fullName,
      phone: ticket.phone,
      sessionsCount: ticket.sessionsCount,
      genderSection: ticket.genderSection,
      notes: ticket.notes || '',
      price: ticket.price || 0,
      sessionType: ticket.sessionType || 'adult'
    });
    setShowAddModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName.trim()) return;

    if (editingSession) {
      const updated: SessionTicket = {
        ...editingSession,
        fullName: formData.fullName.trim(),
        phone: formData.phone.trim(),
        sessionsCount: Math.max(0, formData.sessionsCount === '' ? 0 : Number(formData.sessionsCount)),
        genderSection: formData.genderSection,
        notes: formData.notes.trim() || undefined,
        price: Number(formData.price) || 0,
        sessionType: formData.sessionType
      };
      realmDB.saveSessionTicket(updated);
    } else {
      const created: SessionTicket = {
        id: `session-${Date.now()}`,
        fullName: formData.fullName.trim(),
        phone: formData.phone.trim(),
        sessionsCount: Math.max(0, formData.sessionsCount === '' ? 0 : Number(formData.sessionsCount)),
        genderSection: formData.genderSection,
        registrationDate: getTodayStr(),
        notes: formData.notes.trim() || undefined,
        price: Number(formData.price) || 0,
        sessionType: formData.sessionType
      };
      realmDB.saveSessionTicket(created);
    }

    setShowAddModal(false);
    onRefresh();
  };

  const handleDelete = (id: string) => {
    if (!isAdmin) return;
    const ticket = sessions.find(s => s.id === id);
    if (ticket) {
      setTicketToDelete(ticket);
    }
  };

  const confirmDelete = () => {
    if (!isAdmin) return;
    if (ticketToDelete) {
      realmDB.deleteSessionTicket(ticketToDelete.id);
      setTicketToDelete(null);
      onRefresh();
    }
  };

  const incrementSessions = (ticket: SessionTicket) => {
    const s = realmDB.getSettings();
    const type = ticket.sessionType || 'adult';
    const perSessionPrice = type === 'adult'
      ? (s.pricingSessionAdults ?? 50)
      : (s.pricingSessionKids ?? 30);

    const updated: SessionTicket = {
      ...ticket,
      sessionsCount: ticket.sessionsCount + 1,
      price: (ticket.price || 0) + perSessionPrice
    };
    realmDB.saveSessionTicket(updated);
    onRefresh();
  };

  const decrementSessions = (ticket: SessionTicket) => {
    if (!isAdmin) return;
    if (ticket.sessionsCount <= 0) return;
    const s = realmDB.getSettings();
    const type = ticket.sessionType || 'adult';
    const perSessionPrice = type === 'adult'
      ? (s.pricingSessionAdults ?? 50)
      : (s.pricingSessionKids ?? 30);

    const updated: SessionTicket = {
      ...ticket,
      sessionsCount: ticket.sessionsCount - 1,
      price: Math.max(0, (ticket.price || 0) - perSessionPrice)
    };
    realmDB.saveSessionTicket(updated);
    onRefresh();
  };

  // Build WhatsApp Message URL
  const getWhatsAppUrl = (phone: string, name: string) => {
    let digits = phone.replace(/\D/g, '');
    if (digits.startsWith('01') && digits.length === 11) {
      digits = '20' + digits.substring(1);
    }
    const txt = isRtl 
      ? `السلام عليكم يا كابتن ${name}. نود تذكيرك بعدد الحصص الرياضية المتبقية/المسجلة في حسابك لدينا.`
      : `Hello ${name}, we would like to update you on your registered training sessions.`;
    
    return `https://wa.me/${digits}?text=${encodeURIComponent(txt)}`;
  };

  // Filters logic
  const filteredSessions = sessions.filter(s => {
    const matchesSearch = s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          s.phone.includes(searchQuery);
    const matchesGender = genderFilter === 'all' || s.genderSection === genderFilter;
    return matchesSearch && matchesGender;
  });

  const aggregateTotalSessions = sessions.reduce((acc, curr) => acc + curr.sessionsCount, 0);

  return (
    <div className="space-y-5 sm:space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header and Add Action */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-slate-gray p-4 sm:p-6 rounded-2xl border border-primary/10 shadow-lg">
        <div>
          <h2 className="text-lg sm:text-2xl font-black text-white tracking-wide flex items-center gap-2.5 sm:gap-3">
            <Tag className="w-6 h-6 sm:w-7 sm:h-7 text-primary shrink-0" />
            {isRtl ? 'نظام تتبع وإدارة الحصص الرياضية' : 'Session Counter & Tracking System'}
          </h2>
          <p className="text-xs sm:text-sm text-muted-teal mt-1">
            {isRtl 
              ? 'إدارة الأعضاء المسجلين بالحصص المنفردة وتخصيص أرصدتهم اليومية.' 
              : 'Keep track of members with customizable session counts and reminders.'}
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="bg-primary text-black font-black hover:opacity-90 px-5 py-3 rounded-xl transition flex items-center justify-center gap-2 text-xs sm:text-sm shadow-md cursor-pointer shrink-0 min-h-[44px]"
        >
          <Plus className="w-5 h-5 stroke-[3]" />
          {isRtl ? 'إضافة عضو حصص جديد' : 'New Session Entry'}
        </button>
      </div>

      {/* Aggregate metrics for casuals */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-6">
        <div className="bg-[#2D3740] p-4 sm:p-6 rounded-2xl border border-[#3E4E5B] shadow-sm">
          <p className="text-[11px] sm:text-xs text-muted-teal uppercase tracking-wider">
            {isRtl ? 'إجمالي المقيدين بالحصص' : 'Total Session Members'}
          </p>
          <div className="flex justify-between items-center mt-2">
            <h3 className="text-2xl sm:text-3xl font-black text-white tabular-nums">{sessions.length}</h3>
            <Users className="w-6 h-6 sm:w-8 sm:h-8 text-primary opacity-40 shrink-0" />
          </div>
        </div>

        <div className="bg-[#2D3740] p-4 sm:p-6 rounded-2xl border border-[#3E4E5B] shadow-sm">
          <p className="text-[11px] sm:text-xs text-muted-teal uppercase tracking-wider">
            {isRtl ? 'إجمالي الحصص المسجلة' : 'Aggregated Session Pool'}
          </p>
          <div className="flex justify-between items-center mt-2">
            <h3 className="text-2xl sm:text-3xl font-black text-white tabular-nums">{aggregateTotalSessions}</h3>
            <Coins className="w-6 h-6 sm:w-8 sm:h-8 text-primary opacity-40 shrink-0" />
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 bg-[#2D3740] p-4 sm:p-6 rounded-2xl border border-[#3E4E5B] shadow-sm">
          <p className="text-[11px] sm:text-xs text-muted-teal uppercase tracking-wider">
            {isRtl ? 'المشتركون ذوو الرصيد' : 'Active Trackers'}
          </p>
          <div className="flex justify-between items-center mt-2">
            <h3 className="text-2xl sm:text-3xl font-black text-white tabular-nums">
              {sessions.filter(s => s.sessionsCount > 0).length}
            </h3>
            <div className="text-xs bg-primary/15 text-primary border border-primary/30 px-2.5 py-1 rounded-lg font-bold">
              {isRtl ? 'أرصدة متبقية' : 'With Sessions'}
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filter Panel */}
      <div className="flex flex-col md:flex-row gap-3 sm:gap-4 bg-slate-gray p-3 sm:p-4 rounded-xl border border-primary/5 shadow-inner">
        <div className="flex-1 relative">
          <Search className="absolute top-1/2 start-3.5 -translate-y-1/2 w-4 h-4 text-muted-teal pointer-events-none" />
          <input
            type="text"
            className="w-full h-10 bg-[#1e252b] border border-[#3E4E5B] text-white focus:outline-none focus:border-primary ps-10 pe-4 rounded-xl text-sm placeholder:text-[#536575]"
            placeholder={isRtl ? 'ابحث باسم عضو الحصة أو رقم الهاتف...' : 'Search by name or mobile...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-3 sm:flex gap-2">
          <button
            onClick={() => setGenderFilter('all')}
            className={`h-10 px-3 sm:px-4 rounded-xl text-xs font-bold border cursor-pointer whitespace-nowrap ${
              genderFilter === 'all'
                ? 'bg-primary border-primary text-black font-black'
                : 'bg-[#1e252b] border-[#3E4E5B] text-muted-teal hover:text-white'
            }`}
          >
            {isRtl ? 'الكل' : 'All'}
          </button>
          
          <button
            onClick={() => setGenderFilter('male')}
            className={`h-10 px-3 sm:px-4 rounded-xl text-xs font-bold border cursor-pointer whitespace-nowrap ${
              genderFilter === 'male'
                ? 'bg-primary border-primary text-black font-black'
                : 'bg-[#1e252b] border-[#3E4E5B] text-muted-teal hover:text-white'
            }`}
          >
            {isRtl ? 'الرجال' : 'Boys'}
          </button>

          <button
            onClick={() => setGenderFilter('female')}
            className={`h-10 px-3 sm:px-4 rounded-xl text-xs font-bold border cursor-pointer whitespace-nowrap ${
              genderFilter === 'female'
                ? 'bg-primary border-primary text-black font-black'
                : 'bg-[#1e252b] border-[#3E4E5B] text-muted-teal hover:text-white'
            }`}
          >
            {isRtl ? 'السيدات' : 'Girls'}
          </button>
        </div>
      </div>

      {/* Grid of Casual cards */}
      {filteredSessions.length === 0 ? (
        <div className="bg-slate-gray/50 rounded-2xl p-12 text-center border border-dashed border-[#3E4E5B] outline-none">
          <MessageCircle className="w-12 h-12 text-muted-teal mx-auto opacity-30 mb-3" />
          <p className="text-gray-400 font-sans text-sm">
            {isRtl ? 'لا توجد بيانات تطابق بحثك حالياً.' : 'No session entries found matching filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSessions.map(ticket => (
            <div 
              key={ticket.id}
              className="bg-slate-gray p-6 rounded-2xl border border-primary/5 hover:border-primary/20 transition-all duration-200 relative shadow-md flex flex-col justify-between"
            >
              {/* Card Header */}
              <div>
                <div className="flex justify-between items-start gap-2">
                  <div className="flex gap-1.5 flex-wrap">
                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-md uppercase font-sans ${
                      ticket.genderSection === 'male' 
                        ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/25' 
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/25'
                    }`}>
                      {ticket.genderSection === 'male' ? (isRtl ? 'قسم الرجال' : 'Boys') : (isRtl ? 'قسم السيدات' : 'Girls')}
                    </span>
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded-md uppercase font-sans ${
                      ticket.sessionType === 'kids'
                        ? 'bg-amber-400/15 text-amber-400 border border-amber-500/25'
                        : 'bg-emerald-400/15 text-emerald-400 border border-emerald-500/25'
                    }`}>
                      {ticket.sessionType === 'kids' ? (isRtl ? 'حصة أطفال' : 'Kids') : (isRtl ? 'حصة بالغين' : 'Adults')}
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleOpenEdit(ticket)}
                      className="p-1 px-2 bg-[#1e252b] hover:bg-neutral-800 text-slate-300 rounded border border-[#3E4E5B] hover:text-white"
                      title={isRtl ? "تعديل" : "Edit"}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (
                      <button
                        onClick={() => handleDelete(ticket.id)}
                        className="p-1 px-2 bg-red-950/20 hover:bg-red-900/30 text-rose-300 rounded border border-rose-900/40 hover:text-red-100 cursor-pointer"
                        title={isRtl ? "حذف" : "Delete"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <h4 className="text-lg font-black text-white leading-tight font-sans">
                    {ticket.fullName}
                  </h4>
                  
                  <div className="flex items-center gap-2 text-muted-teal text-xs font-mono mt-1.5">
                    <Phone className="w-3.5 h-3.5 text-primary opacity-60" />
                    <span>{ticket.phone || (isRtl ? "بدون هاتف" : "No Phone")}</span>
                  </div>

                  {/* Price info badge */}
                  <div className="flex items-center gap-2 text-xs text-muted-teal font-sans mt-3 bg-black/20 p-2 rounded-xl border border-muted-teal/5 w-fit">
                    <span className="font-extrabold text-primary font-mono text-sm">
                      {ticket.price || 0} {isRtl ? 'ج.م' : 'EGP'}
                    </span>
                    <span className="text-[11px] text-muted-teal/75">{isRtl ? 'سعر باقة الحصص' : 'Session Package Price'}</span>
                  </div>

                  {ticket.notes && (
                    <p className="text-xs bg-[#1e252b] p-2.5 rounded-lg border border-[#3E4E5B] mt-3 text-slate-300 leading-normal font-sans">
                      {ticket.notes}
                    </p>
                  )}
                </div>
              </div>

              {/* Card Footer: Sessions count adjuster & WhatsApp link */}
              <div className="mt-6 pt-4 border-t border-[#3E4E5B] space-y-4">
                <div className="flex justify-between items-center bg-[#1e252b] p-2.5 rounded-xl border border-[#3E4E5B]">
                  <span className="text-xs text-muted-teal font-sans">
                    {isRtl ? 'الحصص المحضورة:' : 'Sessions count:'}
                  </span>
                  
                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <button
                        onClick={() => decrementSessions(ticket)}
                        className="text-muted-teal hover:text-red-400 transition cursor-pointer"
                        title={isRtl ? "إنقاص حصة" : "Subtract Session"}
                      >
                        <MinusCircle className="w-5 h-5" />
                      </button>
                    )}
                    
                    <span className="font-mono text-base font-black text-[#F1F5F9] px-2 min-w-[20px] text-center">
                      {ticket.sessionsCount}
                    </span>
 
                    <button
                      onClick={() => incrementSessions(ticket)}
                      className="text-muted-teal hover:text-primary transition cursor-pointer"
                      title={isRtl ? "إضافة حصة" : "Add Session"}
                    >
                      <PlusCircle className="w-5 h-5 text-primary" />
                    </button>
                  </div>
                </div>

                {ticket.phone && (
                  <a
                    href={getWhatsAppUrl(ticket.phone, ticket.fullName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-10 bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#25D366] font-bold px-3 rounded-xl text-xs transition duration-200 flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {isRtl ? 'مراسلة العميل (واتساب)' : 'Send WhatsApp Message'}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center p-3 sm:p-4 z-50"
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-[#212a32] rounded-2xl border border-muted-teal/25 max-w-lg w-full shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-muted-teal/15 bg-[#1a2229] shrink-0">
              <h3 className="text-base font-bold text-white">
                {editingSession 
                  ? (isRtl ? 'تعديل بيانات عضو الحصص' : 'Edit Session Tracker') 
                  : (isRtl ? 'تسجيل عضو حصص منفردة جديد' : 'New Drop-In Member')}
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
                {/* Row 1: Full Name and Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'الاسم بالكامل *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 text-white focus:outline-none focus:border-primary px-3.5 rounded-xl text-sm"
                      placeholder={isRtl ? 'مثال: أحمد' : 'e.g. Mahmoud'}
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'رقم الهاتف' : 'Phone Number'}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 text-white focus:outline-none focus:border-primary px-3.5 rounded-xl text-sm text-center tabular-nums"
                      placeholder="01xxxxxxxxx"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    />
                  </div>
                </div>

                {/* Row 2: Type of Session and Gym Section */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'نوع الحصة الرياضية' : 'Session Ticket Type'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSessionTypeChange('adult')}
                        className={`h-10 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                          formData.sessionType === 'adult'
                            ? 'bg-primary/15 border-primary text-primary'
                            : 'bg-[#151c22] border-muted-teal/20 text-light-gray hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'بالغين' : 'Adults'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSessionTypeChange('kids')}
                        className={`h-10 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                          formData.sessionType === 'kids'
                            ? 'bg-primary/15 border-primary text-primary'
                            : 'bg-[#151c22] border-muted-teal/20 text-light-gray hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'أطفال' : 'Kids'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'القسم / الصالة' : 'Section'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, genderSection: 'male' })}
                        className={`h-10 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                          formData.genderSection === 'male'
                            ? 'border-blue-400 text-blue-200 bg-blue-500/15'
                            : 'bg-[#151c22] border-muted-teal/20 text-light-gray hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'رجال' : 'Men'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, genderSection: 'female' })}
                        className={`h-10 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                          formData.genderSection === 'female'
                            ? 'border-pink-400 text-pink-200 bg-pink-500/15'
                            : 'bg-[#151c22] border-muted-teal/20 text-light-gray hover:border-muted-teal/40'
                        }`}
                      >
                        {isRtl ? 'نساء' : 'Women'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Row 3: Sessions count and Price */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'عدد الحصص' : 'Sessions'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      translate="no"
                      dir="ltr"
                      className="w-full h-10 bg-[#151c22] border border-muted-teal/25 text-white focus:outline-none focus:border-primary px-3 rounded-xl text-sm text-center tabular-nums"
                      value={formData.sessionsCount}
                      onChange={(e) => handleSessionsCountChange(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      onFocus={(e) => e.target.select()}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                      {isRtl ? 'السعر (ج.م)' : 'Price (EGP)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      disabled={!isAdmin}
                      required
                      translate="no"
                      dir="ltr"
                      className={`w-full h-10 bg-[#151c22] border border-muted-teal/25 text-white focus:outline-none focus:border-primary px-3 rounded-xl text-sm text-center tabular-nums ${
                        !isAdmin ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                      placeholder="0"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value === '' ? '' : Number(e.target.value) || 0 })}
                      onFocus={(e) => e.target.select()}
                    />
                  </div>
                </div>

                {/* Row 4: Quick session presets */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#151c22] p-2.5 px-3 rounded-xl border border-muted-teal/15">
                  <span className="text-xs text-muted-teal font-semibold">
                    {isRtl ? 'تحديد سريع:' : 'Quick select:'}
                  </span>
                  <div className="flex gap-1.5">
                    {[1, 2, 5, 10].map(count => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => handleSessionsCountChange(count)}
                        className={`h-8 min-w-[36px] px-2.5 text-xs font-bold rounded-lg border transition cursor-pointer tabular-nums ${
                          formData.sessionsCount === count
                            ? 'bg-primary border-primary text-black'
                            : 'bg-black/30 border-muted-teal/20 text-light-gray hover:text-white'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 5: Notes */}
                <div>
                  <label className="block text-xs text-muted-teal mb-1.5 font-semibold">
                    {isRtl ? 'ملاحظات إضافية' : 'Notes'}
                  </label>
                  <input
                    type="text"
                    className="w-full h-10 bg-[#151c22] border border-muted-teal/25 text-white focus:outline-none focus:border-primary px-3.5 rounded-xl text-sm"
                    placeholder={isRtl ? 'تاريخ الدفع أو ملاحظة...' : 'Optional notes...'}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  />
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-muted-teal/15 bg-[#1a2229] shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-10 px-5 bg-slate-gray hover:bg-slate-gray/80 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="h-10 px-6 bg-primary text-black font-bold text-xs rounded-xl hover:opacity-90 transition cursor-pointer"
                >
                  {isRtl ? 'حفظ البيانات' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {ticketToDelete && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="bg-[#2D3740] rounded-2xl border border-rose-500/30 max-w-md w-full p-5 sm:p-6 shadow-2xl relative">
            <h3 className="text-base sm:text-xl font-black text-rose-400 tracking-wide mb-2">
              {isRtl ? 'حذف بطاقة حصص العضو؟' : 'Confirm Delete?'}
            </h3>
            
            <p className="text-sm text-gray-300 mb-5 leading-relaxed">
              {isRtl 
                ? `هل أنت متأكد تماماً من حذف العضو "${ticketToDelete.fullName}" وإلغاء رصيد حصصه بالكامل من السجلات؟ لا يمكن التراجع عن هذا الإجراء.` 
                : `Are you sure you want to completely erase the session card of "${ticketToDelete.fullName}"? All session logs will be permanently deleted.`}
            </p>

            <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2.5">
              <button
                onClick={() => setTicketToDelete(null)}
                className="h-10 px-4 bg-slate-gray text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                onClick={confirmDelete}
                className="h-10 bg-red-500 hover:bg-red-600 text-white font-bold px-4 rounded-xl text-xs cursor-pointer"
              >
                {isRtl ? 'حذف الآن' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
