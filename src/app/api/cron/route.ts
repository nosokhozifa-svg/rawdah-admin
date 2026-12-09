import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '7502538577';

async function sendTelegramMessage(text: string) {
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text,
      parse_mode: 'HTML',
    }),
  });
  return res.ok;
}

export async function GET() {
  const now = new Date();

  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('*')
    .neq('status', 'confirmed')
    .gte('appointment_time', now.toISOString());

  if (error || !bookings) {
    return NextResponse.json({ error: error?.message }, { status: 500 });
  }

  let sentCount = 0;

  for (const booking of bookings) {
    const apptTime = new Date(booking.appointment_time);
    const diffHours = (apptTime.getTime() - now.getTime()) / (1000 * 60 * 60);
    const formattedDate = apptTime.toLocaleString('ar-SA', {
      timeZone: 'Asia/Riyadh',
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    // 1. تذكير قبل الموعد بـ 24 ساعة (يُرسل عندما يتبقى 24 ساعة أو أقل)
    if (diffHours <= 24 && diffHours > 3 && !booking.reminded_24h) {
      const msg = `
🔔 <b>تذكير فتح/تأكيد حجز الروضة (متبقي أقل من 24 ساعة)</b>

🏢 <b>الشركة:</b> ${booking.company_name}
${booking.group_name ? `📋 <b>الفوج:</b> ${booking.group_name}\n` : ''}👥 <b>عدد المعتمرين:</b> ${booking.pilgrims_count} معتمر
⏰ <b>موعد الحجز:</b> ${formattedDate}
📄 <b>ملف التأشيرات:</b> ${booking.visa_file_url || 'لا يوجد ملف مرفق'}

⚡ <i>يرجى فتح تطبيق نسك الآن والبدء في تأكيد الحجز.</i>
      `;
      const sent = await sendTelegramMessage(msg);
      if (sent) {
        await supabase.from('bookings').update({ reminded_24h: true }).eq('id', booking.id);
        sentCount++;
      }
    }

    // 2. تذكير عاجل قبل الموعد بـ 3 ساعات
    if (diffHours <= 3 && diffHours > 0 && !booking.reminded_3h) {
      const msg = `
🚨 <b>تنبيه عاجل: متبقي أقل من 3 ساعات على موعد الروضة!</b>

🏢 <b>الشركة:</b> ${booking.company_name}
${booking.group_name ? `📋 <b>الفوج:</b> ${booking.group_name}\n` : ''}👥 <b>عدد المعتمرين:</b> ${booking.pilgrims_count} معتمر
⏰ <b>الموعد:</b> ${formattedDate}
📄 <b>ملف التأشيرات:</b> ${booking.visa_file_url || 'لا يوجد'}

✅ <i>تأكد من إتمام جميع التصاريح وإرسالها لمشرف المجموعة.</i>
      `;
      const sent = await sendTelegramMessage(msg);
      if (sent) {
        await supabase.from('bookings').update({ reminded_3h: true }).eq('id', booking.id);
        sentCount++;
      }
    }
  }

  return NextResponse.json({ success: true, checked: bookings.length, sent: sentCount });
}