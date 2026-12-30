-- ระบบจองคิวนวด โรงพยาบาลเกตุม (MySQL 8.0+)
CREATE DATABASE IF NOT EXISTS ketum_booking CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ketum_booking;

-- ========== 1. สมาชิก และสิทธิ์ ==========
CREATE TABLE roles (
  id TINYINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL UNIQUE,            -- patient, doctor, staff, admin
  name_th VARCHAR(50) NOT NULL
);
CREATE TABLE permissions (
  id SMALLINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(60) NOT NULL UNIQUE,            -- เช่น appointment.manage, article.write
  description VARCHAR(200)
);
CREATE TABLE role_permissions (
  role_id TINYINT UNSIGNED NOT NULL,
  permission_id SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (permission_id) REFERENCES permissions(id)
);
CREATE TABLE users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  role_id TINYINT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  phone VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,         -- bcrypt/argon2 เท่านั้น
  full_name VARCHAR(150) NOT NULL,
  birth_date DATE NULL,
  line_user_id VARCHAR(64) NULL UNIQUE,        -- สำหรับส่ง LINE
  email_verified_at DATETIME NULL,
  phone_verified_at DATETIME NULL,
  status ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active',
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id),
  KEY idx_role (role_id)
);
CREATE TABLE otp_codes (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  target VARCHAR(190) NOT NULL,                -- email หรือเบอร์โทร
  purpose ENUM('register','login','reset_password') NOT NULL,
  code_hash VARCHAR(255) NOT NULL,             -- เก็บแบบ hash ไม่เก็บรหัสจริง
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_target (target, purpose),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE refresh_tokens (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ========== 2. แผนก แพทย์ ตารางเวลา ==========
CREATE TABLE departments (
  id TINYINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL UNIQUE,            -- thai, chinese
  name_th VARCHAR(80) NOT NULL,
  queue_prefix CHAR(1) NOT NULL,               -- T / C
  avg_service_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 10,  -- ใช้คำนวณเวลารอ
  is_active TINYINT(1) NOT NULL DEFAULT 1
);
CREATE TABLE services (                         -- ประเภทการนวด/หัตถการ
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  department_id TINYINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  duration_min SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE TABLE doctors (                          -- 1:1 กับ users (role = doctor)
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  department_id TINYINT UNSIGNED NOT NULL,
  display_name VARCHAR(150) NOT NULL,
  specialty VARCHAR(150) NULL,
  license_no VARCHAR(50) NULL,
  photo_url VARCHAR(500) NULL,
  last_seen_at DATETIME NULL,                  -- online/offline จริงให้ Socket.IO/Redis เป็นผู้ตัดสิน
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE TABLE doctor_schedules (                 -- ตารางประจำสัปดาห์ (แบ่งเช้า/บ่ายได้หลายแถว)
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id INT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL,           -- 0=อาทิตย์ ... 6=เสาร์
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  slot_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  max_queue SMALLINT UNSIGNED NULL,            -- NULL = ตามจำนวน slot
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_sched (doctor_id, weekday, start_time),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
);
CREATE TABLE doctor_leaves (                    -- แพทย์ลา/ไม่เข้าเวร เฉพาะวัน
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  doctor_id INT UNSIGNED NOT NULL,
  leave_date DATE NOT NULL,
  reason VARCHAR(200) NULL,
  UNIQUE KEY uq_leave (doctor_id, leave_date),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
);
CREATE TABLE closed_days (                      -- วันหยุด/ปิดบริการ (department_id NULL = ทั้งโรงพยาบาล)
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  closed_date DATE NOT NULL,
  department_id TINYINT UNSIGNED NULL,
  reason VARCHAR(200) NULL,
  UNIQUE KEY uq_closed (closed_date, department_id),
  FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE TABLE daily_limits (                     -- ปรับจำนวนคิวสูงสุดรายวัน (override ค่าเริ่มต้น)
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  limit_date DATE NOT NULL,
  department_id TINYINT UNSIGNED NOT NULL,
  max_queue SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_limit (limit_date, department_id),
  FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE TABLE settings (                         -- ค่าระบบ เช่น default_max_queue, near_full_ratio
  k VARCHAR(60) PRIMARY KEY,
  v VARCHAR(500) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ========== 3. การจองคิว ==========
CREATE TABLE appointments (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id BIGINT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NULL,                  -- NULL จนกว่าแพทย์ในแผนกจะรับคิว
  department_id TINYINT UNSIGNED NOT NULL,
  service_id INT UNSIGNED NULL,
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  queue_prefix CHAR(1) NOT NULL,
  queue_no SMALLINT UNSIGNED NOT NULL,          -- รันเลขต่อวันต่อแผนก ไม่นำเลขที่ยกเลิกกลับมาใช้
  status ENUM('confirmed','checked_in','in_service','completed','cancelled','rescheduled','no_show')
         NOT NULL DEFAULT 'confirmed',
  rescheduled_from_id BIGINT UNSIGNED NULL,     -- เลื่อนนัด = สร้างแถวใหม่ + ชี้กลับแถวเดิม
  note VARCHAR(500) NULL,
  cancel_reason VARCHAR(300) NULL,
  checked_in_at DATETIME NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- กันจองซ้ำ: เฉพาะคิวที่ยัง active เท่านั้นที่ถูกล็อก (ยกเลิกแล้วจองช่องเดิมได้)
  slot_lock VARCHAR(40) GENERATED ALWAYS AS (
     IF(status IN ('cancelled','rescheduled'), NULL, CONCAT(doctor_id,'|',appointment_date,'|',start_time))) STORED,
  patient_lock VARCHAR(40) GENERATED ALWAYS AS (
     IF(status IN ('cancelled','rescheduled'), NULL, CONCAT(patient_id,'|',appointment_date,'|',start_time))) STORED,
  UNIQUE KEY uq_doctor_slot (slot_lock),
  UNIQUE KEY uq_patient_slot (patient_lock),
  UNIQUE KEY uq_queue_no (appointment_date, department_id, queue_no),
  KEY idx_day_dept (appointment_date, department_id, status),
  KEY idx_patient (patient_id, appointment_date),
  KEY idx_doctor_day (doctor_id, appointment_date),
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (service_id) REFERENCES services(id),
  FOREIGN KEY (rescheduled_from_id) REFERENCES appointments(id)
);
CREATE TABLE queue_counters (                   -- ออกเลขคิวแบบ atomic:
  counter_date DATE NOT NULL,                   -- INSERT ... ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no+1)
  department_id TINYINT UNSIGNED NOT NULL,
  last_no SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (counter_date, department_id)
);
CREATE TABLE queue_state (                      -- คิวปัจจุบันของแต่ละแผนกในวันนั้น (เจ้าหน้าที่กด "เรียกคิวถัดไป")
  queue_date DATE NOT NULL,
  department_id TINYINT UNSIGNED NOT NULL,
  current_appointment_id BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (queue_date, department_id),
  FOREIGN KEY (current_appointment_id) REFERENCES appointments(id)
);
CREATE TABLE appointment_logs (                 -- ประวัติทุกการเปลี่ยนสถานะ ใช้ทำรายงาน/ตรวจสอบ
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  appointment_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(30) NOT NULL,                  -- create, cancel, reschedule, check_in, no_show ...
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NULL,
  detail JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_appt (appointment_id),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
);

-- ========== 4. แชทกับแพทย์ (ห้องเดียวต่อผู้ป่วย) ==========
CREATE TABLE chat_conversations (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  patient_id BIGINT UNSIGNED NOT NULL UNIQUE,
  current_doctor_id INT UNSIGNED NULL,          -- แพทย์ผู้ดูแลปัจจุบัน
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  last_message_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_id) REFERENCES users(id),
  FOREIGN KEY (current_doctor_id) REFERENCES doctors(id)
);
CREATE TABLE chat_assignments (                 -- ประวัติการเปลี่ยนแพทย์ผู้ดูแล
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NOT NULL,
  assigned_by BIGINT UNSIGNED NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at DATETIME NULL,
  FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (doctor_id) REFERENCES doctors(id)
);
CREATE TABLE chat_messages (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  doctor_id INT UNSIGNED NULL,                  -- แพทย์ที่ดูแลขณะส่ง ใช้แสดงชื่อกำกับข้อความ
  body TEXT NOT NULL,
  attachment_url VARCHAR(500) NULL,
  delivered_at DATETIME NULL,
  read_at DATETIME NULL,                        -- NULL = "ส่งแล้ว", มีค่า = "อ่านแล้ว"
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_conv (conversation_id, id),
  FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id),
  FOREIGN KEY (doctor_id) REFERENCES doctors(id)
);
CREATE TABLE chat_hours (                       -- เวลาเปิด-ปิดแชทรายวัน
  weekday TINYINT UNSIGNED PRIMARY KEY,
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  is_open TINYINT(1) NOT NULL DEFAULT 1
);

-- ========== 5. การแจ้งเตือน ==========
CREATE TABLE notifications (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('appointment_confirmed','appointment_rescheduled','appointment_cancelled',
            'reminder_day','reminder_hour','queue_near','chat_message','announcement') NOT NULL,
  title VARCHAR(150) NOT NULL,
  body VARCHAR(500) NOT NULL,
  ref_type VARCHAR(30) NULL,                    -- appointment / chat / article
  ref_id BIGINT UNSIGNED NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id, is_read, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE notification_deliveries (          -- 1 การแจ้งเตือน ส่งได้หลายช่องทาง และติดตามผลแยกกัน
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  notification_id BIGINT UNSIGNED NOT NULL,
  channel ENUM('web','line','email') NOT NULL,
  status ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  sent_at DATETIME NULL,
  error VARCHAR(300) NULL,
  KEY idx_status (status, channel),
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
);
CREATE TABLE notification_prefs (
  user_id BIGINT UNSIGNED NOT NULL,
  channel ENUM('web','line','email') NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, channel),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE reminder_jobs (                    -- cron สแกนตารางนี้ UNIQUE กันแจ้งซ้ำ
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  appointment_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('day_before','hour_before') NOT NULL,
  run_at DATETIME NOT NULL,
  done_at DATETIME NULL,
  UNIQUE KEY uq_job (appointment_id, kind),
  KEY idx_run (done_at, run_at),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
);

-- ========== 6. ความรู้สุขภาพและข่าวสาร ==========
CREATE TABLE article_categories (
  id INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  parent_id INT UNSIGNED NULL,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  FOREIGN KEY (parent_id) REFERENCES article_categories(id)
);
CREATE TABLE articles (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('article','news','announcement') NOT NULL DEFAULT 'article',
  title VARCHAR(250) NOT NULL,
  slug VARCHAR(250) NOT NULL UNIQUE,
  excerpt VARCHAR(500) NULL,
  content MEDIUMTEXT NOT NULL,
  cover_url VARCHAR(500) NULL,
  status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  published_at DATETIME NULL,
  view_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_list (status, kind, published_at),
  FULLTEXT KEY ft_search (title, excerpt, content) WITH PARSER ngram,   -- ภาษาไทยไม่มีเว้นวรรค ต้องใช้ ngram
  FOREIGN KEY (category_id) REFERENCES article_categories(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
);
CREATE TABLE article_media (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  article_id BIGINT UNSIGNED NOT NULL,
  media_type ENUM('image','video') NOT NULL,
  url VARCHAR(500) NOT NULL,
  caption VARCHAR(250) NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
);

-- ========== 7. ตรวจสอบย้อนหลัง ==========
CREATE TABLE audit_logs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(40) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  detail JSON NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_entity (entity, entity_id),
  KEY idx_actor (actor_id, created_at)
);

-- ========== ข้อมูลตั้งต้น ==========
INSERT INTO roles (code, name_th) VALUES
 ('patient','ผู้ใช้บริการ'),('doctor','แพทย์'),('staff','เจ้าหน้าที่'),('admin','ผู้ดูแลระบบ');
INSERT INTO departments (code, name_th, queue_prefix, avg_service_minutes) VALUES
 ('thai','แพทย์แผนไทย','T',10),('chinese','แพทย์แผนจีน','C',10);
INSERT INTO settings (k, v) VALUES
 ('default_max_queue','24'),('near_full_ratio','0.25'),('cancel_before_hours','2');
INSERT INTO chat_hours (weekday, open_time, close_time) VALUES
 (0,'08:00','20:00'),(1,'08:00','20:00'),(2,'08:00','20:00'),(3,'08:00','20:00'),
 (4,'08:00','20:00'),(5,'08:00','20:00'),(6,'08:00','20:00');
