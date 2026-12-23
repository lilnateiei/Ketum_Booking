import cron from 'node-cron';
import { q } from './db.js';
import { notify } from './notify.js';
import { thDate, qLabel } from './util.js';
export function startJobs() {
  // ทุกนาที: ส่งการแจ้งเตือนล่วงหน้า (ก่อนวันนัด / ก่อนเวลานัด)
  cron.schedule('* * * * *', async () => {
    try {
      const due = await q(`SELECT j.id job_id,j.kind,a.id,a.patient_id,a.appointment_date,a.start_time,a.status,a.queue_prefix,a.queue_no FROM reminder_jobs j JOIN appointments a ON a.id=j.appointment_id
        WHERE j.done_at IS NULL AND j.run_at<=NOW() LIMIT 100`);
      for (const d of due) {
        await q('UPDATE reminder_jobs SET done_at=NOW() WHERE id=?', [d.job_id]);
        if (d.status !== 'confirmed' && d.status !== 'checked_in') continue;
        const day = d.kind === 'day_before';
        await notify(d.patient_id, day ? 'reminder_day' : 'reminder_hour', day ? 'พรุ่งนี้ถึงวันนัดของคุณ' : 'อีก 1 ชั่วโมงถึงเวลานัด',
          `คิว ${qLabel(d)} วันที่ ${thDate(d.appointment_date)} เวลา ${d.start_time.slice(0, 5)} น.`, { type: 'appointment', id: d.id });
      }
    } catch (e) { console.error('reminder job', e.message); }
  });
  // ทุก 10 นาที: คิวที่ยืนยันแล้วแต่เลยเวลานัดเกิน 30 นาที ให้ถือเป็นไม่มาตามนัด
  cron.schedule('*/10 * * * *', async () => {
    try { await q("UPDATE appointments SET status='no_show' WHERE status='confirmed' AND TIMESTAMP(appointment_date,end_time)<NOW()-INTERVAL 30 MINUTE"); }
    catch (e) { console.error('no-show job', e.message); }
  });
}
