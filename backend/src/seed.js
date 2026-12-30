
import 'dotenv/config';
import bcrypt from 'bcryptjs';

import { q, one, pool } from './db.js';

// ==========================================
// 1. ตั้งค่าข้อมูลเริ่มต้น
// ==========================================

<<<<<<< HEAD
const seedPassword = process.env.SEED_PASSWORD;
=======
if (process.env.NODE_ENV === 'production' && !process.env.SEED_PASSWORD) {
  throw new Error('SEED_PASSWORD must be set explicitly in production');
}
const seedPassword = process.env.SEED_PASSWORD || 'Ketum@1234';
>>>>>>> 17e5f1f (replace appointment)

const hashedPassword = bcrypt.hashSync(seedPassword, 10);


// ==========================================
// 2. กำหนด Permissions
// ==========================================

const permissions = [
  ['appointment.manage', 'จัดการรายการจองและสถานะคิว'],
  ['queue.manage', 'เรียกคิวและดูคิวหน้างาน'],
  ['report.view', 'ดูสถิติและรายงาน'],
  ['article.manage', 'จัดการบทความและข่าวสาร'],
  ['chat.manage', 'เข้าถึงห้องแชททั้งหมด']
];

// เพิ่ม Permissions ลงฐานข้อมูล
for (const permission of permissions) {
  await q(
    `INSERT IGNORE INTO permissions (code, description)
     VALUES (?, ?)`,
    permission
  );
}


// ==========================================
// 3. กำหนดสิทธิ์ให้แต่ละ Role
// ==========================================

const rolePermissions = {
  staff: permissions.map(permission => permission[0]),
  doctor: ['queue.manage']
};

for (const [role, permissionCodes] of Object.entries(rolePermissions)) {

  for (const permissionCode of permissionCodes) {

    await q(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id
       FROM roles r, permissions p
       WHERE r.code = ? AND p.code = ?`,
      [role, permissionCode]
    );

  }
}


// ==========================================
// 4. ฟังก์ชันสร้าง User
// ==========================================

async function createUser(email, fullName, role) {

  // ตรวจสอบว่ามี User อยู่แล้วหรือไม่
  const existingUser = await one(
    'SELECT id FROM users WHERE email = ?',
    [email]
  );

  if (existingUser) {
    return existingUser.id;
  }

  // สร้าง User ใหม่
  const result = await q(
    `INSERT INTO users (
      role_id,
      email,
      password_hash,
      full_name,
      email_verified_at
    )
    SELECT id, ?, ?, ?, NOW()
    FROM roles
    WHERE code = ?`,
    [email, hashedPassword, fullName, role]
  );

  return result.insertId;
}


// ==========================================
// 5. สร้างบัญชีผู้ใช้งานเริ่มต้น
// ==========================================

await createUser(
  'admin@ketum.local',
  'ผู้ดูแลระบบ',
  'admin'
);

await createUser(
  'staff@ketum.local',
  'เจ้าหน้าที่ใจเย็น',
  'staff'
);

await createUser(
  'patient@ketum.local',
  'สมชาย ผู้ใช้บริการ',
  'patient'
);


// ==========================================
// 6. ข้อมูลแพทย์
// ==========================================

const doctors = [
  [
    'doctor.thai1@ketum.local',
    'หมอสมใจ ใจดี',
    'thai',
    'นวดไทยบำบัด'
  ],
  [
    'doctor.thai2@ketum.local',
    'หมอวิภา รักษา',
    'thai',
    'นวดประคบสมุนไพร'
  ],
  [
    'doctor.cn1@ketum.local',
    'หมอหลี่ เหวินหมิง',
    'chinese',
    'ทุยหนา / นวดกดจุด'
  ],
  [
    'doctor.cn2@ketum.local',
    'หมอเฉิน อี้หลิน',
    'chinese',
    'ฝังเข็ม / กัวซา'
  ]
];


// สร้างข้อมูลแพทย์และตารางเวลาทำงาน
for (const [email, fullName, departmentCode, specialty] of doctors) {

  const userId = await createUser(
    email,
    fullName,
    'doctor'
  );

  // ตรวจสอบว่ามีข้อมูลแพทย์อยู่แล้วหรือไม่
  const existingDoctor = await one(
    'SELECT 1 FROM doctors WHERE user_id = ?',
    [userId]
  );

  if (existingDoctor) {
    continue;
  }

  // สร้างข้อมูลแพทย์
  const doctorResult = await q(
    `INSERT INTO doctors (
      user_id,
      department_id,
      display_name,
      specialty
    )
    SELECT ?, id, ?, ?
    FROM departments
    WHERE code = ?`,
    [userId, fullName, specialty, departmentCode]
  );

  const doctorId = doctorResult.insertId;


  // กำหนดวันและเวลาทำงาน
  const weekdays = [1, 2, 3, 4, 5, 6];

  const workSchedules = [
    ['09:00', '12:00'],
    ['13:00', '16:00']
  ];

  for (const weekday of weekdays) {

    for (const [startTime, endTime] of workSchedules) {

      await q(
        `INSERT INTO doctor_schedules (
          doctor_id,
          weekday,
          start_time,
          end_time,
          slot_minutes
        )
        VALUES (?, ?, ?, ?, 60)`,
        [doctorId, weekday, startTime, endTime]
      );

    }
  }
}


// ==========================================
// 7. สร้างหมวดหมู่บทความ
// ==========================================

const existingCategory = await one(
  'SELECT 1 FROM article_categories LIMIT 1'
);

if (!existingCategory) {

  const articleCategories = [
    ['แผนไทย', 'thai'],
    ['แผนจีน', 'chinese'],
    ['สุขภาพทั่วไป', 'general'],
    ['ประกาศโรงพยาบาล', 'announcement']
  ];

  for (const [name, slug] of articleCategories) {

    await q(
      `INSERT INTO article_categories (name, slug)
       VALUES (?, ?)`,
      [name, slug]
    );

  }


  // ==========================================
  // 8. สร้างบทความตัวอย่าง
  // ==========================================

  const admin = await one(
    "SELECT id FROM users WHERE email = 'admin@ketum.local'"
  );

  const adminId = admin.id;


  // ค้นหา ID ของหมวดหมู่จาก Slug
  async function getCategoryId(slug) {

    const category = await one(
      'SELECT id FROM article_categories WHERE slug = ?',
      [slug]
    );

    return category.id;
  }


  const articles = [

    {
      kind: 'article',
      category: 'thai',
      title: 'นวดไทยช่วยบรรเทาอาการออฟฟิศซินโดรมได้อย่างไร',
      excerpt: 'การนวดไทยช่วยคลายกล้ามเนื้อคอ บ่า ไหล่',
      content: 'การนวดไทยช่วยคลายกล้ามเนื้อคอ บ่า ไหล่ ที่ตึงจากการนั่งทำงานนาน ควรแจ้งแพทย์หากมีโรคประจำตัวก่อนรับบริการ'
    },

    {
      kind: 'article',
      category: 'chinese',
      title: 'ทุยหนาคืออะไร เหมาะกับใคร',
      excerpt: 'การนวดแบบแพทย์แผนจีนที่เน้นจุดและเส้นลมปราณ',
      content: 'ทุยหนาเป็นการนวดแบบแพทย์แผนจีน เหมาะกับผู้มีอาการปวดเมื่อยเรื้อรัง ควรปรึกษาแพทย์ก่อนรับบริการ'
    },

    {
      kind: 'announcement',
      category: 'announcement',
      title: 'ประกาศเวลาให้บริการคลินิกแพทย์แผนไทยและแผนจีน',
      excerpt: 'เปิดให้บริการวันจันทร์–เสาร์ ตามตารางแพทย์',
      content: 'เปิดให้บริการวันจันทร์ถึงวันเสาร์ ตามตารางแพทย์ในระบบจองคิว หากต้องการเลื่อนหรือยกเลิกคิว กรุณาแจ้งล่วงหน้า'
    }

  ];


  // เพิ่มบทความลงฐานข้อมูล
  for (const article of articles) {

    const categoryId = await getCategoryId(
      article.category
    );

    const slug = 'seed-' + Math.random()
      .toString(36)
      .slice(2, 8);

    await q(
      `INSERT INTO articles (
        category_id,
        author_id,
        kind,
        title,
        slug,
        excerpt,
        content,
        status,
        published_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 'published', NOW())`,
      [
        categoryId,
        adminId,
        article.kind,
        article.title,
        slug,
        article.excerpt,
        article.content
      ]
    );

  }

}


// ==========================================
// 9. ตั้งค่าระบบเริ่มต้น
// ==========================================

await q(
  `INSERT IGNORE INTO settings (k, v)
   VALUES
    ('default_max_queue', '24'),
    ('near_full_ratio', '0.25'),
    ('cancel_before_hours', '2')`
);


// ==========================================
// 10. แสดงผลการทำงาน
// ==========================================

const sampleAccounts = [
  'admin@ketum.local',
  'staff@ketum.local',
  'patient@ketum.local',
  'doctor.thai1@ketum.local',
  'doctor.cn1@ketum.local'
];

console.log(
  'สร้างข้อมูลตั้งต้นเรียบร้อย'
);

console.log(
  'บัญชีตัวอย่าง (ใช้รหัสผ่านเดียวกันทั้งหมด):'
);

console.log(sampleAccounts.join('\n'));




// ==========================================
// 11. ปิดการเชื่อมต่อ Database
// ==========================================

await pool.end();
