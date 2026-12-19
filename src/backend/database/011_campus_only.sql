-- Kampy yalnızca kampüs içi: Türkiye geneli ('national') kapsam kaldırılır. Run after 010.
-- Her gönderi ve etkinlik sadece kendi üniversitesinin öğrencilerine görünür.
-- Önce yeni indeksler eklenir; university_id yabancı anahtarı eski indeks silinirken de bir indekse sahip olur.
ALTER TABLE posts ADD INDEX idx_posts_university (university_id, created_at, id);
ALTER TABLE posts DROP INDEX idx_posts_campus, DROP INDEX idx_posts_national, DROP COLUMN visibility;

ALTER TABLE activities ADD INDEX idx_activities_university (university_id, status, starts_at);
ALTER TABLE activities DROP INDEX idx_activities_campus, DROP INDEX idx_activities_national, DROP COLUMN visibility;
