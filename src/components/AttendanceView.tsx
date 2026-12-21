import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AttendanceRecord, Member, Trainer } from '../types';
import { realmDB, CURRENT_DATE_STR } from '../lib/realm';
import {
  getMemberBarcode,
  getTrainerBarcode,
  findMemberByBarcode,
  findTrainerByBarcode,
  getCurrentTimeHHMM,
  playScanSound,
} from '../lib/barcode';
import CameraBarcodeScanner from './CameraBarcodeScanner';
import BarcodeCardModal, {
  BarcodeCardItem,
  memberToCardItem,
  trainerToCardItem,
} from './BarcodeCardModal';
import {
  Calendar,
  Search,
  UserCheck,
  Clock,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Lock,
  ScanBarcode,
  Camera,
  CameraOff,
  Volume2,
  VolumeX,
  Check,
  X,
  UserX,
  LogOut,
  Printer,
  IdCard,
  Users,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface AttendanceViewProps {
  role: 'admin' | 'male-trainer' | 'female-trainer';
  lang: 'ar' | 'en';
  attendance: AttendanceRecord[];
  members: Member[];
  trainers: Trainer[];
  onRefresh: () => void;
  type: 'member' | 'trainer';
  authenticatedTrainerId?: string | null;
}

type MemberScanMode = 'auto' | 'present' | 'checkout' | 'absent';
type TrainerScanMode = 'auto' | 'checkin' | 'checkout';
type MemberListFilter = 'all' | 'present' | 'absent' | 'unmarked';

interface ScanFeedback {
  id: number;
  kind: 'success' | 'checkout' | 'warning' | 'error';
  title: string;
  detail: string;
  meta?: string;
  warnings?: string[];
  member?: Member;
  trainer?: Trainer;
}

export default function AttendanceView({
  role,
  lang,
  attendance,
  members,
  trainers,
  onRefresh,
  type,
  authenticatedTrainerId,
}: AttendanceViewProps) {
  const isRtl = lang === 'ar';
  const isMaleSectionOnly = role === 'male-trainer';
  const isFemaleSectionOnly = role === 'female-trainer';

  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const [dateFilter, setDateFilter] = useState(CURRENT_DATE_STR);
  const [memberSearchTerm, setMemberSearchTerm] = useState('');
  const [memberFilter, setMemberFilter] = useState<MemberListFilter>('all');

  // Barcode scanner state
  const [barcodeInput, setBarcodeInput] = useState('');
  const [memberScanMode, setMemberScanMode] = useState<MemberScanMode>('auto');
  const [trainerScanMode, setTrainerScanMode] = useState<TrainerScanMode>('auto');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);

  // Cards modal & bulk absent confirmation
  const [cardModalItems, setCardModalItems] = useState<BarcodeCardItem[] | null>(null);
  const [cardModalTitle, setCardModalTitle] = useState<string | undefined>(undefined);
  const [showBulkAbsentConfirm, setShowBulkAbsentConfirm] = useState(false);

  // Manual trainer clock-in form state
  const [selectedTrainerId, setSelectedTrainerId] = useState(authenticatedTrainerId || '');
  const [trainerCheckInTime, setTrainerCheckInTime] = useState(() => getCurrentTimeHHMM());

  useEffect(() => {
    if (authenticatedTrainerId) {
      setSelectedTrainerId(authenticatedTrainerId);
    }
  }, [authenticatedTrainerId]);

  // Keep live time updated for non-admin trainers
  useEffect(() => {
    if (role !== 'admin') {
      const updateNowTime = () => setTrainerCheckInTime(getCurrentTimeHHMM());
      updateNowTime();
      const intv = setInterval(updateNowTime, 5000);
      return () => clearInterval(intv);
    }
  }, [role]);

  // Reset feedback & keep scanner input ready when switching between member/trainer views
  useEffect(() => {
    setScanFeedback(null);
    setBarcodeInput('');
    setCameraOpen(false);
    setMemberFilter('all');
    const timer = setTimeout(() => scanInputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [type]);

  // -------------------------------------------------------------
  // DATE & WEEK HELPERS
  // -------------------------------------------------------------
  const parseDateStr = (str: string): Date => {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const formatDateStr = (date: Date): string => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const getStartOfWeek = (date: Date): Date => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - d.getDay());
    return d;
  };

  const [weekStartDate, setWeekStartDate] = useState(() =>
    getStartOfWeek(parseDateStr(CURRENT_DATE_STR))
  );

  const handleDateFilterChange = (newDateStr: string) => {
    if (!newDateStr) return;
    setDateFilter(newDateStr);
    try {
      setWeekStartDate(getStartOfWeek(parseDateStr(newDateStr)));
    } catch {
      // ignore invalid date
    }
  };

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStartDate);
        d.setDate(weekStartDate.getDate() + i);
        return d;
      }),
    [weekStartDate]
  );

  const handleShiftWeek = (deltaDays: number) => {
    const nextStart = new Date(weekStartDate);
    nextStart.setDate(nextStart.getDate() + deltaDays);
    setWeekStartDate(nextStart);

    const currentDayIdx = parseDateStr(dateFilter).getDay();
    const nextSelected = new Date(nextStart);
    nextSelected.setDate(nextStart.getDate() + currentDayIdx);
    setDateFilter(formatDateStr(nextSelected));
  };

  const getWeekLabel = () => {
    const monthsAr = [
      'يناير',
      'فبراير',
      'مارس',
      'أبريل',
      'مايو',
      'يونيو',
      'يوليو',
      'أغسطس',
      'سبتمبر',
      'أكتوبر',
      'نوفمبر',
      'ديسمبر',
    ];
    const monthsEn = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    const month = isRtl ? monthsAr[weekStartDate.getMonth()] : monthsEn[weekStartDate.getMonth()];
    return `${month} ${weekStartDate.getFullYear()}`;
  };

  const getDayName = (date: Date): string => {
    const daysAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return isRtl ? daysAr[date.getDay()] : daysEn[date.getDay()];
  };

  const parseMinutes = (timeStr: string): number => {
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  // -------------------------------------------------------------
  // FILTERED DATA
  // -------------------------------------------------------------
  const allAvailableMembers = useMemo(
    () =>
      members.filter((m) => {
        if (isMaleSectionOnly) return m.gender === 'male';
        if (isFemaleSectionOnly) return m.gender === 'female';
        return true;
      }),
    [members, isMaleSectionOnly, isFemaleSectionOnly]
  );

  const availableTrainers = useMemo(
    () =>
      trainers.filter((tr) => {
        if (authenticatedTrainerId) return tr.id === authenticatedTrainerId;
        if (isMaleSectionOnly) return tr.gender === 'male';
        if (isFemaleSectionOnly) return tr.gender === 'female';
        return true;
      }),
    [trainers, authenticatedTrainerId, isMaleSectionOnly, isFemaleSectionOnly]
  );

  const filteredAttendance = useMemo(
    () =>
      attendance.filter((log) => {
        if (log.date !== dateFilter) return false;
        if (type === 'member' && log.targetType !== 'member') return false;
        if (type === 'trainer' && log.targetType !== 'trainer') return false;
        if (type === 'trainer' && authenticatedTrainerId && log.targetId !== authenticatedTrainerId) {
          return false;
        }
        if (isMaleSectionOnly) return log.genderSection === 'male' || log.targetType === 'trainer';
        if (isFemaleSectionOnly) return log.genderSection === 'female' || log.targetType === 'trainer';
        return true;
      }),
    [attendance, dateFilter, type, authenticatedTrainerId, isMaleSectionOnly, isFemaleSectionOnly]
  );

  const attendanceByTargetId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    filteredAttendance.forEach((rec) => map.set(rec.targetId, rec));
    return map;
  }, [filteredAttendance]);

  // Member summary metrics for the selected date
  const memberMetrics = useMemo(() => {
    let present = 0;
    let absent = 0;
    let unmarked = 0;
    const unmarkedIds: string[] = [];

    allAvailableMembers.forEach((m) => {
      const started = dateFilter >= m.startDate;
      if (m.history.attendedDates.includes(dateFilter)) {
        present++;
      } else if (m.history.missedDates.includes(dateFilter)) {
        absent++;
      } else if (started) {
        unmarked++;
        if (m.isActive && (!m.endDate || m.endDate >= dateFilter)) {
          unmarkedIds.push(m.id);
        }
      }
    });

    return {
      total: allAvailableMembers.length,
      present,
      absent,
      unmarked,
      unmarkedIds,
    };
  }, [allAvailableMembers, dateFilter]);

  // Trainer summary metrics for the selected date
  const trainerMetrics = useMemo(() => {
    const present = filteredAttendance.length;
    const late = filteredAttendance.filter((a) => a.isLate).length;
    const checkedOut = filteredAttendance.filter((a) => Boolean(a.checkOutTime)).length;
    return {
      total: availableTrainers.length,
      present,
      onTime: Math.max(0, present - late),
      late,
      checkedOut,
    };
  }, [availableTrainers, filteredAttendance]);

  // Filtered member rows for interactive checklist
  const searchedMembersForAttendance = useMemo(() => {
    const clean = memberSearchTerm.trim().toLowerCase();
    return allAvailableMembers.filter((m) => {
      const barcode = getMemberBarcode(m).toLowerCase();
      const matchesSearch =
        !clean ||
        m.fullName.toLowerCase().includes(clean) ||
        m.phone.includes(clean) ||
        barcode.includes(clean) ||
        m.id.toLowerCase().includes(clean);

      if (!matchesSearch) return false;

      const isPresent = m.history.attendedDates.includes(dateFilter);
      const isAbsent = m.history.missedDates.includes(dateFilter);

      if (memberFilter === 'present') return isPresent;
      if (memberFilter === 'absent') return isAbsent;
      if (memberFilter === 'unmarked') return !isPresent && !isAbsent && dateFilter >= m.startDate;
      return true;
    });
  }, [allAvailableMembers, memberSearchTerm, memberFilter, dateFilter]);

  const emitFeedback = (fb: Omit<ScanFeedback, 'id'>) => {
    if (soundEnabled) {
      playScanSound(fb.kind);
    }
    setScanFeedback({ ...fb, id: Date.now() });
  };

  // -------------------------------------------------------------
  // MEMBER ACTIONS (PRESENT / CHECK-OUT / ABSENT)
  // -------------------------------------------------------------
  const setMemberStatus = (member: Member, status: 'present' | 'absent', silent = false) => {
    if (status === 'present' && dateFilter < member.startDate) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'الاشتراك لم يبدأ بعد' : 'Subscription not started',
        detail: isRtl
          ? `${member.fullName} — يبدأ الاشتراك بتاريخ ${member.startDate}`
          : `${member.fullName} — starts on ${member.startDate}`,
        member,
      });
      return;
    }

    const nowTime = getCurrentTimeHHMM();
    realmDB.setMemberAttendance(member.id, dateFilter, status, nowTime);
    onRefresh();

    if (!silent) {
      const warnings: string[] = [];
      if (!member.isActive || (member.endDate && member.endDate < dateFilter)) {
        warnings.push(isRtl ? `الاشتراك منتهي (${member.endDate})` : `Subscription expired (${member.endDate})`);
      }
      if (member.remainingAmount && member.remainingAmount > 0) {
        warnings.push(
          isRtl
            ? `متبقي عليه مبلغ ${member.remainingAmount} ج.م`
            : `Outstanding balance: ${member.remainingAmount} EGP`
        );
      }

      const kind = status === 'absent' ? 'warning' : warnings.length > 0 ? 'warning' : 'success';
      emitFeedback({
        kind,
        title:
          status === 'present'
            ? isRtl
              ? `تم تسجيل حضور ${member.fullName}`
              : `Checked in: ${member.fullName}`
            : isRtl
            ? `تم تسجيل غياب ${member.fullName}`
            : `Marked absent: ${member.fullName}`,
        detail:
          status === 'present'
            ? isRtl
              ? `الوقت: ${nowTime} · الكود: ${getMemberBarcode(member)}`
              : `Time: ${nowTime} · Code: ${getMemberBarcode(member)}`
            : isRtl
            ? `التاريخ: ${dateFilter} · الكود: ${getMemberBarcode(member)}`
            : `Date: ${dateFilter} · Code: ${getMemberBarcode(member)}`,
        meta: isRtl ? `ينتهي: ${member.endDate}` : `Expires: ${member.endDate}`,
        warnings: warnings.length > 0 ? warnings : undefined,
        member,
      });
    }
  };

  const handleMemberCheckout = (member: Member) => {
    const existing = attendance.find(
      (a) => a.targetId === member.id && a.date === dateFilter && a.targetType === 'member'
    );
    const nowTime = getCurrentTimeHHMM();

    if (!existing) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'العضو غير مسجل دخول اليوم' : 'Member not checked in today',
        detail: isRtl
          ? `${member.fullName} — سجّل حضوره أولاً قبل تسجيل الانصراف.`
          : `${member.fullName} — check in first before checking out.`,
        member,
      });
      return;
    }

    if (existing.checkOutTime) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'تم تسجيل الانصراف مسبقاً' : 'Already checked out',
        detail: isRtl
          ? `${member.fullName} · دخول ${existing.checkInTime} · خروج ${existing.checkOutTime}`
          : `${member.fullName} · In ${existing.checkInTime} · Out ${existing.checkOutTime}`,
        member,
      });
      return;
    }

    realmDB.updateAttendanceCheckOut(existing.id, nowTime);
    onRefresh();
    emitFeedback({
      kind: 'checkout',
      title: isRtl ? `تم تسجيل انصراف ${member.fullName}` : `Checked out: ${member.fullName}`,
      detail: isRtl
        ? `دخول ${existing.checkInTime} · خروج ${nowTime}`
        : `In ${existing.checkInTime} · Out ${nowTime}`,
      member,
    });
  };

  // -------------------------------------------------------------
  // TRAINER ACTIONS (CHECK-IN / CHECK-OUT)
  // -------------------------------------------------------------
  const punchTrainerCheckIn = (trainer: Trainer, customTime?: string) => {
    const duplicate = attendance.find(
      (a) => a.targetId === trainer.id && a.date === dateFilter && a.targetType === 'trainer'
    );
    if (duplicate) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'حضور المدرب مسجل مسبقاً' : 'Coach already checked in',
        detail: isRtl
          ? `${trainer.name} · وقت الحضور ${duplicate.checkInTime}`
          : `${trainer.name} · In at ${duplicate.checkInTime}`,
        trainer,
      });
      return;
    }

    const actualTime = role === 'admin' && customTime ? customTime : getCurrentTimeHHMM();
    const diff = parseMinutes(actualTime) - parseMinutes(trainer.shiftStart);
    const isLate = diff > 0;

    const record: AttendanceRecord = {
      id: `att-${Date.now()}`,
      targetId: trainer.id,
      targetType: 'trainer',
      targetName: trainer.name,
      date: dateFilter,
      checkInTime: actualTime,
      genderSection: trainer.gender,
      isLate,
      lateMinutes: isLate ? diff : 0,
    };

    realmDB.addAttendance(record);
    onRefresh();

    emitFeedback({
      kind: isLate ? 'warning' : 'success',
      title: isRtl ? `تم تسجيل حضور ${trainer.name}` : `Checked in: ${trainer.name}`,
      detail: isLate
        ? isRtl
          ? `الوقت: ${actualTime} · متأخر ${diff} دقيقة عن الوردية (${trainer.shiftStart})`
          : `Time: ${actualTime} · Late ${diff} min (Shift ${trainer.shiftStart})`
        : isRtl
        ? `الوقت: ${actualTime} · حضور منضبط`
        : `Time: ${actualTime} · On time`,
      trainer,
    });
  };

  const punchTrainerCheckOut = (trainer: Trainer) => {
    const existing = attendance.find(
      (a) => a.targetId === trainer.id && a.date === dateFilter && a.targetType === 'trainer'
    );
    const nowTime = getCurrentTimeHHMM();

    if (!existing) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'المدرب غير مسجل حضور اليوم' : 'Coach has not checked in today',
        detail: isRtl
          ? `${trainer.name} — سجّل الحضور أولاً.`
          : `${trainer.name} — check in first.`,
        trainer,
      });
      return;
    }

    if (existing.checkOutTime) {
      emitFeedback({
        kind: 'warning',
        title: isRtl ? 'تم تسجيل انصراف المدرب مسبقاً' : 'Already checked out',
        detail: isRtl
          ? `${trainer.name} · دخول ${existing.checkInTime} · خروج ${existing.checkOutTime}`
          : `${trainer.name} · In ${existing.checkInTime} · Out ${existing.checkOutTime}`,
        trainer,
      });
      return;
    }

    realmDB.updateAttendanceCheckOut(existing.id, nowTime);
    onRefresh();
    emitFeedback({
      kind: 'checkout',
      title: isRtl ? `تم تسجيل انصراف ${trainer.name}` : `Checked out: ${trainer.name}`,
      detail: isRtl
        ? `دخول ${existing.checkInTime} · خروج ${nowTime}`
        : `In ${existing.checkInTime} · Out ${nowTime}`,
      trainer,
    });
  };

  const handleManualTrainerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrainerId) return;
    const matched = trainers.find((tr) => tr.id === selectedTrainerId);
    if (!matched) return;
    punchTrainerCheckIn(matched, trainerCheckInTime);
    if (!authenticatedTrainerId) {
      setSelectedTrainerId('');
    }
  };

  // -------------------------------------------------------------
  // UNIFIED BARCODE SCAN DISPATCHER (USB Scanner / Camera / Manual)
  // -------------------------------------------------------------
  const processBarcodeScan = (rawCode: string) => {
    const cleaned = rawCode.trim();
    if (!cleaned) return;

    if (type === 'member') {
      const matchedMember = findMemberByBarcode(allAvailableMembers, cleaned);
      if (!matchedMember) {
        // Check if barcode belongs to another gender section when restricted
        const anyMember = findMemberByBarcode(members, cleaned);
        const maybeTrainer = findTrainerByBarcode(trainers, cleaned);
        if (anyMember) {
          emitFeedback({
            kind: 'error',
            title: isRtl ? 'العضو غير تابع لهذا القسم' : 'Member belongs to another section',
            detail: isRtl
              ? `الكود (${cleaned}) يخص قسماً آخر خارج صلاحياتك الحالية.`
              : `Code (${cleaned}) belongs to another division.`,
          });
        } else if (maybeTrainer) {
          emitFeedback({
            kind: 'warning',
            title: isRtl ? 'هذا باركود مدرب وليس عضواً' : 'This is a coach barcode',
            detail: isRtl
              ? `تم مسح كود المدرب "${maybeTrainer.name}". انتقل إلى تبويب "حضور المدربين بالباركود".`
              : `Matched coach "${maybeTrainer.name}". Switch to the Coach Attendance tab.`,
          });
        } else {
          emitFeedback({
            kind: 'error',
            title: isRtl ? 'باركود غير مسجل' : 'Barcode not found',
            detail: isRtl
              ? `لم يتم العثور على عضو مطابق للكود "${cleaned}". تأكد من رقم البطاقة أو الهاتف.`
              : `No member matched code "${cleaned}". Verify card ID or phone number.`,
          });
        }
        return;
      }

      if (memberScanMode === 'absent') {
        setMemberStatus(matchedMember, 'absent');
        return;
      }

      if (memberScanMode === 'checkout') {
        handleMemberCheckout(matchedMember);
        return;
      }

      if (memberScanMode === 'present') {
        setMemberStatus(matchedMember, 'present');
        return;
      }

      // Smart Auto mode: if not checked in -> check in; if checked in without checkout -> check out; else show info
      const existing = attendance.find(
        (a) => a.targetId === matchedMember.id && a.date === dateFilter && a.targetType === 'member'
      );
      const attendedDates = matchedMember.history?.attendedDates || [];
      if (!existing && !attendedDates.includes(dateFilter)) {
        setMemberStatus(matchedMember, 'present');
      } else if (existing && !existing.checkOutTime) {
        handleMemberCheckout(matchedMember);
      } else {
        emitFeedback({
          kind: 'warning',
          title: isRtl ? 'تم تسجيل دخول وخروج العضو اليوم' : 'Already completed today',
          detail: existing
            ? isRtl
              ? `${matchedMember.fullName} · دخول ${existing.checkInTime} · خروج ${existing.checkOutTime}`
              : `${matchedMember.fullName} · In ${existing.checkInTime} · Out ${existing.checkOutTime}`
            : isRtl
            ? `${matchedMember.fullName} مسجل حضور بالفعل بتاريخ ${dateFilter}.`
            : `${matchedMember.fullName} is already marked present on ${dateFilter}.`,
          member: matchedMember,
        });
      }
    } else {
      const matchedTrainer = findTrainerByBarcode(availableTrainers, cleaned);
      if (!matchedTrainer) {
        const maybeMember = findMemberByBarcode(members, cleaned);
        if (maybeMember) {
          emitFeedback({
            kind: 'warning',
            title: isRtl ? 'هذا باركود عضو وليس مدرباً' : 'This is a member barcode',
            detail: isRtl
              ? `تم مسح كود العضو "${maybeMember.fullName}". انتقل إلى تبويب "حضور الأعضاء بالباركود".`
              : `Matched member "${maybeMember.fullName}". Switch to the Member Attendance tab.`,
          });
        } else {
          emitFeedback({
            kind: 'error',
            title: isRtl ? 'باركود المدرب غير مسجل' : 'Coach barcode not found',
            detail: isRtl
              ? `لم يتم العثور على مدرب مطابق للكود "${cleaned}".`
              : `No coach matched code "${cleaned}".`,
          });
        }
        return;
      }

      if (trainerScanMode === 'checkin') {
        punchTrainerCheckIn(matchedTrainer);
        return;
      }
      if (trainerScanMode === 'checkout') {
        punchTrainerCheckOut(matchedTrainer);
        return;
      }

      // Smart auto toggle
      const existing = attendance.find(
        (a) => a.targetId === matchedTrainer.id && a.date === dateFilter && a.targetType === 'trainer'
      );
      if (!existing) {
        punchTrainerCheckIn(matchedTrainer);
      } else if (!existing.checkOutTime) {
        punchTrainerCheckOut(matchedTrainer);
      } else {
        emitFeedback({
          kind: 'warning',
          title: isRtl ? 'تم تسجيل دخول وخروج المدرب اليوم' : 'Coach shift already completed',
          detail: isRtl
            ? `${matchedTrainer.name} · دخول ${existing.checkInTime} · خروج ${existing.checkOutTime}`
            : `${matchedTrainer.name} · In ${existing.checkInTime} · Out ${existing.checkOutTime}`,
          trainer: matchedTrainer,
        });
      }
    }
  };

  const processBarcodeScanRef = useRef(processBarcodeScan);
  processBarcodeScanRef.current = processBarcodeScan;

  // Global USB / Bluetooth keyboard-wedge barcode scanner listener
  // Captures rapid scanner bursts even when focus is outside the input field
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = 0;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isBarcodeField = target?.id === 'fld-barcode-scan-input';

      // Don't hijack typing in other inputs, textareas, or selects
      if (!isBarcodeField && (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)) {
        return;
      }

      // If focus is inside the barcode input itself, let the form submit naturally
      if (isBarcodeField) return;

      const now = Date.now();
      if (now - lastKeyTime > 130) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 4) {
          e.preventDefault();
          const scanned = buffer;
          buffer = '';
          processBarcodeScanRef.current(scanned);
        } else {
          buffer = '';
        }
        return;
      }

      // Decode physical keyboard key codes so Arabic/English OS layouts both read identically
      if (e.code?.startsWith('Key') && e.code.length === 4) {
        buffer += e.code[3];
      } else if (e.code?.startsWith('Digit') && e.code.length === 6) {
        buffer += e.code[5];
      } else if (e.code?.startsWith('Numpad') && e.code.length === 7 && /\d/.test(e.code[6])) {
        buffer += e.code[6];
      } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        buffer += '-';
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const handleBarcodeFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    processBarcodeScan(barcodeInput);
    setBarcodeInput('');
    scanInputRef.current?.focus();
  };

  const handleBulkMarkAbsent = () => {
    const count = realmDB.markMembersAbsent(memberMetrics.unmarkedIds, dateFilter);
    setShowBulkAbsentConfirm(false);
    onRefresh();
    emitFeedback({
      kind: count > 0 ? 'warning' : 'success',
      title:
        count > 0
          ? isRtl
            ? `تم تسجيل غياب ${count} عضو`
            : `Marked ${count} members absent`
          : isRtl
          ? 'لا يوجد أعضاء غير مسجلين'
          : 'No unmarked active members',
      detail: isRtl ? `بتاريخ ${dateFilter}` : `For date ${dateFilter}`,
    });
  };

  const openAllCardsModal = () => {
    if (type === 'member') {
      setCardModalTitle(
        isRtl
          ? `بطاقات باركود الأعضاء (${allAvailableMembers.length})`
          : `Member Barcode Cards (${allAvailableMembers.length})`
      );
      setCardModalItems(allAvailableMembers.map((m) => memberToCardItem(m, lang)));
    } else {
      setCardModalTitle(
        isRtl
          ? `بطاقات باركود المدربين (${availableTrainers.length})`
          : `Coach Barcode Cards (${availableTrainers.length})`
      );
      setCardModalItems(availableTrainers.map((tr) => trainerToCardItem(tr, lang)));
    }
  };

  const openSingleMemberCard = (member: Member) => {
    setCardModalTitle(isRtl ? `بطاقة العضو — ${member.fullName}` : `Member Card — ${member.fullName}`);
    setCardModalItems([memberToCardItem(member, lang)]);
  };

  const openSingleTrainerCard = (trainer: Trainer) => {
    setCardModalTitle(isRtl ? `بطاقة المدرب — ${trainer.name}` : `Coach Card — ${trainer.name}`);
    setCardModalItems([trainerToCardItem(trainer, lang)]);
  };

  const feedbackStyles: Record<ScanFeedback['kind'], string> = {
    success: 'bg-emerald-950/60 border-emerald-500/45 text-emerald-100',
    checkout: 'bg-sky-950/60 border-sky-500/45 text-sky-100',
    warning: 'bg-amber-950/60 border-amber-500/45 text-amber-100',
    error: 'bg-red-950/60 border-red-500/45 text-red-100',
  };

  // -------------------------------------------------------------
  // RENDER LOG ARCHIVE PANEL
  // -------------------------------------------------------------
  const renderLogsArchive = () => (
    <div className="bg-[#252f37] border border-muted-teal/20 rounded-2xl overflow-hidden flex flex-col h-full">
      <div className="px-5 py-4 border-b border-muted-teal/15 flex items-center justify-between gap-2 bg-[#1e262d]">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-primary shrink-0" />
          <h3 className="font-bold text-white text-sm truncate">
            {isRtl ? 'سجل اليوم' : 'Daily Log'}
          </h3>
        </div>
        <span className="text-xs text-muted-teal tabular-nums whitespace-nowrap shrink-0">
          {filteredAttendance.length} {isRtl ? 'عملية' : 'entries'}
        </span>
      </div>

      <div className="overflow-y-auto max-h-[540px] divide-y divide-muted-teal/10">
        {filteredAttendance.length === 0 ? (
          <div className="px-5 py-12 text-center text-xs text-muted-teal">
            {isRtl ? 'لم يتم تسجيل أي حضور في هذا اليوم بعد.' : 'No attendance recorded for this date yet.'}
          </div>
        ) : (
          filteredAttendance
            .slice()
            .sort((a, b) => b.checkInTime.localeCompare(a.checkInTime))
            .map((record) => (
              <div
                key={record.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/15 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white truncate">{record.targetName}</p>
                  <p className="text-xs text-muted-teal mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                    <span>
                      {isRtl ? 'دخول' : 'In'} {record.checkInTime}
                    </span>
                    {record.checkOutTime && (
                      <>
                        <span>·</span>
                        <span>
                          {isRtl ? 'خروج' : 'Out'} {record.checkOutTime}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="shrink-0 text-end">
                  {record.targetType === 'trainer' ? (
                    record.isLate ? (
                      <span className="text-xs font-bold text-amber-400 tabular-nums whitespace-nowrap">
                        {isRtl ? `تأخير ${record.lateMinutes} د` : `Late ${record.lateMinutes}m`}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-primary whitespace-nowrap">
                        {isRtl ? 'منضبط' : 'On time'}
                      </span>
                    )
                  ) : record.checkOutTime ? (
                    <span className="text-xs font-bold text-sky-400 whitespace-nowrap">
                      {isRtl ? 'انصرف' : 'Out'}
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-primary whitespace-nowrap">
                      {isRtl ? 'حاضر' : 'Present'}
                    </span>
                  )}
                </div>
              </div>
            ))
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 border-b border-muted-teal/15 pb-4 sm:pb-5">
        <div>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-white tracking-tight">
            {type === 'member'
              ? isRtl
                ? 'حضور وغياب الأعضاء'
                : 'Member Attendance'
              : isRtl
              ? 'حضور وانصراف المدربين'
              : 'Coach Attendance'}
          </h2>
          <p className="text-sm text-muted-teal mt-1">
            {type === 'member'
              ? isRtl
                ? 'سجّل الحضور والانصراف والغياب بالباركود أو الكاميرا أو مباشرة من القائمة.'
                : 'Record check-in, check-out, and absences via barcode scanner, camera, or quick list.'
              : isRtl
              ? 'سجّل دخول وخروج المدربين بالباركود مع حساب التأخير تلقائياً.'
              : 'Stamp coach check-in and check-out via barcode with automatic tardiness tracking.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openAllCardsModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#252f37] hover:bg-[#2f3b45] border border-muted-teal/25 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-primary" />
            <span>
              {type === 'member'
                ? isRtl
                  ? 'بطاقات باركود الأعضاء'
                  : 'Member Barcode Cards'
                : isRtl
                ? 'بطاقات باركود المدربين'
                : 'Coach Barcode Cards'}
            </span>
          </button>

          <div className="flex items-center gap-2 bg-[#1c242b] px-3 py-1.5 border border-muted-teal/20 rounded-xl">
            <Calendar className="w-4 h-4 text-primary shrink-0" />
            <input
              id="fld-attendance-date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => handleDateFilterChange(e.target.value)}
              className="!bg-transparent !border-0 !p-1 !text-xs !rounded-md tabular-nums cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {type === 'member' ? (
          <>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'إجمالي الأعضاء' : 'Total Members'}</p>
              <p className="text-2xl font-bold text-white mt-1 tabular-nums">{memberMetrics.total}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'حضور اليوم' : 'Present Today'}</p>
              <p className="text-2xl font-bold text-primary mt-1 tabular-nums">{memberMetrics.present}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'غياب اليوم' : 'Absent Today'}</p>
              <p className="text-2xl font-bold text-red-400 mt-1 tabular-nums">{memberMetrics.absent}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'لم يُسجّل بعد' : 'Unmarked'}</p>
              <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{memberMetrics.unmarked}</p>
            </div>
          </>
        ) : (
          <>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'إجمالي المدربين' : 'Total Coaches'}</p>
              <p className="text-2xl font-bold text-white mt-1 tabular-nums">{trainerMetrics.total}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'حضور اليوم' : 'Checked In'}</p>
              <p className="text-2xl font-bold text-primary mt-1 tabular-nums">{trainerMetrics.present}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'متأخرون' : 'Late Arrivals'}</p>
              <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{trainerMetrics.late}</p>
            </div>
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-xl px-4 py-3.5">
              <p className="text-xs text-muted-teal">{isRtl ? 'سجلوا انصراف' : 'Checked Out'}</p>
              <p className="text-2xl font-bold text-sky-400 mt-1 tabular-nums">{trainerMetrics.checkedOut}</p>
            </div>
          </>
        )}
      </div>

      {/* BARCODE SCANNER STATION */}
      <section className="bg-[#252f37] border border-primary/30 rounded-2xl p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ScanBarcode className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                {type === 'member'
                  ? isRtl
                    ? 'محطة مسح باركود الأعضاء'
                    : 'Member Barcode Station'
                  : isRtl
                  ? 'محطة مسح باركود المدربين'
                  : 'Coach Barcode Station'}
              </h3>
              <p className="text-[11px] sm:text-xs text-muted-teal">
                {isRtl
                  ? 'يدعم قارئ الباركود USB وكاميرا الجهاز أو كتابة الكود أو رقم الهاتف والضغط Enter.'
                  : 'Works with USB scanners, device camera, or typing the barcode/phone and pressing Enter.'}
              </p>
            </div>
          </div>

          {/* Scan Mode Segmented Control */}
          {type === 'member' ? (
            <div className="grid grid-cols-4 md:inline-flex items-center gap-1 p-1 bg-[#182026] rounded-xl border border-muted-teal/15 w-full md:w-auto">
              {(
                [
                  { id: 'auto', label: isRtl ? 'تلقائي' : 'Smart' },
                  { id: 'present', label: isRtl ? 'حضور' : 'Check-In' },
                  { id: 'checkout', label: isRtl ? 'انصراف' : 'Check-Out' },
                  { id: 'absent', label: isRtl ? 'غياب' : 'Absent' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMemberScanMode(m.id);
                    scanInputRef.current?.focus();
                  }}
                  className={`px-2 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap text-center ${
                    memberScanMode === m.id
                      ? m.id === 'absent'
                        ? 'bg-red-500 text-white'
                        : m.id === 'checkout'
                        ? 'bg-sky-500 text-white'
                        : 'bg-primary text-black'
                      : 'text-muted-teal hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 md:inline-flex items-center gap-1 p-1 bg-[#182026] rounded-xl border border-muted-teal/15 w-full md:w-auto">
              {(
                [
                  { id: 'auto', label: isRtl ? 'تلقائي' : 'Smart' },
                  { id: 'checkin', label: isRtl ? 'دخول' : 'Check-In' },
                  { id: 'checkout', label: isRtl ? 'خروج' : 'Check-Out' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setTrainerScanMode(m.id);
                    scanInputRef.current?.focus();
                  }}
                  className={`px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap text-center ${
                    trainerScanMode === m.id
                      ? m.id === 'checkout'
                        ? 'bg-sky-500 text-white'
                        : 'bg-primary text-black'
                      : 'text-muted-teal hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Input Row */}
        <form onSubmit={handleBarcodeFormSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <input
              ref={scanInputRef}
              id="fld-barcode-scan-input"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              lang="en"
              autoFocus
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder={
                type === 'member'
                  ? isRtl
                    ? 'امسح باركود العضو أو اكتب الكود (مثال: M123456) أو رقم الهاتف...'
                    : 'Scan member barcode, type code (e.g. M123456) or phone...'
                  : isRtl
                  ? 'امسح باركود المدرب أو اكتب الكود (مثال: T123456)...'
                  : 'Scan coach barcode or type code (e.g. T123456)...'
              }
              className="w-full !py-3 !px-4 !text-sm !rounded-xl tabular-nums"
              dir={barcodeInput ? 'ltr' : isRtl ? 'rtl' : 'ltr'}
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-barcode-submit"
              type="submit"
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-3 bg-primary text-black text-xs font-bold rounded-xl hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{isRtl ? 'تسجيل' : 'Scan'}</span>
            </button>

            <button
              id="btn-toggle-camera-scanner"
              type="button"
              onClick={() => setCameraOpen((prev) => !prev)}
              className={`flex items-center justify-center gap-1.5 px-4 py-3 text-xs font-bold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                cameraOpen
                  ? 'bg-red-500/15 border-red-500/40 text-red-200 hover:bg-red-500/25'
                  : 'bg-[#182026] border-muted-teal/25 text-white hover:border-primary/50'
              }`}
              title={isRtl ? 'فتح/إغلاق الكاميرا' : 'Toggle Camera Scanner'}
            >
              {cameraOpen ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4 text-primary" />}
              <span>{cameraOpen ? (isRtl ? 'إيقاف' : 'Stop') : isRtl ? 'كاميرا' : 'Camera'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="p-3 bg-[#182026] border border-muted-teal/25 rounded-xl text-light-gray hover:border-primary/50 transition-colors cursor-pointer"
              title={soundEnabled ? (isRtl ? 'كتم الصوت' : 'Mute sound') : isRtl ? 'تفعيل الصوت' : 'Enable sound'}
              aria-label={soundEnabled ? 'Mute' : 'Unmute'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-primary" /> : <VolumeX className="w-4 h-4 text-muted-teal" />}
            </button>
          </div>
        </form>

        {/* Camera Scanner Panel */}
        <CameraBarcodeScanner
          lang={lang}
          isActive={cameraOpen}
          onScan={(code) => processBarcodeScan(code)}
          onClose={() => setCameraOpen(false)}
        />

        {/* Instant Scan Feedback Banner */}
        <AnimatePresence mode="wait">
          {scanFeedback && (
            <motion.div
              key={scanFeedback.id}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${feedbackStyles[scanFeedback.kind]}`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 shrink-0">
                  {scanFeedback.kind === 'success' && <Check className="w-5 h-5 text-emerald-400" />}
                  {scanFeedback.kind === 'checkout' && <LogOut className="w-5 h-5 text-sky-400" />}
                  {scanFeedback.kind === 'warning' && <AlertCircle className="w-5 h-5 text-amber-400" />}
                  {scanFeedback.kind === 'error' && <X className="w-5 h-5 text-red-400" />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug">{scanFeedback.title}</p>
                  <p className="text-xs opacity-85 mt-0.5 tabular-nums">
                    {scanFeedback.detail}
                    {scanFeedback.meta ? ` · ${scanFeedback.meta}` : ''}
                  </p>
                  {scanFeedback.warnings && scanFeedback.warnings.length > 0 && (
                    <p className="text-xs font-bold text-amber-300 mt-1">
                      {scanFeedback.warnings.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {scanFeedback.member && (
                  <button
                    type="button"
                    onClick={() => openSingleMemberCard(scanFeedback.member!)}
                    className="px-3 py-1.5 bg-black/30 hover:bg-black/50 border border-white/15 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {isRtl ? 'عرض البطاقة' : 'View Card'}
                  </button>
                )}
                {scanFeedback.trainer && (
                  <button
                    type="button"
                    onClick={() => openSingleTrainerCard(scanFeedback.trainer!)}
                    className="px-3 py-1.5 bg-black/30 hover:bg-black/50 border border-white/15 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {isRtl ? 'عرض البطاقة' : 'View Card'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScanFeedback(null)}
                  className="p-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                  aria-label={isRtl ? 'إغلاق' : 'Dismiss'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* COMPACT WEEK STRIP */}
      <div className="bg-[#252f37] border border-muted-teal/20 p-4 rounded-2xl">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-bold text-white tabular-nums">{getWeekLabel()}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleDateFilterChange(CURRENT_DATE_STR)}
              className="px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/10 rounded-lg cursor-pointer transition-colors"
            >
              {isRtl ? 'اليوم' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => handleShiftWeek(isRtl ? 7 : -7)}
              className="p-1.5 rounded-lg bg-[#182026] border border-muted-teal/15 hover:border-primary/40 text-white cursor-pointer transition-colors"
              title={isRtl ? 'الأسبوع السابق' : 'Previous Week'}
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleShiftWeek(isRtl ? -7 : 7)}
              className="p-1.5 rounded-lg bg-[#182026] border border-muted-teal/15 hover:border-primary/40 text-white cursor-pointer transition-colors"
              title={isRtl ? 'الأسبوع التالي' : 'Next Week'}
            >
              {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {weekDays.map((day, idx) => {
            const dateStr = formatDateStr(day);
            const isSelected = dateFilter === dateStr;
            const isToday = CURRENT_DATE_STR === dateStr;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => setDateFilter(dateStr)}
                className={`py-2 sm:py-2.5 px-0.5 sm:px-1 rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer border min-w-0 ${
                  isSelected
                    ? 'bg-primary text-black border-primary font-bold'
                    : isToday
                    ? 'bg-[#1b242c] text-white border-primary/45'
                    : 'bg-[#182026] text-light-gray hover:bg-[#1f2933] border-muted-teal/10'
                }`}
              >
                <span className={`text-[9px] sm:text-[11px] truncate max-w-full ${isSelected ? 'text-black/80 font-semibold' : 'text-muted-teal'}`}>
                  {getDayName(day)}
                </span>
                <span className="text-sm sm:text-base font-bold tabular-nums mt-0.5 leading-none">
                  {day.getDate()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MAIN WORKSPACE */}
      {type === 'member' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Member Checklist (2/3 width) */}
          <div className="lg:col-span-2 bg-[#252f37] border border-muted-teal/20 rounded-2xl overflow-hidden flex flex-col">
            <div className="p-5 border-b border-muted-teal/15 space-y-3 bg-[#1e262d]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" />
                    <span>{isRtl ? 'كشف الأعضاء اليومي' : 'Daily Member Roster'}</span>
                  </h3>
                  <p className="text-xs text-muted-teal mt-0.5 tabular-nums">
                    {isRtl ? `تاريخ: ${dateFilter}` : `Date: ${dateFilter}`}
                    <span className="mx-1.5">·</span>
                    {searchedMembersForAttendance.length} {isRtl ? 'عضو' : 'shown'}
                  </p>
                </div>

                {memberMetrics.unmarkedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBulkAbsentConfirm(true)}
                    className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 text-xs font-bold rounded-xl cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <UserX className="w-4 h-4" />
                    <span>
                      {isRtl
                        ? `تسجيل غياب غير المسجلين (${memberMetrics.unmarkedIds.length})`
                        : `Mark Unmarked Absent (${memberMetrics.unmarkedIds.length})`}
                    </span>
                  </button>
                )}
              </div>

              {/* Search + Status Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-muted-teal absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    id="attendance-members-sheet-search"
                    type="text"
                    value={memberSearchTerm}
                    onChange={(e) => setMemberSearchTerm(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'ابحث بالاسم أو الهاتف أو كود الباركود...'
                        : 'Search by name, phone, or barcode...'
                    }
                    className="w-full !py-2 !ps-10 !pe-4 !text-xs !rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 bg-[#182026] rounded-xl border border-muted-teal/15 w-full sm:w-auto shrink-0">
                  {(
                    [
                      { id: 'all', label: isRtl ? 'الكل' : 'All' },
                      { id: 'present', label: isRtl ? 'حضور' : 'Present' },
                      { id: 'absent', label: isRtl ? 'غياب' : 'Absent' },
                      { id: 'unmarked', label: isRtl ? 'لم يُسجّل' : 'Unmarked' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMemberFilter(tab.id)}
                      className={`px-2 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap text-center ${
                        memberFilter === tab.id
                          ? 'bg-primary text-black'
                          : 'text-muted-teal hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Rows */}
            <div className="divide-y divide-muted-teal/10 max-h-[540px] overflow-y-auto">
              {searchedMembersForAttendance.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <UserX className="w-10 h-10 text-muted-teal/40 mx-auto" />
                  <p className="text-xs text-muted-teal">
                    {isRtl ? 'لا توجد نتائج مطابقة حالياً.' : 'No matching members found.'}
                  </p>
                </div>
              ) : (
                searchedMembersForAttendance.map((mem) => {
                  const subscriptionNotStarted = dateFilter < mem.startDate;
                  const isPresent = mem.history.attendedDates.includes(dateFilter);
                  const isAbsent = mem.history.missedDates.includes(dateFilter);
                  const isExpired = !mem.isActive || (mem.endDate && mem.endDate < dateFilter);
                  const attRec = attendanceByTargetId.get(mem.id);
                  const barcode = getMemberBarcode(mem);

                  return (
                    <div
                      key={mem.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-black/15 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-white truncate">{mem.fullName}</p>
                          {isExpired && (
                            <span className="text-[11px] font-bold text-red-400">
                              {isRtl ? 'منتهي' : 'Expired'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-teal mt-0.5 tabular-nums flex flex-wrap items-center gap-1.5">
                          <span>{barcode}</span>
                          <span>·</span>
                          <span>{mem.phone}</span>
                          <span>·</span>
                          <span>
                            {isRtl ? 'ينتهي' : 'Exp'} {mem.endDate}
                          </span>
                          {attRec?.checkInTime && (
                            <>
                              <span>·</span>
                              <span className="text-primary font-semibold">
                                {isRtl ? 'دخول' : 'In'} {attRec.checkInTime}
                                {attRec.checkOutTime ? ` / ${attRec.checkOutTime}` : ''}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 justify-between sm:justify-end">
                        {subscriptionNotStarted ? (
                          <div className="flex items-center gap-1.5 text-amber-400 text-xs font-semibold tabular-nums">
                            <Lock className="w-3.5 h-3.5" />
                            <span>
                              {isRtl ? `يبدأ ${mem.startDate}` : `Starts ${mem.startDate}`}
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 p-1 bg-[#182026] rounded-xl border border-muted-teal/15">
                            <button
                              id={`switch-attendance-${mem.id}`}
                              type="button"
                              onClick={() => setMemberStatus(mem, 'present')}
                              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                                isPresent
                                  ? 'bg-primary text-black'
                                  : 'text-muted-teal hover:text-white'
                              }`}
                            >
                              {isRtl ? 'حاضر' : 'Present'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setMemberStatus(mem, 'absent')}
                              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                                isAbsent
                                  ? 'bg-red-500 text-white'
                                  : 'text-muted-teal hover:text-white'
                              }`}
                            >
                              {isRtl ? 'غائب' : 'Absent'}
                            </button>
                            {isPresent && !attRec?.checkOutTime && (
                              <button
                                type="button"
                                onClick={() => handleMemberCheckout(mem)}
                                className="px-2.5 py-1.5 text-xs font-bold text-sky-400 hover:bg-sky-500/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                title={isRtl ? 'تسجيل انصراف' : 'Check Out'}
                              >
                                {isRtl ? 'انصراف' : 'Out'}
                              </button>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => openSingleMemberCard(mem)}
                          className="p-2 bg-[#182026] hover:bg-primary/15 border border-muted-teal/20 hover:border-primary/40 text-light-gray hover:text-primary rounded-lg transition-colors cursor-pointer"
                          title={isRtl ? 'عرض / طباعة بطاقة الباركود' : 'View / Print Barcode Card'}
                        >
                          <IdCard className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Daily Log */}
          <div className="lg:col-span-1">{renderLogsArchive()}</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Trainers Quick Grid + Manual Punch (2/3 width) */}
          <div className="lg:col-span-2 space-y-5">
            {/* Manual Punch Form */}
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-2xl p-5">
              <h3 className="text-base font-bold text-white mb-3 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-primary" />
                <span>{isRtl ? 'تسجيل حضور يدوي للمدرب' : 'Manual Coach Check-In'}</span>
              </h3>

              <form onSubmit={handleManualTrainerSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-1">
                  <label className="block text-xs text-muted-teal mb-1 font-semibold">
                    {isRtl ? 'اختر المدرب' : 'Select Coach'}
                  </label>
                  <select
                    id="fld-trainer-punch-select"
                    required
                    value={selectedTrainerId}
                    onChange={(e) => setSelectedTrainerId(e.target.value)}
                    className="w-full !py-2.5 !text-xs !rounded-xl"
                  >
                    <option value="" className="bg-dark-charcoal text-muted-teal">
                      {isRtl ? '-- اختر مدرب --' : '-- Choose Coach --'}
                    </option>
                    {availableTrainers.map((tr) => (
                      <option key={tr.id} value={tr.id} className="bg-dark-charcoal text-white">
                        {tr.name} ({tr.shiftStart})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-muted-teal mb-1 font-semibold">
                    {isRtl ? 'الوقت' : 'Time'}
                  </label>
                  {role === 'admin' ? (
                    <input
                      id="fld-trainer-clock-time"
                      type="time"
                      required
                      value={trainerCheckInTime}
                      onChange={(e) => setTrainerCheckInTime(e.target.value)}
                      className="w-full !py-2.5 !text-xs !rounded-xl tabular-nums"
                    />
                  ) : (
                    <div className="w-full bg-[#182026] border border-primary/30 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <span className="font-bold text-primary tabular-nums">{trainerCheckInTime}</span>
                      <span className="text-muted-teal flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        {isRtl ? 'توقيت مباشر' : 'Live'}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  id="btn-stamp-trainer-clockin"
                  type="submit"
                  disabled={!selectedTrainerId}
                  className="w-full py-2.5 px-4 bg-primary text-black text-xs font-bold rounded-xl hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Clock className="w-4 h-4" />
                  <span>{isRtl ? 'تسجيل حضور' : 'Check In'}</span>
                </button>
              </form>
            </div>

            {/* Coach Roster Cards */}
            <div className="bg-[#252f37] border border-muted-teal/20 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-muted-teal/15 bg-[#1e262d] flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  {isRtl ? 'قائمة المدربين وبطاقات الباركود' : 'Coaches Roster & Barcode Cards'}
                </h3>
                <span className="text-xs text-muted-teal tabular-nums">
                  {availableTrainers.length} {isRtl ? 'مدرب' : 'coaches'}
                </span>
              </div>

              <div className="divide-y divide-muted-teal/10">
                {availableTrainers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-muted-teal">
                    {isRtl ? 'لا يوجد مدربون مسجلون حالياً.' : 'No coaches registered yet.'}
                  </div>
                ) : (
                  availableTrainers.map((tr) => {
                    const rec = attendanceByTargetId.get(tr.id);
                    const barcode = getTrainerBarcode(tr);

                    return (
                      <div
                        key={tr.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-black/15 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">{tr.name}</p>
                          <p className="text-xs text-muted-teal mt-0.5 tabular-nums flex flex-wrap items-center gap-1.5">
                            <span>{barcode}</span>
                            <span>·</span>
                            <span>
                              {isRtl ? 'الوردية' : 'Shift'} {tr.shiftStart} - {tr.shiftEnd}
                            </span>
                            {rec && (
                              <>
                                <span>·</span>
                                <span className={rec.isLate ? 'text-amber-400 font-semibold' : 'text-primary font-semibold'}>
                                  {isRtl ? 'دخول' : 'In'} {rec.checkInTime}
                                  {rec.checkOutTime ? ` / ${rec.checkOutTime}` : ''}
                                </span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!rec ? (
                            <button
                              type="button"
                              onClick={() => punchTrainerCheckIn(tr)}
                              className="px-3.5 py-1.5 bg-primary text-black text-xs font-bold rounded-lg hover:opacity-90 cursor-pointer whitespace-nowrap"
                            >
                              {isRtl ? 'تسجيل حضور' : 'Check In'}
                            </button>
                          ) : !rec.checkOutTime ? (
                            <button
                              type="button"
                              onClick={() => punchTrainerCheckOut(tr)}
                              className="px-3.5 py-1.5 bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-bold rounded-lg hover:bg-sky-500/30 cursor-pointer whitespace-nowrap"
                            >
                              {isRtl ? 'تسجيل انصراف' : 'Check Out'}
                            </button>
                          ) : (
                            <span className="text-xs font-bold text-emerald-400 px-2">
                              {isRtl ? 'مكتمل' : 'Done'}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openSingleTrainerCard(tr)}
                            className="p-2 bg-[#182026] hover:bg-primary/15 border border-muted-teal/20 hover:border-primary/40 text-light-gray hover:text-primary rounded-lg transition-colors cursor-pointer"
                            title={isRtl ? 'عرض / طباعة بطاقة الباركود' : 'View / Print Barcode Card'}
                          >
                            <IdCard className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Daily Log */}
          <div className="lg:col-span-1">{renderLogsArchive()}</div>
        </div>
      )}

      {/* Bulk Absence Confirmation Modal */}
      {showBulkAbsentConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#252f37] border border-red-500/35 max-w-md w-full rounded-2xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">
              {isRtl ? 'تأكيد تسجيل الغياب الجماعي' : 'Confirm Bulk Absence'}
            </h3>
            <p className="text-sm text-light-gray leading-relaxed">
              {isRtl
                ? `سيتم تسجيل غياب (${memberMetrics.unmarkedIds.length}) عضو نشط لم يسجلوا حضور بتاريخ ${dateFilter}. يمكنك تعديل أي عضو لاحقاً في أي وقت.`
                : `This will mark ${memberMetrics.unmarkedIds.length} active unchecked members as absent on ${dateFilter}. You can adjust individual members anytime.`}
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-muted-teal/15">
              <button
                type="button"
                onClick={() => setShowBulkAbsentConfirm(false)}
                className="px-4 py-2 bg-slate-gray text-white text-xs font-bold rounded-lg cursor-pointer hover:opacity-90"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleBulkMarkAbsent}
                className="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg cursor-pointer hover:bg-red-500"
              >
                {isRtl ? 'تأكيد تسجيل الغياب' : 'Mark Absent'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable / Downloadable Barcode Card Modal */}
      {cardModalItems && (
        <BarcodeCardModal
          lang={lang}
          items={cardModalItems}
          title={cardModalTitle}
          onClose={() => {
            setCardModalItems(null);
            setCardModalTitle(undefined);
            scanInputRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
