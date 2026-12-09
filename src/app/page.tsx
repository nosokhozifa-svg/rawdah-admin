'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Booking {
  id: string;
  company_name: string;
  group_name: string | null;
  pilgrims_count: number;
  appointment_time: string;
  visa_file_url: string | null;
  status: 'pending' | 'booked' | 'confirmed';
  notes: string | null;
  reminded_24h: boolean;
  reminded_3h: boolean;
}

export default function AdminDashboard() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingCron, setCheckingCron] = useState(false);
  const [cronResult, setCronResult] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [pilgrimsCount, setPilgrimsCount] = useState('50');
  const [appointmentTime, setAppointmentTime] = useState('');
  const [notes, setNotes] = useState('');
  const [visaFile, setVisaFile] = useState<File | null>(null);

  async function fetchBookings() {
    setLoading(true);
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .order('appointment_time', { ascending: true });

    if (!error && data) {
      setBookings(data);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchBookings();
  }, []);

  async function handleAddBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!companyName || !appointmentTime) return;

    setSubmitting(true);
    let visaUrl: string | null = null;

    if (visaFile) {
      const cleanName = visaFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${Date.now()}_${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from('visas')
        .upload(filePath, visaFile);

      if (uploadError) {
        alert('تعذر رفع ملف التأشيرات: ' + uploadError.message);
        setSubmitting(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('visas')
        .getPublicUrl(filePath);
      visaUrl = publicUrlData.publicUrl;
    }

    const { error: insertError } = await supabase.from('bookings').insert([
      {
        company_name: companyName,
        group_name: groupName || null,
        pilgrims_count: Number(pilgrimsCount) || 1,
        appointment_time: new Date(appointmentTime).toISOString(),
        visa_file_url: visaUrl,
        notes: notes || null,
        status: 'pending',
        reminded_24h: false,
        reminded_3h: false,
      },
    ]);

    setSubmitting(false);

    if (!insertError) {
      setCompanyName('');
      setGroupName('');
      setPilgrimsCount('50');
      setAppointmentTime('');
      setNotes('');
      setVisaFile(null);
      fetchBookings();
    } else {
      alert('حدث خطأ أثناء حفظ الرحلة: ' + insertError.message);
    }
  }

  async function handleStatusChange(id: string, newStatus: Booking['status']) {
    const { error } = await supabase
      .from('bookings')
      .update({ status: newStatus })
      .eq('id', id);

    if (!error) {
      setBookings((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
      );
    }
  }

  async function handleDeleteBooking(id: string) {
    const { error } = await supabase.from('bookings').delete().eq('id', id);
    if (!error) {
      setBookings((prev) => prev.filter((item) => item.id !== id));
    }
  }

  async function handleTriggerCron() {
    setCheckingCron(true);
    setCronResult(null);
    try {
      const res = await fetch('/api/cron');
      const data = await res.json();
      if (res.ok) {
        setCronResult(
          `تم الفحص بنجاح: تم فحص ${data.checked ?? 0} رحلة وإرسال ${data.sent ?? 0} تنبيه إلى تليجرام.`
        );
        fetchBookings();
      } else {
        setCronResult('حدث خطأ أثناء فحص التنبيهات: ' + (data.error || 'غير معروف'));
      }
    } catch {
      setCronResult('تعذر الاتصال بمحرك التنبيهات.');
    }
    setCheckingCron(false);
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              لوحة متابعة حجوزات الروضة الشريفة (نسك)
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              تسجيل المجموعات، حفظ ملفات التأشيرات، وتنبيهات تليجرام التلقائية قبل الموعد بـ 24 ساعة و3 ساعات
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <div className="bg-emerald-50 text-emerald-700 px-4 py-2 rounded-xl font-medium">
              إجمالي الرحلات: {bookings.length}
            </div>
            <div className="bg-amber-50 text-amber-700 px-4 py-2 rounded-xl font-medium">
              بانتظار الحجز: {bookings.filter((b) => b.status === 'pending').length}
            </div>
            <button
              type="button"
              onClick={handleTriggerCron}
              disabled={checkingCron}
              className="bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl font-medium transition"
            >
              {checkingCron ? 'جاري الفحص...' : 'فحص تنبيهات تليجرام الآن'}
            </button>
          </div>
        </header>

        {cronResult && (
          <div className="bg-sky-50 border border-sky-200 text-sky-900 px-4 py-3 rounded-xl text-sm font-medium">
            {cronResult}
          </div>
        )}

        <section className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-lg font-bold mb-4">إضافة رحلة / مجموعة جديدة</h2>
          <form onSubmit={handleAddBooking} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">اسم الشركة *</label>
              <input
                type="text"
                required
                placeholder="مثال: شركة مياسين"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">اسم الفوج أو المشرف</label>
              <input
                type="text"
                placeholder="مثال: فوج ديسمبر - أ/ أحمد"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">عدد المعتمرين *</label>
              <input
                type="number"
                min={1}
                required
                value={pilgrimsCount}
                onChange={(e) => setPilgrimsCount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">موعد حجز الروضة *</label>
              <input
                type="datetime-local"
                required
                value={appointmentTime}
                onChange={(e) => setAppointmentTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">ملف التأشيرات (PDF / Excel / صورة)</label>
              <input
                type="file"
                onChange={(e) => setVisaFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm file:ml-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-emerald-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">ملاحظات</label>
              <input
                type="text"
                placeholder="أي تعليمات خاصة بالمجموعة"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="md:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium px-6 py-2.5 rounded-xl transition"
              >
                {submitting ? 'جاري الحفظ...' : 'حفظ الرحلة وتفعيل التنبيهات'}
              </button>
            </div>
          </form>
        </section>

        <section className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-lg font-bold mb-4">جدول الحجوزات والتنبيهات</h2>

          {loading ? (
            <p className="text-slate-500 text-sm">جاري تحميل البيانات...</p>
          ) : bookings.length === 0 ? (
            <p className="text-slate-500 text-sm">لا توجد رحلات مسجلة حتى الآن.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-3 px-3">الشركة / الفوج</th>
                    <th className="py-3 px-3">العدد</th>
                    <th className="py-3 px-3">موعد الروضة</th>
                    <th className="py-3 px-3">ملف التأشيرات</th>
                    <th className="py-3 px-3">التنبيهات</th>
                    <th className="py-3 px-3">الحالة</th>
                    <th className="py-3 px-3">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{b.company_name}</div>
                        {b.group_name && (
                          <div className="text-xs text-slate-500">{b.group_name}</div>
                        )}
                        {b.notes && (
                          <div className="text-xs text-amber-700 mt-0.5">{b.notes}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium">{b.pilgrims_count}</td>
                      <td className="py-3 px-3">
                        {new Date(b.appointment_time).toLocaleString('ar-SA', {
                          timeZone: 'Asia/Riyadh',
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-3">
                        {b.visa_file_url ? (
                          <a
                            href={b.visa_file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-600 hover:underline font-medium"
                          >
                            فتح الملف
                          </a>
                        ) : (
                          <span className="text-slate-400">لا يوجد</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs space-y-1">
                        <div>24 ساعة: {b.reminded_24h ? '✅ أُرسل' : '⏳ بانتظار'}</div>
                        <div>3 ساعات: {b.reminded_3h ? '✅ أُرسل' : '⏳ بانتظار'}</div>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={b.status}
                          onChange={(e) =>
                            handleStatusChange(b.id, e.target.value as Booking['status'])
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        >
                          <option value="pending">بانتظار الحجز</option>
                          <option value="booked">تم الحجز المبدئي</option>
                          <option value="confirmed">مؤكد</option>
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => handleDeleteBooking(b.id)}
                          className="text-rose-600 hover:underline text-xs font-medium"
                        >
                          حذف
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
