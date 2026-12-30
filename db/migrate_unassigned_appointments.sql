-- Run once on an existing database to allow appointments to wait for a doctor to claim them.
ALTER TABLE appointments
  MODIFY COLUMN doctor_id INT UNSIGNED NULL;
