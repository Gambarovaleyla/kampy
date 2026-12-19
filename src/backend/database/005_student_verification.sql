-- Optional provider-specific organization IDs, populated after the Turkish SheerID program is published.
ALTER TABLE universities ADD COLUMN sheerid_organization_id VARCHAR(80) NULL UNIQUE;
