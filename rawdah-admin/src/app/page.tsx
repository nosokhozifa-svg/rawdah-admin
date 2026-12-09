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

        {/* نموذج إضافة مجموعة جديدة */}
        <section className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-lg font-bold mb-4">إضافة رحلة / مجموعة جديدة</h2>
          <form onSubmit={handleAddBooking} className="grid grid-cols-1 md:grid-