SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO universities (name, short_name, slug, city) VALUES
('Manisa Celal Bayar Üniversitesi', 'MCBÜ', 'mcbu', 'Manisa'),
('Ege Üniversitesi', 'Ege', 'ege', 'İzmir'),
('Dokuz Eylül Üniversitesi', 'DEÜ', 'deu', 'İzmir'),
('İstanbul Teknik Üniversitesi', 'İTÜ', 'itu', 'İstanbul'),
('Orta Doğu Teknik Üniversitesi', 'ODTÜ', 'metu', 'Ankara');

-- Add institution-specific email rules once the student domains are confirmed.
INSERT INTO activity_categories (slug, name) VALUES
('social', 'Sosyalleşme'), ('sports', 'Spor'), ('gaming', 'Oyun'),
('education', 'Eğitim'), ('entertainment', 'Eğlence'), ('travel', 'Gezi'),
('software', 'Yazılım'), ('board-games', 'Masa oyunları'),
('hobbies', 'Hobi'), ('food', 'Yemek');
