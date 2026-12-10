-- Classroom narration is created by migration 0005.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('exam-photos', 'exam-photos', false, NULL, NULL),
  ('class-papers', 'class-papers', false, NULL, NULL),
  ('grade11-grammar-audio', 'grade11-grammar-audio', false, NULL, NULL),
  ('saya-owl-lesson-audio', 'saya-owl-lesson-audio', false, 33554432, ARRAY['audio/mpeg','audio/wav'])
ON CONFLICT (id) DO NOTHING;
