-- Who gets their reminders first when a morning has more than one run can send.
-- proven: this device's push address has accepted a notification before.
-- fails: sends in a row that did not go through.
ALTER TABLE subs ADD COLUMN proven INTEGER NOT NULL DEFAULT 0;
ALTER TABLE subs ADD COLUMN fails INTEGER NOT NULL DEFAULT 0;
-- Devices from before this column are real ones.
UPDATE subs SET proven = 1;
